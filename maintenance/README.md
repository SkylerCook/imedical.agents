# 框架维护资料

本目录仅服务 imedical.agents 源仓维护，不加入业务项目 sparse checkout。项目使用说明见[项目文档](../docs/README.md)，维护状态与队列仍由[维护记忆入口](../memory/agent-kit-maintenance-memory.md)管理。

| 任务 | 入口 |
|---|---|
| 评估既有能力、复盘返工、决定是否升级、核对每次提交的实测 | [维护流程与实测记录写法](governance/framework-capability-review.md) |
| 会话诊断减负、自动恢复与调度成本 | [实施、测量和试点记录](validation/iris-session-governance-2026-11-13.md) |
| IRIS 统一会话候选与发布边界 | [本机验证及未完成项](validation/iris-managed-sessions-2026-10-30.md) |
| IRIS XML 双通道导出、开发基线接入及实际项目升级 | [框架实施与部署计划](design/iris-xml-baseline-integration-plan.md)，本地实现已完成；[真实验收指南](../docs/guides/iris-xml-baseline-acceptance.md)，发布、实际项目更新和服务端部署未执行 |
| 自有 skill / Agent 帮助及随更新分发 | [验证与实际调用边界](validation/capability-help-2026-10-22.md) |
| 项目知识库目录治理的本机证据与未部署边界 | [源仓验证](validation/project-knowledge-layout-2026-10-24.md) |
| 目录用途说明、旧导航接管和普通更新 | [本机模拟与升级步骤](validation/project-docs-navigation-2026-10-26.md) |
| IRIS 项目开发、独立 Git、License 准入及冻结发布 | [本机验证与试点边界](validation/iris-project-demand-development-2026-10-24.md) |
| 调整文档目录或部署边界 | [文档布局与迁移](governance/documentation-layout.md)、[机器核对清单](governance/documentation-layout.json) |
| 插件版本、发布记录与兼容审计 | [组件版本治理](governance/component-version-management.md) |
| 回看早期工作区方案 | [Workspace Kit v0.2.0](design/ai-coding-workspace-kit-v0.2.0.md)，历史设计，不作为当前项目入口 |
| 框架演进证据及待验收基准 | [验证记录](validation/agent-evolution.md) |
| 框架演进维护交接 | [维护者交接](validation/agent-evolution-maintainer-handoff.md) |
| i18n 协作历史样本 | [i18n P1](validation/i18n-agent-p1/README.md) |
| 打印国际化候选经验 | [案例复盘](validation/cases/print-i18n-case.md) |
| 医生站 AI 源仓验证 | [维护验证说明](validation/iris-imedical-doctor-ai.md) |
| UI 规范提炼、读取门禁与经验回归 | [源仓改进与验证边界](validation/ui-framework-optimization-2026-10-23.md) |
| UI 插件首版与匿名 HISUI 测量 | [验证及本地接入边界](validation/iris-ui-2026-10-21.md) |
| 公司 UI 规范、截图/浏览器评审及 IRIS 适配依赖 | [本轮验证与试读边界](validation/imedical-ui-2026-10-21.md) |
| UI 技能实际使用、局部修复与过度验证纠偏 | [流程复盘及框架回归](validation/ui-skill-usage-2026-10-22.md) |
| UI 业务共性、主题条件与候选扫描 | [改造、场景试读及验证边界](validation/ui-cross-theme-2026-10-22.md) |
| 项目工具的源仓验证 | [交接与兼容验证](validation/project-tools.md) |
| BOS 夜跑 2.1 源仓验证与试点边界 | [验证说明](validation/bos-night-framework-v2.1.md) |
| 事前 PLAN、并行/冻结交付与持续浏览器治理 | [本轮验证及限制](validation/night-governance-2026-10-19.md) |
| 客户端启动、停止回执与温和退出 | [修复及验证边界](validation/night-client-lifecycle-2026-10-23.md) |
| 夜跑成果保护、监督与成本回归 | [六处修复及验证边界](validation/night-cost-regression-2026-10-20.md) |
| 第三次无人值守需求处理的框架观察 | [原始观察记录](validation/bos-night-run-3-observations-2026-10-18.md)，本轮治理实施与限制见上方验证 |
| 知识资料更新、向量增量维护与中断续建 | [知识库维护 skill](../.agents/skills/knowledge-maintenance/SKILL.md)、[来源导入说明](governance/imedical-knowledge.md) |
| HISUI 固定提交资产升级与校验 | [HISUI 源仓构建](hisui-build/README.md) |

历史案例和旧运行记录只保留证据语义，不作为当前脚本调用或生产部署指令。新业务项目的部署计划、私有脚本和运行记录应归目标项目；已获用户授权删除的旧部署样本不在维护区保留副本。

插件体系组合、反选依赖、按需 vendor 与显式迁移的实现及验证见[按需部署记录](validation/plugin-on-demand-2026-11-13.md)。

IRIS MCP v1.7.1 受管构建、官方 skill 快照及验收边界见[升级记录](validation/iris-mcp-171-upgrade-2026-11-13.md)。

Kotlin 移动端默认开发规范的去重、验证与同步边界见 [维护记录](validation/mobile-development-2026-11-17.md)。
