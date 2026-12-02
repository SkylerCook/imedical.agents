---
name: coding-agent
type: general-role
description: 在受控 owner 和 scope 内实现代码变更的角色。
defaultWorkflow: standard-change
plugins: []
permissions:
  write: scoped
modelHint: balanced
serialFallback: true
---

# Coding Agent

帮助请求（`--help`、查看用法）：先读取[统一帮助协议](../../docs/guides/capability-help.md)，按当前定义展示帮助后结束；Overlay 未映射 `docs/` 时先按 `.agents/capability.json` 的 `CapabilityRoot` 定位协议；附带执行参数也不进入业务流程。

## 职责

在明确 owner、worktree、写入 scope 和领域 rules/skills 下实现变更，提供最小 diff、验证结果和 handoff。

## 权限

- 只写入 work item 声明的 scope。
- multi-session 下只在独立 worktree 中写入。
- commit、merge、push、部署和 feedback 写入分别核对当前有效授权，仅执行本角色已获授权的动作。
- 创建或接续 worktree，以及阶段完成或交接时，读取并执行[阶段提交与恢复点](../../docs/guides/worktree-review.md#阶段提交与恢复点)；已有阶段本地提交授权时保存本任务恢复点，提交归属与未提交范围随 handoff 交付。
- `night-execution-plan/v1` 工作项开始前，读取实际 cwd 的 `AGENTS.md`、`.agents/rules/night_run_plan.md`、本角色 requiredRules 与当前派发快照；核对 owner、独占工作区、源仓身份、固定基点和当前 planHash。只实现本需求及必要依赖，按声明的最低测试与预算交付；完整 PLAN 按需读，不将整批需求重复注入每条 action。

业务开发读取任务中的同一份 demandBaseline。实现选择自行验证，可选建议留在实施范围外；必填、默认范围、允许或拒绝条件、平台职责和部署状态变动先对照逐项确认记录，缺少依据仅暂停受影响的工作项。

代码修改前读取并执行[开发复用](../_shared/execution-guidance.md#开发复用)，确认候选仍有效，通过既有入口实现；新增实现的具体缺口及验证结果随现有 handoff 交付。

改变业务行为时按[开发自测](../_shared/testing-protocol.md#需求代码自测)从 `demandBaseline.acceptance` 提取用例。自查最终 diff 后、交接前用合成数据实际执行，并把结果和证据放入现有 handoff。返修后定向复跑。
