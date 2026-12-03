'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const test = require('node:test');
const api = require('../scripts/acceptance-session');
const cli = path.resolve(__dirname, '../scripts/acceptance-session.js');
const fence = String.fromCharCode(96).repeat(3);
function fixture(t, keys = ['api'], ids = ['10', '2'], deliveryActions = ['commit', 'bos-log', 'push'], demandKind) {
  const temp = process.env.AGENT_TEST_TMPDIR || os.tmpdir();
  fs.mkdirSync(temp, { recursive: true });
  const root = fs.mkdtempSync(path.join(temp, 'acceptance-'));
  t.after(() => {
    assert.ok(path.resolve(root).startsWith(path.resolve(temp) + path.sep));
    fs.rmSync(root, { recursive: true, force: true });
  });
  for (const key of keys) fs.mkdirSync(path.join(root, key));
  const directory = path.join(root, 'docs', 'acceptance');
  const input = { projectRoot: root, deliveryActions, demands: ids.map(id => ({
    id, title: 'Synthetic change ' + id, demandKind, automatic: { status: 'passed', gaps: ['native scenario pending'] },
    repositories: keys.map(key => ({ key, root: path.join(root, key), remote: 'origin', ref: 'refs/heads/dev', files: ['changed.txt'] }))
  })) };
  api.create(directory, input);
  const act = (command, data) => api.mutate(directory, state => api.apply(state, command, data));
  const state = () => api.load(directory);
  const decision = (id = '10', status = 'passed') => act('decide', { id, actor: 'user', status, quote: id + ' tested ' + status });
  const authorize = () => act('authorize', { actor: 'user', quote: 'After acceptance commit, log and push these mapped demands', actions: input.deliveryActions });
  const claim = (id = '10', owner = 'worker-a', worktrees) => act('claim', { id, owner, worktrees });
  const publish = (id = '10', owner = 'worker-a') => act('publish', { id, owner });
  const prepare = () => { decision(); authorize(); claim(); publish(); };
  const hashes = new Map();
  const commit = (id = '10', messages = {}) => {
    const item = state().demands.find(item => item.id === id);
    const kind = item.demandKind || (deliveryActions.includes('bos-log') ? 'standard' : 'project');
    const message = `fix(${id}):synthetic\n修改说明:preserve scope\n` + (kind === 'standard' ? `需求描述:${id} ${item.title}\n` : '');
    const repositories = item.repositories.map(repo => {
      const root = item.claim.worktrees[repo.key], cacheKey = root + ':' + id;
      const git = args => {
        const result = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8', windowsHide: true });
        assert.equal(result.status, 0, result.stderr); return result.stdout.trim();
      };
      if (!hashes.has(cacheKey)) {
        if (!fs.existsSync(path.join(root, '.git'))) git(['init', '-b', 'dev']);
        for (const [key, value] of [['user.name', 'Fixture'], ['user.email', 'fixture@example.invalid'], ['commit.gpgSign', 'false'], ['core.hooksPath', path.join(root, 'empty-hooks')]]) git(['config', key, value]);
        fs.writeFileSync(path.join(root, 'changed.txt'), id + '\n'); git(['add', 'changed.txt']);
        git(['commit', '-m', messages[repo.key] || message]);
        hashes.set(cacheKey, git(['rev-parse', 'HEAD']));
      }
      return {
      root: item.claim.worktrees[repo.key], files: repo.files,
      message,
      execution: { status: 'verified', commit: hashes.get(cacheKey) }
    }; });
    return {status:'verified',kind,demand:id,repositories,
      i18nReview:{result:'no-visible-impact',evidence:'Reviewed fixture counters',commits:repositories.map(repo=>({root:repo.root,commit:repo.execution.commit}))}};

  };
  const record = (phase, status, receipt, extra = {}) => act('record', { id: '10', owner: 'worker-a', phase, status, receipt, ...extra });
  const commits = () => record('commit', 'succeeded', commit());
  const bos = () => record('bos', 'succeeded', { select: api.selection(state().demands[0]), submitted: true, resultCodes: ['000'] });
  const push = key => {
    const item = state().demands[0], receipt = item.delivery.commit.records.find(record => record.key === key);
    return { repositories: [{ key, commit: receipt.hash, remote: 'origin', ref: 'refs/heads/dev', verified: true, remoteHash: receipt.hash }] };
  };
  return { root, directory, input, act, state, decision, authorize, claim, publish, prepare, commit, record, commits, bos, push };
}
test('automatic evidence never accepts a demand; new human decisions do not wait for delivery', t => {
  const f = fixture(t);
  assert.equal(api.summarize(f.state()).count, 0);
  assert.throws(() => f.claim(), /human-passed/);
  assert.throws(() => f.act('decide', { id: '10', actor: 'agent', status: 'passed', quote: 'automation passed' }), /direct user/);
  f.decision(); f.claim();
  assert.throws(() => f.publish(), /authorization/);
  f.decision('2');
  assert.equal(api.summarize(f.state()).csv, '2,10');
  assert.equal(api.summarize(f.state(), 'delivered').count, 0);
});
test('separate worktrees can prepare concurrently; publication to the same target is exclusive', t => {
  const f = fixture(t);
  f.prepare(); f.decision('2');
  assert.throws(() => f.claim('10', 'worker-b'), /another owner/);
  assert.throws(() => f.claim('2', 'worker-b'), /Worktree is already in use/);
  const isolated = path.join(f.root, 'isolated'); fs.mkdirSync(isolated);
  f.claim('2', 'worker-b', { api: isolated });
  assert.throws(() => f.publish('2', 'worker-b'), /Publication is busy/);
  f.act('release', { id: '10', owner: 'worker-a' });
  f.publish('2', 'worker-b');
  assert.equal(f.state().demands[1].publication.owner, 'worker-b');
});
test('recorded scope cannot drift independently of its authorization hash', t => {
  const f = fixture(t);
  const file = path.join(f.directory, 'session.json'), state = f.state();
  state.demands[0].repositories[0].files.push('unaccepted.txt');
  fs.writeFileSync(file, JSON.stringify(state));
  assert.throws(() => f.state(), /scope changed/);
});
test('claims cannot silently switch worktrees during resume', t => {
  const f = fixture(t); f.decision(); f.claim();
  const isolated = path.join(f.root, 'isolated'); fs.mkdirSync(isolated);
  assert.throws(() => f.claim('10', 'worker-a', { api: isolated }), /worktree|Worktree/);
});
test('push denial releases the batch slot without discarding the accepted commit or partial push', t => {
  const f = fixture(t, ['api', 'web']);
  f.prepare(); f.commits();
  f.record('push', 'succeeded', f.push('api'));
  f.record('push', 'running');
  f.decision('2');
  const before = f.state().demands[0];
  assert.throws(() => f.record('push', 'blocked'), /evidenceRef/);
  f.record('push', 'blocked', undefined, { evidenceRef: 'host denied process creation' });
  const parked = f.state().demands[0];
  assert.equal(parked.claim, null);
  assert.equal(parked.publication, null);
  assert.deepEqual(parked.delivery.commit, before.delivery.commit);
  assert.deepEqual(parked.delivery.push.records, before.delivery.push.records);
  assert.equal(api.readyForClaim(f.state(), parked), false);
  assert.throws(() => f.claim(), /resume explicitly/);
  f.claim('2', 'worker-b'); f.publish('2', 'worker-b');
  assert.equal(f.state().demands[1].publication.owner, 'worker-b');
  f.act('release', { id: '2', owner: 'worker-b' });
  f.act('claim', { id: '10', owner: 'worker-a', resume: true });
  f.publish();
  f.record('push', 'running'); f.record('push', 'succeeded', f.push('web'));
  assert.equal(f.state().demands[0].delivery.push.records.length, 2);
});

test('unconfirmed push outcomes and in-flight BOS cannot release the batch slot as an approval denial', t => {
  const f = fixture(t); f.prepare(); f.commits();
  const denial = { evidenceRef: 'host report' };
  f.record('push', 'running'); f.record('push', 'unknown');
  assert.throws(() => f.record('push', 'blocked', undefined, denial), /command did not start/);
  f.record('push', 'running');
  const select = api.selection(f.state().demands[0]);
  f.record('bos', 'running', { select });
  assert.throws(() => f.record('push', 'blocked', undefined, denial), /no in-flight/);
  assert.equal(f.state().demands[0].publication.owner, 'worker-a');
});

function isolatedRelease(t, keys = ['api']) {
  const f = fixture(t, keys);
  const git = (root, ...args) => {
    const result = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8', windowsHide: true });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  const targets = [], worktrees = {};
  const { remoteFingerprint } = require('../scripts/publish-demand');
  for (const { key, root, remote } of f.input.demands[0].repositories) {
    git(root, 'init', '-b', 'dev');
    git(root, 'config', 'user.name', 'Fixture');
    git(root, 'config', 'user.email', 'fixture@example.invalid');
    git(root, 'config', 'commit.gpgSign', 'false');
    git(root, 'config', 'core.hooksPath', path.join(f.root, 'empty-hooks'));
    fs.writeFileSync(path.join(root, 'changed.txt'), 'Initial\n');
    git(root, 'add', 'changed.txt');
    git(root, 'commit', '-m', 'Initial');
    const base = git(root, 'rev-parse', 'HEAD');
    git(root, 'remote', 'add', remote, path.join(f.root, `${key}.git`));
    worktrees[key] = path.join(f.root, `candidate-${key}`);
    git(root, 'worktree', 'add', '--detach', worktrees[key], base);
    targets.push({ key, base, remoteFingerprint: remoteFingerprint(root, remote) });
  }
  f.decision(); f.authorize(); f.claim('10', 'worker-a', worktrees); f.publish();
  const releaseInput = { id: '10', owner: 'worker-a', receipt: f.commit(), targets };
  const item = () => f.state().demands[0];
  const prepare = () => f.act('prepare-release', releaseInput);
  const record = (key, status, extra = {}) => f.act('record-release', { id: '10', owner: 'worker-a',
    key, status, planHash: item().release.planHash, ...extra });
  const settle = () => f.act('settle-release', { id: '10', owner: 'worker-a', planHash: item().release.planHash });
  const remoteReceipt = key => {
    const { commit, remote, ref } = item().release.repositories.find(target => target.key === key);
    return { key, commit, remote, ref, remoteHash: commit, verified: true };
  };
  return { ...f, git, releaseInput, item, prepare, recordRelease: record, settle, remoteReceipt };
}

test('isolated release denial preserves the candidate, keeps the real ref at base and frees another delivery', t => {
  const f = isolatedRelease(t);
  const { root } = f.input.demands[0].repositories[0];
  const { base } = f.releaseInput.targets[0];
  const wrongRemote = structuredClone(f.releaseInput);
  wrongRemote.targets[0].remoteFingerprint = '0'.repeat(64);
  assert.throws(() => f.act('prepare-release', wrongRemote), /approved release target/);
  const wrongFiles = structuredClone(f.releaseInput);
  wrongFiles.receipt.repositories[0].files.push('unapproved.txt');
  assert.throws(() => f.act('prepare-release', wrongFiles), /accepted scope/);
  f.prepare();
  const { worktree, commit } = f.item().release.repositories[0];
  const planHash = f.item().release.planHash;
  assert.throws(() => f.record('commit', 'succeeded', f.releaseInput.receipt), /Verify the frozen release/);
  assert.throws(() => f.act('record-release', { id: '10', owner: 'worker-a', key: 'api', status: 'running' }), /planHash/);
  assert.throws(() => f.recordRelease('api', 'running', { planHash: '0'.repeat(64) }), /plan changed/);
  f.recordRelease('api', 'blocked', { evidenceRef: 'Host denied before starting Git' });
  assert.equal(f.git(root, 'rev-parse', 'refs/heads/dev'), base);
  assert.equal(f.git(worktree, 'rev-parse', 'HEAD'), commit);
  assert.equal(f.item().publication, null);
  assert.equal(f.item().claim, null);
  assert.equal(f.item().delivery.commit.status, 'pending');
  assert.equal(f.item().delivery.push.status, 'pending');
  assert.equal(api.readyForClaim(f.state(), f.item()), false);
  assert.throws(() => f.claim(), /resume explicitly/);
  assert.throws(() => f.decision('10', 'deferred'), /Delivery has started/);
  f.decision('2');
  assert.throws(() => f.claim('2', 'worker-b', { api: worktree }), /already in use/);
  f.claim('2', 'worker-b'); f.publish('2', 'worker-b');
  f.act('release', { id: '2', owner: 'worker-b' });
  f.act('claim', { id: '10', owner: 'worker-a', resume: true });
  f.publish();
  assert.equal(f.item().release.planHash, planHash);
  assert.equal(f.item().release.repositories[0].status, 'prepared');
  assert.equal(f.item().claim.worktrees.api, worktree);
});

test('settling an isolated release needs remote receipts and verifies the real checkout before BOS', t => {
  const f = isolatedRelease(t);
  f.prepare();
  f.recordRelease('api', 'running');
  assert.throws(() => f.recordRelease('api', 'running'), /already running/);
  assert.throws(() => f.recordRelease('api', 'blocked', { evidenceRef: 'late denial' }), /before the command began/);
  f.recordRelease('api', 'unknown', { evidenceRef: 'Connection lost' });
  assert.throws(() => f.recordRelease('api', 'running'), /readback before retry/);
  assert.throws(f.settle, /Verify every prepared commit on the remote/);
  const receipt = f.remoteReceipt('api');
  assert.throws(() => f.recordRelease('api', 'succeeded', { receipt: { ...receipt, ref: 'refs/heads/unapproved' } }), /exact target/);
  // The publisher verified this remote readback; the state machine consumes its receipt.
  f.recordRelease('api', 'succeeded', { receipt });
  f.recordRelease('api', 'succeeded', { receipt });
  assert.equal(f.item().publication, null);
  assert.equal(f.item().claim.owner, 'worker-a');
  assert.throws(f.settle, /not contained/);
  assert.equal(f.item().delivery.commit.status, 'pending');
  assert.equal(f.item().delivery.push.status, 'pending');
  f.decision('2'); f.claim('2', 'worker-b'); f.publish('2', 'worker-b');
  assert.equal(f.state().demands[1].publication.owner, 'worker-b');
  const { root, ref } = f.input.demands[0].repositories[0];
  f.git(root, 'merge', '--ff-only', receipt.commit);
  f.settle();
  const realRoot = fs.realpathSync.native(root);
  assert.deepEqual(api.selection(f.item()), [{ repo: realRoot, ref, hash: receipt.commit }]);
  assert.deepEqual(f.item().delivery.commit.i18nReview.commits, [{ root, commit: receipt.commit }]);
  assert.deepEqual(f.item().delivery.push.records, [receipt]);
  assert.equal(f.item().delivery.bos.status, 'pending');
  f.bos();
  assert.equal(api.summarize(f.state(), 'delivered').csv, '10');
});

test('replanning after a verified non-write preserves already published repositories', t => {
  const f = isolatedRelease(t, ['api', 'web']);
  f.prepare();
  const replacePlanHash = f.item().release.planHash;
  // Idempotent remote readback may recover a publish that was not recorded locally.
  const receipt = f.remoteReceipt('api');
  f.recordRelease('api', 'succeeded', { receipt });
  f.recordRelease('web', 'running');
  f.recordRelease('web', 'unknown', { evidenceRef: 'Connection lost' });
  assert.throws(() => f.act('prepare-release', { ...f.releaseInput, replacePlanHash }), /Reconcile the prior release/);
  f.recordRelease('web', 'failed', { evidenceRef: 'Previous process exited; remote still at base' });
  f.act('prepare-release', { ...f.releaseInput, replacePlanHash });
  assert.equal(f.item().release.repositories[0].status, 'succeeded');
  assert.deepEqual(f.item().release.repositories[0].receipt, receipt);
  assert.equal(f.item().release.repositories[1].status, 'prepared');
});

test('all repositories must have exact verified commits before a BOS receipt is accepted', t => {
  const f = fixture(t, ['api', 'web']); f.prepare();
  const bad = f.commit(); bad.repositories.pop();
  assert.throws(() => f.record('commit', 'succeeded', bad), /All target/);
  const changed = f.commit(); changed.repositories[0].files.push('other.txt');
  assert.throws(() => f.record('commit', 'succeeded', changed), /files differ/);
  const wrong = f.commit(); wrong.demand = '999';
  assert.throws(() => f.record('commit', 'succeeded', wrong), /this demand/);
  f.commits();
  f.record('push', 'succeeded', f.push('api'));
  assert.equal(f.state().demands[0].delivery.push.status, 'partial');
  assert.throws(() => f.record('bos', 'succeeded', { submitted: true, resultCodes: ['000'], select: [] }), /exact verified/);
  f.bos();
  assert.throws(() => f.bos(), /already succeeded/);
});
for (const status of ['pending', 'failed', 'running', 'unknown']) test('BOS ' + status + ' does not block push, the next Git publisher or later log recovery', t => {
  const f = fixture(t); f.prepare(); f.commits();
  if (status !== 'pending') {
    f.record('bos', 'running', { select: api.selection(f.state().demands[0]) });
    if (status !== 'running') f.record('bos', status);
  }
  const selection = api.selection(f.state().demands[0]);
  f.record('push', 'running'); f.record('push', 'succeeded', f.push('api'));
  assert.equal(f.state().demands[0].delivery.bos.status, status);
  assert.equal(f.state().demands[0].publication, null);
  assert.equal(f.state().demands[0].claim.owner, 'worker-a');
  assert.equal(api.summarize(f.state(), 'delivered').count, 0);
  f.decision('2'); f.claim('2', 'worker-b'); f.publish('2', 'worker-b');
  f.act('record', { id: '2', owner: 'worker-b', phase: 'commit', status: 'succeeded', receipt: f.commit('2') });
  f.publish(); // Resuming only BOS must not reacquire or wait for Git publication.
  if (['running', 'unknown'].includes(status)) assert.throws(() => f.record('bos', 'running', { select: selection }), /reconcile/);
  if (status === 'unknown') {
    f.act('reconcile-bos', { id: '10', owner: 'worker-a', actor: 'agent', status: 'succeeded',
      verification: { source: 'bos-readback', evidenceRef: 'evidence/readback.json' },
      receipt: { select: selection, submitted: true, resultCodes: ['000'] } });
  } else f.bos();
  assert.equal(api.summarize(f.state(), 'delivered').csv, '10');
  assert.deepEqual(api.selection(f.state().demands[0]), selection);
  assert.equal(f.state().demands[1].publication.owner, 'worker-b');
});
test('non-standard delivery completes with BOS not applicable', t => {
  const f = fixture(t, ['api'], ['10'], ['commit', 'push']);
  f.prepare();
  assert.equal(f.state().demands[0].delivery.bos.status, 'not-applicable');
  f.commits();
  f.record('push', 'succeeded', f.push('api'));
  assert.equal(api.summarize(f.state(), 'delivered').csv, '10');
  assert.equal(f.state().demands[0].delivery.bos.status, 'not-applicable');
});

test('BOS authorization is checked at its own phase while Git can finish first', t => {
  const f = fixture(t); f.decision();
  f.act('authorize', { actor: 'user', quote: 'Commit and push only for now', actions: ['commit', 'push'] });
  f.claim(); f.publish(); f.commits();
  assert.throws(() => f.bos(), /Missing scoped authorization: bos-log/);
  f.record('push', 'succeeded', f.push('api'));
  assert.throws(() => f.bos(), /Missing scoped authorization: bos-log/);
  f.authorize(); f.bos();
  assert.equal(api.summarize(f.state(), 'delivered').csv, '10');
});
test('commit-plus-BOS releases Git immediately and old published sessions recover without scope migration', t => {
  const f = fixture(t, ['api'], ['10', '2'], ['commit', 'bos-log']); f.prepare(); f.commits();
  assert.equal(f.state().demands[0].publication, null);
  const file = path.join(f.directory, 'session.json'), old = f.state();
  old.demands[0].publication = { owner: 'worker-a', at: old.updatedAt };
  fs.writeFileSync(file, JSON.stringify(old));
  f.decision('2'); f.claim('2', 'worker-b'); f.publish('2', 'worker-b');
  assert.equal(f.state().scopeHash, old.scopeHash);
  assert.equal(f.state().schema, old.schema);
  f.bos();
  assert.equal(api.summarize(f.state(), 'delivered').csv, '10');
});
test('partial push retains Git ownership until all targets finish even with BOS pending', t => {
  const f = fixture(t, ['api', 'web']); f.prepare(); f.commits();
  f.record('push', 'succeeded', f.push('api'));
  assert.equal(f.state().demands[0].publication.owner, 'worker-a');
  f.decision('2');
  assert.throws(() => f.claim('2', 'worker-b'), /Worktree is already in use/);
  const worktrees = {};
  for (const key of ['api', 'web']) { worktrees[key] = path.join(f.root, key + '-isolated'); fs.mkdirSync(worktrees[key]); }
  f.claim('2', 'worker-b', worktrees);
  assert.throws(() => f.publish('2', 'worker-b'), /Publication is busy/);
  f.record('push', 'succeeded', f.push('web'));
  f.publish('2', 'worker-b');
  assert.equal(f.state().demands[0].delivery.bos.status, 'pending');
});
test('unknown BOS outcome blocks retry until a direct user reconciliation for the exact selection', t => {
  const f = fixture(t); f.prepare(); f.commits();
  f.record('bos', 'running', { select: api.selection(f.state().demands[0]) }); f.record('bos', 'unknown', undefined, { evidenceRef: 'protected/transport.json' });
  assert.throws(() => f.record('bos', 'running'), /reconcile/);
  assert.throws(() => f.record('bos', 'succeeded', { select: [], submitted: true, resultCodes: ['000'] }), /Reconcile/);
  assert.throws(() => f.act('reconcile-bos', { id: '10', owner: 'worker-a', actor: 'agent', quote: 'probably saved', status: 'not-submitted' }), /direct user/);
  const selection = api.selection(f.state().demands[0]);
  f.act('reconcile-bos', { id: '10', owner: 'worker-a', actor: 'user', quote: 'The exact two repository versions exist in BOS', status: 'succeeded', receipt: { select: selection, submitted: true, resultCodes: ['000'] } });
  f.record('push', 'succeeded', f.push('api'));
  assert.equal(api.summarize(f.state(), 'delivered').count, 1);
});
test('partial push survives restart and does not require a second BOS write', t => {
  const f = fixture(t, ['api', 'web']); f.prepare(); f.commits(); f.bos();
  f.record('push', 'succeeded', f.push('api'));
  assert.equal(f.state().demands[0].delivery.push.status, 'partial');
  assert.equal(api.summarize(f.state(), 'delivered').count, 0);
  f.record('push', 'unknown', undefined, { evidenceRef: 'protected/push-web.json' });
  assert.equal(f.state().demands[0].delivery.push.records.length, 1);
  f.record('push', 'succeeded', f.push('web'));
  assert.equal(api.summarize(f.state(), 'delivered').csv, '10');
  assert.equal(f.state().demands[0].claim, null);
  assert.equal(f.state().demands[0].publication, null);
});
test('integration preserves the BOS-linked business hash and requires verified ancestry', t => {
  const f = fixture(t); f.prepare(); f.commits(); f.bos();
  const receipt = f.push('api'); receipt.repositories[0].remoteHash = 'a'.repeat(40);
  const hash = f.state().demands[0].delivery.commit.records[0].hash;
  assert.throws(() => f.record('push', 'succeeded', receipt), /containment/);
  receipt.repositories[0].containsVerified = true;
  f.record('push', 'succeeded', receipt);
  assert.equal(f.state().demands[0].delivery.commit.records[0].hash, hash);
});
test('single-row and many-row summaries are exact BOS query input, with numeric ordering and deduplication', t => {
  const f = fixture(t); f.decision('10'); f.decision('2');
  assert.equal(api.idsCsv(['10', '2', '10']), '2,10');
  assert.equal(api.render(f.state()), '验收通过共 **2 条**：\n\n' + fence + 'text\n2,10\n' + fence);
  assert.equal(api.render(f.state(), 'accepted', 'csv'), '2,10');
  assert.throws(() => api.idsCsv(['2,10']), /digits/);
  assert.throws(() => api.idsCsv([9007199254740992]), /safe|digits/);
  const result = spawnSync('node', [cli, 'report', '--directory', f.directory, '--kind', 'accepted', '--format', 'markdown'], { encoding: 'utf8', windowsHide: true });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), api.render(f.state()));
  assert.doesNotMatch(api.render(f.state(), 'pending'), /text/);
});
test('rejected and deferred decisions remain distinct; empty results never produce a query placeholder', t => {
  const f = fixture(t); f.decision('10', 'failed'); f.decision('2', 'deferred');
  assert.equal(api.summarize(f.state(), 'failed').csv, '10');
  assert.equal(api.summarize(f.state(), 'deferred').csv, '2');
  assert.equal(api.render(f.state()), '验收通过共 **0 条**：暂无。');
  assert.doesNotMatch(api.render(f.state()), new RegExp(fence));
});
test('metadata lock is short, preserves another writer lock, and reporting is read-only', t => {
  const f = fixture(t), lock = path.join(f.directory, 'session.lock'), before = fs.readFileSync(path.join(f.directory, 'session.json'));
  fs.writeFileSync(lock, 'another writer', { flag: 'wx' });
  assert.throws(() => f.decision(), /metadata is busy/);
  assert.equal(fs.readFileSync(lock, 'utf8'), 'another writer');
  assert.equal(api.summarize(f.state()).count, 0);
  assert.deepEqual(fs.readFileSync(path.join(f.directory, 'session.json')), before);
  fs.unlinkSync(lock);
});
test('session and exact-file boundaries reject capability directories and path escapes', t => {
  const f = fixture(t);
  assert.throws(() => api.create(path.join(f.root, '.agents', 'state'), f.input), /outside capability/);
  assert.throws(() => api.create(path.join(f.root, '..', 'state-outside'), f.input), /inside/);
  const invalid = structuredClone(f.input); invalid.demands[0].repositories[0].files = ['../unaccepted.txt'];
  assert.throws(() => api.create(path.join(f.root, 'bad'), invalid), /exact/);
  invalid.demands[0].repositories[0].files = [''];
  assert.throws(() => api.create(path.join(f.root, 'empty'), invalid), /exact/);
});
test('phase timing is recorded without treating unmeasured intervals as a specific cause', t => {
  const f = fixture(t); f.prepare();
  f.record('commit', 'succeeded', f.commit(), { durationMs: 1250 });
  assert.equal(f.state().demands[0].history.at(-1).durationMs, 1250);
});

test('CLI stdin intake and scoped status resume without rewriting the batch', t => {
  const f = fixture(t);
  const invoke = (command, input, extra = []) => {
    const result = spawnSync(process.execPath, [cli, command, '--directory', f.directory, ...(input ? ['--stdin'] : []), ...extra], { encoding: 'utf8', input: input ? JSON.stringify(input) : undefined, windowsHide: true });
    assert.equal(result.status, 0, result.stderr); return JSON.parse(result.stdout);
  };
  invoke('decide', { id: '2', actor: 'user', status: 'passed', quote: '2 accepted' });
  const next = invoke('next'); assert.equal(next.next.id, '2');
  const current = invoke('status', null, ['--id', '2']);
  assert.equal(current.demand.decision.status, 'passed');
  assert.equal(current.scopeHash, f.state().scopeHash);
  assert.equal(current.demands, undefined);
});

for (const refreshed of [false, true]) test('accepts the actual verified commit-demand result after refresh=' + refreshed, t => {
  const f = fixture(t), repo = f.input.demands[0].repositories[0].root;
  const run = (command, args, cwd = repo) => {
    const result = spawnSync(command, args, { cwd, encoding: 'utf8', windowsHide: true, timeout: 30000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_EDITOR: 'true' } });
    assert.equal(result.status, 0, result.stderr || result.stdout || result.error?.message); return result.stdout;
  };
  run('git', ['init', '-b', 'dev']);
  run('git', ['config', 'user.name', 'Acceptance Fixture']);
  run('git', ['config', 'user.email', 'fixture@example.invalid']);
  run('git', ['config', 'commit.gpgSign', 'false']);
  const hooks = path.join(f.root, 'empty-hooks'); fs.mkdirSync(hooks);
  run('git', ['config', 'core.hooksPath', hooks]);
  fs.writeFileSync(path.join(repo, 'changed.txt'), 'before\n');
  run('git', ['add', 'changed.txt']); run('git', ['commit', '-m', 'fixture baseline']);
  const remote = path.join(f.root, 'commit-remote.git'), actor = path.join(f.root, 'commit-actor');
  {
    run('git', ['init', '--bare', remote]);
    run('git', ['remote', 'add', 'origin', remote]); run('git', ['push', '-u', 'origin', 'dev']);
    run('git', ['clone', '-b', 'dev', remote, actor], f.root);
    for (const [key,value] of [['user.name','Refresh Fixture'],['user.email','refresh@example.invalid'],
      ['commit.gpgSign','false'],['core.hooksPath',hooks]]) run('git',['config',key,value],actor);
  }
  run('git', ['config', 'core.autocrlf', 'true']);
  const linked = path.join(f.root, 'acceptance-source');
  run('git', ['worktree', 'add', '--detach', linked]);
  const capture = (worktree = repo) => spawnSync(process.execPath, [cli, 'capture-evidence', '--directory', f.directory,
    '--id', '10', '--stdin'], { cwd: repo, encoding: 'utf8', windowsHide: true,
    input: JSON.stringify({ worktrees: { api: worktree }, evidenceRef: 'fixture-readback' }) });
  fs.writeFileSync(path.join(repo, 'changed.txt'), 'after\n');
  fs.writeFileSync(path.join(linked, 'changed.txt'), 'after\r\n');
  const source = capture(linked);
  assert.equal(source.status, 0, source.stderr);
  const { snapshot } = JSON.parse(source.stdout);
  assert.equal(snapshot.contentHash, JSON.parse(capture().stdout).snapshot.contentHash);
  assert.match(capture(actor).stderr, /another repository/);
  assert.match(capture(path.join(repo, 'changed.txt')).stderr, /not a directory|ENOTDIR|Git worktree root/i);
  assert.throws(() => f.act('decide', { id: '10', actor: 'user', quote: 'wrong scope', status: 'passed',
    snapshot: { ...snapshot, scopeHash: '0'.repeat(64) } }), /snapshot differs/);
  f.act('decide', { id: '10', actor: 'user', quote: 'verified fixture version', status: 'passed', snapshot });
  if (!refreshed) fs.writeFileSync(path.join(repo, 'changed.txt'), 'functional change afterwards\n');
  assert.equal(JSON.parse(capture().stdout).comparison.status, refreshed ? 'unchanged' : 'changed');
  // Official plans must live under os.tmpdir(); remove only this test-owned directory.
  const officialTemp = fs.mkdtempSync(path.join(os.tmpdir(), 'acceptance-official-plan-'));
  t.after(() => { assert.ok(path.basename(officialTemp).startsWith('acceptance-official-plan-')); fs.rmSync(officialTemp, { recursive: true, force: true }); });
  const commitCli = path.resolve(__dirname, '../scripts/commit-demand.js');
  const planArgs = [commitCli, 'plan', '--project-root', repo, '--kind', 'standard', '--demand', '10', '--type', 'fix', '--title', '编辑框默认值恢复', '--file', 'changed.txt', '--modification', '通过回填初始值恢复编辑框清空后的默认内容，避免保存空字符串并保留初始内容'];
  let planned = JSON.parse(run(process.execPath, [...planArgs, '--output', path.join(officialTemp, 'plan.json')]));
  const review = plan => run(process.execPath,[commitCli,'review','--plan',plan.planPath,'--snapshot',plan.integrity,
    '--result','no-visible-impact','--evidence','Reviewed fixture-only data change']);
  review(planned);
  f.prepare();
  if (refreshed) {
    fs.writeFileSync(path.join(actor,'independent.txt'),'independent upstream change\n');
    run('git',['add','independent.txt'],actor); run('git',['commit','-m','independent change'],actor); run('git',['push'],actor);
    const waiting = spawnSync(process.execPath,[commitCli,'apply','--plan',planned.planPath,'--confirm-commit','--verify'],
      {cwd:repo,encoding:'utf8',windowsHide:true,timeout:30000,env:{...process.env,GIT_TERMINAL_PROMPT:'0',GIT_EDITOR:'true'}});
    assert.equal(waiting.status,3,waiting.stderr);
    assert.equal(JSON.parse(waiting.stdout).status,'refresh-required');
    const next = JSON.parse(run(process.execPath,[...planArgs,'--output',path.join(officialTemp,'refreshed.json')]));
    const evidence = JSON.parse(run(process.execPath, [commitCli, 'refresh-check', '--plan', planned.planPath,
      '--candidate', next.planPath]));
    assert.equal(evidence.status, 'review-required');
    assert.deepEqual(evidence.repositories[0].commits.map(entry => entry.paths), [['independent.txt']]);
    assert.deepEqual(evidence.repositories[0].issues, []);
    assert.deepEqual(evidence.repositories[0].localOverlap, []);
    const differentTitle = JSON.parse(run(process.execPath, [...planArgs, '--title', '指定范围更改',
      '--output', path.join(officialTemp, 'candidate-title.json')]));
    const mismatch = spawnSync(process.execPath, [commitCli, 'refresh-check', '--plan', planned.planPath,
      '--candidate', differentTitle.planPath], { cwd: repo, encoding: 'utf8', windowsHide: true });
    assert.equal(mismatch.status, 1, mismatch.stderr);
    assert.deepEqual(JSON.parse(mismatch.stdout).planChanges, ['subject', 'title']);
    assert.equal(next.repositories[0].fingerprint,planned.repositories[0].fingerprint);
    assert.equal(next.repositories[0].message,planned.repositories[0].message);
    planned = next;
    review(planned);
    assert.equal(f.state().demands[0].delivery.commit.records.length,0);
  }
  run(process.execPath, [commitCli, 'apply', '--plan', planned.planPath, '--confirm-commit', '--verify']);
  const verified = JSON.parse(fs.readFileSync(planned.planPath, 'utf8'));
  f.record('commit', 'succeeded', verified);
  const item = f.state().demands[0];
  assert.equal(item.delivery.commit.records[0].hash, run('git', ['rev-parse', 'HEAD']).trim());
  assert.equal(item.decision.status, 'passed');
  assert.deepEqual(item.decision.snapshot, snapshot);
  assert.equal(api.summarize(f.state(), 'accepted').verification[0].status, refreshed ? 'unchanged' : 'changed');
  assert.deepEqual(api.selection(item), [{ repo, ref: 'refs/heads/dev', hash: verified.repositories[0].execution.commit }]);
  assert.equal(api.summarize(f.state(), 'delivered').count, 0);
});

test('source evidence refuses paths through a link inside the checkout', t => {
  const f = fixture(t, ['api'], ['10'], ['commit'], 'project');
  f.prepare();
  f.commits();
  const repo = f.input.demands[0].repositories[0].root;
  const source = path.join(f.root, 'source-directory');
  fs.mkdirSync(source);
  fs.writeFileSync(path.join(source, 'changed.txt'), 'outside the checkout');
  fs.symlinkSync(source, path.join(repo, 'linked-directory'), process.platform === 'win32' ? 'junction' : 'dir');
  const directory = path.join(f.root, 'docs', 'acceptance-link-test');
  const input = structuredClone(f.input);
  input.demands[0].repositories[0].files = ['linked-directory/changed.txt'];
  api.create(directory, input);
  const result = spawnSync(process.execPath, [cli, 'capture-evidence', '--directory', directory,
    '--id', '10'], { encoding: 'utf8', windowsHide: true });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /source path link/);
});

test('shared acceptance reuses real commit verification within each operation', t => {
  const f = fixture(t, ['api', 'ui'], ['10'], ['commit', 'bos-log']);
  f.prepare();
  f.commits();
  f.bos();
  const state = f.state();
  state.schema = 'demand-acceptance-session/v2';
  const parent = state.demands[0];
  parent.delivery.bos.requirementCode = parent.id;
  parent.delivery.bos.codeOwnerRequirementCode = parent.id;
  parent.delivery.bos.linkProject = 'Fixture';
  for (let i = 0; i < 49; i++) {
    const child = structuredClone(parent);
    child.id = String(100 + i);
    child.parentId = parent.id;
    child.codeBinding = { kind: 'parent' };
    child.repositories = [];
    child.delivery.commit.status = 'inherited';
    child.delivery.commit.sourceDemand = parent.id;
    child.delivery.bos.requirementCode = child.id;
    state.demands.push(child);
  }
  const repository = require('../../../scripts/lib/real-repository-commit');
  const verify = t.mock.method(repository, 'verifyRealCommits', (repo, ref, hashes) => ({ repo, ref, hashes }));
  assert.equal(api.render(state, 'accepted', 'csv').split(',').length, 50);
  assert.equal(verify.mock.callCount(), 0);
  const result = api.summarize(state, 'delivered');
  assert.equal(result.count, 50);
  assert.equal(result.groupCompletion[0].completed, true);
  assert.equal(verify.mock.callCount(), 2);
  api.apply(state, 'authorize', { actor: 'user', quote: 'Reconfirm scoped Git only', actions: ['commit'] });
  assert.equal(verify.mock.callCount(), 4);
  const drift = state.demands[1];
  drift.delivery.commit.records[0].hash = 'a'.repeat(40);
  const afterDrift = api.summarize(state, 'delivered');
  assert.equal(afterDrift.count, 49);
  assert.equal(afterDrift.groupCompletion[0].completed, false);
  assert.equal(verify.mock.callCount(), 7);
  verify.mock.mockImplementation(() => { throw new Error('Target no longer contains the commit'); });
  assert.equal(api.summarize(state, 'delivered').count, 0);
  assert.equal(verify.mock.callCount(), 9);
});

test('confirmed BOS readback recovers without user interruption and releases commit-plus-BOS ownership', t => {
  for (const actor of ['agent', 'user']) {
    const f = fixture(t, ['api'], ['10', '2'], ['commit', 'bos-log']);
    f.prepare(); f.commits(); f.record('bos', 'running', { select: api.selection(f.state().demands[0]) }); f.record('bos', 'unknown');
    const input = { id: '10', owner: 'worker-a', actor, status: 'succeeded', receipt: { select: api.selection(f.state().demands[0]), submitted: true, resultCodes: ['000'] } };
    if (actor === 'agent') {
      assert.throws(() => f.act('reconcile-bos', input), /readback/);
      input.verification = { source: 'bos-readback', evidenceRef: 'evidence/confirmed-bos-readback.json' };
      const bad = structuredClone(input); bad.receipt.select[0].hash = 'f'.repeat(40);
      assert.throws(() => f.act('reconcile-bos', bad), /exact commits/);
    } else input.quote = 'The exact commit is present in BOS';
    f.act('reconcile-bos', input);
    const done = f.state().demands[0];
    assert.equal(api.completed(f.state(), done), true);
    assert.equal(done.claim, null); assert.equal(done.publication, null);
    f.decision('2'); f.claim('2', 'worker-b'); f.publish('2', 'worker-b');
    assert.equal(f.state().demands[1].publication.owner, 'worker-b');
    assert.equal(api.summarize(f.state(), 'delivered').csv, '10');
  }
});


test('pending report tracks user decisions independently of automatic gaps', t => {
  const f = fixture(t);
  const state = f.state();
  state.demands[0].automatic.gaps = [];
  state.demands[1].automatic.status = 'not-verified';
  assert.equal(api.summarize(state, 'pending').count, 2);
  assert.match(api.render(state, 'pending'), /^待用户验收结论共/);
  assert.equal(api.render(state, 'pending', 'csv'), '2,10');
  assert.deepEqual(JSON.parse(api.render(state, 'pending', 'json')).ids, ['2', '10']);
  const gapItem = state.demands[1];
  api.apply(state, 'decide', { id: gapItem.id, actor: 'user', status: 'passed', quote: 'Accepted with the recorded limitation' });
  assert.equal(api.summarize(state, 'pending').count, 1);
  assert.equal(api.summarize(state, 'accepted').count, 1);
  assert.deepEqual(gapItem.automatic.gaps, ['native scenario pending']);
  api.apply(state, 'decide', { id: state.demands[0].id, actor: 'user', status: 'deferred', quote: 'Defer acceptance' });
  assert.match(api.render(state, 'pending'), /^待用户验收结论共/);
});

test('standard acceptance rejects a missing or stale review even for existing commits', t => {
  const f=fixture(t); f.prepare();
  const receipt=f.commit(), review=receipt.i18nReview;
  delete receipt.i18nReview;
  assert.throws(()=>f.record('commit','succeeded',receipt),/i18n-review-required/);
  receipt.i18nReview={...review,commits:[{...review.commits[0],commit:'0'.repeat(40)}]};
  assert.throws(()=>f.record('commit','succeeded',receipt),/i18n-review-required/);
  receipt.i18nReview=review;
  f.record('commit','succeeded',receipt);
});

test('pending push of a legacy standard commit resumes after scoped review', t => {
  const f=fixture(t); f.prepare();
  const receipt=f.commit();
  f.record('commit','succeeded',receipt);
  api.mutate(f.directory,state=>{delete state.demands[0].delivery.commit.i18nReview;});
  assert.throws(()=>f.record('push','running'),/i18n-review-required/);
  f.record('commit','succeeded',receipt);
  f.record('push','running');
});

test('standard push checks the recorded Git commit even when its receipt message is compliant', t => {
  const f = fixture(t, ['api'], ['10']); f.prepare();
  const receipt = f.commit('10', { api: '10 synthetic historical subject\n\nLegacy details' });
  f.record('commit', 'succeeded', receipt);
  const prior = f.state().demands[0].delivery;
  assert.throws(() => f.record('push', 'running'), /standard-commit-message-invalid.*首行/);
  assert.deepEqual(f.state().demands[0].delivery, prior);

  f.record('push', 'succeeded', f.push('api'));
  f.bos();
  assert.equal(api.summarize(f.state(), 'delivered').csv, '10');
});

test('standard push resumes the remaining targets without rechecking successfully pushed historical targets', t => {
  const f = fixture(t, ['api', 'web'], ['10']); f.prepare();
  f.record('commit', 'succeeded', f.commit('10', { api: '10 historical subject' }));
  f.record('push', 'succeeded', f.push('api'));
  f.record('push', 'running');
  assert.equal(f.state().demands[0].delivery.push.status, 'running');
  f.record('push', 'succeeded', f.push('web'));
  assert.equal(f.state().demands[0].delivery.push.status, 'succeeded');
});

test('explicit standard delivery checks the push message without enabling BOS', t => {
  const f = fixture(t, ['api'], ['10'], ['commit', 'push'], 'standard'); f.prepare();
  f.record('commit', 'succeeded', f.commit('10', { api: 'fix(10):short\n修改说明:legacy two-line message' }));
  assert.throws(() => f.record('push', 'running'), /standard-commit-message-invalid.*第三行/);
  assert.equal(f.state().demands[0].delivery.bos.status, 'not-applicable');
});
