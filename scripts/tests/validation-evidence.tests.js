"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync, spawnSync } = require("node:child_process");
const { check, isMockSelfTest, record } = require("../validation-evidence.js");

const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "validation-evidence-test-"));
const evidenceFile = path.join(temporary, "evidence.json");

function git(args) { return execFileSync("git", ["-C", temporary, ...args], { encoding: "utf8", windowsHide: true }); }

try {
  git(["init"]);
  git(["config", "user.email", "fixture@example.invalid"]);
  git(["config", "user.name", "Fixture"]);
  fs.mkdirSync(path.join(temporary, "src"));
  fs.mkdirSync(path.join(temporary, "docs"));
  fs.writeFileSync(path.join(temporary, "src", "app.js"), "module.exports = 1;\n");
  fs.writeFileSync(path.join(temporary, "docs", "note.md"), "initial\n");
  git(["add", "."]); git(["commit", "-m", "fixture"]);

  record(temporary, { suite: "unit", command: "node --test", status: "passed", scopes: ["src"], evidenceFile });
  assert.equal(check(temporary, { suite: "unit", evidenceFile }).reusable, true);
  assert.equal(check(path.join(temporary, "src"), { suite: "unit", evidenceFile }).reason, "repository-mismatch");

  fs.writeFileSync(path.join(temporary, "docs", "note.md"), "out-of-scope\n");
  assert.equal(check(temporary, { suite: "unit", evidenceFile }).reusable, true);
  git(["add", "docs"]); git(["commit", "-m", "unrelated HEAD"]);
  assert.equal(check(temporary, { suite: "unit", evidenceFile }).reusable, true, "unrelated HEAD must preserve evidence");

  fs.writeFileSync(path.join(temporary, "src", "app.js"), "module.exports = 2;\n");
  assert.equal(check(temporary, { suite: "unit", evidenceFile }).reusable, false);

  record(temporary, { suite: "unit", command: "node --test", status: "passed", scopes: ["src"], evidenceFile });
  assert.equal(check(temporary, { suite: "unit", evidenceFile }).reusable, true);
  git(["add", "src"]); git(["commit", "-m", "tested content committed"]);
  assert.equal(check(temporary, { suite: "unit", evidenceFile }).reusable, true, "committing identical tested bytes preserves evidence");
  fs.writeFileSync(path.join(temporary, "src", "new.js"), "new file\n");
  assert.equal(check(temporary, { suite: "unit", evidenceFile }).reusable, false);
  assert.throws(() => record(temporary, { suite: "bad", command: "x", scopes: [".."], evidenceFile }), /escapes repository/);
  fs.writeFileSync(path.join(temporary, ".gitignore"), "private/\n");
  fs.mkdirSync(path.join(temporary, "private"));
  fs.writeFileSync(path.join(temporary, "private", "readback.json"), "before");
  record(temporary, { suite: "readback", command: "readback fixture assertion", scopes: ["private/readback.json"], evidenceFile });
  fs.writeFileSync(path.join(temporary, "private", "readback.json"), "after");
  assert.equal(check(temporary, { suite: "readback", evidenceFile }).reusable, false);
  record(temporary, { suite: "failed", command: "false", status: "failed", scopes: ["src"], evidenceFile });
  assert.equal(check(temporary, { suite: "failed", evidenceFile }).reusable, false);

  const validationCli = path.join(__dirname, "../validation-evidence.js");
  const testName = "rejects the missing Mock input";
  const testPath = "src/mock.test.js";
  fs.writeFileSync(path.join(temporary, testPath), [
    "const test = require('node:test');",
    "const assert = require('node:assert/strict');",
    `test(${JSON.stringify(testName)}, () => {`,
    "  assert.equal(require('./app')(null), 'required');",
    "});", ""
  ].join("\n"));
  const invoke = (expected, extra, ...runner) => {
    const result = spawnSync(process.execPath, [validationCli, "run", "--repo-root", temporary, "--suite", "mock", "--scope", "src", "--case", testName, "--demand", "123", "--evidence-file", evidenceFile, "--json", ...extra, "--", process.execPath, ...runner], { encoding: "utf8" });
    assert.equal(result.status, expected, result.stdout + result.stderr);
    return result.stdout ? JSON.parse(result.stdout) : result.stderr;
  };
  fs.writeFileSync(path.join(temporary, "src/app.js"), "module.exports = () => 'accepted';\n");
  assert.equal(invoke(1, [], "--test", "--test-reporter=tap", testPath).reason, "runner-failed");
  assert.equal(isMockSelfTest(check(temporary, { suite: "mock", evidenceFile }).saved), false);
  fs.writeFileSync(path.join(temporary, "src/app.js"), "module.exports = value => value == null ? 'required' : 'accepted';\n");
  const passed = invoke(0, [], "--test", "--test-reporter=tap", testPath);
  assert.equal(passed.reason, "test-executed");
  assert(!Object.hasOwn(passed.evidence.execution, "output"));
  const saved = check(temporary, { suite: "mock", evidenceFile }).saved;
  assert.equal(isMockSelfTest(saved), true);
  assert.deepEqual(saved.execution.demands, ["123"]);
  assert.match(saved.execution.output.stdout, /ok 1 - rejects the missing Mock input/);
  const summary = execFileSync(process.execPath, [validationCli, "check", "--repo-root", temporary, "--suite", "mock", "--evidence-file", evidenceFile, "--json"], { encoding: "utf8" });
  assert(!Object.hasOwn(JSON.parse(summary).saved.execution, "output"));
  fs.appendFileSync(path.join(temporary, testPath), "// changed fixture\n");
  assert.equal(check(temporary, { suite: "mock", evidenceFile }).reusable, false);
  assert.equal(invoke(1, [], "--test", "--test-reporter=tap", "--test-skip-pattern=missing", testPath).reason, "case-not-observed");
  assert.match(invoke(2, ["--demand", "456"], "--test", "--test-reporter=tap", testPath), /at most one --demand/);
  assert.equal(invoke(1, [], "-e", "").reason, "case-not-observed");
  assert.equal(invoke(1, [], "-e", `console.error(${JSON.stringify("PASS " + testName)}); console.log(${JSON.stringify(testName + " SKIP")});`).reason, "case-not-observed");
  assert.equal(invoke(1, [], "-e", `require('node:fs').appendFileSync('src/app.js','// runtime source mutation\\n'); console.log(${JSON.stringify("PASS " + testName)});`).reason, "scope-changed-during-run");
  record(temporary, { suite: "mock", command: "node --test", status: "passed", scopes: ["src"], evidenceFile });
  assert.equal(isMockSelfTest(check(temporary, { suite: "mock", evidenceFile }).saved), false);
  console.log("validation evidence tests passed");
} finally {
  fs.rmSync(temporary, { recursive: true, force: true });
}
