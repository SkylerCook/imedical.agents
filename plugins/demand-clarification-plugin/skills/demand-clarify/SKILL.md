---
name: demand-clarify
description: 开工前核对本次交付、沿用契约、逐项确认的业务变化和验收例；区分可自主实施的优化、候选建议和须确认的业务变化。
---

直接开发和 BOS 共用现有任务中的 demandBaseline。delivery 引用用户目标及明确纠正，preserve 记录既有契约及来源，changes 仅容纳用户明确确认的变化（before、after、affected、confirmation 原话或记录引用），acceptance 填可验证的实例。无变化时 changes 为 []。四项构成同一份基线，不另建审批文档。多需求批次按需求号保存到 demandBaselines 映射。

Agent 读取原需求、实际入口及当前 Plan，先把无依据的附加项移出；优化可自行落地，有价值的行为变化单列为建议。不要用整份 Plan 的执行授权补签未列明的变化。受影响的可写 work item 单独列明拟改变的条件（businessChanges 为 changes 中 after 的逐字引用）；未获确认的变化阻断该项，其他项照常推进。对涉及平台边界的入口，把既有检查器输入放入该项 businessEntries，保留源码证据。修正后重新生成受管计划并沿用现有恢复与授权流程。

普通会话从项目根通过标准输入执行能力包 scripts/check-business-entry.js，输入含 demandBaseline 与 workItem；受管 next 从同一计划校验。普通会话直接写文件仍属流程约束。实施和 Review 均读取原始需求及同一份基线。Review 检查最终差异与新文件，尤其是原先允许而如今拒绝的路径、默认范围、批量行为和部署状态变化；需要证据时使用兼容用例。
