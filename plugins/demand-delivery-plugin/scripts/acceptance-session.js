'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync, spawnSync } = require('node:child_process');
const SCHEMA = 'demand-acceptance-session/v1';
const HIERARCHY_SCHEMA = 'demand-acceptance-session/v2';
const { hasBindings, normalizeBindings } = require('../../../scripts/lib/demand-code-binding');
const realRepository = require('../../../scripts/lib/real-repository-commit');
const { sourceSnapshot, committedSnapshot } = require('./acceptance-source-evidence');
const { verifyStandardCommitMessage } = require('./commit-message-policy');
const { pushPlan } = require('./commit-demand');
const ACTIONS = ['commit', 'bos-log', 'push'];
const PHASES = ['commit', 'bos', 'push'];
const now = () => new Date().toISOString();
const fail = message => { throw new Error(message); };
const json = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
function text(value, name) {
  if (typeof value !== 'string' || !value.trim()) fail(`${name} is required`);
  return value.trim();
}
function id(value) {
  if (typeof value === 'number' && !Number.isSafeInteger(value)) fail('Demand ID number must be a safe integer; use a string');
  const result = String(value).trim();
  if (!/^[0-9]{1,32}$/.test(result)) fail('Demand ID must contain digits only');
  return result;
}
function idsCsv(values) {
  return [...new Set(values.map(id))].sort((a, b) =>
    BigInt(a) < BigInt(b) ? -1 : BigInt(a) > BigInt(b) ? 1 : a.localeCompare(b)).join(',');
}
function canonical(value) {
  let current = path.resolve(value), suffix = [];
  while (!fs.existsSync(current)) {
    suffix.unshift(path.basename(current));
    const parent = path.dirname(current);
    if (parent === current) fail('Cannot resolve path');
    current = parent;
  }
  const result = path.join(fs.realpathSync.native(current), ...suffix);
  return process.platform === 'win32' ? result.toLowerCase() : result;
}
function assertDirectory(directory, projectRoot) {
  const relative = path.relative(canonical(projectRoot), canonical(directory));
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative) ||
      relative.split(path.sep).some(part => ['.git', '.agents', 'node_modules'].includes(part))) {
    fail('Session directory must stay inside the target project, outside capability/Git directories');
  }
}
function hash(value) { return crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex'); }
function writeAtomic(file, value) {
  const temporary = `${file}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, { flag: 'wx' });
    fs.renameSync(temporary, file);
  } finally {
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
  }
}
function load(directory) {
  const state = json(path.join(directory, 'session.json'));
  if (![SCHEMA, HIERARCHY_SCHEMA].includes(state.schema)) fail('Unsupported session schema');
  if (state.schema === HIERARCHY_SCHEMA) normalizeBindings(state.demands, { idField: 'id', parentField: 'parentId' });
  else if (hasBindings(state.demands, 'parentId')) fail('Legacy session cannot acquire hierarchy without a new scoped session');
  assertDirectory(directory, state.projectRoot);
  const observedScope = { projectRoot: state.projectRoot, deliveryActions: state.scope.deliveryActions, demands: state.demands.map(item => scopeItem(item, state.schema === HIERARCHY_SCHEMA)) };
  if (hash(state.scope) !== state.scopeHash || hash(observedScope) !== state.scopeHash) fail('Session scope changed; reconcile the mapping before continuing');
  return state;
}
function mutate(directory, operation) {
  const lock = path.join(directory, 'session.lock');
  let descriptor;
  try {
    descriptor = fs.openSync(lock, 'wx');
  } catch (error) {
    if (error.code === 'EEXIST') fail('Session metadata is busy; no action was performed');
    throw error;
  }
  try {
    const state = load(directory);
    const result = operation(state);
    state.updatedAt = now();
    writeAtomic(path.join(directory, 'session.json'), state);
    return result === undefined ? state : result;
  } finally {
    fs.closeSync(descriptor);
    fs.unlinkSync(lock);
  }
}
function scopeItem(item, hierarchical) {
  return { id: item.id, ...(item.demandKind ? {demandKind:item.demandKind} : {}), repositories: item.repositories, ...(hierarchical ? { parentId: item.parentId, codeBinding: item.codeBinding } : {}) };
}
function mode(item) { return item.codeBinding?.kind || 'own'; }
function codeOwner(state, item) { return mode(item) === 'parent' ? demand(state, { id: item.parentId }) : item; }
function acceptedSnapshot(state, item, input) {
  const owner = codeOwner(state, item);
  if (mode(item) === 'none' || !input || input.scopeHash !== state.scopeHash ||
      input.requirementCode !== item.id || input.codeOwnerRequirementCode !== owner.id || !/^[a-f0-9]{64}$/.test(input.contentHash || '')) {
    fail('Acceptance evidence snapshot differs from the accepted scope or code owner');
  }
  return { scopeHash: input.scopeHash, requirementCode: item.id, codeOwnerRequirementCode: owner.id, contentHash: input.contentHash,
    ...(input.evidenceRef === undefined ? {} : { evidenceRef: text(input.evidenceRef, 'evidenceRef') }) };
}
function compareEvidence(state, item, contentHash = codeOwner(state, item).delivery.commit.sourceContentHash) {
  const accepted = item.decision.snapshot;
  const status = !accepted ? 'unrecorded' : !contentHash ? 'not-compared' :
    accepted.contentHash === contentHash ? 'unchanged' : 'changed';
  const comparisonError = status === 'not-compared' ? codeOwner(state, item).delivery.commit.sourceComparisonError : undefined;
  return { status, ...(accepted ? { accepted } : {}), ...(contentHash ? { comparedContentHash: contentHash } : {}),
    ...(comparisonError ? { comparisonError } : {}) };
}
function captureEvidence(state, item, input = {}) {
  const owner = codeOwner(state, item);
  if (mode(item) === 'none') fail('No code belongs to this demand');
  const worktrees = input.worktrees ?? {};
  if (!worktrees || typeof worktrees !== 'object' || Array.isArray(worktrees) ||
      Object.entries(worktrees).some(([key, root]) => !owner.repositories.some(repo => repo.key === key) || typeof root !== 'string' || !root.trim())) {
    fail('Acceptance evidence worktrees must map repository keys to actual checkout roots');
  }
  const contentHash = sourceSnapshot(owner.repositories, worktrees);
  const snapshot = acceptedSnapshot(state, item, { scopeHash: state.scopeHash, requirementCode: item.id, codeOwnerRequirementCode: owner.id,
    contentHash, evidenceRef: input.evidenceRef });
  return { id: item.id, snapshot, comparison: compareEvidence(state, item, contentHash) };
}
function groupReady(state, item) {
  if (state.schema !== HIERARCHY_SCHEMA) return item.decision.status === 'passed';
  const root = item.parentId ? demand(state, { id: item.parentId }) : item;
  return state.demands.filter(entry => entry.id === root.id || entry.parentId === root.id).every(entry => entry.decision.status === 'passed');
}
function applicable(item, phase) { return mode(item) !== 'none' && !(mode(item) === 'parent' && ['commit', 'push'].includes(phase)); }
function codeReady(item) { return item.delivery.commit.status === 'succeeded' || (mode(item) === 'parent' && item.delivery.commit.status === 'inherited'); }
function pushReady(item) { return item.delivery.push.status === 'succeeded' || (mode(item) === 'parent' && item.delivery.push.status === 'inherited'); }
function gitFinished(state, item) { return codeReady(item) && (!state.scope.deliveryActions.includes('push') || pushReady(item)); }
function allReleaseTargetsPushed(item) {
  const targets = item.release?.repositories;
  return !!targets?.length && targets.every(target => target.status === 'succeeded' && target.receipt?.verified === true);
}
function releaseBlocked(item) {
  return item.delivery.push.status === 'blocked' || item.release?.repositories.some(repo => repo.status === 'blocked');
}
function releaseUncertain(item) {
  return item.release?.repositories.some(repo => ['running', 'unknown'].includes(repo.status));
}
function createCommitVerifier() {
  const outcomes = new Map();
  return (root, ref, sha) => {
    const key = JSON.stringify([canonical(root), ref, sha]);
    if (!outcomes.has(key)) {
      try {
        const result = realRepository.verifyRealCommits(root, ref, [sha]);
        outcomes.set(key, { result });
      } catch (error) {
        outcomes.set(key, { error });
      }
    }
    const outcome = outcomes.get(key);
    if (outcome.error) throw outcome.error;
    return outcome.result;
  };
}
function refreshReferences(state, verifyCommit) {
  for (const item of state.demands.filter(entry => state.schema === HIERARCHY_SCHEMA && mode(entry) === 'parent' && entry.delivery.commit.status === 'inherited')) {
    const parent = codeOwner(state, item);
    if (parent.delivery.commit.status !== 'succeeded' || !sameSelection(selection(item, state), selection(parent, state))) fail('Inherited commit differs from its verified parent receipt');
    if (state.scope.deliveryActions.includes('push') && parent.delivery.push.status === 'succeeded') {
      item.delivery.push = { status: 'inherited', sourceDemand: parent.id, records: parent.delivery.push.records, at: parent.delivery.push.at };
    }
  }
  for (const item of state.demands) {
    // Keep ownership of local settlement and BOS, but release the remote
    // publication slot once every target is confirmed.
    if (gitFinished(state, item) || allReleaseTargetsPushed(item)) item.publication = null;
    if (completed(state, item, verifyCommit)) { item.claim = null; item.publication = null; }
  }
}
function validateBosTarget(state, item, receipt) {
  if (state.schema !== HIERARCHY_SCHEMA) return;
  if (receipt?.requirementCode !== item.id || receipt?.codeOwnerRequirementCode !== codeOwner(state, item).id) fail('BOS receipt must identify the target demand and verified code owner');
  text(receipt.linkProject, 'BOS linkProject');
  if (item.delivery.bos.linkProject && receipt.linkProject !== item.delivery.bos.linkProject) fail('BOS associated project changed; preserve the prior result and reconcile the mapping');
}
function create(directory, input) {
  const projectRoot = path.resolve(text(input.projectRoot, 'projectRoot'));
  assertDirectory(directory, projectRoot);
  const actions = [...new Set(input.deliveryActions || [])];
  if (!actions.includes('commit') || actions.some(action => !ACTIONS.includes(action))) fail('Specify deliveryActions including commit');
  const seen = new Set(), repositories = new Map();
  const hierarchical = hasBindings(input.demands, 'parentId');
  const rows = (input.demands || []).map(item => ({ ...item, id: id(item.id), ...(Object.hasOwn(item, 'parentId') ? { parentId: item.parentId === null ? null : id(item.parentId) } : {}) }));
  const relations = hierarchical ? normalizeBindings(rows, { idField: 'id', parentField: 'parentId' }) : null;
  const demands = rows.map(item => {
    const relation = relations?.get(item.id), kind = relation?.codeBinding.kind || 'own';
    if (kind !== 'own' && Object.hasOwn(item, 'repositories')) fail('Inherited or no-code demands cannot duplicate repository ownership');
    if (item.demandKind !== undefined && !['standard','project'].includes(item.demandKind)) fail('demand-kind-invalid');
    const demandId = id(item.id);
    if (seen.has(demandId)) fail(`Duplicate demand: ${demandId}`);
    seen.add(demandId);
    const specs = (item.repositories || []).map(repo => {
      const key = text(repo.key, 'repository key'), root = path.resolve(text(repo.root, 'repository root'));
      const remote = repo.remote || null, ref = repo.ref || null;
      if (actions.includes('push') && (!remote || !/^refs\/heads\/[^\s]+$/.test(ref || ''))) fail('Push requires an explicit remote and branch ref');
      if (actions.includes('bos-log') && !/^refs\/heads\/[^\s]+$/.test(ref || '')) fail('BOS requires an explicit real repository target ref');
      const identity = { key, root, remote, ref };
      if (repositories.has(key) && hash(repositories.get(key)) !== hash(identity)) fail('Repository key maps to different targets');
      if ([...repositories.values()].some(old => old.key !== key && canonical(old.root) === canonical(root))) fail('Use one key per target repository');
      repositories.set(key, identity);
      const files = [...new Set(repo.files || [])];
      if (!files.length || files.some(file => typeof file !== 'string' || !file || path.posix.isAbsolute(file) || path.win32.isAbsolute(file) ||
          file.split(/[\\/]/).some(part => ['..', '.git', '.agents'].includes(part)))) fail('Provide exact repository-relative files');
      return { ...identity, files: files.sort() };
    });
    if ((kind === 'own' && !specs.length) || new Set(specs.map(repo => repo.key)).size !== specs.length) fail('Demand needs unique repository keys');
    const automatic = item.automatic || {};
    return {
      id: demandId, title: text(item.title, 'title'), repositories: specs,
      ...(item.demandKind ? {demandKind:item.demandKind} : {}),
      ...(hierarchical ? { parentId: relation.parent, codeBinding: relation.codeBinding } : {}),
      automatic: { status: automatic.status || 'not-verified', evidenceRefs: automatic.evidenceRefs || [], gaps: automatic.gaps || [] },
      decision: { status: 'pending', quote: null, at: null },
      claim: null, publication: null,
      delivery: { commit: { status: kind === 'none' ? 'not-applicable' : 'pending', records: [], ...(kind === 'none' ? { reason: relation.codeBinding.reason } : {}) },
        bos: { status: kind !== 'none' && actions.includes('bos-log') ? 'pending' : 'not-applicable', ...(kind === 'none' ? { reason: relation.codeBinding.reason } : {}) },
        push: { status: kind !== 'none' && actions.includes('push') ? 'pending' : 'not-applicable', records: [], ...(kind === 'none' ? { reason: relation.codeBinding.reason } : {}) } },
      history: []
    };
  });
  if (!demands.length) fail('No demands provided');
  const scope = { projectRoot, deliveryActions: actions, demands: demands.map(item => scopeItem(item, hierarchical)) };
  const state = { schema: hierarchical ? HIERARCHY_SCHEMA : SCHEMA, taskKind: 'business-demand', projectRoot, createdAt: now(), updatedAt: now(), scope, scopeHash: hash(scope), authorizations: {}, demands };
  fs.mkdirSync(directory, { recursive: true });
  const lock = path.join(directory, 'session.lock');
  const descriptor = fs.openSync(lock, 'wx');
  try {
    if (fs.existsSync(path.join(directory, 'session.json'))) fail('Session already exists; resume it instead');
    writeAtomic(path.join(directory, 'session.json'), state);
  } finally { fs.closeSync(descriptor); fs.unlinkSync(lock); }
  return state;
}
function human(input) {
  if (input.actor !== 'user') fail('A direct user statement is required');
  return text(input.quote, 'user quote');
}
function demand(state, input) {
  const item = state.demands.find(entry => entry.id === id(input.id));
  if (!item) fail('Demand is outside this session');
  return item;
}
function owned(state, input) {
  const item = demand(state, input);
  if (item.claim?.owner !== text(input.owner, 'owner')) fail('Demand is not claimed by this owner');
  return item;
}
function bosConfirmed(state, item, expected) {
  const bos = item.delivery.bos;
  const recorded = (bos.selection || []).map(record => ({ ...record,
    ref: record.ref || expected.find(entry => canonical(entry.repo) === canonical(record.repo))?.ref }));
  return bos.status === 'succeeded' && bos.resultCodes?.length > 0 && bos.resultCodes.every(code => code === '000') &&
    sameSelection(recorded, expected) && (state.schema !== HIERARCHY_SCHEMA ||
      (bos.requirementCode === item.id && bos.codeOwnerRequirementCode === codeOwner(state, item).id && typeof bos.linkProject === 'string' && bos.linkProject.trim().length > 0));
}
function completed(state, item, verifyCommit = createCommitVerifier()) {
  if (mode(item) === 'none') return item.decision.status === 'passed' && ['commit', 'bos', 'push'].every(phase => item.delivery[phase].status === 'not-applicable');
  const done = item.decision.status === 'passed' && codeReady(item) &&
    (!state.scope.deliveryActions.includes('bos-log') || item.delivery.bos.status === 'succeeded') &&
    (!state.scope.deliveryActions.includes('push') || pushReady(item));
  if (!done || !state.scope.deliveryActions.includes('bos-log')) return done;
  try {
    const expected = realSelection(state, item, verifyCommit);
    // Historical receipts retain their original fields, but must pass live
    // target verification too. Missing historical refs come from scoped specs.
    if (!bosConfirmed(state, item, expected)) return false;
    if (state.scope.deliveryActions.includes('push')) {
      const owner = codeOwner(state, item), pushes = item.delivery.push.records || [];
      if (pushes.length !== expected.length || new Set(pushes.map(record => record.key)).size !== pushes.length) return false;
      for (const record of pushes) {
        const spec = owner.repositories.find(repo => repo.key === record.key), commit = item.delivery.commit.records.find(entry => entry.key === record.key);
        if (!spec || !commit || record.commit !== commit.hash || record.remote !== spec.remote || record.ref !== spec.ref ||
          record.verified !== true || !/^[a-f0-9]{40}$/.test(record.remoteHash || '') ||
          (record.remoteHash !== commit.hash && record.containsVerified !== true)) return false;
      }
    }
    return mode(item) !== 'parent' ||
      (item.delivery.commit.sourceDemand === codeOwner(state, item).id && sameSelection(expected, realSelection(state, codeOwner(state, item), verifyCommit)));
  } catch { return false; }
}
function selection(item, state) {
  return item.delivery.commit.records.map(record => {
    const ref = record.ref || (state && codeOwner(state, item).repositories.find(repo => repo.key === record.key)?.ref);
    return { repo: record.repo, hash: record.hash, ...(ref ? { ref } : {}) };
  });
}
function sameSelection(a, b) {
  const normalize = list => (list || []).map(record => `${canonical(record.repo)}:${record.ref || ''}:${record.hash}`).sort();
  return JSON.stringify(normalize(a)) === JSON.stringify(normalize(b)) && a?.length === b?.length;
}
function realSelection(state, item, verifyCommit) {
  const owner = codeOwner(state, item), records = item.delivery.commit.records;
  if (!owner.repositories.length || records.length !== owner.repositories.length || new Set(records.map(record => record.key)).size !== records.length) fail('All real target repositories must have verified commits');
  return records.map(record => {
    const spec = owner.repositories.find(repo => repo.key === record.key);
    if (!spec || canonical(record.repo) !== canonical(spec.root) || (record.ref && record.ref !== spec.ref)) fail('BOS commit must come from the scoped real repository and target ref');
    const actual = verifyCommit(spec.root, spec.ref, record.hash);
    return { repo: actual.repo, ref: actual.ref, hash: actual.hashes[0] };
  });
}
function assertReviewedCommits(records, review) {
  if (!['passed','no-visible-impact'].includes(review?.result) || !review.evidence?.trim() ||
      !Array.isArray(review.commits) || review.commits.length !== records.length ||
      !records.every(record => review.commits.some(entry => entry.commit === record.hash && canonical(entry.root) === canonical(record.repo)))) {
    fail('i18n-review-required: acceptance needs the decision for the exact delivered commits');
  }
}
function commitReceipt(state, item, receipt, verifyCommit, candidate = false) {
  if (receipt?.status !== 'verified' || String(receipt.demand) !== item.id) fail('Use the verified official commit plan for this demand');
  const bos = state.scope.deliveryActions.includes('bos-log');
  const verifyTarget = !candidate && (bos || !!item.release);
  const records = (receipt.repositories || []).map(repo => {
    const key = verifyTarget ? item.repositories.find(spec => canonical(spec.root) === canonical(repo.root))?.key :
      Object.keys(item.claim.worktrees).find(name => canonical(item.claim.worktrees[name]) === canonical(repo.root));
    const spec = item.repositories.find(entry => entry.key === key);
    if (!spec || repo.execution?.status !== 'verified' || !/^[a-f0-9]{40}$/.test(repo.execution.commit || '')) fail('Commit repository/hash is not verified');
    if (JSON.stringify([...repo.files].sort()) !== JSON.stringify(spec.files)) fail('Commit files differ from accepted scope');
    if (!new RegExp('^[a-z]+\\(' + item.id + '\\):').test(repo.message || '')) fail('Commit message has a different demand ID');
    if (verifyTarget) {
      const actual = verifyCommit(spec.root, spec.ref, repo.execution.commit);
      return { key, repo: actual.repo, ref: actual.ref, hash: actual.hashes[0] };
    }
    return { key, repo: path.resolve(repo.root), hash: repo.execution.commit };
  });
  if (records.length !== item.repositories.length || new Set(records.map(record => record.key)).size !== records.length) fail('All target repositories must be verified');
  if (item.demandKind && item.demandKind !== receipt.kind) fail('demand-kind-mismatch');
  if (receipt.kind === 'standard' || bos) {
    assertReviewedCommits(records,receipt.i18nReview);
  } else if (receipt.kind !== 'project') fail('demand-kind-required');
  return records;
}
function gitOptions() {
  return { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], timeout: 30000,
    env: { ...process.env, GIT_NO_REPLACE_OBJECTS: '1', GIT_OPTIONAL_LOCKS: '0' } };
}
function releaseGit(repo, ...args) {
  return execFileSync('git', ['-C', repo, ...args], gitOptions()).trim();
}
function validateCandidateCheckout(spec, worktree, commit) {
  const common = root => canonical(path.resolve(root, releaseGit(root, 'rev-parse', '--git-common-dir')));
  const gitDir = root => canonical(releaseGit(root, 'rev-parse', '--absolute-git-dir'));
  const realGitDir = gitDir(spec.root);
  if (canonical(spec.root) === canonical(worktree) || canonical(releaseGit(spec.root, 'rev-parse', '--show-toplevel')) !== canonical(spec.root) ||
      realGitDir !== common(spec.root) || common(worktree) !== realGitDir || gitDir(worktree) === realGitDir ||
      canonical(releaseGit(worktree, 'rev-parse', '--show-toplevel')) !== canonical(worktree)) {
    fail('Release candidate must use an isolated worktree of the scoped real repository');
  }
  if (releaseGit(worktree, 'rev-parse', 'HEAD') !== commit) fail('Release candidate worktree HEAD differs from the verified commit');
  const ancestor = spawnSync('git', ['-C', spec.root, 'merge-base', '--is-ancestor', commit, spec.ref], gitOptions());
  if (ancestor.status !== 1) fail('Release candidate must be separate from an existing real local target ref');
}
function releasePlanHash(state, item) {
  const { kind, i18nReview, repositories } = item.release;
  return hash({ scopeHash: state.scopeHash, id: item.id, kind, i18nReview,
    repositories: repositories.map(({ status, receipt, evidenceRef, at, ...target }) => target) });
}
function assertReleasePlan(state, item, planHash = item.release?.planHash) {
  if (!item.release || !/^[a-f0-9]{64}$/.test(planHash || '') ||
      planHash !== item.release.planHash || planHash !== releasePlanHash(state, item)) fail('Frozen release plan changed');
  return item.release;
}
function prepareRelease(state, item, input, verifyCommit) {
  if (!item.publication || !groupReady(state, item) || mode(item) !== 'own' ||
      !state.scope.deliveryActions.includes('push') || item.delivery.commit.status !== 'pending' || item.delivery.push.status !== 'pending') {
    fail('Prepare an isolated release before recording any real commit or push');
  }
  const prior = item.release;
  if (prior) {
    assertReleasePlan(state, item, text(input.replacePlanHash, 'replacePlanHash'));
    if (releaseUncertain(item) || releaseBlocked(item)) fail('Reconcile the prior release attempt before replacing its candidate');
  }
  const { receipt, targets } = input;
  const records = commitReceipt(state, item, receipt, verifyCommit, true);
  if (!Array.isArray(targets) || targets.length !== records.length || new Set(targets.map(target => target?.key)).size !== records.length) {
    fail('Provide exactly one approved release target per scoped repository');
  }
  const { remoteFingerprint } = require('./publish-demand');
  const repositories = item.repositories.map(spec => {
    const { repo: worktree, hash: commit } = records.find(record => record.key === spec.key);
    const target = targets.find(entry => entry?.key === spec.key);
    if (!target || !/^[a-f0-9]{40}$/.test(target.base || '') || !/^[a-f0-9]{64}$/.test(target.remoteFingerprint || '')) {
      fail('Release requires the exact fetched base and remote fingerprint for ' + spec.key);
    }
    const previous = prior?.repositories.find(repo => repo.key === spec.key);
    if (previous?.status === 'succeeded') {
      if (canonical(previous.worktree) !== canonical(worktree) || previous.commit !== commit ||
          previous.base !== target.base || previous.remoteFingerprint !== target.remoteFingerprint) fail('A released target cannot be changed during replanning');
      return previous;
    }
    if (previous && previous.remoteFingerprint !== target.remoteFingerprint) fail('Replanning cannot change the approved remote');
    validateCandidateCheckout(spec, worktree, commit);
    if (remoteFingerprint(spec.root, spec.remote) !== target.remoteFingerprint || remoteFingerprint(worktree, spec.remote) !== target.remoteFingerprint) {
      fail('Configured remote differs from the approved release target');
    }
    const candidate = pushPlan({ repo: worktree, demand: item.id, kind: receipt.kind, remote: spec.remote, ref: spec.ref,
      commit, base: target.base, quote: state.authorizations.push.quote, files: spec.files });
    if (candidate.status !== 'ready') fail('Frozen release candidate must contain only its scoped outgoing commit');
    return { key: spec.key, repo: spec.root, worktree, remote: spec.remote, ref: spec.ref, base: target.base, commit,
      files: spec.files, remoteFingerprint: target.remoteFingerprint, status: 'prepared' };
  });
  const snapshots = state.demands.filter(row => row.decision.snapshot && codeOwner(state, row).id === item.id);
  if (snapshots.length) {
    const contentHash = committedSnapshot(item.repositories, records);
    if (snapshots.some(row => row.decision.snapshot.contentHash !== contentHash)) fail('Candidate content differs from the accepted source snapshot');
  }
  item.release = { kind: receipt.kind, repositories, ...(receipt.i18nReview ? { i18nReview: receipt.i18nReview } : {}) };
  item.release.planHash = releasePlanHash(state, item);
  item.history.push({ event: 'release', status: 'prepared', at: now() });
}
function releaseReceipt(record, target) {
  if (!record || record.key !== target.key || record.commit !== target.commit || record.remote !== target.remote || record.ref !== target.ref ||
      record.verified !== true || !/^[a-f0-9]{40}$/.test(record.remoteHash || '') ||
      (record.remoteHash !== target.commit && record.containsVerified !== true)) fail('Push receipt needs the exact target and independently verified remote containment');
  return { key: record.key, commit: record.commit, remote: record.remote, ref: record.ref, remoteHash: record.remoteHash, verified: true,
    ...(record.containsVerified === true ? { containsVerified: true } : {}) };
}
function recordRelease(state, item, input) {
  const release = assertReleasePlan(state, item, text(input.planHash, 'planHash'));
  const target = release.repositories.find(repo => repo.key === input.key);
  if (!target) fail('Release status must identify an exact prepared target');
  if (!['running', 'blocked', 'failed', 'unknown', 'succeeded'].includes(input.status)) fail('Unknown release status');
  if (target.status === 'succeeded') {
    if (input.status === 'succeeded' && JSON.stringify(releaseReceipt(input.receipt, target)) === JSON.stringify(target.receipt)) return;
    fail('Release target already has a verified push receipt');
  }
  if (!item.publication) fail('Acquire publication ownership for the exact prepared release target');
  if (input.status === 'running' && (!['prepared', 'failed'].includes(target.status) || release.repositories.some(repo => repo.status === 'running'))) {
    fail('Release attempt already running or needs independent remote readback before retry');
  }
  if (target.status === 'blocked' || (input.status === 'blocked' && !['prepared', 'failed'].includes(target.status))) {
    fail('A blocked release requires an explicit resume or a host denial before the command began');
  }
  if (input.status === 'unknown' && !['running', 'unknown'].includes(target.status)) fail('No release attempt to reconcile');
  const evidenceRef = ['blocked', 'failed', 'unknown'].includes(input.status) ? text(input.evidenceRef, 'release evidenceRef') : undefined;
  const receipt = input.status === 'succeeded' ? releaseReceipt(input.receipt, target) : undefined;
  const at = now();
  Object.assign(target, { status: input.status, at });
  if (receipt) target.receipt = receipt;
  if (evidenceRef) target.evidenceRef = evidenceRef;
  else delete target.evidenceRef;
  item.history.push({ event: 'release', key: target.key, status: input.status, at, ...(evidenceRef ? { evidenceRef } : {}) });
  if (releaseBlocked(item) && !releaseUncertain(item)) {
    item.claim = null; item.publication = null;
  }
}
function finishRelease(state, item, input, verifyCommit) {
  const release = assertReleasePlan(state, item, text(input.planHash, 'planHash'));
  if (!allReleaseTargetsPushed(item)) fail('Verify every prepared commit on the remote before settling the real delivery');
  if (!codeReady(item)) {
    const i18nReview = release.i18nReview && { ...release.i18nReview,
      commits: release.repositories.map(target => ({ root: target.repo, commit: target.commit })) };
    const receipt = { status: 'verified', demand: item.id, kind: release.kind, i18nReview,
      repositories: release.repositories.map(target => ({ root: target.repo, files: target.files,
        message: releaseGit(target.repo, 'show', '-s', '--format=%B', target.commit),
        execution: { status: 'verified', commit: target.commit } })) };
    applyCore(state, 'record', { id: item.id, owner: input.owner, phase: 'commit', status: 'succeeded', receipt }, verifyCommit);
  }
  if (!pushReady(item)) {
    const receipt = { repositories: release.repositories.map(target => target.receipt) };
    applyCore(state, 'record', { id: item.id, owner: input.owner, phase: 'push', status: 'succeeded', receipt }, verifyCommit);
  }
}
function applyCore(state, command, input, verifyCommit) {
  if (command === 'authorize') {
    const quote = human(input), actions = input.actions || [];
    if (!actions.length || actions.some(action => !state.scope.deliveryActions.includes(action))) fail('Authorization actions differ from session scope');
    for (const action of actions) state.authorizations[action] = { quote, actor: 'user', at: now(), scopeHash: state.scopeHash };
    return state;
  }
  if (command === 'decide') {
    const item = demand(state, input), quote = human(input);
    if (!['passed', 'failed', 'deferred'].includes(input.status)) fail('Invalid human verdict');
    if (item.decision.status === input.status) return state;
    const root = state.schema === HIERARCHY_SCHEMA && item.parentId ? demand(state, { id: item.parentId }) : item;
    const related = state.schema === HIERARCHY_SCHEMA ? state.demands.filter(entry => entry.id === root.id || entry.parentId === root.id) : [item];
    if (related.some(entry => entry.claim || entry.release || entry.delivery.commit.records.length)) fail('Delivery has started; preserve receipts and reconcile a revised demand explicitly');
    if (input.snapshot !== undefined && input.status !== 'passed') fail('Source snapshot only applies to a passed decision');
    const snapshot = input.snapshot === undefined ? undefined : acceptedSnapshot(state, item, input.snapshot);
    item.decision = { status: input.status, quote, at: now(), ...(snapshot ? { snapshot } : {}) };
    item.history.push({ event: 'user-decision', status: input.status, at: now(), ...(snapshot ? { snapshot } : {}) });
    return state;
  }
  if (command === 'claim') {
    const item = demand(state, input), owner = text(input.owner, 'owner');
    if (item.decision.status !== 'passed') fail('Only a human-passed demand can be delivered');
    if (completed(state, item, verifyCommit)) fail('Demand is already delivered');
    if (releaseBlocked(item) && input.resume !== true) fail('Push is blocked; resume explicitly after the approval issue is resolved');
    if (!groupReady(state, item)) fail('All related child demands must pass human acceptance before shared delivery');
    if (mode(item) === 'parent' && codeOwner(state, item).delivery.commit.status !== 'succeeded') fail('Wait for the verified parent commit; do not create a child commit');
    if (item.claim) {
      if (item.claim.owner === owner) {
        for (const [key, root] of Object.entries(input.worktrees || {})) {
          if (!item.claim.worktrees[key] || canonical(item.claim.worktrees[key]) !== canonical(root)) fail('Claimed worktree changed; resume the recorded checkout');
        }
        return state;
      }
      fail('Demand is already claimed by another owner');
    }
    if (Object.keys(input.worktrees || {}).some(key => !item.repositories.some(repo => repo.key === key))) fail('Unknown worktree repository key');
    const worktrees = {};
    for (const repo of item.repositories) {
      const saved = item.release?.repositories.find(target => target.key === repo.key);
      const previous = saved && (saved.status !== 'succeeded' || fs.existsSync(saved.worktree)) ? saved.worktree : undefined;
      worktrees[repo.key] = path.resolve(input.worktrees?.[repo.key] || previous || repo.root);
      if (previous && canonical(worktrees[repo.key]) !== canonical(previous)) fail('Prepared release worktree changed; resume the recorded checkout');
      if (!fs.existsSync(worktrees[repo.key])) fail('Prepare the actual worktree before claiming it');
      for (const other of state.demands.filter(entry => entry.id !== item.id && !gitFinished(state, entry))) {
        const occupied = other.claim ? Object.values(other.claim.worktrees) : [];
        const frozen = other.release?.repositories.map(target => target.worktree) || [];
        if ([...occupied, ...frozen].some(root => canonical(root) === canonical(worktrees[repo.key]))) fail('Worktree is already in use; use an isolated checkout');
      }
    }
    if (new Set(Object.values(worktrees).map(canonical)).size !== Object.values(worktrees).length) fail('Use a distinct worktree for each repository');
    item.claim = { owner, worktrees, at: now() };
    if (input.resume === true) {
      for (const target of item.release?.repositories || []) if (target.status === 'blocked') target.status = 'prepared';
    }
    return state;
  }
  if (command === 'publish') {
    const item = owned(state, input);
    if (!groupReady(state, item)) fail('Shared acceptance group is not ready');
    if (gitFinished(state, item) || allReleaseTargetsPushed(item)) return state;
    for (const action of state.scope.deliveryActions.filter(action => action !== 'bos-log')) {
      if (state.authorizations[action]?.scopeHash !== state.scopeHash) fail(`Missing scoped authorization: ${action}`);
    }
    for (const other of state.demands.filter(entry => entry.publication && entry.id !== item.id)) {
      if (other.repositories.some(a => item.repositories.some(b => canonical(a.root) === canonical(b.root) && a.remote === b.remote && a.ref === b.ref))) fail('Publication is busy; prepare independently and wait before commit/push');
    }
    item.publication = { owner: item.claim.owner, at: now() };
    return state;
  }
  if (['prepare-release', 'record-release', 'settle-release'].includes(command)) {
    const item = owned(state, input);
    if (command === 'prepare-release') prepareRelease(state, item, input, verifyCommit);
    if (command === 'record-release') recordRelease(state, item, input);
    if (command === 'settle-release') finishRelease(state, item, input, verifyCommit);
    return state;
  }
  if (command === 'inherit') {
    const item = owned(state, input);
    if (state.schema !== HIERARCHY_SCHEMA || mode(item) !== 'parent' || !item.publication || !groupReady(state, item)) fail('Only a published accepted child can inherit its parent commit');
    if (item.delivery.commit.status !== 'pending') fail('Parent commit reference already recorded; resume the next phase');
    const parent = codeOwner(state, item);
    if (parent.delivery.commit.status !== 'succeeded' || !selection(parent).length) fail('A verified parent commit is required');
    if (state.scope.deliveryActions.includes('bos-log')) realSelection(state, parent, verifyCommit);
    item.delivery.commit = { status: 'inherited', sourceDemand: parent.id, records: parent.delivery.commit.records.map(record => ({ ...record,
      ...(state.scope.deliveryActions.includes('bos-log') ? { ref: parent.repositories.find(repo => repo.key === record.key).ref } : {}) })), at: now() };
    item.history.push({ event: 'inherit-commit', sourceDemand: parent.id, at: now() });
    return state;
  }
  if (command === 'release') {
    const item = owned(state, input);
    const untouched = item.delivery.commit.status === 'pending' && !item.delivery.commit.records.length;
    if ((!untouched && !releaseBlocked(item) && !allReleaseTargetsPushed(item)) || releaseUncertain(item) || ['running', 'unknown'].includes(item.delivery.bos.status)) {
      fail('Keep delivery ownership until the recorded side effects are reconciled');
    }
    item.claim = null; item.publication = null;
    return state;
  }
  if (command === 'reconcile-bos') {
    const item = owned(state, input);
    if (item.delivery.bos.status !== 'unknown') fail('No unknown BOS result to reconcile');
    let reconciliation;
    if (input.status === 'succeeded') {
      validateBosTarget(state, item, input.receipt);
      if (!sameSelection(input.receipt?.select, realSelection(state, item, verifyCommit))) fail('Reconciled BOS result must identify the exact commits and real target refs');
    }
    if (input.actor === 'agent' && input.status === 'succeeded') {
      if (input.verification?.source !== 'bos-readback' || input.receipt?.submitted !== true) fail('Agent reconciliation needs an authoritative BOS readback receipt');
      reconciliation = { actor: 'agent', source: 'bos-readback', evidenceRef: text(input.verification.evidenceRef, 'readback evidenceRef'), at: now() };
    } else reconciliation = { actor: 'user', quote: human(input), at: now() };
    if (input.status === 'not-submitted') item.delivery.bos = { ...item.delivery.bos, status: 'pending', reconciliation };
    else if (input.status === 'succeeded') {
      if (input.receipt?.submitted !== true || input.receipt?.resultCodes?.some(code => code !== '000') || !input.receipt?.resultCodes?.length) fail('Reconciled BOS result must identify the exact commits and success codes');
      item.delivery.bos = { status: 'succeeded', selection: realSelection(state, item, verifyCommit), resultCodes: [...input.receipt.resultCodes], reconciliation, ...(state.schema === HIERARCHY_SCHEMA ? { requirementCode: item.id, codeOwnerRequirementCode: codeOwner(state, item).id, linkProject: input.receipt.linkProject } : {}) };
    } else fail('Choose not-submitted or succeeded');
    item.history.push({ event: 'reconcile-bos', status: item.delivery.bos.status, at: now() });
    if (completed(state, item, verifyCommit)) { item.claim = null; item.publication = null; }
    return state;
  }
  if (command !== 'record') fail('Unknown mutation command');
  const item = owned(state, input), phase = input.phase;
  if (input.durationMs !== undefined && (!Number.isFinite(input.durationMs) || input.durationMs < 0)) fail('durationMs must be finite and non-negative');
  if (!PHASES.includes(phase) || !['running', 'failed', 'unknown', 'succeeded', 'blocked'].includes(input.status)) fail('Invalid delivery phase/status');
  const action = phase === 'bos' ? 'bos-log' : phase;
  if (!state.scope.deliveryActions.includes(action)) fail('Phase is outside the requested delivery actions');
  if (state.authorizations[action]?.scopeHash !== state.scopeHash) fail(`Missing scoped authorization: ${action}`);
  if (!applicable(item, phase)) fail('Phase is not applicable; shared commit/push must be referenced from the parent');
  const settlingRelease = phase !== 'bos' && input.status === 'succeeded' && allReleaseTargetsPushed(item);
  if (!item.publication && !settlingRelease && !(phase === 'bos' && gitFinished(state, item))) fail('Acquire publication ownership before side effects');
  if (!groupReady(state, item)) fail('All related child demands must pass before delivery');
  if (item.release) {
    assertReleasePlan(state, item);
    if (phase === 'bos' ? !gitFinished(state, item) : !allReleaseTargetsPushed(item) || input.status !== 'succeeded') {
      fail('Verify the frozen release on the remote before recording formal delivery');
    }
  }
  if (phase !== 'commit' && !codeReady(item)) fail('Commit verification must finish first');
  if (state.scope.deliveryActions.includes('bos-log') && ['bos', 'push'].includes(phase) && ['running', 'succeeded'].includes(input.status)) {
    const actual = realSelection(state, item, verifyCommit);
    if (mode(item) === 'parent' && !sameSelection(actual, realSelection(state, codeOwner(state, item), verifyCommit))) fail('Inherited real commits differ from the parent');
  }
  const previous = item.delivery[phase];
  if (input.status === 'blocked') {
    if (phase !== 'push' || previous.status !== 'running' || ['running', 'unknown'].includes(item.delivery.bos.status)) {
      fail('An approval denial can release only a pending push whose command did not start, with no in-flight or unknown BOS write');
    }
    const at = now(), evidenceRef = text(input.evidenceRef, 'approval denial evidenceRef');
    item.delivery.push = { ...previous, status: 'blocked', at, evidenceRef };
    item.history.push({ event: 'push', status: 'blocked', at, evidenceRef });
    item.publication = null;
    item.claim = null;
    return state;
  }
  if (phase === 'push' && ['running','succeeded'].includes(input.status) &&
      (item.demandKind === 'standard' || item.delivery.commit.kind === 'standard' || state.scope.deliveryActions.includes('bos-log'))) {
    assertReviewedCommits(item.delivery.commit.records,item.delivery.commit.i18nReview);
  }
  if (phase === 'commit' && previous.status === 'succeeded' && !previous.i18nReview && input.status === 'succeeded' && input.receipt?.i18nReview) {
    const records = commitReceipt(state, item, input.receipt, verifyCommit);
    if (!sameSelection(records.map(r => ({repo:r.repo,hash:r.hash,ref:r.ref})), selection(item))) fail('Commit selection changed during i18n review');
    previous.i18nReview = input.receipt.i18nReview;
    previous.kind = input.receipt.kind;
    return state;
  }
  if (previous.status === 'succeeded') fail('Phase already succeeded; do not repeat the external action');
  if (phase === 'bos' && ['running', 'unknown'].includes(previous.status) && input.status === 'running') fail('BOS may already have been written; reconcile before retry');
  if (phase === 'bos' && previous.status === 'unknown') fail('Reconcile unknown BOS results explicitly');
  const demandKind = item.demandKind || item.delivery.commit.kind || (state.scope.deliveryActions.includes('bos-log') ? 'standard' : 'project');
  if (phase === 'push' && input.status === 'running' && demandKind === 'standard') {
    const pushedKeys = new Set((previous.records || []).map(record => record.key));
    for (const spec of item.repositories.filter(repo => !pushedKeys.has(repo.key))) {
      const record = item.delivery.commit.records.find(entry => entry.key === spec.key);
      const expectedRepo = state.scope.deliveryActions.includes('bos-log') ? spec.root : item.claim.worktrees?.[spec.key];
      if (!record || !expectedRepo || canonical(record.repo) !== canonical(expectedRepo)) fail('Push needs the verified commit from the scoped repository');
      verifyStandardCommitMessage(record.repo, record.hash, item.id);
    }
  }
  if (phase === 'bos' && input.status === 'running') {
    validateBosTarget(state, item, input.receipt);
    if (!sameSelection(input.receipt?.select, realSelection(state, item, verifyCommit))) fail('BOS request must use the exact verified commit selection and real target refs');
    if (state.schema === HIERARCHY_SCHEMA) previous.linkProject = input.receipt.linkProject;
  }
  if (input.status === 'succeeded') {
    if (phase === 'commit') {
      const records = commitReceipt(state, item, input.receipt, verifyCommit);
      if (item.release && (item.release.kind !== input.receipt.kind || records.some(record =>
        !item.release.repositories.some(target => target.key === record.key && target.commit === record.hash)))) fail('Formal commit differs from the frozen published candidate');
      const hasSnapshot = state.demands.some(row => row.decision.snapshot && codeOwner(state, row).id === item.id);
      let sourceContentHash, sourceComparisonError;
      if (hasSnapshot) {
        try { sourceContentHash = committedSnapshot(item.repositories, records); }
        catch (error) { sourceComparisonError = error.message.split('\n')[0]; }
      }
      item.delivery.commit = { status: 'succeeded', records, kind: input.receipt.kind,
        ...(input.receipt.i18nReview ? { i18nReview: input.receipt.i18nReview } : {}),
        ...(sourceContentHash ? { sourceContentHash } : {}),
        ...(sourceComparisonError ? { sourceComparisonError } : {}), at: now() };
    }
    if (phase === 'bos') {
      validateBosTarget(state, item, input.receipt);
      if (!sameSelection(input.receipt?.select, realSelection(state, item, verifyCommit)) || !input.receipt?.submitted ||
          !input.receipt?.resultCodes?.length || input.receipt.resultCodes.some(code => code !== '000')) fail('BOS receipt must confirm the exact verified commit selection');
      item.delivery.bos = { status: 'succeeded', selection: realSelection(state, item, verifyCommit), resultCodes: [...input.receipt.resultCodes], at: now(), ...(input.evidenceRef ? { evidenceRef: text(input.evidenceRef, 'evidenceRef') } : {}),
        ...(state.schema === HIERARCHY_SCHEMA ? { requirementCode: item.id, codeOwnerRequirementCode: codeOwner(state, item).id, linkProject: input.receipt.linkProject } : {}) };
    }
    if (phase === 'push') {
      const records = [...(previous.records || [])];
      for (const record of input.receipt?.repositories || []) {
        const commit = item.delivery.commit.records.find(entry => entry.key === record.key);
        const repo = item.repositories.find(entry => entry.key === record.key);
        if (!commit || record.commit !== commit.hash || record.remote !== repo.remote || record.ref !== repo.ref ||
            record.verified !== true || !/^[a-f0-9]{40}$/.test(record.remoteHash || '') ||
            (record.remoteHash !== commit.hash && record.containsVerified !== true)) fail('Push receipt needs the exact target and independently verified remote containment');
        if (item.release) {
          const target = item.release.repositories.find(entry => entry.key === record.key);
          if (!target || JSON.stringify(releaseReceipt(record, target)) !== JSON.stringify(target.receipt)) fail('Formal push receipt differs from the verified release result');
        }
        const old = records.find(entry => entry.key === record.key);
        if (old && JSON.stringify(old) !== JSON.stringify(record)) fail('Conflicting push receipt');
        if (!old) records.push(record);
      }
      if (!records.length) fail('No verified push receipt');
      item.delivery.push = { status: records.length === item.repositories.length ? 'succeeded' : 'partial', records, at: now() };
    }
  } else {
    item.delivery[phase] = { ...previous, status: input.status, at: now() };
    if (input.evidenceRef) item.delivery[phase].evidenceRef = text(input.evidenceRef, 'evidenceRef');
  }
  item.history.push({ event: phase, status: item.delivery[phase].status, at: now(), ...(input.durationMs === undefined ? {} : { durationMs: input.durationMs }) });
  if (completed(state, item, verifyCommit)) { item.claim = null; item.publication = null; }
  return state;
}
function apply(state, command, input) {
  // Reclaim legacy Git leases before checking another publisher; receipt and
  // inherited-reference validation still runs after each successful mutation.
  for (const item of state.demands) if (gitFinished(state, item) || allReleaseTargetsPushed(item)) item.publication = null;
  const verifyCommit = createCommitVerifier();
  const result = applyCore(state, command, input, verifyCommit);
  refreshReferences(state, verifyCommit);
  return result;
}
function readyForClaim(state, item, verifyCommit = createCommitVerifier()) {
  return item.decision.status === 'passed' && groupReady(state, item) && !completed(state, item, verifyCommit) && !item.claim &&
    !releaseBlocked(item) &&
    (mode(item) !== 'parent' || codeOwner(state, item).delivery.commit.status === 'succeeded');
}
function summarize(state, kind = 'accepted', includeGroup = true) {
  if (!['accepted', 'delivered', 'failed', 'deferred', 'pending'].includes(kind)) fail('Unknown summary kind');
  const needsGroup = includeGroup && state.schema === HIERARCHY_SCHEMA;
  const delivered = new Set();
  if (kind === 'delivered' || needsGroup) {
    const verifyCommit = createCommitVerifier();
    for (const item of state.demands) {
      if (completed(state, item, verifyCommit)) delivered.add(item.id);
    }
  }
  const demands = kind === 'delivered'
    ? state.demands.filter(item => delivered.has(item.id))
    : state.demands.filter(item => item.decision.status === (kind === 'accepted' ? 'passed' : kind));
  const csv = idsCsv(demands.map(item => item.id));
  const verification = includeGroup ? demands.filter(item => item.decision.snapshot).map(item => ({ id: item.id, ...compareEvidence(state, item) })) : [];
  return { kind, count: demands.length, ids: csv ? csv.split(',') : [], csv, deliveryActions: state.scope.deliveryActions,
    ...(verification.length ? { verification } : {}),
    ...(needsGroup ? { groupCompletion: state.demands.filter(item => !item.parentId).map(root => {
      const members = state.demands.filter(item => item.id === root.id || item.parentId === root.id);
      return { id: root.id, ids: members.map(item => item.id), completed: members.every(item => delivered.has(item.id)) };
    }) } : {}) };
}
function render(state, kind = 'accepted', format = 'markdown') {
  const result = summarize(state, kind, format === 'json');
  if (format === 'json') return JSON.stringify(result, null, 2);
  if (format === 'csv') return result.csv;
  if (format !== 'markdown') fail('Unknown report format');
  const labels = { accepted: '验收通过', delivered: '已完成约定交付', failed: '验收不通过', deferred: '暂缓', pending: '待用户验收结论' };
  if (kind === 'delivered' && state.scope.deliveryActions.includes('bos-log') && state.scope.deliveryActions.includes('push')) labels.delivered = '已完整交付';
  const heading = `${labels[kind]}共 **${result.count} 条**：`;
  return result.count ? `${heading}\n\n\`\`\`text\n${result.csv}\n\`\`\`` : `${heading}暂无。`;
}
function main(argv = process.argv.slice(2)) {
  try {
    if (argv[0] === '--help') { process.stdout.write('acceptance-session.js <init|authorize|decide|claim|publish|prepare-release|record-release|settle-release|inherit|record|reconcile-bos|release|status|next|report|capture-evidence> --directory <project task dir> [--input-file file|--stdin] [--id demand] [--kind accepted|delivered|failed|deferred|pending] [--format markdown|json|csv]\n'); return 0; }
    const command = argv.shift(), options = {};
    while (argv.length) {
      const key = argv.shift();
      if (key === '--stdin') options.stdin = true;
      else if (['--directory', '--input-file', '--kind', '--format', '--id'].includes(key) && argv.length) options[key.slice(2)] = argv.shift();
      else fail('Unknown argument; use command --directory <project task dir> [--input-file file|--stdin]');
    }
    const directory = path.resolve(text(options.directory, 'directory'));
    if (command === 'report') { process.stdout.write(`${render(load(directory), options.kind, options.format)}\n`); return 0; }
    if (command === 'next') {
      const state = load(directory);
      const verifyCommit = createCommitVerifier();
      const candidates = state.demands.filter(item => readyForClaim(state, item, verifyCommit)).sort((a,b) => a.decision.at.localeCompare(b.decision.at));
      process.stdout.write(JSON.stringify({ next: candidates[0] || null }, null, 2) + '\n'); return 0;
    }
    if (command === 'status' && options.id) {
      const state = load(directory), item = demand(state, { id: options.id });
      const result = { scopeHash: state.scopeHash, authorizations: state.authorizations, demand: item,
        ...(item.decision.snapshot ? { verification: compareEvidence(state, item) } : {}) };
      process.stdout.write(JSON.stringify(result, null, 2) + '\n'); return 0;
    }
    if (command === 'capture-evidence') {
      if (options.stdin && options['input-file']) fail('Choose one structured input source');
      const input = options.stdin ? JSON.parse(fs.readFileSync(0, 'utf8').replace(/^\uFEFF/, '')) :
        options['input-file'] ? json(options['input-file']) : {};
      const state = load(directory);
      const result = captureEvidence(state, demand(state, { id: options.id }), input);
      process.stdout.write(JSON.stringify(result, null, 2) + '\n'); return 0;
    }
    if (command === 'status') { process.stdout.write(`${JSON.stringify(load(directory), null, 2)}\n`); return 0; }
    if (!!options.stdin === !!options['input-file']) fail('Choose --input-file or --stdin for structured input');
    const input = options.stdin ? JSON.parse(fs.readFileSync(0, 'utf8').replace(/^\uFEFF/, '')) : json(options['input-file']);
    const state = command === 'init' ? create(directory, input) : mutate(directory, state => apply(state, command, input));
    process.stdout.write(`${JSON.stringify(state, null, 2)}\n`);
    return 0;
  } catch (error) { process.stderr.write(`${error.message}\n`); return 1; }
}
module.exports = { create, load, mutate, apply, completed, selection, idsCsv, summarize, render, readyForClaim, assertReleasePlan, main };
if (require.main === module) process.exitCode = main();
