"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "../..");
const read = (relative) => fs.readFileSync(path.join(root, relative), "utf8");
const registry = read("agents/agent-registry.md");
const workflowRegistry = read("workflows/workflow-registry.md");
const orchestration = read("agents/_shared/orchestration-protocol.md");
const standard = read("workflows/standard-change.workflow.md");
const iris = read("workflows/iris-change.workflow.md");
const manifest = JSON.parse(read("plugins/agent-context-kit/templates/agent-run-manifest.json"));
const plan = JSON.parse(read("plugins/agent-context-kit/templates/agent-run-plan.json"));
const lifecycle = read("agents/_shared/delivery-lifecycle.md");
const maintenanceLifecycle = read("agents/_shared/maintenance-lifecycle.md");
const feedback = read("plugins/agent-framework-evolution/skills/agent-framework-feedback/SKILL.md");
const maintenance = read(".agents/skills/agent-kit-maintenance/SKILL.md");

for (const role of ["coordinator", "explorer", "planner", "coding", "review", "testing"]) {
  assert(registry.includes(`${role}-agent`));
  assert(fs.existsSync(path.join(root, "agents", `${role}-agent`, "AGENT.md")));
  assert(read(`agents/${role}-agent/AGENT.md`).startsWith("---"));
  assert(!fs.existsSync(path.join(root, "agents", `${role}-agent`, "bindings.yaml")));
}
for (const entry of fs.readdirSync(path.join(root, "agents")).filter(name => name.endsWith("-agent"))) {
  const definition = read(`agents/${entry}/AGENT.md`);
  const header = definition.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  assert(header, `${entry}: frontmatter required`);
  assert(header[1].includes(`name: ${entry}`));
  assert(/^description: .+/m.test(header[1]));
  const workflow = header[1].match(/^defaultWorkflow: (.+)/m)?.[1].trim();
  assert(workflow && fs.existsSync(path.join(root, "workflows", `${workflow}.workflow.md`)));
  assert(!fs.existsSync(path.join(root, "agents", entry, "bindings.yaml")));
}
assert(registry.includes("iris-change-agent"));
assert(workflowRegistry.includes("standard-change"));
assert(workflowRegistry.includes("iris-change"));
assert(orchestration.includes("executionPath: fast | full | guarded"));
assert(orchestration.includes("orchestrationMode: serial | subagent | multi-session"));
for (const marker of ["serial", "subagent", "codex-session", "human", "幂等"]) assert(orchestration.includes(marker));
for (const marker of ["taskKind=business-demand", "taskKind=framework-maintenance", "acceptance-pending", "maintenance-complete", "serial -> human", "collaborationPlan"]) assert(standard.includes(marker));
assert(iris.includes("i18n-agent"));
assert.equal(manifest.schemaVersion, "2.0");
for (const key of ["taskKind", "participants", "workItems", "actions", "messages", "authorizations", "acceptance", "maintenance", "feedbackDecision"]) assert(Object.hasOwn(manifest, key));
assert.equal(plan.taskKind, "other");
assert.equal(plan.feedbackReviewApplicable, false);
assert.equal(manifest.acceptance.status, "not-applicable");
assert.equal(manifest.maintenance.status, "not-applicable");
assert.equal(manifest.feedbackDecision.applicable, false);
for (const marker of ["implementing", "locally-verified", "acceptance-pending", "accepted", "默认只读"]) assert(lifecycle.includes(marker));
assert(lifecycle.includes("../../plugins/agent-framework-evolution/skills/agent-framework-feedback/SKILL.md#写入授权与自动待审补丁"));
for (const marker of ["taskKind=framework-maintenance", "maintaining", "locally-verified", "maintenance-complete", "不触发或提示需求 feedback", "拆成两个独立记录"]) assert(maintenanceLifecycle.includes(marker));
for (const marker of ["feedbackReviewApplicable=true", "只读审查", "acceptance-pending", "不得读取 experience 文件", "纯 `imedical.agents` 框架维护"]) assert(feedback.includes(marker));
const authorization = feedback.split("## 写入授权与自动待审补丁")[1]?.split(/\n## /)[0];
assert(authorization, "feedback authorization must have an authoritative section");
for (const marker of ["只读审查是默认模式", "人类用户的明确指令", "动作授权", "自动待审补丁模式", "源仓身份", "允许的 owner/动作范围", "独立 worktree/branch", "无需逐项重复询问", "提交、推送、发布、合并、部署及业务工程更新各自核对授权"]) {
  assert(authorization.includes(marker), `feedback authorization must preserve ${marker}`);
}
assert(maintenance.includes("不触发 `agent-framework-feedback`"));
assert(maintenance.includes("不在收尾时向用户建议 feedback"));
assert(maintenance.includes("taskKind=framework-maintenance"));
for (const relative of ["agents/i18n-agent/AGENT.md", "workflows/i18n-change.workflow.md", "plugins/agent-context-kit/templates/AGENTS.template.md", "plugins/agent-context-kit/templates/AGENTS.context-snippet.md"]) {
  const content = read(relative);
  assert(content.includes("acceptance-pending"), `${relative} must reference acceptance-pending`);
  assert(content.includes("只读"), `${relative} must keep feedback review read-only`);
}

console.log("agent framework contract tests passed");

// Reuse routing is a structural contract. Agent behavior is exercised separately.
const reuseProtocol = "agents/_shared/execution-guidance.md";
const reuseRule = "plugins/coding-iris-plugin/rules/iris_coding_general.md";
function assertReuseLink(source, target) {
  const links = [...read(source).matchAll(/\[[^\]]+\]\(([^)]+)#开发复用\)/g)];
  assert(links.some(match => path.resolve(root, path.dirname(source), match[1]) === path.resolve(root, target)),
    `${source} must route reuse checks to ${target}`);
  assert(read(target).includes("## 开发复用"), `${target} must provide the linked section`);
}
for (const role of ["explorer", "planner", "coding", "review", "coordinator"]) {
  assertReuseLink(`agents/${role}-agent/AGENT.md`, reuseProtocol);
}
for (const workflow of ["standard-change", "iris-change"]) {
  assertReuseLink(`workflows/${workflow}.workflow.md`, reuseProtocol);
}
assertReuseLink(reuseRule, reuseProtocol);
for (const skill of ["iris-coding", "iris-backend-coding", "iris-frontend-coding"]) {
  const entry = `plugins/coding-iris-plugin/skills/${skill}/SKILL.md`;
  assertReuseLink(entry, reuseRule);
  assert(read(entry).includes("最终 diff 后"), `${skill} must cover final review`);
}
const reuse = read(reuseProtocol).split("## 开发复用")[1];
for (const behavior of ["消费者兼容性", "源码不完整", "图谱缺失", "单 Agent", "唯一 owner", "两处源码位置", "CapabilityRoot", "现有 I/O"]) {
  assert(reuse.includes(behavior), `reuse guidance must cover ${behavior}`);
}
console.log("development reuse routing contract tests passed");

const testingProtocol = "agents/_shared/testing-protocol.md";
assert.match(read(testingProtocol), /^## 需求代码自测$/m);
const selfTestLinks = [
  "agents/_shared/delivery-lifecycle.md",
  "agents/_shared/execution-guidance.md",
  "agents/coding-agent/AGENT.md",
  "agents/testing-agent/AGENT.md",
  "workflows/standard-change.workflow.md",
  "workflows/bos-demand.workflow.md",
  "workflows/bos-demand-unattended.workflow.md",
  "workflows/iris-change.workflow.md",
  "plugins/coding-iris-plugin/references/iris-offline-development.md",
  "plugins/mobile-dev/rules/mobile_dev.md"
];
for (const skill of ["iris-coding", "iris-backend-coding", "iris-frontend-coding"]) {
  const entry = `plugins/coding-iris-plugin/skills/${skill}/SKILL.md`;
  const content = read(entry);
  assert(content.indexOf("#需求代码自测") < content.indexOf("developmentMode"), `${entry}: route self-test before switching to offline`);
  selfTestLinks.push(entry);
}
for (const entry of selfTestLinks) {
  const target = read(entry).match(/\]\(([^)]+)#需求代码自测\)/)?.[1];
  assert(target, `${entry}: self-test route is missing`);
  assert.equal(path.resolve(root, path.dirname(entry), target), path.resolve(root, testingProtocol));
}
