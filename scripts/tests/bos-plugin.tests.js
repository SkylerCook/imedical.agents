'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { spawnSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { createTempDirectory, ownsTempDirectory } = require('./fixtures/temp-directory');
const profiles = require('../lib/project-plugin-profile');
const repo = path.resolve(__dirname, '../..');
const read = p => fs.readFileSync(path.join(repo, p), 'utf8');
const shell = process.env.BOS_TEST_POWERSHELL || 'pwsh';
function run(cmd, args, cwd, env = process.env, expectedStatus = 0) {
  // PS7 prepends its module paths; let Windows PowerShell build its own defaults.
  if (/^powershell(?:\.exe)?$/i.test(cmd)) {
    env = { ...env };
    for (const key of Object.keys(env)) if (key.toLowerCase() === 'psmodulepath') delete env[key];
  }
  const r = spawnSync(cmd, args, { cwd, env, encoding: 'utf8', windowsHide: true, timeout: 120000, maxBuffer: 8 * 1024 * 1024 });
  assert.equal(r.status, expectedStatus, String(r.error || '') + r.stderr + r.stdout);
  return r.stdout + (expectedStatus ? r.stderr : '');
}
function write(p, s) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); }

test('standalone BOS configuration runtime agrees with the shared implementation', () => {
  run(process.execPath, ['maintenance/governance/sync-bos-config-runtime.js', '--check'], repo);
});

function fixture(t, overlay, singleShared = false) {
  const root = createTempDirectory('bos-discovery-');
  const links = [];
  t.after(() => {
    assert.ok(ownsTempDirectory(root));
    for (const link of links) if (fs.existsSync(link)) fs.unlinkSync(link);
    fs.rmSync(root, { recursive: true, force: true });
  });
  const project = path.join(root, 'project'), context = path.join(project, '.agents');
  const capability = overlay ? path.join(root, 'capability') : context;
  fs.mkdirSync(context, { recursive: true });
  fs.mkdirSync(capability, { recursive: true });
  run('git', ['init'], capability);
  for (const name of ['scripts', 'hooks', 'agents', 'workflows', 'docs', 'vendor/jsonc-parser']) {
    fs.cpSync(path.join(repo, name), path.join(capability, name), { recursive: true, filter: p => !p.includes(path.join('scripts', 'tests')) });
  }
  for (const name of ['bos-plugin', 'demand-delivery-plugin']) fs.cpSync(path.join(repo, 'plugins', name), path.join(capability, 'plugins', name), { recursive: true });
  assert.ok(fs.existsSync(path.join(capability, 'scripts/lib/demand-code-binding.js')), 'shared ownership runtime must be distributed');
  assert.ok(fs.existsSync(path.join(capability, 'scripts/lib/real-repository-commit.js')), 'real commit gate must be distributed');
  // Runtime preflight reads assets from HEAD; model an installed capability checkout.
  run('git', ['add', '.'], capability);
  run('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', `core.hooksPath=${path.join(root, 'empty-hooks')}`, 'commit', '-qm', 'fixture runtime'], capability);
  if (overlay) {
    const shared = singleShared ? ['plugins'] : ['plugins','agents','workflows'];
    const source = path.join(root, 'source'); fs.mkdirSync(source);
    run('git', ['init'], source);
    for (const [target, alias] of [[source, path.join(project, 'backend')], ...shared.map(name => [path.join(capability, name), path.join(context, name)])]) {
      fs.symlinkSync(target, alias, process.platform === 'win32' ? 'junction' : 'dir'); links.push(alias);
    }
    write(path.join(context, 'capability.json'), JSON.stringify({
      schemaVersion: 1, mode: 'workspace-overlay', workspace: 'sample', contextRoot: '.agents',
      capabilityRoot: capability, sharedDirectories: shared, localDirectories: ['config','skills'],
      sourceRoots: [{ name: 'backend', path: 'backend', target: source, gitRoot: source }]
    }));
    for (const name of ['config', 'skills']) fs.mkdirSync(path.join(context, name));
  }
  return { root, project, context, capability };
}
for (const mode of ['standard', 'overlay', 'overlay-single-shared']) test('plugin discovery respects states and bootstrap exclusion: ' + mode, t => {
  const f = fixture(t, mode !== 'standard', mode === 'overlay-single-shared');
  const queryEntry = path.join(f.context, 'skills/bos-demand-query/SKILL.md');
  const logEntry = path.join(f.context, 'skills/bos-code-update-log/SKILL.md');
  for (const status of ['available','disabled','enabled']) {
    run(shell, ['-NoProfile','-File',path.join(f.capability,'scripts/update-plugin-profile.ps1'),
      '-ProjectRoot',f.project,'-ContextRoot',f.context,'-CapabilityRoot',f.capability,
      '-Plugin','bos-plugin','-Status',status], f.root);
    const updateOutput = run(shell, ['-NoProfile','-File',path.join(f.capability,'scripts/update-agents.ps1'),'-ProjectRoot',f.project,'-Plugin','bos-plugin','-Mode','Write','-NoPull','-Detailed'], f.root);
    assert.equal(fs.existsSync(queryEntry), status === 'enabled', updateOutput);
    assert.equal(fs.existsSync(logEntry), status === 'enabled', updateOutput);
  }
  const handleEntry = path.join(f.context, 'skills/bos-demand-handle/SKILL.md');
  const handleIndex = fs.readFileSync(handleEntry, 'utf8');
  assert.ok(handleIndex.includes('有编号先用 bos-demand-query 读取正文'));
  assert.ok(handleIndex.includes('校验成功后准备并按授权补录 BOS 代码更新日志'));
  const handlePointer = handleIndex.match(/^source:\s*(.+)$/m)[1].trim();
  const handleSkill = fs.realpathSync(path.resolve(f.project, handlePointer));
  const handleText = fs.readFileSync(handleSkill, 'utf8');
  assert.ok(handleText.includes('bos-code-update-log/SKILL.md'));
  const workflowPointer = handleText.match(/\]\(([^)]+bos-demand\.workflow\.md)\)/)[1];
  assert.ok(fs.readFileSync(path.resolve(path.dirname(handleSkill), workflowPointer), 'utf8').includes('## 提交后的 BOS 代码更新日志'));
  assert.ok(fs.existsSync(path.join(f.context, 'skills/bos-demand-entry/SKILL.md')));
  assert.equal(fs.existsSync(path.join(f.context, 'skills/bos-init/SKILL.md')), false);
  // A fresh process resolves the generated pointer and invokes its real script.
  const probe = String.raw`
    const fs=require('fs'),path=require('path');
    const entry=fs.readFileSync(process.argv[1],'utf8');
    const pointer=entry.match(/^source:\s*(.+)$/m)[1].trim();
    const skill=path.resolve(process.argv[2],pointer);
    if(!fs.readFileSync(skill,'utf8').includes('BOS 需求查询'))throw Error('wrong skill');
    const script=path.resolve(path.dirname(fs.realpathSync(skill)),'../../scripts/bos-demand-query.js');
    require('child_process').execFileSync(process.execPath,[script,'defaults'],{stdio:'inherit'});
  `;
  const env = { ...process.env };
  for (const key of Object.keys(env)) if (key.startsWith('BOS_')) delete env[key];
  const out = run(process.execPath, ['-e', probe, queryEntry, f.project], f.root,
    { ...env, BOS_MCP_CONFIG: writeConfig(f.root), BOS_CUSER: 'synthetic-user' });
  assert.equal(JSON.parse(out).cuser, 'synthetic-user');
  const pointer = fs.readFileSync(logEntry, 'utf8').match(/^source:\s*(.+)$/m)[1].trim();
  const logSkill = fs.realpathSync(path.resolve(f.project, pointer));
  const logScript = path.resolve(path.dirname(logSkill), '../../scripts/bos-code-update-log.js');
  const logOutput = run(process.execPath, [logScript, 'defaults'], f.root, { ...env, BOS_MCP_CONFIG: writeConfig(f.root) });
  assert.equal(JSON.parse(logOutput).tokenConfigured, true);
});
function writeConfig(root) {
  const file = path.join(root, 'private.json');
  const json = JSON.stringify({
    'bos-demand-query': { url: 'https://example.invalid/sse', headers: { 'X-Gateway-Upstream-BOS-MCP-TOKEN': randomBytes(24).toString('hex') }, cuser: 'synthetic-user', cgroup: 'synthetic-group' },
    'bos-code-update-log': { url: 'https://example.invalid/code-log', token: randomBytes(24).toString('hex'), linkProject: 'synthetic-project' }
  }, null, 2);
  write(file, '\uFEFF// Private fixture\r\n' + json.replace('\n', '\n  /* Keep the sections independent. */\n').replace(/\n/g, '\r\n') + '\r\n');
  return file;
}
test('BOS handle exposes demand intake before unattended routing', () => {
  const skill = 'plugins/bos-plugin/skills/bos-demand-handle/SKILL.md';
  const handle = read(skill);
  const intakeStart = handle.indexOf('\n## 需求取证');
  const nightStart = handle.indexOf('\n## 夜跑入口');
  assert.ok(intakeStart >= 0 && intakeStart < nightStart);
  const intake = handle.slice(intakeStart, nightStart);
  const queryTarget = intake.match(/\]\(([^)#]+\/bos-demand-query\/SKILL\.md)(?:#[^)]+)?\)/);
  assert.ok(queryTarget, 'demand intake must link to the query capability');
  assert.ok(fs.existsSync(path.resolve(repo, path.dirname(skill), queryTarget[1])));
  assert.match(intake, /bos-demand\.workflow\.md#入口输入与事实\)/);
});

test('BOS workflow delegates lifecycle, domains and authorization without a second state store', () => {
  const workflow = read('workflows/bos-demand.workflow.md');
  for (const marker of ['taskKind=business-demand','standard-change.workflow.md','delivery-lifecycle.md','task-handoff/SKILL.md','iris-coding/SKILL.md','demand-commit/SKILL.md','acceptance-pending','accepted','serial','Coordinator']) assert.ok(workflow.includes(marker), marker);
  for (const marker of ['非 IRIS','预授权','不自动创建','未验证','只读']) assert.ok(workflow.includes(marker), marker);
  const manifest = JSON.parse(read('plugins/bos-plugin/.agents-plugin/plugin.json'));
  assert.deepEqual(manifest.dependencies, []);
  assert.deepEqual(manifest.thinIndex.excludeSkills, ['bos-init']);
  assert.ok(read('workflows/workflow-registry.md').includes('bos-demand'));
});

test('BOS workflow routes verified commits to scoped, separately authorized log submission', () => {
  const workflow = read('workflows/bos-demand.workflow.md');
  const phase = workflow.slice(workflow.indexOf('## 提交后的 BOS 代码更新日志'));
  assert.ok(phase.includes('仅标版进入本节'));
  const scope = read('plugins/bos-plugin/references/code-update-log.md');
  for (const marker of ['当前仅标版（`standard`）', '其它类型（包括 `project`）', '不列补录待办', '主子需求分别按自身类型判定']) assert.ok(scope.includes(marker), marker);
  const acceptance = read('plugins/demand-delivery-plugin/skills/demand-acceptance/SKILL.md');
  assert.ok(acceptance.includes('deliveryActions 省略 `bos-log`'));
  assert.ok(acceptance.includes('非标版需求或非 BOS 项目按自身适用阶段判定'));
  assert.ok(read('plugins/bos-plugin/skills/bos-code-update-log/SKILL.md').includes('#适用范围'));
  assert.ok(read('plugins/demand-delivery-plugin/references/acceptance-session.md').includes('deliveryActions: ["commit", "push"]'));
  for (const marker of ['bos-code-update-log/SKILL.md', 'status=verified', 'repositories[].root',
    'repositories[].execution.commit', 'select[].repo', 'select[].ref', 'select[].hash', '实仓 commit 门禁', 'BOS 补录预授权',
    'submit --confirm', '结果未知', '不回滚', '已确认接口成功', '任一仓提交失败', '仅要求预览时交付计划']) {
    assert.ok(phase.includes(marker), marker);
  }
  assert.ok(read('plugins/bos-plugin/skills/bos-demand-handle/SKILL.md').includes('bos-code-update-log/SKILL.md'));
  assert.ok(read('plugins/bos-plugin/skills/bos-code-update-log/SKILL.md').includes('bos-demand.workflow.md#提交后的-bos-代码更新日志'));
  assert.ok(!workflow.includes('本插件仅提供 BOS 只读工具'));
});

for (const overlay of [false, true]) test('updater retires deployed demand names and enables successors: ' + overlay, t => {
  const f = fixture(t, overlay);
  const oldRoot = path.join(f.capability, 'plugins/coding-iris-plugin');
  for (const name of ['iris-demand-commit', 'iris-demand-entry']) write(path.join(oldRoot, 'skills', name, 'SKILL.md'), `---\nname: ${name}\ndescription: old deployed entry\n---\n`);
  run(shell, ['-NoProfile', '-File', path.join(f.capability, 'scripts/generate-plugin-thin-index.ps1'), '-ProjectRoot', f.project, '-ContextRoot', f.context, '-CapabilityRoot', f.capability, '-PluginPath', oldRoot, '-Mode', 'Write'], f.root);
  fs.rmSync(oldRoot, { recursive: true });
  write(path.join(f.project, 'AGENTS.md'), '# Project\nUse iris-demand-commit; use iris-demand-entry.\n');
  const nested = path.join(f.project, 'isolated', 'developer');
  write(path.join(nested, '.agents/capability.json'), '{"schemaVersion":1,"mode":"workspace-overlay"}');
  fs.symlinkSync(path.join(f.project, 'AGENTS.md'), path.join(nested, 'AGENTS.md'), 'file');
  const args = ['-NoProfile', '-File', path.join(f.capability, 'scripts/update-agents.ps1'), '-ProjectRoot', f.project, '-NoPull', '-Detailed'];
  const preview = run(shell, [...args, '-Mode', 'DryRun'], f.root);
  assert.match(preview, /demand-migration-planned/);
  assert.match(preview, /demand-workspace-skipped/);
  assert.match(preview, /demand-owner-enable-planned/);
  assert.match(fs.readFileSync(path.join(f.project, 'AGENTS.md'), 'utf8'), /iris-demand-commit/);
  const blocked = run(shell, [...args, '-Mode', 'Write', '-ExpectedEnabledPlugin', 'unrelated-plugin'], f.root, process.env, 1);
  assert.match(blocked, /expected enabled plugin set mismatch/);
  assert.ok(fs.existsSync(path.join(f.context, 'skills/iris-demand-commit/SKILL.md')));
  assert.equal(fs.existsSync(path.join(f.context, 'skills/demand-commit/SKILL.md')), false);
  assert.match(run(shell, [...args, '-Mode', 'Check'], f.root, process.env, 1), /demand migration pending/);
  const quote = s => "'" + s.replaceAll("'", "''") + "'";
  const invoke = `& ${quote(path.join(f.capability, 'scripts/update-agents.ps1'))} -ProjectRoot ${quote(f.project)} -NoPull -Detailed -Mode Write -ExpectedEnabledPlugin @('bos-plugin','demand-delivery-plugin')`;
  const output = run(shell, ['-NoProfile', '-Command', invoke], f.root);
  assert.match(output, /demand-migration-applied/);
  for (const name of ['demand-commit', 'bos-demand-entry']) assert.ok(fs.existsSync(path.join(f.context, 'skills', name, 'SKILL.md')));
  for (const name of ['iris-demand-commit', 'iris-demand-entry']) assert.equal(fs.existsSync(path.join(f.context, 'skills', name)), false);
  const profile = profiles.read(f.context);
  assert.equal(profile.canonical, true);
  assert.equal(profile.entries['demand-delivery-plugin'].status, 'enabled');
  assert.equal(fs.existsSync(profiles.locations(f.context).legacy), false);
  assert.doesNotMatch(fs.readFileSync(path.join(f.project, 'AGENTS.md'), 'utf8'), /iris-demand-/);
  assert.doesNotMatch(run(shell, [...args, '-Mode', 'Write'], f.root), /demand-migration-applied/);
  run(shell, [...args, '-Mode', 'Check'], f.root);
  assert.ok(fs.lstatSync(path.join(nested, 'AGENTS.md')).isSymbolicLink());
  fs.unlinkSync(path.join(f.context, 'skills/demand-commit/SKILL.md'));
  assert.match(run(shell, [...args, '-Mode', 'Check'], f.root, process.env, 1), /Demand ownership migration blocked/);
});

for (const overlay of [false, true]) test('availability warning preserves BOS discovery without enabling Delivery: ' + overlay, t => {
  const f = fixture(t, overlay);
  profiles.save(f.context, {'bos-plugin': {status: 'enabled'}, 'demand-delivery-plugin': {status: 'disabled'}});
  const output = run(shell, ['-NoProfile', '-File', path.join(f.capability, 'scripts/update-agents.ps1'), '-ProjectRoot', f.project, '-Plugin', 'bos-plugin', '-Mode', 'Write', '-NoPull', '-Detailed'], f.root);
  assert.match(output, /plugin-availability-warning/);
  assert.ok(fs.existsSync(path.join(f.context, 'skills/bos-demand-query/SKILL.md')));
  assert.equal(fs.existsSync(path.join(f.context, 'skills/demand-commit/SKILL.md')), false);
  assert.equal(profiles.read(f.context).entries['demand-delivery-plugin'].status, 'disabled');
});

for (const overlay of [false, true]) test('generic demand skill is discoverable without IRIS: ' + overlay, t => {
  const f = fixture(t, overlay);
  const entry = path.join(f.context, 'skills/demand-commit/SKILL.md');
  for (const status of ['available', 'disabled', 'enabled']) {
    profiles.save(f.context, {'demand-delivery-plugin': {status}});
    const out = run(shell, ['-NoProfile', '-File', path.join(f.capability, 'scripts/update-agents.ps1'), '-ProjectRoot', f.project, '-Plugin', 'demand-delivery-plugin', '-Mode', 'Write', '-NoPull'], f.root);
    assert.equal(fs.existsSync(entry), status === 'enabled', out);
    if (status === 'enabled') {
      const pointer = fs.readFileSync(entry, 'utf8').match(/^source:\s*(.+)$/m)[1].trim();
      assert.ok(fs.readFileSync(path.resolve(f.project, pointer), 'utf8').includes('name: demand-commit'));
      assert.equal(fs.existsSync(path.join(f.capability, 'plugins/coding-iris-plugin')), false);
    }
  }
});
