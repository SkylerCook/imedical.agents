#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { check: checkEvidence, isMockSelfTest, readRecordedSuite, worktreeFingerprint } = require("./validation-evidence.js");
const { initializeNight, validateNightItems, updateNight, gateNight, currentSources, nightCompletionIssues } = require("./lib/night-dispatch.js");

const SCHEMA_VERSION = "2.0";
const MUTABLE_SCHEMAS = new Set(["2.0", "2.1"]);
const nightContract = require("./lib/night-contract");
const nightPlan = require("./lib/night-plan");
const hashText = value => crypto.createHash("sha256").update(value).digest("hex");
const MANIFEST_NAME = "00-run-manifest.json";
const EVENT_NAME = "events.jsonl";
const LEGACY_SCHEMAS = new Set(["1.0", "1.1", "1.2"]);
const MUTATING_COMMANDS = new Set(["init", "next", "ack", "result", "message", "transition", "night-record"]);
const LAUNCH_ACTIONS = new Set(["spawn-subagent", "create-session"]);
const TERMINAL_WORK = new Set(["completed", "failed", "skipped"]);
const MOCK_SELF_TEST_POLICY = "required-v1";
const AUTHORIZATION_KEYS = ["collaborationPlan", "remoteWrite", "commit", "merge", "push", "deploy", "feedbackWrite"];
const TASK_KINDS = new Set(["business-demand", "framework-maintenance", "other"]);
const ADAPTER_ACTIONS = { serial: "run-serial", subagent: "spawn-subagent", session: "create-session", "codex-session": "create-session", human: "request-human" };
function hasWrites(manifest) {
  return (nightContract.strict(manifest) ? manifest.workItems : [...manifest.workItems, ...manifest.participants]).some(item => item.writeScopes.length);
}

function scopeContains(manifest, parent, scope) {
  return nightContract.strict(manifest) ? nightContract.contains(parent, scope) : parent === "." || scope === parent || scope.startsWith(`${parent}/`);
}

function sameRepository(manifest, left, right) {
  if (!left || !right || !path.isAbsolute(left) || !path.isAbsolute(right)) return false;
  return nightContract.strict(manifest) ? nightContract.physical(left) === nightContract.physical(right) : path.resolve(left) === path.resolve(right);
}

function coversWrite(manifest, saved, root, scope) {
  return sameRepository(manifest, root, saved.repoRoot) && saved.scopes.some(parent => scopeContains(manifest, parent, scope));
}

function mockSelfTestTargets(manifest) {
  if (manifest.taskKind !== "business-demand" || manifest.orchestration.mockSelfTestPolicy !== MOCK_SELF_TEST_POLICY) return [];
  const work = manifest.workItems.filter(item => item.writeScopes.length && (!item.night?.phase || item.night.phase === "implementation"));
  const uncovered = manifest.night ? [] : manifest.participants
    .filter(participant => participant.writeScopes.length)
    .map(participant => ({ ...participant, ownerId: participant.id }))
    .filter(participant => !work.some(item => item.ownerId === participant.id && sameRepository(manifest,
      nightContract.repositoryRoot(manifest, item), nightContract.repositoryRoot(manifest, participant))));
  return [...work, ...uncovered].filter(item => !item.selfTestNotApplicable &&
    !(item.status === "skipped" && item.night?.skipReason === "source-missing" && item.night.handoffRef)).flatMap(item => {
    const root = nightContract.repositoryRoot(manifest, item);
    return item.writeScopes.map(scope => ({ id: item.id, demand: item.night?.demandId, root, scope }));
  });
}

function hasBoundMockSelfTest(saved) {
  if (!saved.mockSelfTest) return false;
  try {
    const { saved: latest } = readRecordedSuite(saved.repoRoot, { suite: saved.suite, evidenceFile: saved.mockSelfTest.evidenceFile });
    return latest?.status === "passed" && hash(latest) === saved.mockSelfTest.receiptHash;
  } catch {
    return false;
  }
}

function mockSelfTestIssues(manifest, targets = mockSelfTestTargets(manifest)) {
  if (!targets.length) return [];
  const snapshots = (manifest.verification.evidenceSnapshots || []).filter(hasBoundMockSelfTest);
  return targets.filter(({ demand, root, scope }) => !snapshots.some(saved =>
    (!demand || saved.mockSelfTest.demands.includes(String(demand))) && coversWrite(manifest, saved, root, scope)))
    .map(({ id, scope }) => `mock self-test execution evidence required for ${id}:${scope}`);
}

function verificationIssues(manifest) {
  const issues = [];
  const verification = manifest.verification;
  if (verification.status !== "passed" || verification.verifiedThroughSequence < verification.lastMutationSequence) issues.push("stale or missing verification");
  const snapshots = verification.evidenceSnapshots || [];
  if (hasWrites(manifest) && !snapshots.length) issues.push("write scopes require verification fingerprint evidence");
  for (const saved of snapshots) {
    try {
      const current = worktreeFingerprint(saved.repoRoot, saved.scopes);
      if (current.fingerprint !== saved.fingerprint) issues.push(`verification fingerprint changed: ${saved.repoRoot}`);
    } catch (error) { issues.push(`verification fingerprint unavailable: ${error.message}`); }
  }
  return issues;
}

function completionIssues(manifest) {
  const issues = [...verificationIssues(manifest), ...mockSelfTestIssues(manifest), ...nightCompletionIssues(manifest)];
  for (const action of manifest.actions.filter(a => LAUNCH_ACTIONS.has(a.type) && a.result?.status === "succeeded" && a.status !== "cancelled")) {
    if (!action.completionResult || action.completionResult.status === "blocked") issues.push(`unconsumed execution result: ${action.id}`);
  }
  if (!manifest.orchestration.resultLifecycle && manifest.actions.some(a => LAUNCH_ACTIONS.has(a.type) && a.result?.status === "succeeded")) issues.push("legacy launch completion lacks independently consumed result evidence");
  if (manifest.workItems.some(item => !TERMINAL_WORK.has(item.status))) issues.push("unfinished work items");
  if (manifest.workItems.some(item => item.status === "failed")) issues.push("failed work items cannot complete successfully");
  if (manifest.actions.some(item => !["acknowledged", "failed", "cancelled"].includes(item.status))) issues.push("pending or blocked actions");
  if (manifest.taskKind === "business-demand" && manifest.acceptance.status !== "accepted") issues.push("business-demand requires accepted state");
  if (manifest.taskKind === "business-demand" && !["completed", "skipped"].includes(manifest.feedbackDecision.reviewState)) issues.push("feedback decision is pending");
  if (manifest.taskKind === "framework-maintenance" && manifest.maintenance.status !== "maintenance-complete") issues.push("framework-maintenance requires maintenance-complete state");
  return issues;
}

function captureVerification(manifest, options) {
  if (!options.verificationFile) {
    if (hasWrites(manifest)) fail("write scopes require --verification-file <evidence bindings json>");
    return [];
  }
  const bindings = readJson(path.resolve(options.verificationFile));
  if (!Array.isArray(bindings) || !bindings.length) fail("verification bindings must be a nonempty array");
  const snapshots = bindings.map(binding => {
    if (!binding.repoRoot || !binding.suite || !binding.evidenceFile) fail("verification binding requires repoRoot, suite and evidenceFile");
    const repoRoot = path.resolve(binding.repoRoot);
    const result = checkEvidence(repoRoot, binding);
    if (!result.reusable) fail(`verification evidence is not reusable: ${result.reason}`);
    const execution = result.saved.execution;
    return { repoRoot, suite: binding.suite, command: result.saved.command, ...result.current,
      ...(isMockSelfTest(result.saved) ? { mockSelfTest: { cases: execution.cases, demands: execution.demands, evidenceFile: result.evidenceFile, receiptHash: hash(result.saved) } } : {}) };
  });
  for (const item of nightContract.strict(manifest) ? manifest.workItems : [...manifest.workItems, ...manifest.participants.map(value => ({ ...value, ownerId: value.id }))]) {
    for (const scope of item.writeScopes) {
      const root = nightContract.repositoryRoot(manifest, item);
      if (!root || !path.isAbsolute(root)) fail("verification requires an absolute repositoryRoot or isolated worktree ref in the plan");
      if (!snapshots.some(saved => coversWrite(manifest, saved, root, scope))) fail(`verification evidence does not cover ${item.id}:${scope}`);
    }
  }
  return snapshots;
}

function fail(message, code = 1) {
  const error = new Error(message);
  error.exitCode = code;
  throw error;
}

function parseArgs(argv) {
  const [command, ...rest] = argv;
  const options = {};
  for (let index = 0; index < rest.length; index += 1) {
    const token = rest[index];
    if (!token.startsWith("--")) fail(`Unexpected argument: ${token}`);
    const key = token.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    const next = rest[index + 1];
    if (!next || next.startsWith("--")) options[key] = true;
    else {
      options[key] = next;
      index += 1;
    }
  }
  return { command, options };
}

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable(value[key])]));
  }
  return value;
}

function hash(value) {
  return crypto.createHash("sha256").update(JSON.stringify(stable(value))).digest("hex");
}

function now() {
  return new Date().toISOString();
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    fail(`Cannot read JSON ${file}: ${error.message}`);
  }
}

function writeJsonAtomic(file, value) {
  const temporary = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  fs.renameSync(temporary, file);
}

function requireRunDirectory(options) {
  const value = options.runDirectory || options.runDir;
  if (!value) fail("--run-directory is required");
  return path.resolve(value);
}

function manifestPath(runDirectory) {
  return path.join(runDirectory, MANIFEST_NAME);
}

function readManifestRaw(runDirectory) {
  const file = manifestPath(runDirectory);
  if (!fs.existsSync(file)) fail(`Run manifest not found: ${file}`);
  return readJson(file);
}

function clone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function buildPatches(before, after, pointer = "") {
  if (JSON.stringify(before) === JSON.stringify(after)) return [];
  if (!before || !after || typeof before !== "object" || typeof after !== "object" || Array.isArray(before) !== Array.isArray(after)) {
    return [{ op: "set", path: pointer, value: clone(after) }];
  }
  if (Array.isArray(after)) {
    const patches = [];
    const shared = Math.min(before.length, after.length);
    for (let index = 0; index < shared; index += 1) patches.push(...buildPatches(before[index], after[index], `${pointer}/${index}`));
    for (let index = shared; index < after.length; index += 1) patches.push({ op: "set", path: `${pointer}/${index}`, value: clone(after[index]) });
    if (after.length < before.length) patches.push({ op: "set", path: pointer, value: clone(after) });
    return patches;
  }
  const patches = [];
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  for (const key of keys) {
    const escaped = key.replace(/~/g, "~0").replace(/\//g, "~1");
    if (!Object.hasOwn(after, key)) patches.push({ op: "delete", path: `${pointer}/${escaped}` });
    else patches.push(...buildPatches(before[key], after[key], `${pointer}/${escaped}`));
  }
  return patches;
}

function applyPatches(document, patches) {
  let result = clone(document);
  for (const patch of patches || []) {
    if (patch.path === "") {
      result = patch.op === "delete" ? undefined : clone(patch.value);
      continue;
    }
    const segments = patch.path.slice(1).split("/").map((item) => item.replace(/~1/g, "/").replace(/~0/g, "~"));
    let target = result;
    for (let index = 0; index < segments.length - 1; index += 1) {
      const segment = Array.isArray(target) ? Number(segments[index]) : segments[index];
      if (target[segment] === undefined) target[segment] = /^\d+$/.test(segments[index + 1]) ? [] : {};
      target = target[segment];
    }
    const final = Array.isArray(target) ? Number(segments.at(-1)) : segments.at(-1);
    if (patch.op === "delete") {
      if (Array.isArray(target)) target.splice(final, 1);
      else delete target[final];
    } else target[final] = clone(patch.value);
  }
  return result;
}

function replayProjection(runDirectory) {
  const file = path.join(runDirectory, EVENT_NAME);
  if (!fs.existsSync(file)) return { manifest: null, issues: ["events.jsonl is missing"] };
  let projection;
  const issues = [];
  let expected = 1;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/).filter(Boolean)) {
    try {
      const event = JSON.parse(line);
      if (event.sequence !== expected) issues.push(`event sequence expected ${expected}, got ${event.sequence}`);
      projection = applyPatches(projection, event.payload?.projectionPatches || []);
    } catch (error) { issues.push(`invalid event JSON at sequence ${expected}: ${error.message}`); }
    expected += 1;
  }
  return { manifest: projection, issues };
}

function loadManifest(runDirectory, repair = false) {
  const raw = readManifestRaw(runDirectory);
  if (!MUTABLE_SCHEMAS.has(String(raw.schemaVersion))) return raw;
  const replay = replayProjection(runDirectory);
  if (replay.issues.length || !replay.manifest) return raw;
  if (projectionHash(raw) !== projectionHash(replay.manifest) || raw.eventLog.lastSequence !== replay.manifest.eventLog.lastSequence) {
    if (repair) writeJsonAtomic(manifestPath(runDirectory), replay.manifest);
    return replay.manifest;
  }
  return raw;
}

function assertMutable(manifest, command) {
  if (LEGACY_SCHEMAS.has(String(manifest.schemaVersion))) {
    fail(`schema ${manifest.schemaVersion} is legacy-read-only; '${command}' is not allowed`);
  }
  if (!MUTABLE_SCHEMAS.has(String(manifest.schemaVersion))) fail(`Unsupported schemaVersion: ${manifest.schemaVersion}`);
}

function withLock(runDirectory, callback) {
  const lock = path.join(runDirectory, "run.lock");
  let descriptor;
  try {
    descriptor = fs.openSync(lock, "wx");
    fs.writeFileSync(descriptor, JSON.stringify({ pid: process.pid, createdAt: now() }));
  } catch (error) {
    fail(`Coordinator state is locked: ${lock}`);
  }
  try {
    return callback();
  } finally {
    if (descriptor !== undefined) fs.closeSync(descriptor);
    if (fs.existsSync(lock)) fs.unlinkSync(lock);
  }
}

function eventPayload(manifest, type, actorId, entityId, payload, idempotencyKey) {
  return {
    sequence: manifest.eventLog.lastSequence + 1,
    eventId: `evt-${crypto.randomUUID()}`,
    at: now(),
    actorId,
    type,
    entityId: entityId || null,
    idempotencyKey: idempotencyKey || null,
    payload: clone(payload || {})
  };
}

function persist(runDirectory, manifest, type, actorId, entityId, payload, idempotencyKey) {
  if (manifest.status === "completed" && !(type === "run.transitioned" && payload?.status === "completed")) {
    manifest.status = "running";
    manifest.completedAt = null;
  }
  const previous = fs.existsSync(manifestPath(runDirectory)) ? readManifestRaw(runDirectory) : undefined;
  const event = eventPayload(manifest, type, actorId, entityId, payload, idempotencyKey);
  manifest.eventLog.lastSequence = event.sequence;
  manifest.updatedAt = event.at;
  manifest.eventLog.projectionHash = "";
  manifest.eventLog.projectionHash = projectionHash(manifest);
  event.payload.projectionPatches = buildPatches(previous, manifest);
  fs.appendFileSync(path.join(runDirectory, EVENT_NAME), `${JSON.stringify(event)}\n`, "utf8");
  writeJsonAtomic(manifestPath(runDirectory), manifest);
  return event;
}

function projectionHash(manifest) {
  const clone = JSON.parse(JSON.stringify(manifest));
  if (clone.eventLog) clone.eventLog.projectionHash = "";
  return hash(clone);
}

function authorizationDefaults() {
  return Object.fromEntries(AUTHORIZATION_KEYS.map((key) => [key, {
    state: "not-granted", scopeHash: null, grantedAt: null, grantedBy: null
  }]));
}

function normalizeParticipant(value, index) {
  const id = value.id || `participant-${index + 1}`;
  return {
    id,
    role: value.role || "worker",
    endpoint: value.endpoint || { type: "serial", id: null },
    capabilities: value.capabilities || [],
    worktree: value.worktree || { mode: "none", ref: null },
    readScopes: value.readScopes || [],
    writeScopes: value.writeScopes || [],
    status: value.status || "available"
  };
}

function normalizeWorkItem(value, index, coordinatorId) {
  if (Object.hasOwn(value, "selfTestNotApplicable") && (typeof value.selfTestNotApplicable !== "string" || !value.selfTestNotApplicable.trim() || value.businessChanges?.length)) {
    fail("selfTestNotApplicable requires a concrete no-behavior-change reason and no businessChanges");
  }
  return {
    ...(value.businessChanges ? { businessChanges: clone(value.businessChanges) } : {}),
    ...(value.businessEntries ? { businessEntries: clone(value.businessEntries) } : {}),
    ...(value.selfTestNotApplicable ? { selfTestNotApplicable: value.selfTestNotApplicable.trim() } : {}),
    ...(value.night ? { night: structuredClone(value.night) } : {}),
    ...(value.repositoryRoot ? { repositoryRoot: path.resolve(value.repositoryRoot) } : {}),
    id: value.id || `work-${index + 1}`,
    title: value.title || value.id || `Work ${index + 1}`,
    kind: value.kind || "change",
    dependsOn: value.dependsOn || [],
    ownerId: value.ownerId || coordinatorId,
    status: value.status || "pending",
    readScopes: value.readScopes || [],
    writeScopes: value.writeScopes || [],
    maxAttempts: Number(value.maxAttempts || 1),
    attempts: value.attempts || [],
    inputRefs: value.inputRefs || [],
    outputRefs: value.outputRefs || [],
    completionCriteria: value.completionCriteria || [],
    authorizationCategory: value.authorizationCategory || null
  };
}

function taskLifecycle(taskKind) {
  return {
    acceptance: taskKind === "business-demand"
      ? { status: "implementing", evidenceRef: null, acceptedAt: null, acceptedBy: null }
      : { status: "not-applicable", evidenceRef: null, acceptedAt: null, acceptedBy: null },
    maintenance: taskKind === "framework-maintenance"
      ? { status: "maintaining", evidenceRefs: [], completedAt: null, completedBy: null }
      : { status: "not-applicable", evidenceRefs: [], completedAt: null, completedBy: null },
    feedbackDecision: {
      applicable: taskKind === "business-demand",
      applicabilityReason: taskKind,
      reviewState: "not-eligible",
      candidatesRef: null,
      decisions: []
    }
  };
}

function resetTaskLifecycle(manifest) {
  const lifecycle = taskLifecycle(manifest.taskKind);
  manifest.acceptance = lifecycle.acceptance;
  manifest.maintenance = lifecycle.maintenance;
  manifest.feedbackDecision = lifecycle.feedbackDecision;
}

function planMaterial(manifest) {
  return {
    ...(manifest.orchestration.mockSelfTestPolicy ? { mockSelfTestPolicy: manifest.orchestration.mockSelfTestPolicy } : {}),
    ...(manifest.demandBaseline ? { demandBaseline: manifest.demandBaseline } : {}),
    ...(manifest.demandBaselines ? { demandBaselines: manifest.demandBaselines } : {}),
    ...(manifest.executionPlan ? { executionPlan: manifest.executionPlan } : {}),
    ...(manifest.night ? { night: { ...(nightContract.strict(manifest) ? { interactionMode: manifest.night.interactionMode, authorizationReferences: manifest.night.authorizationReferences, requiredCapabilities: manifest.night.requiredCapabilities } : {}), ...(manifest.night.quotaBaselineHash ? { quotaBaselineHash: manifest.night.quotaBaselineHash } : {}), batchId: manifest.night.batchId, policy: manifest.night.policy, limits: manifest.night.limits, ...(manifest.night.quotaPolicy ? { quotaPolicy: manifest.night.quotaPolicy } : {}), ...(manifest.night.workspaces ? { workspaces: manifest.night.workspaces } : {}) }, nightWork: manifest.workItems.map(item => ({ id: item.id, night: item.night })) } : {}),
    ...(manifest.repositoryRoot ? { repositoryRoot: manifest.repositoryRoot } : {}),
    taskKind: manifest.taskKind,
    workflow: manifest.workflow,
    orchestrationMode: manifest.orchestration.mode,
    adapter: manifest.orchestration.adapter,
    feedbackReviewApplicable: manifest.feedbackDecision.applicable,
    feedbackApplicabilityReason: manifest.feedbackDecision.applicabilityReason,
    participants: manifest.participants.map(({ id, role, endpoint, worktree, readScopes, writeScopes }) => ({ id, role, endpoint, worktree, readScopes, writeScopes })),
    workItems: manifest.workItems.map(({ title, businessChanges, businessEntries, selfTestNotApplicable, id, repositoryRoot, dependsOn, ownerId, readScopes, writeScopes, completionCriteria, authorizationCategory }) => ({ ...(manifest.demandBaseline || manifest.demandBaselines ? { title } : {}), ...(businessChanges ? { businessChanges } : {}), ...(businessEntries ? { businessEntries } : {}), ...(selfTestNotApplicable ? { selfTestNotApplicable } : {}), id, ...(repositoryRoot ? { repositoryRoot } : {}), dependsOn, ownerId, readScopes, writeScopes, completionCriteria, authorizationCategory }))
  };
}

function createManifest(options) {
  if (!options.plan) fail("init requires --plan <json>");
  const plan = readJson(path.resolve(options.plan));
  const createdAt = now();
  const coordinatorId = plan.coordinatorId || "coordinator";
  const taskKind = plan.taskKind || "other";
  if (!TASK_KINDS.has(taskKind)) fail(`Invalid taskKind: ${taskKind}`);
  const expectedFeedbackApplicability = taskKind === "business-demand";
  if (Object.hasOwn(plan, "feedbackReviewApplicable") && plan.feedbackReviewApplicable !== expectedFeedbackApplicability) {
    fail(`feedbackReviewApplicable must be ${expectedFeedbackApplicability} for taskKind ${taskKind}`);
  }
  if (plan.feedbackApplicabilityReason && plan.feedbackApplicabilityReason !== taskKind) {
    fail(`feedbackApplicabilityReason must match taskKind ${taskKind}`);
  }
  const lifecycle = taskLifecycle(taskKind);
  const participants = (plan.participants || [{ id: coordinatorId, role: "coordinator", endpoint: { type: "serial" } }]).map(normalizeParticipant);
  if (!participants.some((item) => item.id === coordinatorId)) {
    participants.unshift(normalizeParticipant({ id: coordinatorId, role: "coordinator", endpoint: { type: "serial" } }, -1));
  }
  const manifest = {
    schemaVersion: plan.schemaVersion || SCHEMA_VERSION,
    ...(plan.demandBaseline ? { demandBaseline: clone(plan.demandBaseline) } : {}),
    ...(plan.demandBaselines ? { demandBaselines: clone(plan.demandBaselines) } : {}),
    ...(plan.executionPlan ? { executionPlan: clone(plan.executionPlan) } : {}),
    ...(plan.repositoryRoot ? { repositoryRoot: path.resolve(plan.repositoryRoot) } : {}),
    runId: options.runId || plan.runId || path.basename(path.resolve(options.runDirectory || options.runDir)),
    topic: options.topic || plan.topic || "",
    taskKind,
    feedbackReviewPolicy: plan.feedbackReviewPolicy || "on-signal",
    workflow: { id: options.workflow || plan.workflow || "standard-change", source: plan.workflowSource || `workflows/${options.workflow || plan.workflow || "standard-change"}.workflow.md` },
    executionPath: options.executionPath || plan.executionPath || "full",
    orchestration: {
      resultLifecycle: "launch-result/v1",
      ...(taskKind === "business-demand" ? { mockSelfTestPolicy: MOCK_SELF_TEST_POLICY } : {}),
      mode: options.orchestrationMode || plan.orchestrationMode || "serial",
      adapter: options.adapter || plan.adapter || "serial",
      fallbacks: plan.fallbacks || ["serial", "human"],
      adapterCapabilities: plan.adapterCapabilities || { serial: true, human: true },
      validationSample: Boolean(plan.validationSample),
      planHash: ""
    },
    status: "planned",
    coordinatorId,
    createdAt,
    updatedAt: createdAt,
    completedAt: null,
    participants,
    workItems: (plan.workItems || []).map((item, index) => normalizeWorkItem(item, index, coordinatorId)),
    actions: [],
    messages: [],
    authorizations: { ...authorizationDefaults(), ...(plan.authorizations || {}) },
    acceptance: lifecycle.acceptance,
    maintenance: lifecycle.maintenance,
    feedbackDecision: lifecycle.feedbackDecision,
    verification: { status: "not-run", verifierId: null, scopes: [], lastMutationSequence: 0, verifiedThroughSequence: 0, revision: null },
    eventLog: { path: EVENT_NAME, lastSequence: 0, projectionHash: "" }
  };
  const night = initializeNight(plan, path.resolve(options.plan));
  if (night) manifest.night = night;
  if (night?.interactionMode === "preflight-only") manifest.schemaVersion = "2.1";
  if (manifest.executionPlan && !nightContract.strict(manifest)) fail("Execution PLAN requires schema 2.1 managed execution");
  if (!MUTABLE_SCHEMAS.has(manifest.schemaVersion)) fail("Unsupported plan schemaVersion");
  if (nightContract.strict(manifest) && plan.workItems.some(w => !path.isAbsolute(w.repositoryRoot || ""))) fail("Night work repositoryRoot must be explicitly absolute");
  if (manifest.schemaVersion === "2.0" && manifest.workItems.some(w => w.repositoryRoot)) fail("Explicit work repositoryRoot requires schema 2.1");
  if (nightContract.strict(manifest) && night?.runReference && path.resolve(night.runReference) !== path.resolve(options.runDirectory || options.runDir)) fail("Night batch is bound to another run");
  validateNightItems(manifest);
  manifest.orchestration.planHash = hash(planMaterial(manifest));
  if (manifest.orchestration.mode === "multi-session") manifest.status = "awaiting-authorization";
  return manifest;
}

function dependenciesComplete(item, workMap, strictNight = false) {
  return item.dependsOn.every((id) => { const prior = workMap.get(id); return prior?.status === "completed" || strictNight && prior?.status === "skipped" && prior.night?.skipReason && prior.night?.handoffRef; });
}

function selectAdapter(manifest) {
  const candidates = [manifest.orchestration.adapter, ...manifest.orchestration.fallbacks];
  return candidates.find((name) => Object.hasOwn(ADAPTER_ACTIONS, name) && manifest.orchestration.adapterCapabilities[name]) || null;
}

function actionType(adapter) {
  return ADAPTER_ACTIONS[adapter] || "request-human";
}

function createAction(manifest, workItem, adapter, typeOverride, authorizationCategory) {
  const targetId = workItem?.ownerId || manifest.coordinatorId;
  const type = typeOverride || actionType(adapter);
  const participant = manifest.participants.find((item) => item.id === targetId);
  const previousFailures = workItem ? manifest.actions.filter((item) => item.workItemId === workItem.id && (item.status === "failed" || (item.status === "cancelled" && item.type !== "request-authorization"))).length : 0;
  const material = { runId: manifest.runId, workItemId: workItem?.id || null, adapter, targetId, type, planHash: manifest.orchestration.planHash, attempt: previousFailures + 1 };
  if (nightContract.strict(manifest) && workItem) material.frozenVersion = manifest.night.demands.find(d => d.id === workItem.night.demandId)?.frozenVersion || null;
  const idempotencyKey = hash(material);
  const existing = manifest.actions.find((item) => item.idempotencyKey === idempotencyKey && !["failed", "cancelled"].includes(item.status));
  if (existing) return existing;
  const action = {
    ...(manifest.taskKind === 'business-demand' && workItem && (manifest.demandBaseline || manifest.demandBaselines) ? { baselineRef: workItem.night ? '#demandBaselines/' + workItem.night.demandId : '#demandBaseline' } : {}),
    ...(workItem && manifest.executionPlan ? { context: nightPlan.buildActionContext(manifest, workItem) } : {}),
    ...(workItem?.night?.modelTier ? { modelRequest: { tier: workItem.night.modelTier, mappingReference: workItem.night.modelMappingReference || null } } : {}),
    id: `act-${idempotencyKey.slice(0, 16)}`,
    workItemId: workItem?.id || null,
    type,
    title: type === "create-session" && workItem
      ? `${manifest.topic || manifest.runId} · ${participant?.role || targetId} · ${workItem.title}`
      : null,
    targetId,
    adapter,
    status: "pending",
    idempotencyKey,
    authorizationCategory: authorizationCategory || null,
    scopeHash: manifest.orchestration.planHash,
    payloadRef: workItem ? `#workItems/${workItem.id}` : null,
    result: null,
    createdAt: now()
  };
  manifest.actions.push(action);
  return action;
}

function assertActionContext(manifest, action) {
  if (!manifest.executionPlan || !action?.workItemId) return;
  const item = manifest.workItems.find(w => w.id === action.workItemId), context = action.context;
  const expected = nightPlan.buildActionContext(manifest, item);
  if (!context || !nightPlan.contextSnapshotMatches(context, expected) || context.bindingHash !== expected.bindingHash || context.workerRuleSha256 !== expected.workerRuleSha256) fail("Action context missing or stale");
  if (item.night.phase !== "cleanup") {
    const workspace = manifest.night.workspaces?.find(w => w.ownerId === item.ownerId);
    if (!workspace || !require("./night-workspace").checkWorkspace(workspace.plan, { manifest }).ok) fail("Action PLAN or role rules are missing or stale on disk");
  }
}

function hostReceipt(result) {
  if (!result.host) return {};
  const host = {};
  for (const key of ["threadId", "turnId", "deadlineAt", "contextInjected", "mode", "maxTurns", "supervisionRequired", "derivedSessionBudgetInherited", "executionUnknown", "goalPaused", "budgetConfigured"]) if (result.host[key] !== undefined) host[key] = clone(result.host[key]);
  if (host.threadId && host.threadId !== result.endpointId) fail("Host receipt endpoint identity mismatch");
  if (result.host.budget) {
    host.budget = {};
    for (const key of ["configured", "tokenBudget", "tokensUsed", "threadId", "readback"]) if (result.host.budget[key] !== undefined) host.budget[key] = clone(result.host.budget[key]);
    if (host.budget.configured && (host.budget.readback !== true || host.budget.threadId !== result.endpointId || !Number.isSafeInteger(host.budget.tokenBudget) || host.budget.tokenBudget <= 0 || !Number.isSafeInteger(host.budget.tokensUsed) || host.budget.tokensUsed < 0)) fail("Host budget receipt lacks actual identity/readback");
  }
  return { host };
}

function commandInit(options) {
  const runDirectory = requireRunDirectory(options);
  if (fs.existsSync(manifestPath(runDirectory))) fail(`Run already exists: ${runDirectory}`);
  fs.mkdirSync(path.join(runDirectory, "messages"), { recursive: true });
  fs.mkdirSync(path.join(runDirectory, "handoffs"), { recursive: true });
  fs.writeFileSync(path.join(runDirectory, EVENT_NAME), "", "utf8");
  const manifest = createManifest({ ...options, runDirectory });
  const issues = validateV2(manifest, runDirectory, false, { skipProjection: true });
  if (issues.length) fail(`Invalid run plan:\n- ${issues.join("\n- ")}`);
  persist(runDirectory, manifest, "run.initialized", manifest.coordinatorId, manifest.runId, { planHash: manifest.orchestration.planHash });
  return manifest;
}

function commandNext(options) {
  const runDirectory = requireRunDirectory(options);
  return withLock(runDirectory, () => {
    const manifest = loadManifest(runDirectory, true);
    assertMutable(manifest, "next");
    const created = [];
    nightContract.rebindAuthorizations(manifest);
    const grant = manifest.authorizations.collaborationPlan;
    if (manifest.orchestration.mode === "multi-session" && (grant.state !== "granted" || grant.scopeHash !== manifest.orchestration.planHash)) {
      if (nightContract.strict(manifest)) { persist(runDirectory, manifest, "night.blocked", manifest.coordinatorId, manifest.runId, { reason: "collaborationPlan-preauthorization-required" }); return []; }
      const action = createAction(manifest, null, "human", "request-authorization", "collaborationPlan");
      created.push(action);
      manifest.status = "awaiting-authorization";
      persist(runDirectory, manifest, "actions.generated", manifest.coordinatorId, manifest.runId, { actionIds: created.map((item) => item.id) });
      return created;
    }
    const adapter = selectAdapter(manifest);
    if (!adapter || nightContract.strict(manifest) && adapter === "human") {
      manifest.status = "blocked";
      if (nightContract.strict(manifest)) { persist(runDirectory, manifest, "night.blocked", manifest.coordinatorId, manifest.runId, { reason: "no-adapter" }); return []; }
      const action = createAction(manifest, null, "human", "request-human", null);
      created.push(action);
      persist(runDirectory, manifest, "run.blocked", manifest.coordinatorId, manifest.runId, { reason: "no-adapter", actionIds: [action.id] });
      return created;
    }
    if (adapter !== manifest.orchestration.adapter && manifest.participants.some(item => item.writeScopes.length && item.worktree?.mode === "isolated")) {
      fail("Adapter fallback cannot preserve isolated write endpoints; use an explicitly revised plan");
    }
    const workMap = new Map(manifest.workItems.map((item) => [item.id, item]));
    if (manifest.night) { manifest.night.lastDispatchDecisions = []; manifest.night.observedAt = now(); }
    for (const item of manifest.workItems) {
      const demandBusy = manifest.workItems.some(work => work.night?.demandId === item.night?.demandId && work.id !== item.id &&
        (work.status === "running" || manifest.actions.some(action => action.workItemId === work.id && action.status === "pending" && action.type !== "request-authorization")));
      const cleanupReady = item.night?.phase === "cleanup" && !demandBusy &&
        manifest.night?.demands.find(record => record.id === item.night?.demandId)?.cleanupRequested === true;
      if ((item.status === "pending" || item.status === "ready") && (dependenciesComplete(item, workMap, nightContract.strict(manifest)) || (manifest.night && cleanupReady))) {
        const decision = gateNight(manifest, item);
        if (manifest.night) manifest.night.lastDispatchDecisions.push({ workItemId: item.id, ...decision });
        if (!decision.allowed) {
          if (nightContract.strict(manifest) && manifest.night.startedAt && decision.reasons.some(r => /^night-(?:authorization|capability|configuration|preflight|plan)/.test(r))) nightContract.holdWork(manifest, item, decision.reasons);
          continue;
        }
        const owner = manifest.participants.find(person => person.id === item.ownerId);
        if (manifest.taskKind === 'business-demand' && (item.writeScopes.length || owner?.writeScopes.length)) {
          try {
            const baseline = item.night ? manifest.demandBaselines?.[item.night.demandId] : manifest.demandBaseline;
            require('./lib/demand-baseline').checkBaseline(baseline, item, item.repositoryRoot || manifest.repositoryRoot || process.cwd());
          } catch (error) {
            item.clarificationIssue = error.message;
            process.stderr.write('[demand-clarify] ' + item.id + ': ' + error.message + '\n');
            continue;
          }
        }
        item.status = "ready";
        const requiredAuthorization = item.authorizationCategory;
        const grant = requiredAuthorization ? manifest.authorizations[requiredAuthorization] : null;
        const authorized = nightContract.strict(manifest) || !requiredAuthorization || (grant?.state === "granted" && grant.scopeHash === manifest.orchestration.planHash);
        if (!authorized && nightContract.strict(manifest)) { item.status = "blocked"; nightContract.trackWork(manifest, item, "blocked"); manifest.night.handoffs ||= []; manifest.night.handoffs.push({ workItemId: item.id, reason: "authorization-unavailable", at: now() }); continue; }
        const action = authorized
          ? createAction(manifest, item, adapter, null, requiredAuthorization)
          : createAction(manifest, item, "human", "request-authorization", requiredAuthorization);
        if (adapter !== manifest.orchestration.adapter) action.fallbackReason = `adapter-unavailable-or-unknown:${manifest.orchestration.adapter}`;
        created.push(action);
      }
    }
    const allWorkTerminal = manifest.workItems.length > 0 && manifest.workItems.every((item) => TERMINAL_WORK.has(item.status));
    const writableOwners = manifest.participants.filter((item) => (item.writeScopes || []).length > 0);
    if (!nightContract.strict(manifest) && allWorkTerminal && manifest.orchestration.mode === "multi-session" && writableOwners.length > 1) {
      const integrationWork = { id: "integration-plan", ownerId: manifest.coordinatorId };
      const integration = createAction(manifest, integrationWork, "human", "prepare-integration", "merge");
      integration.payloadRef = "#authorizations/merge";
      created.push(integration);
      manifest.status = "awaiting-integration-authorization";
    }
    const unfinished = manifest.workItems.filter((item) => !TERMINAL_WORK.has(item.status));
    if (created.length === 0 && unfinished.length > 0 && !unfinished.some(item => item.status === "running") && !manifest.actions.some((item) => item.status === "pending")) manifest.status = "blocked";
    else if (created.length > 0 && manifest.status !== "awaiting-integration-authorization") manifest.status = "active";
    persist(runDirectory, manifest, "actions.generated", manifest.coordinatorId, manifest.runId, { actionIds: created.map((item) => item.id), adapter });
    return created;
  });
}

function commandNightRecord(options) {
  if (!options.record) fail("night-record requires --record <json> --actor <coordinator>");
  return recordNight(requireRunDirectory(options), readJson(path.resolve(options.record)), options.actor);
}

function recordNight(runDirectory, input, actor) {
  return withLock(runDirectory, () => {
    const manifest = loadManifest(runDirectory, true);
    assertMutable(manifest, "night-record");
    updateNight(manifest, input, actor, { runDirectory: path.resolve(runDirectory) });
    if (input.kind === 'policy-update') {
      const change = manifest.night.policyChanges.at(-1);
      change.previousPlanHash = manifest.orchestration.planHash;
      manifest.orchestration.planHash = hash(planMaterial(manifest));
      change.nextPlanHash = manifest.orchestration.planHash;
      // updateNight verified every grant, including grants unused by work items.
      // Preserve authority metadata; only the existing valid scope binding moves.
      for (const grant of manifest.night.preflight.authorizations) {
        const held = manifest.authorizations[grant.category];
        if (held) held.scopeHash = manifest.orchestration.planHash;
      }
      manifest.night.preflight.planHash = manifest.orchestration.planHash;
    }
    manifest.verification.status = "stale";
    manifest.verification.lastMutationSequence = manifest.eventLog.lastSequence + 1;
    persist(runDirectory, manifest, "night.recorded", actor, input.record?.id || manifest.runId, { kind: input.kind, evidenceRefs: input.evidenceRefs });
    return manifest.night;
  });
}

function commandNightStatus(options) {
  const manifest = loadManifest(requireRunDirectory(options));
  if (!manifest.night) return { enabled: false };
  const records = manifest.night.demands.filter(record => !options.demand || record.id === options.demand);
  return { enabled: true, ...manifest.night, currentSources: records.map(record => {
    try { return { id: record.id, ...currentSources(record) }; }
    catch (error) { return { id: record.id, error: error.message }; }
  }), decisions: manifest.workItems.filter(item => !options.demand || item.night.demandId === options.demand).map(item => ({ workItemId: item.id, ...gateNight(manifest, item) })) };
}

function commandAck(options, completion = false) {
  const runDirectory = requireRunDirectory(options);
  if (!options.result && !options.resultValue) fail("ack requires --result <json>");
  const result = options.resultValue ? clone(options.resultValue) : readJson(path.resolve(options.result));
  return withLock(runDirectory, () => {
    const manifest = loadManifest(runDirectory, true);
    assertMutable(manifest, "ack");
    const actionId = options.action || result.actionId;
    const action = manifest.actions.find((item) => item.id === actionId);
    if (!action) fail(`Unknown action: ${actionId}`);
    if (result.actionId !== actionId) fail("Result actionId mismatch");
    const launch = LAUNCH_ACTIONS.has(action.type);
    if (manifest.executionPlan && action.workItemId && result.status === "succeeded") {
      assertActionContext(manifest, action);
      if (result.contextHash !== action.context.sha256) fail("Action context not acknowledged by adapter");
    }
    if (launch && manifest.orchestration.resultLifecycle !== "launch-result/v1") fail("Legacy launch results require independent review; start a new run for launch-result/v1");
    if (completion && (!launch || action.result?.status !== "succeeded" || result.endpointId !== action.result.endpointId)) fail("Completion requires a successful launch and matching endpointId");
    const normalized = { actionId, status: result.status, endpointId: result.endpointId || null, artifactRefs: result.artifactRefs || [], error: result.error || null, ...(action.context ? { contextHash: result.contextHash || null } : {}), ...hostReceipt(result) };
    if (manifest.executionPlan && launch && !completion && normalized.status === 'succeeded' && (normalized.host?.budget?.configured || manifest.executionPlan.clientSupervision?.required)) {
      const reservation = manifest.night.clientReservations?.find(r => r.actionId === action.id && r.status === 'reserved');
      if (!reservation || normalized.host?.budget?.tokenBudget > reservation.tokens || normalized.host?.deadlineAt !== reservation.deadlineAt) fail("Managed launch lacks its exact persisted budget reservation");
      if (manifest.executionPlan.clientSupervision?.required) {
        const actual = JSON.parse(fs.readFileSync(reservation.launchReceiptFile, 'utf8'));
        const worker = JSON.parse(fs.readFileSync(path.join(runDirectory, 'night-client-worker.lock'), 'utf8'));
        if (actual.host?.threadId !== normalized.host?.threadId || actual.host?.turnId !== normalized.host?.turnId || ['configured', 'readback', 'tokenBudget', 'tokensUsed', 'threadId'].some(key => actual.host?.budget?.[key] !== normalized.host?.budget?.[key])) fail('Managed host identity or budget differs from its actual launch receipt');
        if (actual.actionId !== action.id || actual.status !== 'succeeded' || actual.endpointId !== normalized.endpointId || actual.contextHash !== normalized.contextHash || actual.host?.deadlineAt !== normalized.host?.deadlineAt || worker.schema !== 'night-client-worker/v1' || worker.runDirectory !== path.resolve(runDirectory) || !Number.isSafeInteger(worker.pid) || worker.pid <= 0 || !Number.isFinite(Date.parse(worker.heartbeatAt)) || Date.now() - Date.parse(worker.heartbeatAt) < 0 || Date.now() - Date.parse(worker.heartbeatAt) > 60000) fail('Managed launch requires its actual receipt and live supervisor');
        try { process.kill(worker.pid, 0); } catch { fail('Managed supervisor process is unavailable'); }
      }
    }
    const resultKey = completion ? "completionResult" : "result";
    if (action[resultKey]) {
      if (hash(action[resultKey]) === hash(normalized)) return action;
      fail(`Conflicting ACK for action ${actionId}`);
    }
    if (action.status === "cancelled") fail("Cancelled action cannot accept a result");
    if (!["succeeded", "failed", "blocked", "cancelled"].includes(normalized.status)) fail(`Invalid ACK status: ${normalized.status}`);
    if (!Array.isArray(normalized.artifactRefs) || normalized.artifactRefs.some(ref => typeof ref !== "string")) fail("artifactRefs must be strings");
    if (launch && normalized.status === "succeeded" && !normalized.endpointId) fail("Launch requires endpointId");
    if (completion && normalized.status === "succeeded" && !normalized.artifactRefs.length) fail("Completion requires artifactRefs");
    action[resultKey] = clone(normalized);
    action.status = normalized.status === "succeeded" ? "acknowledged" : normalized.status;
    const work = manifest.workItems.find((item) => item.id === action.workItemId);
    if (nightContract.strict(manifest) && launch && !completion && normalized.status === "succeeded" && work.status !== "running") fail("Night launch requires checked running transition before starting the adapter");
    if (launch && !completion && normalized.status === "succeeded") {
      work.status = "running";
      nightContract.trackWork(manifest, work, "running");
      if (work.writeScopes.length) {
        resetTaskLifecycle(manifest);
        manifest.verification.status = "stale";
        manifest.verification.lastMutationSequence = manifest.eventLog.lastSequence + 1;
      }
      persist(runDirectory, manifest, "action.launched", manifest.coordinatorId, action.id, normalized, action.idempotencyKey);
      return action;
    }
    if (work && ["run-serial", "request-human", "spawn-subagent", "create-session"].includes(action.type)) {
      if (normalized.status !== "succeeded") nightContract.trackWork(manifest, work, normalized.status === "cancelled" ? "blocked" : normalized.status);
      work.attempts.push({ actionId, status: normalized.status, at: now(), artifactRefs: normalized.artifactRefs, error: normalized.error });
      if (normalized.status === "succeeded") {
        if (nightContract.strict(manifest) && work.status !== "running") fail("Night completion requires an observed running stage");
        nightContract.assertStageComplete(manifest, work, currentSources);
        work.status = "completed";
        work.outputRefs = [...new Set([...work.outputRefs, ...normalized.artifactRefs])];
        if (work.writeScopes.length) {
          if (manifest.taskKind === "business-demand") {
            manifest.acceptance = taskLifecycle(manifest.taskKind).acceptance;
          } else if (manifest.taskKind === "framework-maintenance") {
            manifest.maintenance = taskLifecycle(manifest.taskKind).maintenance;
          }
          manifest.feedbackDecision.reviewState = "not-eligible";
          manifest.feedbackDecision.candidatesRef = null;
          manifest.feedbackDecision.decisions = [];
          delete manifest.feedbackDecision.skipReason;
          manifest.verification.status = "stale";
          manifest.verification.lastMutationSequence = manifest.eventLog.lastSequence + 1;
        }
      } else if (normalized.status === "failed" && work.attempts.length < work.maxAttempts) work.status = "pending";
      else work.status = normalized.status === "cancelled" ? "blocked" : normalized.status;
    }
    if (work) nightContract.trackWork(manifest, work, work.status);
    if (action.type === "deliver-message" && normalized.status === "succeeded") {
      const message = manifest.messages.find((item) => item.bodyRef === action.payloadRef && item.to.includes(action.targetId));
      if (message) {
        message.status = "delivered";
        message.deliveredAt = now();
      }
    }
    persist(runDirectory, manifest, completion ? "action.result-consumed" : "action.acknowledged", manifest.coordinatorId, action.id, normalized, action.idempotencyKey);
    return action;
  });
}

function safeMessageName(value) {
  return String(value).replace(/[^a-zA-Z0-9._-]/g, "-");
}

function commandMessage(options) {
  const runDirectory = requireRunDirectory(options);
  if (!options.from || !options.to || !options.type) fail("message requires --from, --to and --type");
  if (!options.body && !options.bodyFile) fail("message requires --body or --body-file");
  return withLock(runDirectory, () => {
    const manifest = loadManifest(runDirectory, true);
    assertMutable(manifest, "message");
    const body = options.bodyFile ? fs.readFileSync(path.resolve(options.bodyFile), "utf8") : String(options.body);
    const messageId = `msg-${crypto.randomUUID()}`;
    const extension = options.type === "handoff" ? "handoffs" : "messages";
    const relative = `${extension}/${safeMessageName(messageId)}.md`;
    fs.writeFileSync(path.join(runDirectory, relative), body, "utf8");
    const message = { id: messageId, from: options.from, to: String(options.to).split(",").map((item) => item.trim()).filter(Boolean), type: options.type, bodyRef: relative.replace(/\\/g, "/"), status: "pending", createdAt: now(), deliveredAt: null, ackedAt: null };
    manifest.messages.push(message);
    for (const recipient of message.to) {
      const participant = manifest.participants.find((item) => item.id === recipient);
      const adapter = participant?.endpoint?.type || "human";
      const idempotencyKey = hash({ runId: manifest.runId, messageId, recipient, adapter });
      manifest.actions.push({
        id: `act-${idempotencyKey.slice(0, 16)}`,
        workItemId: null,
        type: "deliver-message",
        targetId: recipient,
        adapter,
        status: "pending",
        idempotencyKey,
        authorizationCategory: null,
        scopeHash: manifest.orchestration.planHash,
        payloadRef: message.bodyRef,
        result: null,
        createdAt: now()
      });
    }
    persist(runDirectory, manifest, "message.recorded", manifest.coordinatorId, messageId, { from: message.from, to: message.to, type: message.type, bodyRef: message.bodyRef });
    return message;
  });
}

const TRANSITIONS = {
  acceptance: {
    implementing: ["locally-verified"],
    "locally-verified": ["implementing", "acceptance-pending"],
    "acceptance-pending": ["implementing", "accepted"],
    accepted: ["implementing"]
  },
  maintenance: {
    maintaining: ["locally-verified"],
    "locally-verified": ["maintaining", "maintenance-complete"],
    "maintenance-complete": ["maintaining"]
  }
};

function commandTransition(options) {
  const runDirectory = requireRunDirectory(options);
  const entity = options.entity;
  const status = options.status;
  if (!entity || !status) fail("transition requires --entity and --status");
  return withLock(runDirectory, () => {
    const manifest = loadManifest(runDirectory, true);
    assertMutable(manifest, "transition");
    if (entity === "authorization") {
      const key = options.key;
      if (!AUTHORIZATION_KEYS.includes(key)) fail(`Unknown authorization: ${key}`);
      if (!["granted", "not-granted", "revoked"].includes(status)) fail(`Invalid authorization state: ${status}`);
      if (nightContract.strict(manifest) && status === "granted") fail("Schema 2.1 authorization must come from startup preflight references");
      if (key === "feedbackWrite" && status === "granted" && manifest.taskKind !== "business-demand") fail("feedbackWrite is only available for business-demand tasks");
      if (key === "feedbackWrite" && status === "granted" && !manifest.feedbackDecision.applicable) fail("feedbackWrite cannot be granted when feedback review is not applicable");
      if (key === "feedbackWrite" && status === "granted" && manifest.acceptance.status !== "accepted") fail("feedbackWrite cannot be granted before accepted");
      manifest.authorizations[key] = {
        state: status,
        scopeHash: status === "granted" ? (options.scopeHash || manifest.orchestration.planHash) : null,
        grantedAt: status === "granted" ? now() : null,
        grantedBy: status === "granted" ? (options.actor || "user") : null
      };
      if (key === "collaborationPlan" && status === "granted") manifest.status = "planned";
      if (status === "granted") for (const action of manifest.actions) {
        if (action.type === "request-authorization" && action.authorizationCategory === key && action.scopeHash === manifest.orchestration.planHash && action.status === "pending") action.status = "acknowledged";
      }
    } else if (entity === "plan") {
      if (!options.patchFile) fail("plan transition requires --patch-file");
      const patch = readJson(path.resolve(options.patchFile));
      if (patch.taskKind && !TASK_KINDS.has(patch.taskKind)) fail(`Invalid taskKind: ${patch.taskKind}`);
      const nextTaskKind = patch.taskKind || manifest.taskKind;
      const expectedFeedbackApplicability = nextTaskKind === "business-demand";
      if (Object.hasOwn(patch, "feedbackReviewApplicable") && patch.feedbackReviewApplicable !== expectedFeedbackApplicability) {
        fail(`feedbackReviewApplicable must be ${expectedFeedbackApplicability} for taskKind ${nextTaskKind}`);
      }
      if (patch.feedbackApplicabilityReason && patch.feedbackApplicabilityReason !== nextTaskKind) {
        fail(`feedbackApplicabilityReason must match taskKind ${nextTaskKind}`);
      }
      if (nextTaskKind === "business-demand" && manifest.taskKind !== nextTaskKind) manifest.orchestration.mockSelfTestPolicy = MOCK_SELF_TEST_POLICY;
      manifest.taskKind = nextTaskKind;
      if (patch.repositoryRoot) manifest.repositoryRoot = path.resolve(patch.repositoryRoot);
      if (patch.participants) manifest.participants = patch.participants.map(normalizeParticipant);
      if (patch.workItems) {
        if (nightContract.strict(manifest) && patch.workItems.some(w => !path.isAbsolute(w.repositoryRoot || ""))) fail("Night work repositoryRoot must be explicitly absolute");
        manifest.workItems = patch.workItems.map((item, index) => normalizeWorkItem(item, index, manifest.coordinatorId));
      }
      validateNightItems(manifest);
      if (patch.orchestrationMode) manifest.orchestration.mode = patch.orchestrationMode;
      if (patch.adapter) manifest.orchestration.adapter = patch.adapter;
      if (patch.feedbackReviewPolicy) {
        if (!["always", "on-signal"].includes(patch.feedbackReviewPolicy)) fail("Invalid feedbackReviewPolicy");
        manifest.feedbackReviewPolicy = patch.feedbackReviewPolicy;
      }
      resetTaskLifecycle(manifest);
      manifest.orchestration.planHash = hash(planMaterial(manifest));
      if (!nightContract.strict(manifest) || manifest.authorizations.collaborationPlan.state !== "revoked") manifest.authorizations.collaborationPlan = { state: nightContract.strict(manifest) ? "not-granted" : "revoked", scopeHash: null, grantedAt: null, grantedBy: null };
      manifest.verification.status = "stale";
      manifest.verification.lastMutationSequence = manifest.eventLog.lastSequence + 1;
      manifest.status = manifest.orchestration.mode === "multi-session" ? "awaiting-authorization" : "planned";
    } else if (entity === "acceptance") {
      if (manifest.taskKind !== "business-demand") fail("acceptance transitions are only available for business-demand tasks");
      const current = manifest.acceptance.status;
      if (!(TRANSITIONS.acceptance[current] || []).includes(status)) fail(`Invalid acceptance transition: ${current} -> ${status}`);
      if (["locally-verified", "acceptance-pending"].includes(status)) {
        const targets = mockSelfTestTargets(manifest);
        if (targets.length) {
          const issues = [...mockSelfTestIssues(manifest, targets), ...verificationIssues(manifest)];
          if (issues.length) fail(`Demand self-test is not verified: ${issues.join("; ")}`);
        }
      }
      if (status === "accepted" && options.actor !== "user") fail("accepted requires --actor user");
      if (status === "accepted" && !options.evidenceRef) fail("accepted requires --evidence-ref");
      manifest.acceptance.status = status;
      manifest.acceptance.evidenceRef = options.evidenceRef || null;
      manifest.acceptance.acceptedAt = status === "accepted" ? now() : null;
      manifest.acceptance.acceptedBy = status === "accepted" ? "user" : null;
      if (status !== "accepted") {
        manifest.feedbackDecision.reviewState = "not-eligible";
        manifest.feedbackDecision.candidatesRef = null;
        manifest.feedbackDecision.decisions = [];
        delete manifest.feedbackDecision.skipReason;
        if (status === "implementing") {
          manifest.verification.status = "stale";
          manifest.verification.lastMutationSequence = manifest.eventLog.lastSequence + 1;
        }
      }
      if (status === "accepted" && manifest.feedbackDecision.applicable) manifest.feedbackDecision.reviewState = "pending";
      if (status === "accepted" && !manifest.feedbackDecision.applicable) manifest.feedbackDecision.reviewState = "not-eligible";
    } else if (entity === "maintenance") {
      if (manifest.taskKind !== "framework-maintenance") fail("maintenance transitions are only available for framework-maintenance tasks");
      const current = manifest.maintenance.status;
      if (!(TRANSITIONS.maintenance[current] || []).includes(status)) fail(`Invalid maintenance transition: ${current} -> ${status}`);
      if (["locally-verified", "maintenance-complete"].includes(status) && !options.evidenceRef) fail(`${status} requires --evidence-ref`);
      manifest.maintenance.status = status;
      if (status === "maintaining") {
        manifest.verification.status = "stale";
        manifest.verification.lastMutationSequence = manifest.eventLog.lastSequence + 1;
      }
      if (options.evidenceRef) manifest.maintenance.evidenceRefs = [...new Set([...manifest.maintenance.evidenceRefs, options.evidenceRef])];
      manifest.maintenance.completedAt = status === "maintenance-complete" ? now() : null;
      manifest.maintenance.completedBy = status === "maintenance-complete" ? (options.actor || manifest.coordinatorId) : null;
    } else if (entity === "feedback-decision") {
      if (manifest.taskKind !== "business-demand") fail("Feedback review is only available for business-demand tasks");
      if (!manifest.feedbackDecision.applicable) fail("Feedback review is not applicable to this task");
      if (manifest.acceptance.status !== "accepted") fail("Feedback review is not eligible before accepted");
      if (!["pending", "completed", "skipped"].includes(status)) fail(`Invalid feedback review state: ${status}`);
      if (status === "skipped" && ((manifest.feedbackReviewPolicy || "always") !== "on-signal" || options.reason !== "no-signal" || manifest.feedbackDecision.candidatesRef || manifest.feedbackDecision.decisions.length)) fail("skipped requires on-signal, no-signal and no candidates");
      delete manifest.feedbackDecision.skipReason;
      if (status === "skipped") manifest.feedbackDecision.skipReason = "no-signal";
      manifest.feedbackDecision.reviewState = status;
      manifest.feedbackDecision.candidatesRef = options.evidenceRef || manifest.feedbackDecision.candidatesRef;
    } else if (entity === "verification") {
      if (!["not-run", "passed", "failed", "stale"].includes(status)) fail(`Invalid verification status: ${status}`);
      if (status === "passed") {
        manifest.verification.evidenceSnapshots = captureVerification(manifest, options);
        manifest.verification.scopes = manifest.verification.evidenceSnapshots.map(value => ({ repoRoot: value.repoRoot, scopes: value.scopes }));
      }
      manifest.verification.status = status;
      manifest.verification.verifierId = options.actor || manifest.verification.verifierId;
      manifest.verification.verifiedThroughSequence = status === "passed" ? manifest.eventLog.lastSequence + 1 : manifest.verification.verifiedThroughSequence;
      manifest.verification.revision = options.revision || manifest.verification.revision;
    } else if (entity === "work-item") {
      const item = manifest.workItems.find((value) => value.id === options.id);
      if (!item) fail(`Unknown work item: ${options.id}`);
      if (!["pending", "ready", "dispatched", "running", "blocked", "completed", "failed", "skipped"].includes(status)) fail(`Invalid work item status: ${status}`);
      if (manifest.night && ["dispatched", "running"].includes(status)) {
        if (manifest.executionPlan && item.night.phase !== "cleanup") {
          const action = manifest.actions.find(a => a.workItemId === item.id && a.status === "pending" && a.type !== "request-authorization");
          if (!action) fail("Current dispatched action context required before execution");
          assertActionContext(manifest, action);
        }
        if (nightContract.strict(manifest) && !dependenciesComplete(item, new Map(manifest.workItems.map(w => [w.id, w])), true) && !(item.night.phase === "cleanup" && manifest.night.demands.find(r => r.id === item.night.demandId)?.cleanupRequested)) fail("Night stage dependencies incomplete");
        const decision = gateNight(manifest, item);
        if (!decision.allowed) fail(`Night execution blocked: ${decision.reasons.join(", ")}`);
      }
      if (status === "completed" && manifest.actions.some(a => a.workItemId === item.id && LAUNCH_ACTIONS.has(a.type) && a.result?.status === "succeeded" && a.status !== "cancelled" && a.completionResult?.status !== "succeeded")) fail("Work completion requires consumed execution result");
      if (status === "completed") {
        if (nightContract.strict(manifest) && item.status !== "running") fail("Night completion requires an observed running stage");
        nightContract.assertStageComplete(manifest, item, currentSources);
      }
      if (nightContract.strict(manifest) && status === "skipped" && (!item.night.skipReason || !item.night.handoffRef)) fail("Skipped night stage requires reason and handoff");
      nightContract.trackWork(manifest, item, status);
      item.status = status;
      if (item.writeScopes.length) {
        resetTaskLifecycle(manifest);
        manifest.verification.status = "stale";
        manifest.verification.lastMutationSequence = manifest.eventLog.lastSequence + 1;
      }
    } else if (entity === "action") {
      const action = manifest.actions.find(item => item.id === options.id);
      if (!action || !["pending", "blocked"].includes(action.status) || status !== "cancelled" || options.actor !== "user" || !options.evidenceRef) fail("action cancellation requires pending/blocked action, --actor user and --evidence-ref resolving its outcome");
      action.status = "cancelled";
    } else if (entity === "message") {
      const message = manifest.messages.find((value) => value.id === options.id);
      if (!message) fail(`Unknown message: ${options.id}`);
      if (!["pending", "delivered", "acknowledged"].includes(status)) fail(`Invalid message state: ${status}`);
      message.status = status;
      if (status === "delivered") message.deliveredAt = now();
      if (status === "acknowledged") message.ackedAt = now();
    } else if (entity === "run") {
      if (status === "completed") {
        const issues = validateV2(manifest, runDirectory, true);
        if (issues.length) fail(`Run cannot complete: ${issues.join("; ")}`);
        manifest.completedAt = now();
      }
      manifest.status = status;
    } else fail(`Unknown transition entity: ${entity}`);
    persist(runDirectory, manifest, `${entity}.transitioned`, options.actor || manifest.coordinatorId, options.id || entity, { status, key: options.key || null, evidenceRef: options.evidenceRef || null });
    return manifest;
  });
}

function scopeConflict(left, right) {
  const a = String(left).replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/$/, "");
  const b = String(right).replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/$/, "");
  return a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);
}

function validateDag(workItems, issues) {
  const ids = new Set(workItems.map((item) => item.id));
  if (ids.size !== workItems.length) issues.push("workItems ids must be unique");
  for (const item of workItems) for (const dependency of item.dependsOn || []) if (!ids.has(dependency)) issues.push(`work item ${item.id} has unknown dependency ${dependency}`);
  const visiting = new Set();
  const visited = new Set();
  const map = new Map(workItems.map((item) => [item.id, item]));
  function visit(id) {
    if (visiting.has(id)) { issues.push(`DAG cycle detected at ${id}`); return; }
    if (visited.has(id)) return;
    visiting.add(id);
    for (const dependency of map.get(id)?.dependsOn || []) visit(dependency);
    visiting.delete(id);
    visited.add(id);
  }
  for (const id of ids) visit(id);
}

function validateV2(manifest, runDirectory, finalOnly, settings = {}) {
  const issues = [];
  if (manifest.orchestration?.resultLifecycle && manifest.orchestration.resultLifecycle !== "launch-result/v1") issues.push("unsupported resultLifecycle");
  if (!MUTABLE_SCHEMAS.has(manifest.schemaVersion)) issues.push("Unsupported mutable schemaVersion");
  try { validateNightItems(manifest); } catch (error) { issues.push(error.message); }
  if (manifest.executionPlan && !nightContract.strict(manifest)) issues.push("Execution PLAN requires schema 2.1");
  if (!TASK_KINDS.has(manifest.taskKind)) issues.push("taskKind must be business-demand, framework-maintenance, or other");
  if (Object.hasOwn(manifest.orchestration, "mockSelfTestPolicy") && manifest.orchestration.mockSelfTestPolicy !== MOCK_SELF_TEST_POLICY) issues.push("Unknown demand mock self-test policy");
  if (!["always", "on-signal"].includes(manifest.feedbackReviewPolicy || "always")) issues.push("Invalid feedbackReviewPolicy");
  if (manifest.feedbackDecision?.reviewState === "skipped" && ((manifest.feedbackReviewPolicy || "always") !== "on-signal" || manifest.feedbackDecision.skipReason !== "no-signal" || manifest.feedbackDecision.candidatesRef || manifest.feedbackDecision.decisions.length)) issues.push("invalid skipped feedback review");
  if (!manifest.runId) issues.push("runId is required");
  if (!manifest.workflow?.id) issues.push("workflow.id is required");
  if (!["fast", "full", "guarded"].includes(manifest.executionPath)) issues.push("executionPath must be fast, full, or guarded");
  if (!["serial", "subagent", "multi-session"].includes(manifest.orchestration?.mode)) issues.push("orchestration.mode must be serial, subagent, or multi-session");
  if ([manifest.orchestration.adapter, ...manifest.orchestration.fallbacks].some(name => ["session", "codex-session"].includes(name)) && manifest.orchestration.mode !== "multi-session") issues.push("session adapters require multi-session authorization and isolation");
  const coordinators = manifest.participants.filter((item) => item.id === manifest.coordinatorId && item.role === "coordinator");
  if (coordinators.length !== 1) issues.push("exactly one coordinator participant is required");
  const participantIds = new Set(manifest.participants.map((item) => item.id));
  if (participantIds.size !== manifest.participants.length) issues.push("participant ids must be unique");
  for (const item of manifest.workItems) if (!participantIds.has(item.ownerId)) issues.push(`work item ${item.id} has unknown owner ${item.ownerId}`);
  validateDag(manifest.workItems, issues);
  const writable = manifest.participants.filter((item) => (item.writeScopes || []).length > 0);
  if (manifest.orchestration.mode === "multi-session") {
    const grant = manifest.authorizations.collaborationPlan;
    const sessionActions = manifest.actions.filter((item) => item.type === "create-session" && !["failed", "cancelled"].includes(item.status));
    if (sessionActions.length && (grant.state !== "granted" || grant.scopeHash !== manifest.orchestration.planHash)) issues.push("multi-session actions require current collaborationPlan authorization");
    for (const participant of writable) if (participant.worktree?.mode !== "isolated" || !participant.worktree?.ref) issues.push(`writable multi-session participant ${participant.id} requires isolated worktree ref`);
    for (let left = 0; !nightContract.strict(manifest) && left < writable.length; left += 1) for (let right = left + 1; right < writable.length; right += 1) {
      for (const a of writable[left].writeScopes) for (const b of writable[right].writeScopes) if (scopeConflict(a, b)) issues.push(`write scope conflict: ${writable[left].id}:${a} and ${writable[right].id}:${b}`);
      if (writable[left].worktree?.ref && writable[left].worktree.ref === writable[right].worktree?.ref) issues.push(`isolated worktree ref reused: ${writable[left].worktree.ref}`);
    }
  }
  const actionIds = new Set();
  const keys = new Set();
  for (const action of manifest.actions) {
    if (actionIds.has(action.id)) issues.push(`duplicate action id: ${action.id}`);
    if (keys.has(action.idempotencyKey) && !["failed", "cancelled"].includes(action.status)) issues.push(`duplicate active idempotency key: ${action.idempotencyKey}`);
    actionIds.add(action.id); keys.add(action.idempotencyKey);
    if (action.result && action.result.actionId !== action.id) issues.push(`ACK actionId mismatch: ${action.id}`);
    if (action.authorizationCategory && !["request-authorization", "prepare-integration"].includes(action.type) && !["failed", "cancelled"].includes(action.status)) {
      const grant = manifest.authorizations[action.authorizationCategory];
      if (grant?.state !== "granted" || grant.scopeHash !== manifest.orchestration.planHash) issues.push(`action ${action.id} requires current ${action.authorizationCategory} authorization`);
    }
  }
  const acceptanceStates = new Set(["implementing", "locally-verified", "acceptance-pending", "accepted"]);
  const maintenanceStates = new Set(["maintaining", "locally-verified", "maintenance-complete"]);
  if (manifest.taskKind === "business-demand") {
    if (!acceptanceStates.has(manifest.acceptance?.status)) issues.push("business-demand requires the demand acceptance lifecycle");
    if (manifest.maintenance?.status !== "not-applicable") issues.push("business-demand must not use the framework maintenance lifecycle");
    if (manifest.feedbackDecision?.applicable !== true || manifest.feedbackDecision?.applicabilityReason !== "business-demand") issues.push("business-demand requires applicable feedback review classification");
  } else if (manifest.taskKind === "framework-maintenance") {
    if (manifest.acceptance?.status !== "not-applicable") issues.push("framework-maintenance must not use demand acceptance");
    if (!maintenanceStates.has(manifest.maintenance?.status)) issues.push("framework-maintenance requires the maintenance lifecycle");
    if (manifest.feedbackDecision?.applicable !== false || manifest.feedbackDecision?.applicabilityReason !== "framework-maintenance") issues.push("framework-maintenance must not enter demand feedback review");
  } else if (manifest.taskKind === "other") {
    if (manifest.acceptance?.status !== "not-applicable" || manifest.maintenance?.status !== "not-applicable") issues.push("other tasks must not use demand or maintenance lifecycle states");
    if (manifest.feedbackDecision?.applicable !== false || manifest.feedbackDecision?.applicabilityReason !== "other") issues.push("other tasks must not enter demand feedback review");
  }
  if (manifest.acceptance?.status === "accepted" && (manifest.acceptance.acceptedBy !== "user" || !manifest.acceptance.evidenceRef)) issues.push("accepted requires user evidence");
  if (typeof manifest.feedbackDecision?.applicable !== "boolean") issues.push("feedbackDecision.applicable must be boolean");
  if (!manifest.feedbackDecision?.applicabilityReason) issues.push("feedbackDecision.applicabilityReason is required");
  if (manifest.acceptance.status !== "accepted" && manifest.feedbackDecision.reviewState !== "not-eligible") issues.push("feedback review must remain not-eligible before accepted");
  if (!manifest.feedbackDecision.applicable && manifest.feedbackDecision.reviewState !== "not-eligible") issues.push("feedback review must remain not-eligible when not applicable");
  if (manifest.acceptance.status === "accepted" && manifest.feedbackDecision.applicable && manifest.feedbackDecision.reviewState === "not-eligible") issues.push("applicable feedback review must become pending after accepted");
  if (manifest.authorizations.feedbackWrite.state === "granted" && (!manifest.feedbackDecision.applicable || manifest.acceptance.status !== "accepted")) issues.push("feedbackWrite requires applicable feedback review and accepted state");
  if (manifest.verification.status === "passed" && manifest.verification.verifiedThroughSequence < manifest.verification.lastMutationSequence) issues.push("verification is stale after final mutation");
  if (finalOnly) {
    issues.push(...completionIssues(manifest));
  }
  if (!settings.skipProjection && manifest.eventLog?.projectionHash !== projectionHash(manifest)) issues.push("manifest projectionHash mismatch");
  if (runDirectory) {
    const events = path.join(runDirectory, EVENT_NAME);
    if (!fs.existsSync(events)) issues.push("events.jsonl is missing");
    else {
      const lines = fs.readFileSync(events, "utf8").split(/\r?\n/).filter(Boolean);
      let expected = 1;
      for (const line of lines) {
        try { const event = JSON.parse(line); if (event.sequence !== expected) issues.push(`event sequence expected ${expected}, got ${event.sequence}`); } catch { issues.push(`invalid event JSON at sequence ${expected}`); }
        expected += 1;
      }
      if (lines.length !== manifest.eventLog.lastSequence) issues.push("eventLog.lastSequence does not match events.jsonl");
    }
    const replay = replayProjection(runDirectory);
    issues.push(...replay.issues);
    if (replay.manifest && projectionHash(replay.manifest) !== projectionHash(manifest)) issues.push("events.jsonl replay does not match manifest projection");
    for (const message of manifest.messages) if (!fs.existsSync(path.join(runDirectory, message.bodyRef))) issues.push(`message body is missing: ${message.bodyRef}`);
  }
  return [...new Set(issues)];
}

function validateLegacy(manifest, finalOnly) {
  const issues = [];
  if (!LEGACY_SCHEMAS.has(String(manifest.schemaVersion))) issues.push(`Unsupported schemaVersion: ${manifest.schemaVersion}`);
  if (!manifest.topic) issues.push("legacy topic is required");
  if (!Array.isArray(manifest.stages)) issues.push("legacy stages[] is required");
  if (finalOnly && manifest.stages?.some((item) => !["completed", "not-applicable", "blocked", "failed"].includes(item.status))) issues.push("legacy final validation requires terminal stages");
  return issues;
}

function commandValidate(options) {
  const runDirectory = requireRunDirectory(options);
  const manifest = readManifestRaw(runDirectory);
  const issues = LEGACY_SCHEMAS.has(String(manifest.schemaVersion)) ? validateLegacy(manifest, Boolean(options.final)) : validateV2(manifest, runDirectory, Boolean(options.final));
  return { valid: issues.length === 0, schemaVersion: manifest.schemaVersion, legacyReadOnly: LEGACY_SCHEMAS.has(String(manifest.schemaVersion)), issues };
}

function commandStatus(options) {
  const runDirectory = requireRunDirectory(options);
  const raw = readManifestRaw(runDirectory);
  const replay = MUTABLE_SCHEMAS.has(String(raw.schemaVersion)) ? replayProjection(runDirectory) : { manifest: null, issues: [] };
  const recovered = replay.manifest && replay.issues.length === 0 && projectionHash(replay.manifest) !== projectionHash(raw);
  const manifest = recovered ? replay.manifest : raw;
  return {
    schemaVersion: manifest.schemaVersion,
    legacyReadOnly: LEGACY_SCHEMAS.has(String(manifest.schemaVersion)),
    runId: manifest.runId || path.basename(runDirectory),
    topic: manifest.topic,
    taskKind: manifest.taskKind || null,
    status: manifest.status || null,
    executionPath: manifest.executionPath || null,
    orchestrationMode: manifest.orchestration?.mode || manifest.runMode || null,
    workItems: manifest.workItems || manifest.stages || [],
    pendingActions: (manifest.actions || []).filter((item) => item.status === "pending"),
    acceptance: manifest.acceptance || null,
    maintenance: manifest.maintenance || null,
    feedbackDecision: manifest.feedbackDecision || null,
    projectionRecovered: Boolean(recovered),
    replayIssues: replay.issues
  };
}

function baseUsage() {
  return `agent-orchestrator.js <command> --run-directory <path> [options]\n\nCommands:\n  capabilities Report supported schemas and night contracts\n  init        Create a schema 2.0 run (2.1 for strict night) from --plan <json>\n  next        Emit currently executable idempotent actions\n  ack         Record adapter result from --result <json>\n  result      Consume asynchronous completion from --result <json>\n  message     Persist coordinator-routed communication\n  transition  Advance authorization, work, verification, demand acceptance, maintenance, feedback, or run state\n  status      Print current projection\n  validate    Validate consistency; add --final for completion gates\n\nVerification: transition --entity verification --status passed --verification-file <bindings.json>\nBindings: [{repoRoot, suite, evidenceFile}] from validation-evidence.js; required for writes.\nFeedback: transition --entity feedback-decision --status skipped --reason no-signal (on-signal only).\nRecovery: transition --entity action --id <id> --status cancelled --actor user --evidence-ref <resolution>.\n`;
}

function usage() {
  return baseUsage() + '\nNight policy (opt-in):\n  night-record --record <json> --actor <coordinator>  Record a decision or runner receipt\n  night-status [--demand <id>] --json               Read gates and current source bindings\n';
}

function main(argv = process.argv.slice(2)) {
  const { command, options } = parseArgs(argv);
  if (!command || command === "help" || options.help) { process.stdout.write(usage()); return 0; }
  const handlers = { capabilities: () => ({ schemas: ["2.0", "2.1"], features: ["preflight-only", "multi-repository-work-items", "managed-night-execution", "data-disposition", "night-convergence/v1", "night-execution-plan/v1", "browser-worker/v1", "night-frozen-sources/v1", "night-weekly-quota/v1", "night-client/v1"] }), init: commandInit, next: commandNext, ack: commandAck, result: options => commandAck(options, true), message: commandMessage, transition: commandTransition, status: commandStatus, validate: commandValidate, "night-record": commandNightRecord, "night-status": commandNightStatus };
  if (!handlers[command]) fail(`Unknown command: ${command}`);
  if (MUTATING_COMMANDS.has(command) && command !== "init") {
    const manifest = loadManifest(requireRunDirectory(options));
    assertMutable(manifest, command);
  }
  const result = handlers[command](options);
  if (command === "validate" && !result.valid) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return 1;
  }
  if (options.json || typeof result !== "string") process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  else process.stdout.write(`${result}\n`);
  return 0;
}

if (require.main === module) {
  try { process.exitCode = main(); }
  catch (error) { process.stderr.write(`${error.message}\n`); process.exitCode = error.exitCode || 1; }
}

module.exports = { recordNight, loadManifest, SCHEMA_VERSION, createManifest, validateV2, validateLegacy, projectionHash, scopeConflict, assertActionContext, consumeActionResult: (runDirectory, result, completion = false) => commandAck({ runDirectory, resultValue: result }, completion), main };
