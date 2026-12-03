'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const test = require('node:test');

const cli = path.resolve(__dirname, '../scripts/commit-demand.js');
const temporaryRoots = [];

test.after(() => {
  for (const root of temporaryRoots) fs.rmSync(root, { recursive: true, force: true });
});

function run(command, args, cwd, allowFailure = false) {
  const result = spawnSync(command, args, { cwd, encoding: 'utf8', windowsHide: true, maxBuffer: 10 * 1024 * 1024, timeout: 120000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_EDITOR: 'true' } });
  if (result.error) throw new Error(`${result.error.message}\n${result.stderr || result.stdout || ''}`);
  if (!allowFailure && result.status !== 0) throw new Error(`${command} ${args.join(' ')} failed: ${result.stderr || result.stdout}`);
  return result;
}

function git(root, args, allowFailure = false) {
  return run('git', ['-C', root, ...args], root, allowFailure);
}

function createRepo(name = 'repo') {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'iris-demand-commit-test-'));
  temporaryRoots.push(parent);
  const root = path.join(parent, name);
  fs.mkdirSync(root);
  git(root, ['init', '-b', 'main']);
  git(root, ['config', 'user.email', 'codex@example.invalid']);
  git(root, ['config', 'user.name', 'Codex Test']);
  git(root, ['config', 'commit.gpgSign', 'false']);
  // Isolate fixture commits from personal hooks; product hook behavior has its own suite.
  const hooks = path.join(parent, 'empty-hooks'); fs.mkdirSync(hooks);
  git(root, ['config', 'core.hooksPath', hooks]);
  fs.writeFileSync(path.join(root, 'target.txt'), 'initial\n');
  fs.writeFileSync(path.join(root, 'unrelated.txt'), 'initial\n');
  git(root, ['add', '.']);
  git(root, ['commit', '-m', 'initial']);
  return { parent, root };
}

function runCli(args, cwd, allowFailure = false) {
  return run(process.execPath, [cli, ...args], cwd, allowFailure);
}

function recordReview(plan) {
  return JSON.parse(runCli(['review','--plan',plan.planPath,'--snapshot',plan.integrity,'--result','no-visible-impact',
    '--evidence','Reviewed all fixture files against their frozen repository heads; changes affect internal test data.'],plan.projectRoot).stdout);
}

function plan(repo, kind, modification = '调整模板必填校验，使用字段必填标识替代边界气泡并确保保存后重新聚焦输入框') {
  const result = runCli([
    'plan', '--project-root', repo, '--kind', kind, '--demand', '7060418', '--type', 'fix',
    '--subject', '口腔技工单-模板维护', '--title', '口腔技工单-模板内容的必填提示显示不全',
    '--file', 'target.txt', '--modification', modification,
  ], repo);
  const planned = JSON.parse(result.stdout);
  return kind === 'standard' ? recordReview(planned) : planned;
}

function noIdPlan(repo, extra = []) {
  return JSON.parse(runCli([
    'plan', '--project-root', repo, '--kind', 'project', '--no-id', '--type', 'fix',
    '--title', '模板维护-内容校验', '--file', 'target.txt', '--modification',
    '增加模板空内容保存校验并聚焦输入框，确保用户及时补全模板内容', ...extra,
  ], repo).stdout);
}

test('isolated apply refuses the shared checkout before touching its index', () => {
  const f = createRepo();
  fs.writeFileSync(path.join(f.root, 'target.txt'), 'accepted later\n');
  const planned = noIdPlan(f.root);
  const original = git(f.root, ['rev-parse', 'HEAD']).stdout.trim();
  const result = runCli(['apply', '--plan', planned.planPath, '--confirm-commit', '--isolated'], f.root, true);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /只允许在隔离工作树/);
  assert.equal(git(f.root, ['rev-parse', 'HEAD']).stdout.trim(), original);
  assert.equal(git(f.root, ['diff', '--cached', '--name-only']).stdout, '');
});

test('push-plan isolates earlier unpublished commits and sends only the later accepted change', () => {
  const f = createRepo();
  const bare = path.join(f.parent, 'remote.git');
  git(f.root, ['init', '--bare', bare]);
  git(f.root, ['remote', 'add', 'origin', bare]);
  git(f.root, ['push', '-u', 'origin', 'main']);
  const base = git(f.root, ['rev-parse', 'HEAD']).stdout.trim();
  const commitFile = (root, file, message) => {
    fs.writeFileSync(path.join(root, file), `${message}\n`);
    git(root, ['add', file]);
    git(root, ['commit', '-m', message]);
    return git(root, ['rev-parse', 'HEAD']).stdout.trim();
  };
  const pending = commitFile(f.root, 'target.txt', 'fix(11):pending approval');
  const chained = commitFile(f.root, 'unrelated.txt', 'fix(12):independent');
  const quote = 'demand-acceptance --pass 12';
  const pushPlan = (root, commit, ...extra) => runCli([
    'push-plan', '--repo', root, '--kind', 'project', '--demand', '12', '--commit', commit,
    '--remote', 'origin', '--ref', 'refs/heads/main', '--base', base, '--quote', quote,
    '--file', 'unrelated.txt', ...extra,
  ], root, true);
  assert.deepEqual(JSON.parse(pushPlan(f.root, chained).stdout).outgoing, [pending, chained]);
  assert.equal(JSON.parse(pushPlan(f.root, chained).stdout).status, 'requires-isolation');
  const isolated = path.join(f.parent, 'isolated');
  git(f.root, ['worktree', 'add', '--detach', isolated, base]);
  git(isolated, ['cherry-pick', chained]);
  const independent = git(isolated, ['rev-parse', 'HEAD']).stdout.trim();
  const result = JSON.parse(pushPlan(isolated, independent).stdout);
  assert.equal(result.status, 'ready');
  assert.deepEqual(result.outgoing, [independent]);
  assert.ok(result.justification.includes(quote));
  assert.ok(result.justification.includes('refs/heads/main'));
  assert.match(pushPlan(isolated, independent, '--file', 'target.txt').stderr, /推送差异文件与已验收范围不一致/);
  assert.equal(git(f.root, ['ls-remote', 'origin', 'refs/heads/main']).stdout.trim().split(/\s/)[0], base);
  run('git', result.gitArgs, isolated);
  assert.equal(git(f.root, ['ls-remote', 'origin', 'refs/heads/main']).stdout.trim().split(/\s/)[0], independent);
  assert.equal(git(f.root, ['merge-base', '--is-ancestor', pending, independent], true).status, 1);
  assert.equal(git(f.root, ['rev-parse', 'HEAD']).stdout.trim(), chained);
  git(f.root, ['worktree', 'remove', isolated]);
});

test('no-id plans are distinct and commit verified project changes without a demand scope', () => {
  const f = createRepo();
  fs.writeFileSync(path.join(f.root, 'target.txt'), 'early development\n');
  fs.writeFileSync(path.join(f.root, 'new.txt'), 'new project file\n');
  fs.writeFileSync(path.join(f.root, 'unrelated.txt'), 'outside staged\n');
  git(f.root, ['add', 'unrelated.txt']);
  const head = git(f.root, ['rev-parse', 'HEAD']).stdout;
  const status = git(f.root, ['status', '--short']).stdout;
  const cached = git(f.root, ['diff', '--cached', '--binary']).stdout;
  const first = noIdPlan(f.root, ['--file', 'new.txt']);
  const second = noIdPlan(f.root, ['--file', 'new.txt']);
  assert.notEqual(first.planPath, second.planPath);
  assert.deepEqual(JSON.parse(fs.readFileSync(first.planPath, 'utf8')), first);
  assert.equal(first.noId, true);
  assert.equal(first.demand, null);
  assert.equal(first.kind, 'project');
  assert.equal(first.repositories[0].message, 'fix:模板维护-内容校验\n修改说明:增加模板空内容保存校验并聚焦输入框，确保用户及时补全模板内容\n');
  assert.equal(git(f.root, ['rev-parse', 'HEAD']).stdout, head);
  assert.equal(git(f.root, ['status', '--short']).stdout, status);
  assert.equal(git(f.root, ['diff', '--cached', '--binary']).stdout, cached);
  const unauthorized = runCli(['apply', '--plan', first.planPath, '--no-id'], f.root, true);
  assert.equal(unauthorized.status, 1);
  assert.match(unauthorized.stderr, /confirm-commit/);
  runCli(['apply', '--plan', first.planPath, '--confirm-commit', '--verify'], f.root);
  const verified = JSON.parse(runCli(['verify', '--plan', first.planPath], f.root).stdout);
  assert.equal(verified.status, 'verified');
  assert.equal(verified.repositories[0].execution.pull, 'local-only');
  assert.equal(git(f.root, ['show', '-s', '--format=%B']).stdout.trim(), first.repositories[0].message.trim());
  assert.deepEqual(git(f.root, ['show', '--format=', '--name-only']).stdout.trim().split(/\r?\n/), ['new.txt', 'target.txt']);
  assert.equal(git(f.root, ['diff', '--cached', '--binary']).stdout, cached);
});

test('no-id is explicit, mutually exclusive with demand and limited to project', () => {
  const f = createRepo();
  fs.writeFileSync(path.join(f.root, 'target.txt'), 'planned change\n');
  const base = ['plan', '--project-root', f.root, '--kind', 'project', '--type', 'fix',
    '--title', '模板维护', '--file', 'target.txt'];
  for (const [extra, expected, modification = '增加模板空内容保存校验并聚焦输入框，确保用户及时补全模板内容'] of [
    [[], /必须是单个数字需求号/],
    [['--demand', 'TODO'], /必须是单个数字需求号/],
    [['--no-id', '--demand', '123'], /不能同时使用/],
    [['--demand', '123', '--no-id'], /不能同时使用/],
    [['--no-id', '--kind', 'standard'], /仅支持 project/],
    [['--no-id'], /过于简略|过于泛化/, '优化功能'],
  ]) {
    const result = runCli([...base, '--modification', modification, ...extra], f.root, true);
    assert.equal(result.status, 1, extra.join(' '));
    assert.match(result.stderr, expected);
  }
  assert.equal(git(f.root, ['log', '--format=%s']).stdout.trim(), 'initial');
  assert.equal(git(f.root, ['diff', '--cached', '--name-only']).stdout.trim(), '');
});

test('no-id plans retain integrity and file drift checks', () => {
  const f = createRepo();
  fs.writeFileSync(path.join(f.root, 'target.txt'), 'planned change\n');
  const planned = noIdPlan(f.root);
  fs.writeFileSync(planned.planPath, JSON.stringify({ ...planned, noId: false }));
  assert.match(runCli(['apply', '--plan', planned.planPath, '--confirm-commit'], f.root, true).stderr, /计划内容已被修改/);
  fs.writeFileSync(planned.planPath, JSON.stringify(planned));
  fs.writeFileSync(path.join(f.root, 'target.txt'), 'concurrent change\n');
  assert.match(runCli(['apply', '--plan', planned.planPath, '--confirm-commit'], f.root, true).stderr, /计划文件状态已变化/);
  assert.equal(git(f.root, ['log', '--format=%s']).stdout.trim(), 'initial');
  assert.equal(git(f.root, ['diff', '--cached', '--name-only']).stdout.trim(), '');
});

function caseRenameFixture() {
  const fixture = createRepo();
  git(fixture.root, ['config', 'core.ignorecase', 'true']);
  const oldFile = path.join(fixture.root, 'target.txt');
  const intermediate = path.join(fixture.root, 'case-rename.tmp');
  const newFile = path.join(fixture.root, 'target.TXT');
  fs.renameSync(oldFile, intermediate);
  fs.renameSync(intermediate, newFile);
  fs.writeFileSync(newFile, 'renamed and edited\n');
  return fixture;
}

function planCaseRename(fixture, kind, files, allowFailure = false) {
  return runCli([
    'plan', '--project-root', fixture.root, '--kind', kind, '--demand', '7060418', '--type', 'refactor',
    '--subject', '参数配置', '--title', '参数配置类名称一致化',
    '--modification', '通过统一后缀大小写调整类文件及引用，保留业务功能以兼容既有配置',
    '--output', path.join(fixture.parent, 'case-rename-plan.json'),
    ...files.flatMap(file => ['--file', file]),
  ], fixture.root, allowFailure);
}

test('Windows case-only rename verifies an exact standard demand and keeps Git hooks', { skip: process.platform !== 'win32' }, () => {
  const fixture = caseRenameFixture();
  const bare = path.join(fixture.parent, 'case-origin.git');
  run('git', ['init', '--bare', bare], fixture.parent);
  git(fixture.root, ['remote', 'add', 'origin', bare]);
  git(fixture.root, ['push', '-u', 'origin', 'main']);

  for (const file of ['target.txt', 'target.TXT']) {
    const incomplete = planCaseRename(fixture, 'standard', [file], true);
    assert.equal(incomplete.status, 1);
    assert.match(incomplete.stderr, /须同时指定旧路径和新路径/);
  }
  const planned = JSON.parse(planCaseRename(fixture, 'standard', ['target.txt', 'target.TXT']).stdout);
  const repo = planned.repositories[0];
  assert.deepEqual(repo.files, ['target.TXT', 'target.txt']);
  assert.deepEqual(repo.caseOnlyRenames, [{ from: 'target.txt', to: 'target.TXT' }]);
  assert.equal(repo.states.find(state => state.file === 'target.txt').worktreeHash, '(missing)');
  const reviewed = recordReview(planned);
  assert.equal(reviewed.repositories[0].reviewedBlobs[repo.files.indexOf('target.txt')], null);

  const hooks = git(fixture.root, ['config', 'core.hooksPath']).stdout.trim();
  fs.writeFileSync(path.join(hooks, 'pre-commit'), '#!/bin/sh\ntouch .git/case-rename-hook\n', { mode: 0o755 });
  const applied = JSON.parse(runCli(['apply', '--plan', planned.planPath, '--confirm-commit', '--verify'], fixture.root).stdout);
  assert.equal(applied.status, 'verified');
  assert.ok(fs.existsSync(path.join(fixture.root, '.git/case-rename-hook')));
  assert.equal(git(fixture.root, ['show', 'HEAD:target.TXT']).stdout, 'renamed and edited\n');
  assert.equal(git(fixture.root, ['rev-parse', '--verify', 'HEAD:target.txt'], true).status > 0, true);
  assert.equal(git(fixture.root, ['config', 'core.ignorecase']).stdout.trim(), 'true');
  assert.equal(git(fixture.root, ['status', '--porcelain']).stdout, '');
});

test('Windows directory case rename preserves both spellings in the committed tree', { skip: process.platform !== 'win32' }, () => {
  const f = createRepo();
  fs.mkdirSync(path.join(f.root, 'API'));
  git(f.root, ['mv', 'target.txt', 'API/Foo.txt']);
  git(f.root, ['commit', '-m', 'prepare directory']);
  fs.renameSync(path.join(f.root, 'API'), path.join(f.root, 'intermediate'));
  fs.renameSync(path.join(f.root, 'intermediate'), path.join(f.root, 'Api'));
  const files = ['API/Foo.txt', 'Api/Foo.txt'];
  const planned = JSON.parse(planCaseRename(f, 'project', files).stdout);
  assert.deepEqual(planned.repositories[0].files, files);
  runCli(['apply', '--plan', planned.planPath, '--confirm-commit', '--verify'], f.root);
  assert.equal(git(f.root, ['ls-tree', '-r', '--name-only', 'HEAD']).stdout.trim(), 'Api/Foo.txt\nunrelated.txt');
});

test('Windows case-only rename can commit a rename already staged before planning', { skip: process.platform !== 'win32' }, () => {
  const fixture = caseRenameFixture();
  git(fixture.root, ['-c', 'core.ignorecase=false', 'add', '--all', '--', 'target.txt', 'target.TXT']);
  const planned = JSON.parse(planCaseRename(fixture, 'project', ['target.txt', 'target.TXT']).stdout);
  const applied = JSON.parse(runCli(['apply', '--plan', planned.planPath, '--confirm-commit', '--verify'], fixture.root).stdout);
  assert.equal(applied.status, 'verified');
  assert.equal(git(fixture.root, ['show', 'HEAD:target.TXT']).stdout, 'renamed and edited\n');
  assert.notEqual(git(fixture.root, ['rev-parse', '--verify', 'HEAD:target.txt'], true).status, 0);
  assert.equal(git(fixture.root, ['status', '--porcelain']).stdout, '');
});

test('Windows case-only rename preserves unrelated staged content by stopping before staging', { skip: process.platform !== 'win32' }, () => {
  const fixture = caseRenameFixture();
  fs.writeFileSync(path.join(fixture.root, 'unrelated.txt'), 'staged but unrelated\n');
  git(fixture.root, ['add', 'unrelated.txt']);
  const staged = git(fixture.root, ['diff', '--cached', '--binary']).stdout;
  const originalHead = git(fixture.root, ['rev-parse', 'HEAD']).stdout;
  const planned = JSON.parse(planCaseRename(fixture, 'project', ['target.txt', 'target.TXT']).stdout);
  const result = runCli(['apply', '--plan', planned.planPath, '--confirm-commit', '--verify'], fixture.root, true);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /大小写改名暂存区含计划外文件: unrelated\.txt/);
  assert.equal(git(fixture.root, ['rev-parse', 'HEAD']).stdout, originalHead);
  assert.equal(git(fixture.root, ['diff', '--cached', '--binary']).stdout, staged);
});

test('standard and project messages use three and two lines', () => {
  const module = require('../scripts/commit-demand');
  const args = { type: 'fix', demand: '7060418', subject: '口腔技工单-模板维护', title: '模板内容的必填提示显示不全', kind: 'standard' };
  const modification = '优化模板内容必填提示，使用必填标识替代校验气泡并在提示关闭后聚焦输入框';
  assert.equal(module.buildMessage(args, modification).split('\n').filter(Boolean).length, 3);
  assert.match(module.buildMessage(args, modification), /^fix\(7060418\):口腔技工单-模板维护\n修改说明:/);
  assert.match(module.buildMessage(args, modification), /\n需求描述:7060418 模板内容的必填提示显示不全\n$/);
  assert.equal(module.buildMessage({ ...args, kind: 'project' }, modification).split('\n').filter(Boolean).length, 2);
});

test('generic modification descriptions are rejected', () => {
  const module = require('../scripts/commit-demand');
  assert.throws(() => module.validateModification('优化功能'), /过于简略|过于泛化/);
  assert.throws(() => module.validateModification('调整模板页面相关代码并完成修改'), /过于简略|具体方案和行为结果/);
  assert.doesNotThrow(() => module.validateModification('优化模板内容必填提示，使用必填标识替代校验气泡并在提示关闭后聚焦输入框'));
});

test('plan-only generation leaves repository and index unchanged', () => {
  const fixture = createRepo();
  fs.writeFileSync(path.join(fixture.root, 'target.txt'), 'planned only\n');
  fs.writeFileSync(path.join(fixture.root, 'unrelated.txt'), 'staged but unrelated\n');
  git(fixture.root, ['add', 'unrelated.txt']);
  const headBefore = git(fixture.root, ['rev-parse', 'HEAD']).stdout.trim();
  const statusBefore = git(fixture.root, ['status', '--short']).stdout;
  const cachedBefore = git(fixture.root, ['diff', '--cached', '--binary']).stdout;

  const planned = plan(fixture.root, 'project');

  assert.equal(planned.status, 'planned');
  assert.equal(planned.repositories[0].execution.pull, 'pending');
  assert.equal(planned.repositories[0].execution.commit, '');
  assert.equal(git(fixture.root, ['rev-parse', 'HEAD']).stdout.trim(), headBefore);
  assert.equal(git(fixture.root, ['status', '--short']).stdout, statusBefore);
  assert.equal(git(fixture.root, ['diff', '--cached', '--binary']).stdout, cachedBefore);
});

test('project local-only apply preserves unrelated staged changes', () => {
  const fixture = createRepo();
  fs.writeFileSync(path.join(fixture.root, 'target.txt'), 'changed\n');
  fs.writeFileSync(path.join(fixture.root, 'unrelated.txt'), 'staged but unrelated\n');
  git(fixture.root, ['add', 'unrelated.txt']);
  const planned = plan(fixture.root, 'project');

  const unauthorized = runCli(['apply', '--plan', planned.planPath], fixture.root, true);
  assert.equal(unauthorized.status, 1);
  assert.match(unauthorized.stderr, /confirm-commit/);

  runCli(['apply', '--plan', planned.planPath, '--confirm-commit', '--verify'], fixture.root);
  const finalPlan = JSON.parse(fs.readFileSync(planned.planPath, 'utf8'));
  assert.equal(finalPlan.repositories[0].execution.pull, 'local-only');
  assert.equal(finalPlan.status, 'verified');
  runCli(['verify', '--plan', planned.planPath], fixture.root);
  runCli(['verify', '--plan', planned.planPath], fixture.root);
  assert.equal(git(fixture.root, ['diff', '--cached', '--name-only']).stdout.trim(), 'unrelated.txt');
  const message = git(fixture.root, ['show', '-s', '--format=%B']).stdout.trim().split(/\r?\n/);
  assert.equal(message.length, 2);
  assert.match(message[1], /^修改说明:/);
});

test('verify rejects unexpected and missing paths even after a prior verification', () => {
  const f = createRepo();
  fs.writeFileSync(path.join(f.root, 'target.txt'), 'changed\n');
  const planned = plan(f.root, 'project');
  runCli(['apply', '--plan', planned.planPath, '--confirm-commit', '--verify'], f.root);
  const saved = JSON.parse(fs.readFileSync(planned.planPath, 'utf8'));
  const extra = structuredClone(saved);
  extra.repositories[0].files = [];
  delete extra.integrity;
  extra.integrity = require('node:crypto').createHash('sha256').update(JSON.stringify(extra)).digest('hex');
  fs.writeFileSync(planned.planPath, JSON.stringify(extra));
  assert.match(runCli(['verify', '--plan', planned.planPath], f.root, true).stderr, /计划外文件/);
  saved.repositories[0].files.push('missing.txt');
  delete saved.integrity;
  saved.integrity = require('node:crypto').createHash('sha256').update(JSON.stringify(saved)).digest('hex');
  fs.writeFileSync(planned.planPath, JSON.stringify(saved));
  assert.match(runCli(['verify', '--plan', planned.planPath], f.root, true).stderr, /缺少计划文件/);
});

test('verify preserves Unicode paths and both sides of a rename', () => {
  const f = overlayFixture();
  fs.renameSync(path.join(f.root, 'target.txt'), path.join(f.root, '中文 文件.txt'));
  const planned = overlayPlan(f, ['backend/target.txt', 'backend/中文 文件.txt']);
  runCli(['apply', '--plan', planned.planPath, '--confirm-commit', '--verify'], f.workspace);
  runCli(['verify', '--plan', planned.planPath], f.workspace);
});

test('standard repository without upstream is blocked before commit', () => {
  const fixture = createRepo();
  fs.writeFileSync(path.join(fixture.root, 'target.txt'), 'changed\n');
  const planned = plan(fixture.root, 'standard');
  const applied = runCli(['apply', '--plan', planned.planPath, '--confirm-commit'], fixture.root, true);
  assert.equal(applied.status, 1);
  assert.match(applied.stderr, /缺少 upstream/);
  assert.equal(git(fixture.root, ['log', '--format=%s', '-1']).stdout.trim(), 'initial');
});

test('fast-forwarded upstream requires a new plan and creates no demand commit', () => {
  const fixture = createRepo('source');
  const bare = path.join(fixture.parent, 'remote.git');
  run('git', ['init', '--bare', bare], fixture.parent);
  git(fixture.root, ['remote', 'add', 'origin', bare]);
  git(fixture.root, ['push', '-u', 'origin', 'main']);
  fs.writeFileSync(path.join(fixture.root, 'target.txt'), 'local demand\n');
  const planned = plan(fixture.root, 'standard');

  const actor = path.join(fixture.parent, 'actor');
  run('git', ['clone', '-b', 'main', bare, actor], fixture.parent);
  git(actor, ['config', 'user.email', 'actor@example.invalid']);
  git(actor, ['config', 'user.name', 'Actor']);
  git(actor, ['config', 'core.hooksPath', path.join(fixture.parent, 'empty-hooks')]);
  fs.writeFileSync(path.join(actor, 'remote.txt'), 'remote\n');
  git(actor, ['add', 'remote.txt']);
  git(actor, ['commit', '-m', 'remote advance']);
  git(actor, ['push']);

  const applied = runCli(['apply', '--plan', planned.planPath, '--confirm-commit'], fixture.root, true);
  assert.equal(applied.status, 3);
  const refreshed = JSON.parse(fs.readFileSync(planned.planPath, 'utf8'));
  assert.equal(refreshed.status, 'refresh-required');
  assert.equal(refreshed.repositories[0].execution.pull, 'fast-forwarded');
  assert.equal(git(fixture.root, ['log', '--format=%s', '-1']).stdout.trim(), 'remote advance');
  assert.equal(fs.readFileSync(path.join(fixture.root, 'target.txt'), 'utf8'), 'local demand\n');
});

test('standard apply pulls, commits three-line message, verifies, and does not push', () => {
  const fixture = createRepo('source');
  const bare = path.join(fixture.parent, 'remote.git');
  run('git', ['init', '--bare', bare], fixture.parent);
  git(fixture.root, ['remote', 'add', 'origin', bare]);
  git(fixture.root, ['push', '-u', 'origin', 'main']);
  const remoteBefore = git(bare, ['rev-parse', 'refs/heads/main']).stdout.trim();
  fs.writeFileSync(path.join(fixture.root, 'target.txt'), 'standard demand\n');
  const planned = plan(fixture.root, 'standard');

  runCli(['apply', '--plan', planned.planPath, '--confirm-commit', '--verify'], fixture.root);
  const finalPlan = JSON.parse(fs.readFileSync(planned.planPath, 'utf8'));
  assert.equal(finalPlan.status, 'verified');
  const message = git(fixture.root, ['show', '-s', '--format=%B']).stdout.trim().split(/\r?\n/);
  assert.equal(message.length, 3);
  assert.equal(git(bare, ['rev-parse', 'refs/heads/main']).stdout.trim(), remoteBefore);
  assert.notEqual(git(fixture.root, ['rev-parse', 'HEAD']).stdout.trim(), remoteBefore);
});


function pcFixturePlan(root, paths, descriptions) {
  return JSON.parse(runCli(['plan','--project-root',root,'--kind','project','--demand','7683983',
    '--type','feat','--title','PC 在治列表','--subject','治疗工作站-在治列表',
    ...paths.flatMap(file=>['--file',file]), ...descriptions.flatMap(text=>['--modification',text])],root).stdout);
}
const listChange = '复用既有治疗索引返回本科室在治记录并沿用原有状态校验';
const menuGuard = [
  'Class DHCDoc.Cure.PendingEnd Extends %RegisteredObject','{','ClassMethod List(group,menu)','{',
  '    s root=##class(epr.GroupSettings).GetMainMenu(group)',
  '    s allowed=(menu.LinkUrl="doccure.pendingend.show.hui.csp")',
  '    q:\'allowed "拒绝查询"', '    q "ok"','}','}',''
].join('\n');
test('7683983: actual predicate caller is blocked, unrelated record validation and existing code pass', () => {
  const {inspect}=require('../scripts/his-menu-auth');
  const page='const allowed = framework.getMainMenu(group).some(m => m.url === "doc.csp");\nif (!allowed) return;';
  assert.throws(()=>inspect('',page,'cure-ws/scripts/list.js'),/HIS-MENU-AUTH/);
  assert.doesNotThrow(()=>inspect('',page.replace('if (!allowed)','if (!inScope)'),'cure-ws/scripts/list.js'));
  const helper=menuGuard.replace('ClassMethod List(group,menu)','ClassMethod Allowed(group,menu)')
    .replace('q:\'allowed "拒绝查询"', 'q allowed');
  const before=helper.replace('    q "ok"','');
  const after=before.trimEnd().slice(0,-1)+'ClassMethod List()\n{\n    q:\'..Allowed() "无权查询"\n}\n}';
  assert.throws(()=>inspect(before,after,'PendingEnd.cls'),/HIS-MENU-AUTH/);
  assert.doesNotThrow(()=>inspect(after,after+'\n','PendingEnd.cls'));
  assert.doesNotThrow(()=>inspect('',menuGuard.replace("q:'allowed","q:'inDepartment"),'PendingEnd.cls'));
});
function submitFixture(plan) {
  return runCli(['apply','--plan',plan.planPath,'--confirm-commit','--verify'],plan.projectRoot,true);
}
test('7683983: actual --only content blocks single and later planned repository before any commit', () => {
  for (const multi of [false,true]) {
    const f=createRepo('a');
    const bad=multi?path.join(f.root,'b'):f.root;
    if(multi){
      fs.mkdirSync(bad);git(bad,['init','-b','main']);
      for (const key of ['user.name','user.email','core.hooksPath']) git(bad,['config',key,git(f.root,['config',key]).stdout.trim()]);
      git(bad,['-c','commit.gpgSign=false','commit','--allow-empty','-m','initial']);
      fs.appendFileSync(path.join(f.root,'target.txt'),'index optimization\n');
    }
    fs.writeFileSync(path.join(bad,'PendingEnd.cls'),menuGuard);
    git(bad,['add','--','PendingEnd.cls']);
    const plan=pcFixturePlan(f.root,multi?['target.txt','b/PendingEnd.cls']:['PendingEnd.cls'],
      multi?[f.root+'::'+listChange,bad+'::'+listChange]:[listChange]);
    const heads=plan.repositories.map(repo=>git(repo.root,['rev-parse','HEAD']).stdout);
    assert.equal(plan.repositories.at(-1).root,bad);
    const result=submitFixture(plan);
    assert.equal(result.status,1,result.stderr);
    assert.match(result.stderr,/HIS-MENU-AUTH PendingEnd\.cls:7/);
    assert.deepEqual(plan.repositories.map(repo=>git(repo.root,['rev-parse','HEAD']).stdout),heads);
  }
});

test('7683983: managed next returns only approved work; compatible optimization commits', () => {
  const f=createRepo(), orch=path.resolve(__dirname,'../../../scripts/agent-orchestrator.js');
  const source=path.join(f.root,'list.cjs');
  const initial='module.exports=(records,loc)=>records.filter(r=>r.status==="ES" && r.loc===loc);\n';
  fs.writeFileSync(source,initial);git(f.root,['add','list.cjs']);git(f.root,['commit','-m','original eligibility']);
  const baseline={delivery:'本科在治列表，单条结束',preserve:'由平台登记菜单，沿用科室和状态校验；可建议批量结束',changes:[],
    acceptance:'同用户移动合法菜单入口，两条在治记录结果一致'};
  const tasks=['独立菜单','复用已有索引和结束表单','菜单和角色授权'].map((title,i)=>({
    id:'t'+i,title,writeScopes:['list.cjs'],completionCriteria:i===2?['无菜单授权的用户直接访问页面或接口也受限']:[]
  }));
  const planFile=path.join(f.parent,'plan.json'), directory=path.join(f.parent,'run');
  fs.writeFileSync(planFile,JSON.stringify({taskKind:'business-demand',topic:'7683983',demandBaseline:baseline,workItems:tasks}));
  run(process.execPath,[orch,'init','--run-directory',directory,'--plan',planFile,'--json'],f.root);
  const next=run(process.execPath,[orch,'next','--run-directory',directory,'--json'],f.root);
  assert.deepEqual(JSON.parse(next.stdout).map(a=>a.workItemId),['t0','t1']);
  assert.match(next.stderr,/demand-clarify.*t2.*菜单归平台管理/);
  const previous=require(source);
  fs.writeFileSync(source,'module.exports=(records,loc,menu,index)=>index.get(loc).filter(r=>r.status==="ES");\n');
  delete require.cache[require.resolve(source)];
  const current=require(source), records=[{loc:1,status:'ES'},{loc:2,status:'ES'},{loc:1,status:'Y'}];
  for(const menu of ['主菜单','二级菜单']){
    assert.deepEqual(current(records,1,menu,new Map([[1,[records[0],records[2]]]])),previous(records,1));
  }
  const plan=pcFixturePlan(f.root,['list.cjs'],[listChange]);
  const result=submitFixture(plan);assert.equal(result.status,0,result.stderr);
  assert.notEqual(git(f.root,['rev-parse','HEAD']).stdout.trim(),plan.repositories[0].head);
});

function withUpstream(fixture = createRepo('source')) {
  const bare = path.join(fixture.parent, 'refresh-remote.git');
  run('git', ['init', '--bare', bare], fixture.parent);
  git(fixture.root, ['remote', 'add', 'origin', bare]);
  git(fixture.root, ['push', '-u', 'origin', 'main']);
  const actor = path.join(fixture.parent, 'refresh-actor');
  run('git', ['clone', '-b', 'main', bare, actor], fixture.parent);
  for (const [key, value] of [['user.name', 'Refresh Fixture'], ['user.email', 'refresh@example.invalid'],
    ['commit.gpgSign', 'false'], ['core.hooksPath', path.join(fixture.parent, 'empty-hooks')]]) git(actor, ['config', key, value]);
  return { ...fixture, bare, actor };
}

function actorCommit(fixture, message) {
  git(fixture.actor, ['add', '--all']);
  git(fixture.actor, ['commit', '-m', message]);
  git(fixture.actor, ['push']);
}

function replan(previous, attempt) {
  return JSON.parse(runCli(['plan', '--project-root', previous.projectRoot, '--kind', previous.kind,
    ...(previous.noId ? ['--no-id'] : ['--demand', previous.demand]),
    '--type', previous.type, '--subject', previous.subject, '--title', previous.title,
    ...previous.repositories.flatMap(repo => ['--modification', `${repo.root}::${repo.modification}`,
      ...repo.files.flatMap(file => ['--file', path.join(repo.root, file)])]),
    '--output', path.join(path.dirname(previous.planPath), `${path.basename(previous.planPath, '.json')}-refresh-${attempt}.json`)],
  previous.projectRoot).stdout);
}

test('refresh check preserves NUL paths and blocks upstream changes reverted before pull', () => {
  const f = withUpstream();
  fs.writeFileSync(path.join(f.root, 'target.txt'), 'planned local bytes\n');
  const planned = noIdPlan(f.root);
  const baseline = fs.readFileSync(path.join(f.actor, 'target.txt'));
  fs.writeFileSync(path.join(f.actor, 'target.txt'), 'upstream touched target\n');
  fs.writeFileSync(path.join(f.actor, '旧 路径.txt'), 'incoming rename source\n');
  actorCommit(f, 'touch the plan and add a file');
  fs.writeFileSync(path.join(f.actor, 'target.txt'), baseline);
  git(f.actor, ['mv', '旧 路径.txt', '新 路径.txt']);
  actorCommit(f, 'restore the same base and rename the file');
  const applied = runCli(['apply', '--plan', planned.planPath, '--confirm-commit', '--verify'], f.root, true);
  assert.equal(applied.status, 3, applied.stderr);
  const original = fs.readFileSync(planned.planPath);
  const report = runCli(['refresh-check', '--plan', planned.planPath], f.root, true);
  assert.equal(report.status, 1, report.stderr);
  const result = JSON.parse(report.stdout);
  assert.deepEqual(result.repositories[0].planOverlap, ['target.txt']);
  assert.deepEqual(result.repositories[0].localOverlap, ['target.txt']);
  assert.deepEqual(result.repositories[0].commits.map(entry => entry.paths.sort()), [
    ['target.txt', '旧 路径.txt'], ['target.txt', '新 路径.txt', '旧 路径.txt'],
  ]);
  assert.ok(result.repositories[0].issues.includes('upstream-touched-planned-files'));
  assert.deepEqual(fs.readFileSync(planned.planPath), original);
  git(f.root, ['commit', '--allow-empty', '-m', 'later unrelated local HEAD']);
  const drift = runCli(['refresh-check', '--plan', planned.planPath], f.root, true);
  assert.equal(drift.status, 1, drift.stderr);
  assert.ok(JSON.parse(drift.stdout).repositories[0].issues.includes('head-differs-from-pull-result'));
});

test('no-id upstream refresh retains unnumbered identity and resumes without pushing', () => {
  const f = withUpstream();
  fs.writeFileSync(path.join(f.root, 'target.txt'), 'early development\n');
  const planned = noIdPlan(f.root);
  fs.writeFileSync(path.join(f.actor, 'incoming.txt'), 'unrelated upstream change\n');
  actorCommit(f, 'incoming update');
  const applied = runCli(['apply', '--plan', planned.planPath, '--confirm-commit', '--verify'], f.root, true);
  assert.equal(applied.status, 3, applied.stderr);
  assert.equal(JSON.parse(applied.stdout).status, 'refresh-required');
  assert.equal(git(f.root, ['log', '-1', '--format=%s']).stdout.trim(), 'incoming update');
  const next = replan(planned, 1);
  assert.equal(next.noId, true);
  assert.equal(next.demand, null);
  assert.equal(next.repositories[0].message, planned.repositories[0].message);
  const remoteHead = git(f.bare, ['rev-parse', 'refs/heads/main']).stdout;
  runCli(['apply', '--plan', next.planPath, '--confirm-commit', '--verify'], f.root);
  const verified = JSON.parse(fs.readFileSync(next.planPath, 'utf8'));
  assert.equal(verified.status, 'verified');
  assert.equal(verified.repositories[0].execution.pull, 'up-to-date');
  assert.equal(git(f.root, ['rev-parse', 'HEAD^']).stdout, remoteHead);
  assert.equal(git(f.bare, ['rev-parse', 'refs/heads/main']).stdout, remoteHead);
});

function incomingPaths(root, before, after) {
  const commits = git(root, ['rev-list', `${before}..${after}`]).stdout.trim().split(/\r?\n/).filter(Boolean);
  return [...new Set(commits.flatMap(commit => git(root,
    ['diff-tree', '--root', '-r', '-m', '--no-commit-id', '--name-only', '--no-renames', '-z', commit])
    .stdout.split('\0').filter(Boolean)))];
}

test('two disjoint upstream advances preserve three-file plans and resume with the same commit authorization', () => {
  const f = withUpstream();
  fs.writeFileSync(path.join(f.root, 'target.txt'), 'demand update\n');
  fs.writeFileSync(path.join(f.root, '新增 文件.txt'), 'new demand content\n');
  fs.writeFileSync(path.join(f.root, 'third.txt'), 'third demand content\n');
  fs.writeFileSync(path.join(f.root, 'unrelated.txt'), 'outside staged\n');
  git(f.root, ['add', 'unrelated.txt']);
  fs.appendFileSync(path.join(f.root, 'unrelated.txt'), 'outside unstaged\n');
  fs.writeFileSync(path.join(f.root, 'outside-untracked.txt'), 'outside untracked\n');
  const cachedOutside = git(f.root, ['diff', '--cached', '--binary', '--', 'unrelated.txt']).stdout;
  const worktreeOutside = fs.readFileSync(path.join(f.root, 'unrelated.txt'), 'utf8');
  let planned = JSON.parse(runCli(['plan', '--project-root', f.root, '--kind', 'standard', '--demand', '123',
    '--type', 'fix', '--subject', '合成功能', '--title', '合成需求', '--modification',
    '通过校验输入内容并保留原始值，确保保存时显示正确结果',
    ...['target.txt', '新增 文件.txt', 'third.txt'].flatMap(file => ['--file', file])], f.root).stdout);
  planned = recordReview(planned);
  for (let attempt = 1; attempt <= 2; attempt++) {
    fs.writeFileSync(path.join(f.actor, `remote-${attempt}.txt`), `independent update ${attempt}\n`);
    actorCommit(f, `upstream ${attempt}`);
    const applied = runCli(['apply', '--plan', planned.planPath, '--confirm-commit', '--verify'], f.root, true);
    assert.equal(applied.status, 3, applied.stderr);
    assert.equal(JSON.parse(applied.stdout).status, 'refresh-required');
    const after = git(f.root, ['rev-parse', 'HEAD']).stdout.trim();
    assert.equal(incomingPaths(f.root, planned.repositories[0].head, after)
      .some(file => planned.repositories[0].files.includes(file)), false);
    const next = replan(planned, attempt);
    for (const key of ['kind', 'demand', 'type', 'subject', 'title']) assert.equal(next[key], planned[key]);
    for (const key of ['root', 'branch', 'upstream', 'files', 'states', 'fingerprint', 'message']) {
      assert.deepEqual(next.repositories[0][key], planned.repositories[0][key], key);
    }
    assert.equal(next.repositories[0].head, after);
    assert.equal(git(f.root, ['log', '-1', '--format=%s']).stdout.trim(), `upstream ${attempt}`);
    planned = recordReview(next);
  }
  const remoteHead = git(f.bare, ['rev-parse', 'refs/heads/main']).stdout.trim();
  runCli(['apply', '--plan', planned.planPath, '--confirm-commit', '--verify'], f.root);
  const verified = JSON.parse(fs.readFileSync(planned.planPath, 'utf8'));
  assert.equal(verified.status, 'verified');
  assert.equal(git(f.root, ['rev-parse', 'HEAD^']).stdout.trim(), remoteHead);
  assert.equal(git(f.bare, ['rev-parse', 'refs/heads/main']).stdout.trim(), remoteHead);
  assert.equal(git(f.root, ['diff', '--cached', '--binary', '--', 'unrelated.txt']).stdout, cachedOutside);
  assert.equal(fs.readFileSync(path.join(f.root, 'unrelated.txt'), 'utf8'), worktreeOutside);
  assert.equal(fs.readFileSync(path.join(f.root, 'outside-untracked.txt'), 'utf8'), 'outside untracked\n');
});

for (const change of ['edit-reverted', 'rename-reverted']) {
  test('incoming commit paths reveal planned-file intersections hidden by net diff: ' + change, () => {
    const f = withUpstream();
    fs.writeFileSync(path.join(f.root, 'target.txt'), 'local demand\n');
    const planned = plan(f.root, 'standard');
    if (change === 'edit-reverted') fs.writeFileSync(path.join(f.actor, 'target.txt'), 'upstream edit\n');
    else fs.renameSync(path.join(f.actor, 'target.txt'), path.join(f.actor, '移动 文件.txt'));
    actorCommit(f, 'touch planned path');
    if (change === 'edit-reverted') fs.writeFileSync(path.join(f.actor, 'target.txt'), 'initial\n');
    else fs.renameSync(path.join(f.actor, '移动 文件.txt'), path.join(f.actor, 'target.txt'));
    actorCommit(f, 'restore upstream tree');
    assert.equal(runCli(['apply', '--plan', planned.planPath, '--confirm-commit'], f.root, true).status, 3);
    const after = git(f.root, ['rev-parse', 'HEAD']).stdout.trim();
    assert.equal(git(f.root, ['diff', '--name-only', planned.repositories[0].head, after]).stdout, '');
    const paths = incomingPaths(f.root, planned.repositories[0].head, after);
    assert.ok(paths.includes('target.txt'));
    if (change === 'rename-reverted') assert.ok(paths.includes('移动 文件.txt'));
    const candidate = replan(planned, 1);
    assert.equal(candidate.repositories[0].fingerprint, planned.repositories[0].fingerprint);
    assert.equal(git(f.root, ['log', '-1', '--format=%s']).stdout.trim(), 'restore upstream tree');
  });
}

test('plan does not contact an unavailable configured upstream', () => {
  const f = withUpstream();
  fs.writeFileSync(path.join(f.root, 'target.txt'), 'demand\n');
  git(f.root, ['remote', 'set-url', 'origin', path.join(f.parent, 'missing-remote.git')]);
  const head = git(f.root, ['rev-parse', 'HEAD']).stdout;
  const status = git(f.root, ['status', '--porcelain']).stdout;
  assert.equal(plan(f.root, 'standard').status, 'planned');
  assert.equal(git(f.root, ['rev-parse', 'HEAD']).stdout, head);
  assert.equal(git(f.root, ['status', '--porcelain']).stdout, status);
});

test('diverged upstream is not retried or integrated and preserves demand changes', () => {
  const f = withUpstream();
  fs.writeFileSync(path.join(f.root, 'local.txt'), 'local commit\n');
  git(f.root, ['add', 'local.txt']); git(f.root, ['commit', '-m', 'local advance']);
  fs.writeFileSync(path.join(f.actor, 'remote.txt'), 'remote commit\n'); actorCommit(f, 'remote advance');
  fs.writeFileSync(path.join(f.root, 'target.txt'), 'demand\n');
  const planned = plan(f.root, 'standard'), head = git(f.root, ['rev-parse', 'HEAD']).stdout;
  const applied = runCli(['apply', '--plan', planned.planPath, '--confirm-commit', '--verify'], f.root, true);
  assert.equal(applied.status, 1); assert.match(applied.stderr, /pull --ff-only/);
  assert.equal(git(f.root, ['rev-parse', 'HEAD']).stdout, head);
  assert.equal(fs.readFileSync(path.join(f.root, 'target.txt'), 'utf8'), 'demand\n');
});

for (const drift of ['content', 'index', 'message', 'head', 'branch', 'upstream']) {
  test('apply rejects an unreviewed planned-state change: ' + drift, () => {
    const f = withUpstream();
    fs.writeFileSync(path.join(f.root, 'target.txt'), 'demand\n');
    const planned = plan(f.root, 'standard');
    if (drift === 'content') fs.appendFileSync(path.join(f.root, 'target.txt'), 'other work\n');
    if (drift === 'index') git(f.root, ['add', 'target.txt']);
    if (drift === 'message') {
      planned.repositories[0].message = 'changed without authorization';
      fs.writeFileSync(planned.planPath, JSON.stringify(planned));
    }
    if (drift === 'head') {
      fs.writeFileSync(path.join(f.root, 'parallel.txt'), 'parallel commit\n');
      git(f.root, ['add', 'parallel.txt']); git(f.root, ['commit', '-m', 'parallel advance']);
    }
    if (drift === 'branch') git(f.root, ['checkout', '-b', 'other']);
    if (drift === 'upstream') {
      git(f.root, ['update-ref', 'refs/remotes/origin/other', 'HEAD']);
      git(f.root, ['branch', '--set-upstream-to=origin/other']);
    }
    const head = git(f.root, ['rev-parse', 'HEAD']).stdout;
    const status = git(f.root, ['status', '--porcelain']).stdout;
    const applied = runCli(['apply', '--plan', planned.planPath, '--confirm-commit'], f.root, true);
    assert.equal(applied.status, 1); assert.match(applied.stderr, /重新 plan/);
    assert.equal(git(f.root, ['rev-parse', 'HEAD']).stdout, head);
    assert.equal(git(f.root, ['status', '--porcelain']).stdout, status);
  });
}

function installSyntheticHook(f, reject) {
  const hooks = path.join(f.parent, 'synthetic-hooks'); fs.mkdirSync(hooks);
  const log = path.join(f.parent, 'hook.log');
  const quotedLog = "'" + log.replace(/\\/g, '/').replace(/'/g, "'\\''") + "'";
  fs.writeFileSync(path.join(hooks, 'pre-commit'), '#!/bin/sh\n' +
    'enabled=$(git config --bool --get hooks.requireUpToDate)\n' +
    'printf "%s\\n" "$enabled" >> ' + quotedLog + '\n' +
    'if [ "$enabled" = true ]; then git rev-parse --verify "@{upstream}" >/dev/null || exit 1; git fetch --quiet --no-tags origin || exit 1; fi\n' +
    (reject ? 'echo "synthetic remaining check rejected" >&2\nexit 1\n' : 'exit 0\n'), {mode:0o755});
  git(f.root, ['config', 'core.hooksPath', hooks]);
  git(f.root, ['config', 'hooks.requireUpToDate', 'true']);
  return log;
}

for (const reject of [false, true]) {
  test('compatible hook only skips freshness and keeps other checks: ' + (reject ? 'reject' : 'allow'), () => {
    const f = withUpstream(), log = installSyntheticHook(f, reject);
    fs.writeFileSync(path.join(f.root, 'target.txt'), 'demand\n');
    const planned = plan(f.root, 'standard'), head = git(f.root, ['rev-parse', 'HEAD']).stdout;
    const applied = runCli(['apply', '--plan', planned.planPath, '--confirm-commit', '--verify'], f.root, true);
    assert.equal(applied.status, reject ? 1 : 0, applied.stderr);
    assert.equal(fs.readFileSync(log, 'utf8'), 'false\n');
    assert.equal(git(f.root, ['config', '--bool', 'hooks.requireUpToDate']).stdout.trim(), 'true');
    if (reject) assert.equal(git(f.root, ['rev-parse', 'HEAD']).stdout, head);
    else assert.equal(JSON.parse(applied.stdout).status, 'verified');
  });
}

test('project local-only respects a user hook that requires an upstream', () => {
  const f = createRepo(), log = installSyntheticHook(f, false);
  fs.writeFileSync(path.join(f.root, 'target.txt'), 'local-only demand\n');
  const planned = plan(f.root, 'project'), head = git(f.root, ['rev-parse', 'HEAD']).stdout;
  const applied = runCli(['apply', '--plan', planned.planPath, '--confirm-commit', '--verify'], f.root, true);
  assert.equal(applied.status, 1);
  assert.equal(fs.readFileSync(log, 'utf8'), 'true\n');
  assert.equal(git(f.root, ['rev-parse', 'HEAD']).stdout, head);
  assert.equal(git(f.root, ['config', '--bool', 'hooks.requireUpToDate']).stdout.trim(), 'true');
});

function overlayFixture() {
  const fixture = createRepo('business');
  const workspace = path.join(fixture.parent, 'manager', 'module');
  fs.mkdirSync(path.join(workspace, '.agents'), { recursive: true });
  git(path.dirname(workspace), ['init', '-b', 'main']);
  fs.symlinkSync(fixture.root, path.join(workspace, 'backend'), process.platform === 'win32' ? 'junction' : 'dir');
  fs.writeFileSync(path.join(workspace, '.agents', 'capability.json'), JSON.stringify({
    schemaVersion: 1, mode: 'workspace-overlay', workspace: 'module', contextRoot: '.agents',
    capabilityRoot: '.agents', sharedDirectories: [], localDirectories: [],
    sourceRoots: [{ name: 'backend', path: 'backend', target: fixture.root, gitRoot: fixture.root }]
  }));
  return { ...fixture, workspace };
}

function overlayPlan(f, files, failure = false) {
  const result = runCli(['plan', '--project-root', f.workspace, '--kind', 'project',
    '--demand', '12345', '--type', 'fix', '--title', '合成需求', '--subject', '字典有效期',
    '--modification', '使用字典有效期过滤申请选项，确保失效品牌不再显示并保留维护页原有行为',
    ...files.flatMap(file => ['--file', file])], f.workspace, failure);
  return failure ? result : JSON.parse(result.stdout);
}

test('overlay aliases resolve to one real repository for modified, new and deleted files', () => {
  const f = overlayFixture();
  fs.writeFileSync(path.join(f.root, 'target.txt'), 'modified\n');
  fs.writeFileSync(path.join(f.root, 'new.txt'), 'new\n');
  fs.unlinkSync(path.join(f.root, 'unrelated.txt'));
  const names = ['target.txt', 'new.txt', 'unrelated.txt'];
  const alias = overlayPlan(f, names.map(n => path.join('backend', n)));
  const physical = overlayPlan(f, names.map(n => path.join(f.root, n)));
  assert.deepEqual(alias.repositories, physical.repositories);
  const duplicate = overlayPlan(f, ['backend/target.txt', path.join(f.root, 'target.txt')]);
  assert.deepEqual(duplicate.repositories[0].files, ['target.txt']);
  overlayPlan(f, names.map(n => path.join('backend', n)));
  runCli(['apply', '--plan', alias.planPath, '--confirm-commit', '--verify'], f.workspace);
  assert.equal(git(f.root, ['status', '--short']).stdout.trim(), '');
});

test('overlay rejects wrong Junction targets, physical directories and undeclared source files', () => {
  const f = overlayFixture();
  fs.writeFileSync(path.join(f.root, 'target.txt'), 'modified\n');
  const other = path.join(f.parent, 'outside');
  fs.mkdirSync(other);
  const alias = path.join(f.workspace, 'backend');
  fs.unlinkSync(alias);
  fs.symlinkSync(other, alias, process.platform === 'win32' ? 'junction' : 'dir');
  assert.notEqual(overlayPlan(f, [path.join(f.root, 'target.txt')], true).status, 0);
  fs.unlinkSync(alias); fs.mkdirSync(alias);
  assert.notEqual(overlayPlan(f, ['backend/new.txt'], true).status, 0);
  const manifestPath = path.join(f.workspace, '.agents/capability.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath));
  const source = path.join(f.root, 'module'); fs.mkdirSync(source);
  fs.rmdirSync(alias);
  fs.symlinkSync(source, alias, process.platform === 'win32' ? 'junction' : 'dir');
  manifest.sourceRoots[0].target = source;
  fs.writeFileSync(manifestPath, JSON.stringify(manifest));
  assert.notEqual(overlayPlan(f, [path.join(f.root, 'target.txt')], true).status, 0);
});

test('overlay rejects nested escaping links and rechecks links before apply', () => {
  const f = overlayFixture();
  fs.writeFileSync(path.join(f.root, 'target.txt'), 'modified\n');
  const other = path.join(f.parent, 'outside'); fs.mkdirSync(other);
  fs.symlinkSync(other, path.join(f.root, 'escape'), process.platform === 'win32' ? 'junction' : 'dir');
  assert.notEqual(overlayPlan(f, ['backend/escape/new.txt'], true).status, 0);
  fs.unlinkSync(path.join(f.root, 'escape'));
  const planned = overlayPlan(f, ['backend/target.txt']);
  const head = git(f.root, ['rev-parse', 'HEAD']).stdout;
  fs.unlinkSync(path.join(f.workspace, 'backend'));
  fs.symlinkSync(other, path.join(f.workspace, 'backend'), process.platform === 'win32' ? 'junction' : 'dir');
  assert.notEqual(runCli(['apply', '--plan', planned.planPath, '--confirm-commit'], f.workspace, true).status, 0);
  assert.equal(git(f.root, ['rev-parse', 'HEAD']).stdout, head);
});

test('failed pull preserves planned changes and creates no commit', () => {
  const f = createRepo();
  fs.writeFileSync(path.join(f.root, 'target.txt'), 'local change\n');
  git(f.root, ['config', 'remote.origin.url', path.join(f.parent, 'missing.git')]);
  git(f.root, ['config', 'remote.origin.fetch', '+refs/heads/*:refs/remotes/origin/*']);
  git(f.root, ['update-ref', 'refs/remotes/origin/main', 'HEAD']);
  git(f.root, ['config', 'branch.main.remote', 'origin']);
  git(f.root, ['config', 'branch.main.merge', 'refs/heads/main']);
  const before = git(f.root, ['rev-parse', 'HEAD']).stdout;
  const planned = plan(f.root, 'standard');
  const applied = runCli(['apply','--plan',planned.planPath,'--confirm-commit','--verify'], f.root, true);
  assert.equal(applied.status, 1);
  assert.match(applied.stderr, /pull --ff-only/);
  assert.equal(git(f.root, ['rev-parse', 'HEAD']).stdout, before);
  assert.equal(git(f.root, ['diff','--cached','--name-only']).stdout.trim(), '');
});

for (const overlay of [false, true]) test('linked workspace ancestors retain physical repository ownership: ' + (overlay ? 'overlay' : 'standard'), () => {
  const f = overlay ? overlayFixture() : createRepo();
  const alias = path.join(f.parent, 'source-alias');
  fs.symlinkSync(f.root, alias, process.platform === 'win32' ? 'junction' : 'dir');
  fs.writeFileSync(path.join(f.root, 'target.txt'), 'linked workspace change\n');
  let planned;
  if (overlay) {
    const manifestPath = path.join(f.workspace, '.agents/capability.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath));
    manifest.sourceRoots[0].target = alias;
    manifest.sourceRoots[0].gitRoot = alias;
    fs.writeFileSync(manifestPath, JSON.stringify(manifest));
    planned = overlayPlan(f, ['backend/target.txt']);
  } else planned = plan(alias, 'project');
  assert.equal(fs.realpathSync.native(planned.repositories[0].root), fs.realpathSync.native(f.root));
  runCli(['apply','--plan',planned.planPath,'--confirm-commit','--verify'], f.workspace || alias);
  assert.equal(git(f.root, ['status','--short']).stdout.trim(), '');
  fs.unlinkSync(alias);
});

test('persisted v1 plan resumes in canonical CLI without IRIS project configuration', () => {
  const f = createRepo();
  fs.writeFileSync(path.join(f.root, 'target.txt'), 'generic change\n');
  assert.equal(fs.existsSync(path.join(f.root, '.agents/config/iris_project_profile.md')), false);
  const output = path.join(f.parent, 'legacy-plan.json');
  const result = run(process.execPath, [cli, 'plan', '--project-root', f.root, '--kind', 'project', '--demand', '123', '--title', '通用需求', '--type', 'fix', '--file', 'target.txt', '--modification', '增加内容完整性校验并保留原始输入，确保保存时显示正确结果', '--output', output], f.root);
  const planned = JSON.parse(result.stdout);
  assert.equal(planned.schema, 'iris-demand-commit-plan/v1');
  runCli(['apply', '--plan', output, '--confirm-commit', '--verify'], f.root);
  run(process.execPath, [cli, 'verify', '--plan', output], f.root);
  assert.equal(git(f.root, ['status', '--short']).stdout.trim(), '');
});

test('standard frontend-only new file requires a current i18n decision', () => {
  const f = withUpstream();
  const file = path.join(f.root,'page.js');
  fs.writeFileSync(file,'show(messageKey)\n');
  const args = ['plan','--project-root',f.root,'--kind','standard','--demand','123','--type','fix',
    '--title','提示显示','--modification','使用标准消息键生成页面提示，确保修改后的提示能按语言展示','--file','page.js'];
  const initial = JSON.parse(runCli(args,f.root).stdout);
  const apply = () => runCli(['apply','--plan',initial.planPath,'--confirm-commit'],f.root,true);
  assert.match(apply().stderr,/i18n-review-required/);
  const review = ['review','--plan',initial.planPath,'--snapshot',initial.integrity,'--result','passed','--evidence','Checked messageKey lookup and fallback'];
  fs.appendFileSync(file,'show(otherKey)\n');
  assert.notEqual(runCli(review,f.root,true).status,0);
  const next = JSON.parse(runCli(args,f.root).stdout);
  assert.notEqual(runCli(review,f.root,true).status,0);
  review[4] = next.integrity;
  runCli(review,f.root);
  assert.equal(apply().status,0);
});
