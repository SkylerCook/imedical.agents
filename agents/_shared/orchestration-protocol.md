# AGENT 协作调度协议

本协议定义正式协作 run，与 skill 内部临时只读子 Agent 提效严格分离。

## Coordinator 集成指导

有跨参与者或跨仓依赖时，在现有 handoff 汇总 owner、逻辑仓库、实际 worktree、创建基点、待集成提交、目标基点、消费版本及验证状态。同源 worktree 通过 Git common directory 的物理身份关联；独立 clone 显式映射并核对提交，不按显示名或 remote 字符串判断同仓。单人单仓复用原记录，不增加协作步骤。

先确定验证对象是 worker 组合、隔离集成工作区还是目标分支，沿明确 merge 授权操作；未授权合回时交付隔离成果与断点。每次实际合入前重新核对目标 HEAD，变化后重新评估；worker 同步过集成分支不保证稍后的合入仍可快进。共享 helper/DTO/契约先明确 owner 和消费方。

检查文本冲突及接口、字段语义、默认值、配置、数据兼容；审查分别报告需求符合性和规范符合性，不固定增加 reviewer。跨仓不假设原子提交，逐仓记录成功/失败与恢复点；关联成果未齐时不得宣布完整交付，保留成功结果，独立成果继续，不自动全量回滚。

最终组合复用 sourceScopes、frozenVersion 及实际部署/测试回执，运行必要契约和贯通测试；worker 证据只复用仍有效部分，组合变化按影响重验。共享部署对象和可变数据冲突窗口由 Coordinator 排序，不以 worktree 隔离代替运行环境隔离。夜跑返修和依赖事件使用[夜跑接口](../../docs/night-policy.md#返修收敛与按需依赖)，无子 Agent 时由当前 Agent 串行承担这些职责。

## 独立决策维度

- `executionPath: fast | full | guarded` 描述开发路径和门禁深度。
- `orchestrationMode: serial | subagent | multi-session` 描述任务由何种执行形态完成。

`fast` 不表示可跳过适用 rules/skills，`multi-session` 也不表示获得写入、commit、merge、push 或部署授权。

- guidanceMode: auto | concise | assisted 只控制辅助程度，见 execution-guidance.md；不影响权限与门禁。

普通 skill 和短时只读协助不创建正式 run；持久恢复、正式任务图、并行写入、跨会话协作或用户明确要求才进入本协议。full/guarded 不自动启动六角色。无原生 skill/YAML 时直接按 Markdown 执行；无协作能力时串行，不能保持隔离则停止。

## 状态与文件

- 正式 run 使用 schema `2.0`，默认位于 `docs/agent-reports/<run-id>/`。
- `taskKind` 必须先分类为 `business-demand`、`framework-maintenance` 或 `other`。业务需求和框架维护使用互斥状态机；同一对话同时包含两类工作时建立独立记录，不共享验收、feedback 或完成状态。
- `events.jsonl` 是追加事件事实源，`00-run-manifest.json` 是当前投影。
- Coordinator 是唯一运行状态写入者；参与者通过 action result、message 和 handoff 返回结果。
- 消息和交接正文保存为 `messages/*.md`、`handoffs/*.md` 小文件。
- schema `1.0–1.2` 仅允许只读 `status` / `validate`，不得原地迁移。

## 授权

协作计划、远程写入、commit、merge、push、部署和 feedback 写入相互独立。`multi-session` 开始前展示任务图、会话数、角色、worktree、读写范围及不包含的外部动作；一次授权只覆盖当前 `planHash`。新增会话或扩大范围后必须重新授权。

可写的 multi-session 参与者必须使用不同隔离 worktree，并拥有互斥文件或模块范围；Coordinator 是唯一集成 owner。冲突按源码、可复现结果和测试证据裁决，无法裁决时请求用户决策。

创建或接续 worktree 时按[审阅交付规范](../../docs/guides/worktree-review.md)核对实际仓库查看入口、固定创建基点及提交归属；阶段完成或交接时执行其中[阶段提交与恢复点](../../docs/guides/worktree-review.md#阶段提交与恢复点)。多仓或 Overlay 覆盖工作区文件与直接打开容器的方式，记录 Git 验证和界面验证限制。无子 Agent 时由当前 Agent 执行同一要求。

## Adapter contract

调度器只生成 action，不直接调用产品 API。宿主 adapter 返回：

```json
{"actionId":"act-...","status":"succeeded","endpointId":"opaque-id","artifactRefs":["handoffs/result.md"],"error":null}
```

首批 adapter 名称为 `serial`、`subagent`、`session`、兼容入口 `codex-session`、`human`。运行时 capability probe 发现 adapter 不可用时，按 workflow 声明降级到 `serial` 或 `human`；能力缺失不得伪装为执行中故障。已确认 action 的幂等键不得再次执行。

## 完成、恢复和验证证据

新 run 声明 `orchestration.resultLifecycle=launch-result/v1`。spawn-subagent/create-session 的 succeeded ACK 必须带 endpointId，仅将 work 推进 running；宿主正式等待取得实际结果、Coordinator 核验后，通过 `result --result <json>` 消费，输入沿用 actionId/status/endpointId/artifactRefs/error。成功完成需同一 endpointId 与非空证据引用。重复相同结果幂等，冲突结果拒绝；blocked 表示未知，先核实，不自动重放。串行 run-serial 的 ACK 仍代表同步执行结果。

旧 schema 2.0 未声明此语义时保持可读，历史启动 ACK 不能证明实际完成；新工具不接收旧 run 的启动/完成结果，也不改历史事件，使用新 run 接续经核实的剩余范围。最终门禁报告未消费结果，不能手改 work=completed 绕过。执行结束但有人工验收项时交付摘要，business acceptance 仍独立。

完成命令和 validate --final 共用门禁：无 pending/blocked action、无未完成或失败 work item、有效验证、业务 accepted 或维护 maintenance-complete。授权请求被对应授权满足后确认请求 action，不冒充业务执行成功。blocked ACK 表示结果待核实，不自动重试；明确核实后以 --entity action --id <id> --status cancelled --actor user --evidence-ref <结果依据> 关闭未决动作，再恢复同一 work item。

写入 run 验证通过时使用 --verification-file，绑定 validation-evidence.js 的实际通过证据；完成前重新计算 scope 指纹，源码、产物和远端读回快照变更使验证失效。详细 CLI 见 docs/agent-orchestration.md。旧 schema 1.0–1.2 只读，旧 2.0 可补验证证据，不重写历史事件。

新建业务需求 run 时，Coordinator 按[最终验证](../../docs/agent-orchestration.md#写入范围的最终验证)核对实施项的代码自测证据，再推进本地验证和用户验收准备。用例随变更范围准备，正式执行结果随现有 verification 绑定。

feedbackReviewPolicy 新建默认 on-signal；旧记录缺省 always。业务验收不变；on-signal 无候选可显式 skipped/no-signal，重新修改后重置。辅助与反馈策略不加入 planHash，不改变历史 action ID/幂等键。

验证仓库身份：串行写入计划必须显式声明 repositoryRoot（实际仓库绝对路径）；隔离参与者使用绝对 worktree.ref。证据必须同时匹配仓库身份和受测路径，不能用另一仓库的同名文件通过验证。旧 run 缺少身份时通过 plan patch 补充并重新验证；新增 repositoryRoot 才进入 planHash，不改变未声明该字段的历史哈希。
