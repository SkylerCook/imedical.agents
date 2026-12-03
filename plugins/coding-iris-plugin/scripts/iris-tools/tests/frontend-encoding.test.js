'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const encoding = require('../frontend-encoding');
const {createTempDirectory, ownsTempDirectory} = require('../../../../../scripts/tests/fixtures/temp-directory');

test('strict codecs preserve Chinese, BOM and line endings without replacement', () => {
    for (const name of ['utf8','gb2312','gbk','gb18030']) {
        const text = 'var text = "中文";\r\n';
        assert.equal(encoding.decode(encoding.encode(text,name),name),text);
    }
    assert.equal(encoding.encode('中文','gb2312').toString('hex'),'d6d0cec4');
    assert.throws(()=>encoding.encode('丂','gb2312'),/unrepresentable/);
    assert.equal(encoding.encode('丂','gbk').toString('hex'),'8140');
    assert.throws(()=>encoding.encode('😀','gbk'),/unrepresentable/);
    assert.equal(encoding.encode('😀','gb18030').toString('hex'),'9439fc36');
    assert.equal(encoding.decode(encoding.encode('\uFEFF中文\r\n','utf8'),'utf8'),'\uFEFF中文\r\n');
    assert.throws(()=>encoding.decode(Buffer.from([0x81]),'gbk'),/invalid/);
    assert.throws(()=>encoding.encode('x\n😀','gb2312'),error=>error.details.characters[0].line===2 && error.details.characters[0].column===1);
});

test('ASCII and shared Chinese bytes report candidates without automatic confirmation', () => {
    assert.equal(encoding.inspect(Buffer.from('ascii')).confirmed,false);
    assert.deepEqual(encoding.inspect(encoding.encode('中文','gbk')).candidates,['gb2312','gbk','gb18030']);
});

test('on-demand source editing and deployment require one persistent server confirmation', t => {
    const root=createTempDirectory('frontend-encoding-');
    t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
    const context={workspaceRoot:root,contextRoot:path.join(root,'.agents')};
    const config=path.join(context.contextRoot,'config');fs.mkdirSync(config,{recursive:true});
    const profile=path.join(config,'iris_project_profile.md');
    fs.writeFileSync(path.join(config,'project_context_profile.md'),'- contextMode：intent-first-on-demand-export\n');
    fs.writeFileSync(profile,'- 前端编码模式：utf8\n');
    const file=path.join(root,'src/page.js');
    assert.throws(()=>encoding.resolve(context,file),/confirmation-required/);
    assert.equal(encoding.resolve(context,file,{requireConfirmed:false}).serverEncoding,null);
    fs.writeFileSync(profile,'- 前端源码编码：utf8\n- 前端服务器编码：gbk\n- 前端服务器编码确认：confirmed\n');
    fs.appendFileSync(profile,'- 前端服务器编码确认环境：'+encoding.targetIdentity(context)+'\n');
    const policy=encoding.resolve(context,file),source=Buffer.from('中文');
    assert.deepEqual(encoding.resolve(context,file),policy);
    assert.equal(encoding.artifact(source,policy,file).toString('hex'),'d6d0cec4');
    assert.equal(source.toString(),'中文');
    fs.appendFileSync(profile,'\n| `src/special.js` | utf8 | gb18030 | confirmed |\n');
    assert.equal(encoding.resolve(context,path.join(root,'src/special.js')).serverEncoding,'gb18030');
    assert.equal(encoding.resolve(context,file).configurationSha256,policy.configurationSha256);
    fs.writeFileSync(path.join(config,'project-env.json'),JSON.stringify({web:{basePath:'different'}}));
    assert.throws(()=>encoding.resolve(context,file),/confirmation-required/);
    fs.writeFileSync(profile,'- 默认需求交付类型：standard\n- 前端源码编码：utf8\n- 前端服务器编码：pending\n');
    assert.equal(encoding.resolve(context,file).serverEncoding,'utf8');
    assert.throws(()=>encoding.resolve(context,file,{projectTask:true}),/confirmation-required/);
});

test('UTF-8 BOM is an encoding marker when producing GBK, while source stays intact',()=>{
    const source=Buffer.from('\uFEFF中文\r\n');
    const output=encoding.artifact(source,{sourceEncoding:'utf8',serverEncoding:'gbk',confirmed:true},'page.csp');
    assert.equal(output.toString('hex'),'d6d0cec40d0a');
    assert.equal(source.subarray(0,3).toString('hex'),'efbbbf');
});

test('CLI records confirmation once and rejects edits before confirmation or after target drift',t=>{
    const root=createTempDirectory('frontend-encoding-cli-');
    t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
    fs.mkdirSync(path.join(root,'.agents/config'),{recursive:true});require('node:child_process').execFileSync('git',['init','-q',path.join(root,'.agents')]);
    fs.writeFileSync(path.join(root,'.agents/config/project_context_profile.md'),'- contextMode: intent-first-on-demand-export\n');
    fs.writeFileSync(path.join(root,'.agents/config/iris_project_profile.md'),'- 前端源码编码：utf8\n- 前端服务器编码：pending\n');
    const run=(...args)=>require('node:child_process').spawnSync(process.execPath,[path.resolve(__dirname,'../frontend-encoding-cli.js'),...args,'--project-root',root],{encoding:'utf8'});
    assert.equal(run('check','--files','new.js').status,1);
    assert.equal(run('confirm','--source','utf8','--target','gbk').status,1);
    const confirmed=run('confirm','--source','utf8','--target','gbk','--confirm');
    assert.equal(confirmed.status,0,confirmed.stderr);
    for(let i=0;i<2;i++)assert.equal(run('check','--files','new.js').status,0);
    assert.equal(fs.existsSync(path.join(root,'new.js')),false);
    const profile = path.join(root,'.agents/config/iris_project_profile.md');
    fs.writeFileSync(path.join(root,'target-check.js'),'/* © ȥ */\r\n');
    const originalProfile=fs.readFileSync(profile);
    const rejected=run('confirm','--source','utf8','--target','gbk','--files','target-check.js','--confirm');
    assert.equal(rejected.status,1);
    assert.match(rejected.stderr,/frontend-character-unrepresentable/);
    assert.deepEqual(fs.readFileSync(profile),originalProfile);
    assert.equal(run('confirm','--source','utf8','--target','gb18030','--files','target-check.js','--confirm').status,0);
    for (const separator of ['\r\n', '\n', '\r']) {
        const main=path.join(root,'.agents/config/project.jsonc');
        fs.unlinkSync(main);
        fs.writeFileSync(profile, '\ufeff' + ['- 前端源码编码：utf8','- 前端服务器编码：gbk','- 前端服务器编码确认：confirmed','- 前端服务器编码确认环境：old'].join(separator));
        const changed = run('confirm','--source','utf8','--target','gb18030','--confirm');
        assert.equal(changed.status,0,changed.stderr);
        const bytes = fs.readFileSync(profile,'utf8');
        assert.equal(bytes.charCodeAt(0),0xfeff);
        assert.equal(bytes,'\ufeff');
        assert.equal(JSON.parse(fs.readFileSync(main,'utf8')).pluginSettings['coding-iris-plugin'].serverEncoding,'gb18030');
        assert.equal(run('check','--files','new.js').status,0);
        assert.equal(run('confirm','--source','utf8','--target','gb18030','--confirm').status,0);
        assert.equal(fs.readFileSync(profile,'utf8'),bytes);
    }

    fs.writeFileSync(path.join(root,'.agents/config/project-env.json'),JSON.stringify({iris:{namespace:'CHANGED'}}));
    const drift=run('check','--files','new.js');
    assert.equal(drift.status,1);assert.match(drift.stderr,/confirmation-required/);
});

function editBaselineFixture(t) {
    const temporary = createTempDirectory('frontend-edit-baseline-');
    t.after(() => {
        assert.ok(ownsTempDirectory(temporary));
        fs.rmSync(temporary, {recursive: true, force: true});
        assert.equal(fs.existsSync(temporary), false);
    });
    const root = path.join(temporary, 'workspace');
    const env = {...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(temporary, 'empty-gitconfig')};
    const write = (file, text) => fs.writeFileSync(path.join(root, file), text);
    const read = file => fs.readFileSync(path.join(root, file));
    const git = (...args) => {
        const result = spawnSync('git', ['--no-optional-locks', '-C', root, ...args], {encoding: 'utf8', env});
        assert.equal(result.status, 0, result.stderr || String(result.error));
        return result.stdout;
    };
    fs.mkdirSync(path.join(root, '.agents/config'), {recursive: true});
    git('init', '-q');
    git('init', '-q', '.agents');
    git('config', 'core.autocrlf', 'true');
    git('config', 'core.safecrlf', 'false');
    write('.agents/config/iris_project_profile.md', '- 前端编码模式：utf8\n');
    const baseline = path.join(temporary, 'before-edit.json');
    const cli = path.resolve(__dirname, '../frontend-encoding-cli.js');
    const run = (...args) => spawnSync(process.execPath, [cli, 'check', '--project-root', root, ...args], {encoding: 'utf8', env});
    return {root, baseline, git, read, run, write};
}

test('CLI edit baseline detects CRLF becoming LF even when Git reports no content difference', t => {
    const f = editBaselineFixture(t);
    const original = 'alpha\r\nbeta\r\ngamma\r\n';
    f.write('page.csp', original);
    f.write('unrelated.js', 'const value = 0;\r\n');
    f.git('add', '--', 'page.csp', 'unrelated.js');
    f.git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'fixture');
    f.write('unrelated.js', 'const value = 1;\r\n');
    f.git('add', '--', 'unrelated.js');
    f.write('unrelated.js', 'const value = 2;\r\n');

    const head = f.git('rev-parse', 'HEAD');
    const indexBefore = f.read('.git/index');
    const unrelatedBefore = f.read('unrelated.js');
    assert.match(f.git('ls-files', '--eol', '--', 'page.csp'), /i\/lf\s+w\/crlf/);
    const before = f.run('--edit-baseline-out', f.baseline, '--files', 'page.csp');
    assert.equal(before.status, 0, before.stderr);
    const recorded = fs.readFileSync(f.baseline);
    assert.deepEqual(f.read('page.csp'), Buffer.from(original));
    assert.deepEqual(f.read('.git/index'), indexBefore);

    const changed = original.replaceAll('\r\n', '\n');
    f.write('page.csp', changed);
    assert.match(f.git('ls-files', '--eol', '--', 'page.csp'), /i\/lf\s+w\/lf/);
    const after = f.run('--edit-baseline-in', f.baseline, '--files', 'page.csp');
    assert.equal(after.status, 1, after.stdout);
    const error = JSON.parse(after.stderr);
    assert.equal(error.reason, 'frontend-edit-format-changed');
    assert.deepEqual(error.details.files.map(({file, issues}) => ({file, issues})), [
        {file: 'page.csp', issues: ['line-endings']}
    ]);
    assert.deepEqual(f.read('page.csp'), Buffer.from(changed));
    assert.deepEqual(f.read('unrelated.js'), unrelatedBefore);
    assert.deepEqual(f.read('.git/index'), indexBefore);
    assert.deepEqual(fs.readFileSync(f.baseline), recorded);
    assert.equal(f.git('rev-parse', 'HEAD'), head);
    assert.equal(f.git('-c', 'diff.autoRefreshIndex=true', 'diff', '--exit-code', '--no-ext-diff', '--no-textconv', '--', 'page.csp'), '');
});

test('CLI edit baseline allows content edits that preserve each existing format and permits new files', t => {
    const f = editBaselineFixture(t);
    f.write('crlf.csp', '\ufeffalpha\r\nbeta\r\n');
    f.write('lf.js', 'alpha\nbeta\n');
    f.write('mixed.js', 'alpha\r\nbeta\ngamma\rdelta');
    f.write('no-eof.js', 'alpha\r\nbeta');
    f.write('single.js', 'alpha');
    f.write('empty.js', '');
    const files = ['crlf.csp', 'lf.js', 'mixed.js', 'no-eof.js', 'single.js', 'empty.js', 'new.js', 'optional.js'];
    const legacy = f.run('--files', ...files);
    assert.equal(legacy.status, 0, legacy.stderr);
    assert.ok(JSON.parse(legacy.stdout).every(row => row.status === 'ready-to-edit' && !Object.hasOwn(row, 'editFormat')));

    const before = f.run('--edit-baseline-out', f.baseline, '--files', ...files);
    assert.equal(before.status, 0, before.stderr);
    const formats = Object.fromEntries(JSON.parse(before.stdout).map(({file, editFormat}) => [file, editFormat]));
    assert.equal(formats['crlf.csp'].utf8Bom, true);
    assert.deepEqual(formats['mixed.js'].lineEndings, {lf: 1, crlf: 1, cr: 1});
    assert.equal(formats['no-eof.js'].finalNewlines, 0);
    assert.equal(formats['empty.js'].empty, true);
    assert.equal(formats['new.js'], null);

    f.write('crlf.csp', '\ufeffalpha\r\nedited\r\n');
    f.write('lf.js', 'alpha\nedited\n');
    f.write('mixed.js', 'alpha\r\nedited\ngamma\rdelta');
    f.write('no-eof.js', 'alpha\r\nedited');
    f.write('single.js', 'edited');
    f.write('empty.js', 'edited');
    f.write('new.js', 'edited\r\n');
    const after = f.run('--edit-baseline-in', f.baseline, '--files', ...files.toReversed());
    assert.equal(after.status, 0, after.stderr);
    const results = JSON.parse(after.stdout);
    assert.deepEqual(results.map(({file}) => file), files.toReversed());
    assert.equal(results[0].editFormat, null);
});

test('CLI edit baseline rejects changed BOM and EOF without requiring every planned file to exist', t => {
    const f = editBaselineFixture(t);
    f.write('bom.js', '\ufeffalpha\n');
    f.write('eof.js', 'alpha\nbeta');
    const files = ['bom.js', 'eof.js', 'missing.js', 'new.js'];
    const before = f.run('--edit-baseline-out', f.baseline, '--files', ...files);
    assert.equal(before.status, 0, before.stderr);
    f.write('bom.js', 'edited\n');
    f.write('eof.js', 'alpha\nedited\n');
    const after = f.run('--edit-baseline-in', f.baseline, '--files', ...files);
    assert.equal(after.status, 1, after.stdout);
    const error = JSON.parse(after.stderr);
    assert.equal(error.reason, 'frontend-edit-format-changed');
    assert.deepEqual(Object.fromEntries(error.details.files.map(({file, issues}) => [file, issues])), {
        'bom.js': ['utf8-bom'],
        'eof.js': ['final-newlines']
    });
});

test('CLI edit baseline detects format-only changes in a mixed file and warns when an edit removes one ending type', t => {
    const f = editBaselineFixture(t);
    f.write('mixed.js', 'alpha\r\nbeta\ngamma\rdelta');
    const before = f.run('--edit-baseline-out', f.baseline, '--files', 'mixed.js');
    assert.equal(before.status, 0, before.stderr);

    f.write('mixed.js', 'alpha\nbeta\r\ngamma\rdelta');
    const normalized = f.run('--edit-baseline-in', f.baseline, '--files', 'mixed.js');
    assert.equal(normalized.status, 1, normalized.stdout);
    assert.deepEqual(JSON.parse(normalized.stderr).details.files[0].issues, ['line-endings']);

    f.write('mixed.js', 'alpha\r\nedited\r\ngamma\rdelta');
    const edited = f.run('--edit-baseline-in', f.baseline, '--files', 'mixed.js');
    assert.equal(edited.status, 0, edited.stderr);
    assert.deepEqual(JSON.parse(edited.stdout)[0].editFormatWarnings, ['line-endings']);
});

test('CLI edit baseline keeps the original receipt and rejects a different file set', t => {
    const f = editBaselineFixture(t);
    f.write('page.js', 'alpha\r\n');
    const first = f.run('--edit-baseline-out', f.baseline, '--files', 'page.js');
    assert.equal(first.status, 0, first.stderr);
    const receipt = fs.readFileSync(f.baseline);
    const mismatch = f.run('--edit-baseline-in', f.baseline, '--files', 'different.js');
    assert.equal(mismatch.status, 1, mismatch.stdout);
    assert.equal(JSON.parse(mismatch.stderr).reason, 'frontend-edit-baseline-mismatch');
    const second = f.run('--edit-baseline-out', f.baseline, '--files', 'different.js');
    assert.equal(second.status, 1, second.stdout);
    assert.deepEqual(fs.readFileSync(f.baseline), receipt);
});

test('CLI edit baseline keeps the same encoding policy through an overlay and its real frontend path', t => {
    const f = editBaselineFixture(t);
    const checkout = path.resolve(f.root, '../checkout');
    const frontend = path.join(checkout, 'dental-ws');
    fs.mkdirSync(frontend, {recursive: true});
    f.git('-C', checkout, 'init', '-q');
    assert.equal(path.resolve(f.git('-C', frontend, 'rev-parse', '--show-toplevel').trim()), checkout);
    fs.symlinkSync(frontend, path.join(f.root, 'frontend'), process.platform === 'win32' ? 'junction' : 'dir');
    f.write('.agents/capability.json', JSON.stringify({
        schemaVersion: 1, mode: 'workspace-overlay', workspace: 'fixture',
        contextRoot: '.agents', capabilityRoot: '.agents', sharedDirectories: [], localDirectories: ['config'],
        sourceRoots: [{name: 'frontend', path: 'frontend', target: '../checkout/dental-ws', gitRoot: '../checkout'}],
    }));
    const override = '| `frontend/page.csp` | gb2312 | gbk | confirmed |';
    f.write('.agents/config/iris_project_profile.md', '- 前端编码模式：utf8\n\n' + override + '\n');

    const original = encoding.encode('<p>中文</p>\r\n', 'gb2312');
    f.write('../checkout/dental-ws/page.csp', original);
    const before = f.run('--edit-baseline-out', f.baseline, '--files', 'frontend/page.csp');
    assert.equal(before.status, 0, before.stderr);
    assert.equal(JSON.parse(before.stdout)[0].sourceEncoding, 'gb2312');
    assert.deepEqual(f.read('frontend/page.csp'), original);

    const changed = encoding.encode('<p>更新</p>\r\n', 'gb2312');
    f.write('../checkout/dental-ws/page.csp', changed);
    const after = f.run('--edit-baseline-in', f.baseline, '--files', path.join(frontend, 'page.csp'));
    assert.equal(after.status, 0, after.stderr);
    const [result] = JSON.parse(after.stdout);
    assert.equal(result.sourceEncoding, 'gb2312');
    assert.deepEqual(result.editFormat.lineEndings, {lf: 0, crlf: 1, cr: 0});
    assert.deepEqual(f.read('frontend/page.csp'), changed);

    f.write('../checkout/sibling.csp', original);
    const sibling = f.run('--edit-baseline-in', f.baseline, '--files', path.join(checkout, 'sibling.csp'));
    assert.equal(sibling.status, 1, sibling.stdout);
    assert.match(JSON.parse(sibling.stderr).reason, /not inside a declared SourceRoot/);
    assert.deepEqual(f.read('../checkout/sibling.csp'), original);
});

test('equivalent connection port representations preserve confirmation identity',t=>{
 const root=createTempDirectory('encoding-port-');t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const context={workspaceRoot:root,contextRoot:path.join(root,'.agents')};fs.mkdirSync(path.join(context.contextRoot,'config'),{recursive:true});
 fs.writeFileSync(path.join(context.contextRoot,'config/project-env.json'),JSON.stringify({iris:{port:443}}));
 const before=encoding.targetIdentity(context);
 fs.writeFileSync(path.join(root,'.mcp.json'),JSON.stringify({mcpServers:{'iris-agentic-dev':{env:{IRIS_WEB_PORT:'443'}}}}));
 assert.equal(encoding.targetIdentity(context),before);
});
