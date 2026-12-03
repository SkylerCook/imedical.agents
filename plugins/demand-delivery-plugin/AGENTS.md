# Demand Delivery Plugin

本插件所有自有 skill 的帮助请求（`--help`、查看用法）先按[统一帮助协议](../../docs/guides/capability-help.md)展示帮助并结束，优先于插件启用、连接检查和业务前置。源定义随正常能力包更新分发，已有 thin-index 继续读取 source；帮助不自动启用插件。

主子需求拆分、共享提交或明确无代码时，先按[代码归属协议](../../docs/demand-code-ownership.md)核对业务与代码归属；skill和脚本采用新协议，旧草稿/批次保持原语义。业务有独立验收价值不因共享文件强制合并，子需求也不重复拥有代码。

跨插件阶段依赖以 manifest 的 availableDependencies 为事实源；触发时按[可用性依赖协议](../../docs/plugin-availability.md)检查，缺口仅阻塞对应阶段，显式 disabled 保留。

用户要求需求提交信息或明确提交时读取 [demand-commit](skills/demand-commit/SKILL.md)。使用项目已确认的数字需求号、standard/project 类型及精确文件范围；project 暂无编号时支持显式 `--no-id`，执行模式及约束见技能。与项目提交规范冲突时停止并说明，不替换项目规范。

连续人工验收、逐号交付、查询交付状态或汇总验收/交付编号时，读取 [demand-acceptance](skills/demand-acceptance/SKILL.md)，复用已有台账。`demand-acceptance --pass` 是验收通过并交付入口。范围确认、暂停和权限请求见技能[调用与授权](skills/demand-acceptance/SKILL.md#调用与授权)。默认定位当前工作区来源，`--worktree [路径]` 显式指定来源，最终实仓目标单独核实。明确批次用标准验收状态流；主子混合归属及整组完成按[代码归属](../../docs/demand-code-ownership.md)核对。

通用提交与验收索引不依赖 IRIS 或 BOS；选用标版 BOS 日志阶段时需已接入 bos-plugin。验收默认先 commit/push 再补日志，BOS 缺口或结果未知仅暂停日志，Git 完成即释放发布权；完整交付仍须全部适用回执，见技能“逐号交付”。新入口通过项目 plugin profile 接入；更新器按旧能力使用证据迁移项目引用与 owner 启用状态，旧入口已移除。各入口按自身授权契约执行，部署不包含在验收交付中。

脚本使用共享 workspace-context，保留 Overlay 归属、计划完整性、现场校验、pull 和 hook 门禁。HEAD 前进时按[同步复核协议](references/commit-upstream-check.md)由 Agent 核查并自动接续；提交实现只维护在 scripts/commit-demand.js，兼容协议见 [迁移说明](../../docs/demand-delivery-migration.md)。

标版提交、已有提交验收及纯前端交付都须执行[标版 i18n 复核](skills/demand-commit/SKILL.md#标版-i18n-复核)。

需求 apply 在第一个 commit 前用临时 Git 索引检查所有计划仓，HIS-MENU-AUTH 命中时输出文件、行号、影响和修正方向；暂存后再次核对。原生 Git 不经过此入口。

标版新推送按实际 Git SHA 核验完整提交信息。新验收交付走[隔离候选发布](references/acceptance-session.md#隔离候选发布)，已登记实仓提交沿原回执恢复。需要约束仓库日常 Git 提交时，按[仓库级标版提交检查](skills/demand-commit/SKILL.md#仓库级标版提交检查)显式启用命名 hook。
