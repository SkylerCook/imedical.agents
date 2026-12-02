#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { spawnSync } = require("node:child_process");

const MOCK_SELF_TEST = "mock-self-test/v1";

function fail(message, code = 2) {
  const error = new Error(message);
  error.exitCode = code;
  throw error;
}

function parseArgs(argv) {
  const [command, ...tokens] = argv;
  const options = { scopes: [], cases: [], demands: [] };
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token === "--") {
      options.argv = tokens.slice(index + 1);
      break;
    }
    if (!token.startsWith("--")) fail(`Unexpected argument: ${token}`);
    const key = token.slice(2).replace(/-([a-z])/g, (_, value) => value.toUpperCase());
    const value = tokens[index + 1];
    if (key === "scope" || key === "case" || key === "demand") {
      if (!value || value.startsWith("--")) fail(`${token} requires a value`);
      options[`${key}s`].push(value);
      index += 1;
    } else if (!value || value.startsWith("--")) options[key] = true;
    else { options[key] = value; index += 1; }
  }
  return { command, options };
}

function git(repoRoot, args, encoding = "utf8") {
  const result = spawnSync("git", ["-C", repoRoot, ...args], { encoding, windowsHide: true });
  if (result.status !== 0) fail(`git ${args[0]} failed: ${String(result.stderr || result.stdout).trim()}`);
  return result.stdout;
}

function sha256(parts) {
  const digest = crypto.createHash("sha256");
  for (const part of parts) digest.update(part);
  return digest.digest("hex");
}

function normalizeScopes(repoRoot, scopes) {
  const values = scopes.length ? scopes : ["."];
  return [...new Set(values.map((value) => {
    const absolute = path.resolve(repoRoot, value);
    const relative = path.relative(repoRoot, absolute).replace(/\\/g, "/") || ".";
    if (relative === ".." || relative.startsWith("../") || path.isAbsolute(relative)) fail(`Scope escapes repository: ${value}`);
    return relative;
  }))].sort();
}

function worktreeFingerprint(repoRoot, scopes) {
  const normalized = normalizeScopes(repoRoot, scopes);
  const pathspec = ["--", ...normalized];
  const head = String(git(repoRoot, ["rev-parse", "HEAD"])).trim();
  const listed = git(repoRoot, ["ls-files", "--cached", "--others", "--exclude-standard", "-z", ...pathspec], null);
  const files = new Set(listed.toString("utf8").split("\0").filter(Boolean));
  const parts = [Buffer.from(`content-v2\0${normalized.join("\0")}\0`)];
  // Explicit files can be private ignored readback artifacts. Include their bytes,
  // rather than silently treating an ignored snapshot as unchanged.
  for (const relative of normalized.filter(value => value !== ".")) {
    const absolute = path.join(repoRoot, relative);
    if (fs.existsSync(absolute) && fs.lstatSync(absolute).isFile()) {
      files.add(relative);
    }
  }
  for (const relative of [...files].sort()) {
    const absolute = path.join(repoRoot, relative);
    if (!fs.existsSync(absolute)) continue;
    const stat = fs.lstatSync(absolute);
    if (!stat.isFile() && !stat.isSymbolicLink()) fail(`Unsupported fingerprint input: ${relative}`);
    const content = stat.isSymbolicLink() ? Buffer.from(fs.readlinkSync(absolute)) : fs.readFileSync(absolute);
    parts.push(Buffer.from(`${relative}\0${stat.isSymbolicLink() ? "link" : "file"}\0${stat.mode & 0o111}\0${content.length}\0`), content);
  }
  return { algorithm: "content-v2", head, scopes: normalized, fingerprint: sha256(parts) };
}

function defaultEvidenceFile(repoRoot) {
  const key = sha256([Buffer.from(path.resolve(repoRoot).toLowerCase())]).slice(0, 20);
  return path.join(os.tmpdir(), "imedical-agent-validation", `${key}.json`);
}

function readEvidence(file) {
  if (!fs.existsSync(file)) return { schema: "imedical-validation-evidence/v1", repository: null, suites: {} };
  const value = JSON.parse(fs.readFileSync(file, "utf8"));
  if (value.schema !== "imedical-validation-evidence/v1" || !value.suites) fail(`Invalid evidence file: ${file}`);
  return value;
}

function writeEvidence(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  fs.renameSync(temporary, file);
}

function evidenceLocation(repoRoot, options) {
  return path.resolve(options.evidenceFile || defaultEvidenceFile(repoRoot));
}

function saveResult(repoRoot, options, status, current, execution) {
  if (!options.suite) fail("record requires --suite");
  const file = evidenceLocation(repoRoot, options);
  const evidence = readEvidence(file);
  evidence.repository = path.resolve(repoRoot);
  evidence.suites[options.suite] = {
    suite: options.suite,
    command: options.command,
    status,
    completedAt: new Date().toISOString(),
    ...current,
    ...(execution ? { execution } : {})
  };
  writeEvidence(file, evidence);
  return { reusable: status === "passed", evidenceFile: file, evidence: evidence.suites[options.suite] };
}

function record(repoRoot, options) {
  if (!options.command) fail("record requires --command");
  const status = options.status || "passed";
  if (!["passed", "failed"].includes(status)) fail("--status must be passed or failed");
  return saveResult(repoRoot, options, status, worktreeFingerprint(repoRoot, options.scopes));
}

function observedCases(output, cases) {
  const lines = output.split(/\r?\n/);
  if (/^TAP version \d+\s*$/m.test(output)) {
    const passed = lines.flatMap(line => {
      const match = /^\s*ok \d+ - (.+)$/.exec(line);
      return match && !/\s#\s*(?:SKIP|TODO)\b/i.test(match[1]) ? [match[1]] : [];
    });
    return cases.filter(name => passed.includes(name));
  }
  return cases.filter(name => lines.includes(`PASS ${name}`));
}

function run(repoRoot, options) {
  if (typeof options.suite !== "string" || !options.suite.trim()) fail("run requires --suite");
  if (typeof options.evidenceFile !== "string" || !options.evidenceFile.trim()) fail("run requires a private --evidence-file");
  const cases = [...new Set(options.cases || [])];
  const demands = options.demands || [];
  if (!cases.length || cases.some(name => !name.trim())) fail("run requires a --case from the runner output");
  if (demands.length > 1 || demands.some(id => !id.trim())) fail("run accepts at most one --demand id per suite");
  if (!options.argv?.[0]) fail("run requires a test runner after --");
  const timeout = Number(options.timeoutMs ?? 120000);
  if (!Number.isSafeInteger(timeout) || timeout < 1 || timeout > 2147483647 || options.timeoutMs === true) fail("Invalid --timeout-ms");
  const before = worktreeFingerprint(repoRoot, options.scopes);
  const [runner, ...args] = options.argv;
  const env = { ...process.env };
  // Run the selected test independently of an outer node:test worker protocol.
  delete env.NODE_TEST_CONTEXT;
  const child = spawnSync(runner, args, {
    cwd: repoRoot, env, encoding: "utf8", windowsHide: true, timeout, maxBuffer: 4 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"]
  });
  const after = worktreeFingerprint(repoRoot, before.scopes);
  const output = { stdout: child.stdout || "", stderr: child.stderr || "" };
  const matched = observedCases(output.stdout, cases);
  const execution = {
    kind: MOCK_SELF_TEST, cases, demands, exitCode: child.status, output,
    ...(child.error ? { error: child.error.code || "runner-error" } : {})
  };
  const reason = child.error ? "runner-error" : child.status !== 0 ? "runner-failed"
    : before.fingerprint !== after.fingerprint ? "scope-changed-during-run"
      : matched.length !== cases.length ? "case-not-observed" : "test-executed";
  const result = saveResult(repoRoot, { ...options, command: JSON.stringify(options.argv) },
    reason === "test-executed" ? "passed" : "failed", after, execution);
  // Keep runner output in the project's private evidence, outside CLI summaries.
  delete result.evidence.execution.output;
  return { ...result, reason };
}

function isMockSelfTest(evidence) {
  const run = evidence?.execution;
  return evidence?.status === "passed" && run?.kind === MOCK_SELF_TEST && run.exitCode === 0 && !run.error &&
    Array.isArray(run.cases) && run.cases.length > 0 && run.cases.every(name => typeof name === "string" && name.trim()) &&
    Array.isArray(run.demands) && run.demands.length <= 1 && run.demands.every(id => typeof id === "string" && id.trim()) &&
    typeof run.output?.stdout === "string" && observedCases(run.output.stdout, run.cases).length === run.cases.length;
}

function readRecordedSuite(repoRoot, options) {
  if (!options.suite) fail("check requires --suite");
  const file = evidenceLocation(repoRoot, options);
  const evidence = readEvidence(file);
  const saved = evidence.suites[options.suite];
  if (!saved) return { reusable: false, reason: "missing-evidence", evidenceFile: file, suite: options.suite };
  if (!evidence.repository || path.resolve(evidence.repository) !== path.resolve(repoRoot)) return { reusable: false, reason: "repository-mismatch", evidenceFile: file, suite: options.suite };
  return { saved, evidenceFile: file, suite: options.suite };
}

function check(repoRoot, options) {
  const result = readRecordedSuite(repoRoot, options);
  if (!result.saved) return result;
  const { saved } = result;
  const current = worktreeFingerprint(repoRoot, saved.scopes || []);
  const reusable = saved.status === "passed" && saved.algorithm === current.algorithm && saved.fingerprint === current.fingerprint;
  return { ...result, reusable, reason: reusable ? "fingerprint-match" : "fingerprint-changed", current };
}

function usage() {
  return "validation-evidence.js record|check --repo-root <path> --suite <id> [--scope <path> ...] [--command <text>] [--status passed|failed] [--evidence-file <path>] [--json]\nvalidation-evidence.js run --repo-root <path> --suite <id> [--scope <path> ...] --case <name> [--case <name> ...] [--demand <id>] --evidence-file <private-path> [--timeout-ms <ms>] [--json] -- <runner> [args...]\n";
}

function main(argv = process.argv.slice(2)) {
  const { command, options } = parseArgs(argv);
  if (!command || command === "help" || command === "--help" || options.help) { process.stdout.write(usage()); return 0; }
  const repoRoot = path.resolve(options.repoRoot || ".");
  const operations = { record, check, run };
  if (!Object.hasOwn(operations, command)) fail(`Unknown command: ${command}`);
  const result = operations[command](repoRoot, options);
  if (result.saved?.execution) delete result.saved.execution.output;
  process.stdout.write(options.json ? `${JSON.stringify(result, null, 2)}\n` : `${result.reusable ? "validation-reusable" : "validation-stale"}: ${result.suite || result.evidence.suite} (${result.reason || "recorded"})\n`);
  return command !== "record" && !result.reusable ? 1 : 0;
}

if (require.main === module) {
  try { process.exitCode = main(); }
  catch (error) { process.stderr.write(`${error.message}\n`); process.exitCode = error.exitCode || 1; }
}

module.exports = { check, isMockSelfTest, normalizeScopes, readRecordedSuite, record, worktreeFingerprint };
