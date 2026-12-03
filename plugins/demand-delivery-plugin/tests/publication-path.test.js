'use strict';

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const scripts = path.resolve(__dirname, '../scripts');

test('accepted candidate is resumable after host denial and completes Git only after real readback', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'demand-publish-path-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const repo = path.join(root, 'main checkout');
  const worktree = path.join(root, 'isolated candidate');
  const remote = path.join(root, 'remote.git');
  const session = path.join(root, 'docs', 'acceptance');
  const demand = '321';
  const owner = 'same-owner';
  const key = 'frontend';
  const ref = 'refs/heads/dev';
  const quote = 'demand-acceptance --pass 321';
  function run(executable, args, input, ok = true) {
    const result = spawnSync(executable, args, { cwd: root, encoding: 'utf8', input,
      windowsHide: true, timeout: 90000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
    assert.ifError(result.error);
    if (ok) assert.equal(result.status, 0, result.stderr || result.stdout);
    return result;
  }
  const git = (cwd, ...args) => run('git', ['-C', cwd, ...args]).stdout.trim();
  const node = (script, args, input, ok) => run(process.execPath, [path.join(scripts, script), ...args], input, ok);
  const mutate = (action, input) => JSON.parse(node('acceptance-session.js',
    [action, '--directory', session, '--stdin'], JSON.stringify(input)).stdout);
  const publishArgs = ['--directory', session, '--id', demand, '--owner', owner];
  const remoteTip = () => git(repo, 'ls-remote', 'origin', ref).split('\t')[0];

  fs.mkdirSync(repo);
  git(repo, 'init', '-b', 'dev');
  git(repo, 'init', '--bare', remote);
  git(repo, 'config', 'user.name', 'Delivery Fixture');
  git(repo, 'config', 'user.email', 'fixture@example.invalid');
  git(repo, 'config', 'commit.gpgSign', 'false');
  fs.mkdirSync(path.join(root, 'empty-hooks'));
  git(repo, 'config', 'core.hooksPath', path.join(root, 'empty-hooks'));
  fs.writeFileSync(path.join(repo, 'verified.txt'), 'Before\n');
  fs.writeFileSync(path.join(repo, 'other.txt'), 'Before\n');
  git(repo, 'add', 'verified.txt', 'other.txt');
  git(repo, 'commit', '-m', 'Fixture base');
  git(repo, 'remote', 'add', 'origin', remote);
  git(repo, 'push', '--set-upstream', 'origin', ref);
  const target = JSON.parse(node('publish-demand.js', ['target', '--repo', repo, '--remote', 'origin', '--ref', ref]).stdout);
  const base = target.remoteHash;
  assert.equal(base, remoteTip());
  git(repo, 'worktree', 'add', '--no-track', '-b', 'candidate-321', worktree, base);
  fs.writeFileSync(path.join(worktree, 'verified.txt'), 'Accepted content\n');
  fs.writeFileSync(path.join(repo, 'other.txt'), 'Other pending edit\n');

  mutate('init', { projectRoot: root, deliveryActions: ['commit', 'push', 'bos-log'], demands: [
    { id: demand, title: 'Fixture acceptance delivery', demandKind: 'standard',
      repositories: [{ key, root: repo, remote: 'origin', ref, files: ['verified.txt'] }] },
  ] });
  const snapshot = JSON.parse(node('acceptance-session.js',
    ['capture-evidence', '--directory', session, '--id', demand, '--stdin'],
    JSON.stringify({ worktrees: { [key]: worktree } })).stdout).snapshot;
  assert.ok(snapshot?.contentHash);
  mutate('decide', { id: demand, actor: 'user', quote, status: 'passed', snapshot });
  mutate('authorize', { actor: 'user', quote, actions: ['commit', 'push', 'bos-log'] });
  mutate('claim', { id: demand, owner, worktrees: { [key]: worktree } });
  mutate('publish', { id: demand, owner });

  const planned = JSON.parse(node('commit-demand.js', ['plan', '--project-root', worktree, '--kind', 'standard',
    '--demand', demand, '--type', 'fix', '--title', 'Fixture acceptance delivery', '--file', 'verified.txt',
    '--modification', '调整验收记录校验，使用已通过的字段值固定发布范围，确保只发布已验收文件']).stdout);
  JSON.parse(node('commit-demand.js', ['review', '--plan', planned.planPath, '--snapshot', planned.integrity,
    '--result', 'no-visible-impact', '--evidence', 'Fixture has no display text changes']).stdout);
  const receipt = JSON.parse(node('commit-demand.js', ['apply', '--plan', planned.planPath, '--confirm-commit', '--isolated', '--verify']).stdout);
  t.after(() => {
    const directory = path.dirname(planned.planPath);
    assert.equal(path.dirname(directory), path.join(os.tmpdir(), 'codex-iris-demand-commit'));
    assert.match(path.basename(directory), /^[a-f0-9]{16}$/);
    fs.rmSync(directory, { recursive: true, force: true });
  });
  const commit = receipt.repositories[0].execution.commit;
  const prepared = mutate('prepare-release', { id: demand, owner, receipt,
    targets: [{ key, base, remoteFingerprint: target.remoteFingerprint }] });
  const planHash = prepared.demands[0].release.planHash;
  const makePlan = () => JSON.parse(node('publish-demand.js', ['plan', ...publishArgs]).stdout);
  const plan = makePlan();
  assert.ok(plan.justification.includes(quote));
  assert.ok(plan.justification.includes(commit));
  assert.ok(plan.justification.includes(ref));
  assert.throws(() => mutate('settle-release', { id: demand, owner, planHash }));
  const wrong = node('publish-demand.js', ['publish', ...publishArgs, '--plan', '0'.repeat(64)], undefined, false);
  assert.notEqual(wrong.status, 0);

  const denied = mutate('record-release', { id: demand, owner, key, planHash, status: 'blocked', evidenceRef: 'Fixture denies before launch' }).demands[0];
  assert.equal(denied.delivery.commit.status, 'pending');
  assert.equal(denied.publication, null);
  assert.equal(denied.release.repositories[0].commit, commit);
  assert.equal(remoteTip(), base);
  assert.equal(git(repo, 'rev-parse', ref), base);
  mutate('claim', { id: demand, owner, resume: true });
  mutate('publish', { id: demand, owner });
  const resumed = makePlan();
  node('publish-demand.js', ['publish', ...publishArgs, '--plan', resumed.digest]);
  assert.equal(remoteTip(), commit);
  assert.equal(git(repo, 'rev-parse', ref), base);
  assert.throws(() => mutate('settle-release', { id: demand, owner, planHash }));

  const stillLocal = JSON.parse(node('acceptance-session.js', ['status', '--directory', session, '--id', demand]).stdout).demand;
  assert.equal(stillLocal.release.repositories[0].status, 'succeeded');
  assert.equal(stillLocal.publication, null);
  fs.writeFileSync(path.join(repo, 'verified.txt'), 'A newer local edit\n');
  const unsafeMerge = run('git', ['-C', repo, 'merge', '--ff-only', commit], undefined, false);
  assert.notEqual(unsafeMerge.status, 0);
  assert.equal(fs.readFileSync(path.join(repo, 'verified.txt'), 'utf8'), 'A newer local edit\n');
  assert.equal(remoteTip(), commit);
  git(repo, 'restore', 'verified.txt');

  git(repo, 'merge', '--ff-only', commit);
  const delivered = mutate('settle-release', { id: demand, owner, planHash }).demands[0];
  assert.equal(delivered.delivery.commit.records[0].hash, commit);
  assert.equal(delivered.delivery.push.records[0].remoteHash, commit);
  assert.equal(delivered.delivery.bos.status, 'pending');
  assert.equal(fs.readFileSync(path.join(repo, 'other.txt'), 'utf8'), 'Other pending edit\n');
});
