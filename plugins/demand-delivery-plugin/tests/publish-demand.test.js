'use strict';

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const session = require('../scripts/acceptance-session');
const { pushPlan } = require('../scripts/commit-demand');
const { executeTarget, remoteFingerprint, reconcile } = require('../scripts/publish-demand');

const base = 'a'.repeat(40);
const commit = 'b'.repeat(40);
const successor = 'c'.repeat(40);
const ref = 'refs/heads/dev';
const ok = (stdout = '') => ({ status: 0, stdout, stderr: '' });
const bad = (status = 128, stderr = '') => ({ status, stdout: '', stderr });
const tip = sha => ok(`${sha}\t${ref}\n`);
const timeout = { ...bad(null), error: { code: 'ETIMEDOUT' } };

function simulation({ read, pushes = [], contains = false, advanced = false, missing = false }) {
  const commands = [];
  const run = (_, args) => {
    commands.push(args);
    if (args[0] === 'remote') return ok('https://git.example.invalid/project.git\n');
    if (args[0] === 'cat-file') return missing ? bad() : ok();
    if (args[0] === 'merge-base') return (args[2] === base ? advanced : contains) ? ok() : bad(1);
    if (args[0] === 'fetch') return ok();
    if (args[0] === 'ls-remote') {
      assert.ok(read.length);
      return read.shift();
    }
    if (args[0] === 'push') {
      assert.ok(pushes.length);
      return pushes.shift();
    }
    throw new Error(`Unexpected Git command: ${args.join(' ')}`);
  };
  const target = { key: 'frontend', worktree: '/fixture', remote: 'origin', ref, base, commit,
    remoteFingerprint: remoteFingerprint('/fixture', 'origin', run) };
  const args = ['-C', '/fixture', 'push', '--no-follow-tags', '--recurse-submodules=no', 'origin', `${commit}:${ref}`];
  return { execute: options => executeTarget(target, args, { ...options, run }), commands, target, run };
}

test('push timeout with remote confirmation settles the original attempt', () => {
  const s = simulation({ read: [tip(base), tip(commit)], pushes: [timeout] });
  const result = s.execute();
  assert.deepEqual(result, { key: 'frontend', status: 'succeeded', attempts: 1, receipt: {
    key: 'frontend', commit, remote: 'origin', ref, remoteHash: commit, verified: true,
  } });
  assert.deepEqual(s.commands.map(args => args[0]).filter(name => name !== 'remote'), ['ls-remote', 'push', 'ls-remote']);
});

test('explicit transient push failure retries the exact approved candidate once after checking the baseline', () => {
  const s = simulation({ read: [tip(base), tip(base), tip(commit)], pushes: [timeout, ok()] });
  const result = s.execute();
  assert.equal(result.status, 'succeeded');
  assert.equal(result.attempts, 2);
  assert.deepEqual(s.commands.map(args => args[0]).filter(name => name !== 'remote'), ['ls-remote', 'push', 'ls-remote', 'push', 'ls-remote']);
  const both = s.commands.filter(args => args[0] === 'push');
  assert.deepEqual(both[0], both[1]);
});

for (const [label, after, status, reason] of [
  ['missing readback', bad(), 'unknown', 'readback-unavailable'],
  ['target advanced to an unrelated SHA', tip(successor), 'unknown', 'target-changed'],
]) {
  test(`${label} never triggers a second push`, () => {
    const s = simulation({ read: [tip(base), after], pushes: [timeout] });
    const result = s.execute();
    assert.deepEqual(result, { key: 'frontend', status, reason, attempts: 1 });
    assert.equal(s.commands.filter(args => args[0] === 'push').length, 1);
  });
}

test('explicit Git refusal and a preflight target change have no automatic push retry', () => {
  const rejected = simulation({ read: [tip(base), tip(base)], pushes: [bad(1, '[remote rejected] protected branch')] });
  assert.deepEqual(rejected.execute(), { key: 'frontend', status: 'failed', reason: 'push-rejected', attempts: 1 });
  const moved = simulation({ read: [tip(successor)] });
  assert.deepEqual(moved.execute(), { key: 'frontend', status: 'failed', reason: 'target-changed', attempts: 0 });
});

test('in-flight request can only inspect the remote on resume', () => {
  const unchanged = simulation({ read: [tip(base)] });
  assert.deepEqual(unchanged.execute({ readbackOnly: true }), { key: 'frontend', status: 'unknown', reason: 'previous-attempt-unconfirmed', attempts: 0 });
  const confirmed = simulation({ read: [tip(commit)] });
  assert.equal(confirmed.execute({ readbackOnly: true }).receipt.remoteHash, commit);
  assert.equal(confirmed.commands.filter(args => args[0] === 'push').length, 0);
});

test('reconcile permits a new plan after a proven remote advance and stopped executor', () => {
  const s = simulation({ read: [tip(successor), tip(successor)], advanced: true });
  const target = { ...s.target, status: 'unknown' };
  const state = { demands: [{ id: '1', release: { repositories: [target] } }] };
  const writes = [];
  const api = { mutate: (_, transform) => transform(state), apply: (_, command, input) => writes.push({ command, input }) };
  const plan = { id: '1', owner: 'fixture', planHash: 'plan', repositories: [{ target }] };
  assert.equal(reconcile(plan, 'fixture ledger', api, target.key, undefined, s.run).status, 'unknown');
  assert.equal(writes.length, 0);
  const result = reconcile(plan, 'fixture ledger', api, target.key, 'Previous fixture executor exited', s.run);
  assert.deepEqual(result, { key: target.key, status: 'needs-replan', remoteHash: successor, attempts: 0 });
  assert.equal(writes[0].input.status, 'failed');
  assert.equal(s.commands.some(args => args[0] === 'push'), false);
});

test('verify a successor after fetching its objects without writing local refs', () => {
  const s = simulation({ read: [tip(base), tip(successor), tip(successor)], pushes: [ok()], missing: true, contains: true });
  const result = s.execute();
  assert.equal(result.receipt.remoteHash, successor);
  assert.equal(result.receipt.containsVerified, true);
  const fetched = s.commands.find(args => args[0] === 'fetch');
  assert.ok(fetched.includes('--no-write-fetch-head'));
  assert.ok(fetched.includes('--refmap='));
  assert.deepEqual(s.commands.map(args => args[0]).filter(name => name !== 'remote'),
    ['ls-remote', 'push', 'ls-remote', 'cat-file', 'fetch', 'ls-remote', 'merge-base']);
});

function git(cwd, ...args) {
  const result = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8', windowsHide: true });
  assert.equal(result.status, 0, `${args.join(' ')}\n${result.stderr || result.error || ''}`);
  return result.stdout.trim();
}

test('scoped CLI publishes only the isolated candidate and reads the actual push endpoint', t => {
  const root = fs.mkdtempSync(path.join(process.env.AGENT_TEST_TMPDIR || os.tmpdir(), 'demand-publish-fixture-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const repo = path.join(root, 'repo');
  const worktree = path.join(root, 'candidate');
  const source = path.join(root, 'read.git');
  const destination = path.join(root, 'write.git');
  fs.mkdirSync(repo);
  git(repo, 'init', '-b', 'dev');
  git(repo, 'config', 'user.name', 'isolated fixture');
  git(repo, 'config', 'user.email', 'fixture@example.invalid');
  git(repo, 'config', 'commit.gpgSign', 'false');
  git(repo, 'config', 'core.hooksPath', path.join(root, 'unused-hooks'));
  fs.writeFileSync(path.join(repo, 'approved.txt'), 'base\n');
  git(repo, 'add', 'approved.txt');
  git(repo, 'commit', '-m', 'fixture base');
  const baseline = git(repo, 'rev-parse', ref);
  git(root, 'clone', '--bare', repo, source);
  git(root, 'clone', '--bare', repo, destination);
  git(repo, 'remote', 'add', 'origin', source);
  git(repo, 'remote', 'set-url', '--push', 'origin', destination);
  git(repo, 'worktree', 'add', '--detach', worktree, baseline);
  fs.writeFileSync(path.join(worktree, 'approved.txt'), 'candidate\n');
  git(worktree, 'add', 'approved.txt');
  const message = 'fix(123): approved scope';
  git(worktree, 'commit', '-m', message);
  const candidate = git(worktree, 'rev-parse', 'HEAD');
  const id = '123';
  const owner = 'fixture';
  const quote = 'demand-acceptance --pass 123';
  const files = ['approved.txt'];
  const directory = path.join(root, 'session');
  const repository = { key: 'frontend', root: repo, remote: 'origin', ref, files };
  const deliveryActions = ['commit', 'push'];
  session.create(directory, { projectRoot: root, deliveryActions,
    demands: [{ id, title: 'isolated fixture', demandKind: 'project', repositories: [repository] }] });
  const apply = (command, input) => session.mutate(directory, state => session.apply(state, command, input));
  apply('decide', { id, status: 'passed', actor: 'user', quote });
  apply('authorize', { actions: deliveryActions, actor: 'user', quote });
  apply('claim', { id, owner, worktrees: { frontend: worktree } });
  apply('publish', { id, owner });
  apply('prepare-release', { id, owner,
    receipt: { kind: 'project', status: 'verified', demand: id, repositories: [{ root: worktree, files, message,
      execution: { status: 'verified', commit: candidate } }] },
    targets: [{ key: 'frontend', base: baseline, remoteFingerprint: remoteFingerprint(worktree, 'origin') }],
  });
  const cli = (command, ...args) => spawnSync(process.execPath, [path.resolve(__dirname, '../scripts/publish-demand.js'),
    command, '--directory', directory, '--id', id, '--owner', owner, ...args], { encoding: 'utf8', windowsHide: true });
  const planned = cli('plan');
  assert.equal(planned.status, 0, planned.stderr);
  const plan = JSON.parse(planned.stdout);
  assert.ok(plan.justification.includes(quote));
  assert.equal(plan.repositories[0].commit, candidate);
  assert.equal(cli('publish', '--plan', '0'.repeat(64)).status, 1);
  assert.equal(git(repo, 'rev-parse', ref), baseline);
  assert.equal(git(destination, 'rev-parse', ref), baseline);
  const planHash = session.load(directory).demands[0].release.planHash;
  apply('record-release', { id, owner, planHash, key: 'frontend', status: 'running' });
  assert.equal(cli('publish', '--plan', plan.digest).status, 1);
  const reconcile = ['--plan', plan.digest, '--key', 'frontend'];
  const pending = cli('reconcile', ...reconcile);
  assert.equal(pending.status, 1, pending.stderr || pending.stdout);
  assert.equal(JSON.parse(pending.stdout).reason, 'executor-exit-evidence-required');
  const reconciled = cli('reconcile', ...reconcile, '--evidence', 'fixture executor exited before any remote update');
  assert.equal(reconciled.status, 0, reconciled.stderr || reconciled.stdout);
  assert.equal(JSON.parse(reconciled.stdout).status, 'ready-to-retry');
  assert.equal(git(destination, 'rev-parse', ref), baseline);

  const published = cli('publish', '--plan', plan.digest);
  assert.equal(published.status, 0, published.stderr || published.stdout);
  const output = JSON.parse(published.stdout);
  assert.equal(output.repositories[0].receipt.remoteHash, candidate);
  assert.equal(git(destination, 'rev-parse', ref), candidate);
  assert.equal(git(source, 'rev-parse', ref), baseline);
  assert.equal(git(repo, 'rev-parse', ref), baseline);
  const endpoint = spawnSync(process.execPath, [path.resolve(__dirname, '../scripts/publish-demand.js'),
    'target', '--repo', repo, '--remote', 'origin', '--ref', ref], { encoding: 'utf8', windowsHide: true });
  assert.equal(endpoint.status, 0, endpoint.stderr);
  assert.equal(JSON.parse(endpoint.stdout).remoteHash, candidate);
  const item = session.load(directory).demands[0];
  assert.equal(item.release.repositories[0].status, 'succeeded');
  assert.equal(item.delivery.commit.status, 'pending');
  assert.equal(item.delivery.push.status, 'pending');
  assert.equal(JSON.parse(cli('publish', '--plan', plan.digest).stdout).repositories[0].attempts, 0);
  assert.throws(() => apply('settle-release', { id, owner, planHash: item.release.planHash }), /not contained/i);

  const target = item.release.repositories[0];
  const { gitArgs } = pushPlan({ ...target, repo: worktree, quote, kind: 'project', demand: id });
  const actor = path.join(root, 'successor');
  git(root, 'clone', '-b', 'dev', destination, actor);
  git(actor, 'config', 'user.name', 'isolated fixture');
  git(actor, 'config', 'user.email', 'fixture@example.invalid');
  git(actor, 'config', 'commit.gpgSign', 'false');
  git(actor, 'config', 'core.hooksPath', path.join(root, 'unused-hooks'));
  fs.writeFileSync(path.join(actor, 'later.txt'), 'independent change\n');
  git(actor, 'add', 'later.txt');
  git(actor, 'commit', '-m', 'independent successor');
  const later = git(actor, 'rev-parse', ref);
  git(actor, 'push', 'origin', 'dev');
  const priorRefs = git(repo, 'show-ref');
  const observed = executeTarget(target, gitArgs, { readbackOnly: true });
  assert.equal(observed.receipt?.remoteHash, later, JSON.stringify(observed));
  assert.equal(observed.receipt.containsVerified, true);
  assert.equal(git(repo, 'show-ref'), priorRefs);

  const probe = path.join(root, 'probe checkout');
  git(root, 'clone', '-b', 'dev', source, probe);
  git(probe, 'remote', 'set-url', '--push', 'origin', destination);
  const probeRefs = git(probe, 'show-ref');
  const absent = spawnSync('git', ['-C', probe, 'cat-file', '-e', `${later}^{commit}`], { windowsHide: true });
  assert.notEqual(absent.status, 0);
  const fetched = spawnSync(process.execPath, [path.resolve(__dirname, '../scripts/publish-demand.js'),
    'target', '--fetch', '--repo', probe, '--remote', 'origin', '--ref', ref], { encoding: 'utf8', windowsHide: true });
  assert.equal(fetched.status, 0, fetched.stderr);
  assert.equal(JSON.parse(fetched.stdout).remoteHash, later);
  assert.equal(git(probe, 'cat-file', '-t', later), 'commit');
  assert.equal(git(probe, 'show-ref'), probeRefs);

  git(repo, 'remote', 'set-url', '--push', 'origin', source);
  assert.deepEqual(executeTarget(target, gitArgs), { key: 'frontend', status: 'failed', reason: 'target-changed', attempts: 0 });
  assert.equal(git(source, 'rev-parse', ref), baseline);
  git(repo, 'remote', 'set-url', '--push', 'origin', destination);
  git(repo, 'merge', '--ff-only', candidate);
  apply('settle-release', { id, owner, planHash: item.release.planHash });
  assert.equal(session.completed(session.load(directory), session.load(directory).demands[0]), true);
});
