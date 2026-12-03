# 能力目录（非 xc）

IRIS 初始化的配置补缺、诊断和受管索引生成由 [coding-iris-init](../../plugins/coding-iris-plugin/skills/coding-iris-init/SKILL.md) 统一编排，源码与服务器编码由同一 owner 契约管理。

查看任意自有 skill / Agent 的用法，可请求 `--help` 或“查看用法”，见[统一帮助](capability-help.md)。帮助覆盖 init、xc 和 Agent；本目录的非 xc 清单范围保持。

[无人值守治理](../night-governance.md) 初筛后先基础探测、原预算内补齐项目适配与用例并定向复验，再制定详细 PLAN；[逐用例能力与缺口](../night-acceptance.md#逐需求预检与补齐)按实际认证和写入副作用取证。在同一 run 上绑定实体 PLAN、角色上下文、双 Developer / 双 Tester、联合源码保护、持续认证及宿主监督 worker、周额度和分级成本报告；最低自检与证据等级分开，无新增 skill 或文件锁服务。

[夜跑决策策略](../night-policy.md)为现有 Coordinator 增加两阶段分级、投入复评与固定抽验，显式启用；复用原事件、验证指纹和 runner，不增加常驻角色或 skill。

已有 2.1 run 的容量增长沿原 `night-record` 接口，需要用户事实引用、无活动写入及全部有效授权，见[容量调整](../night-policy.md#运行中调整容量)；不新增技能或权限来源。

共享 [夜跑 workflow](../../workflows/bos-demand-unattended.workflow.md) 与 [分层 runner](../night-acceptance.md) 复用现有插件，不增加 skill 数量；coding-iris-plugin 提供 Broker 机器调用。

面向使用者的插件、skill 与 rule 清单。先读[使用指南](capability-guide.md)，或按下面的插件定位具体入口。

范围：当前非 `imedicalxc-*` 插件，共 **18 个插件、67 个 skill、38 个 rule**；skill 数包含初始化和兼容入口，不包含 vendor skills、Agent 生成入口或源仓维护 skill。xc 本轮未编入，后续单独补齐。清单按当前文件快照核对；版本和依赖范围以各插件 manifest 为准。

共享测试能力见 [测试运行时](../testing-runtime.md)：项目适配的会话检查/心跳、实际加载版本和资源收尾，不新增插件或日常 skill。

## 插件一览

插件是能力包和启用边界，skill 是任务入口，rule 是执行约束。目录存在仅表示 available；实际使用还要检查目标工程的插件状态。

| 插件 | 用途 | 接入入口 | 直接依赖 |
|---|---|---|---|
| [demand-clarification-plugin](#demand-clarification-plugin) | 需求澄清与按需的高影响调查 | [demand-clarify](../../plugins/demand-clarification-plugin/skills/demand-clarify/SKILL.md)、[demand-impact-analysis](../../plugins/demand-clarification-plugin/skills/demand-impact-analysis/SKILL.md) | 无插件依赖 |
| [demand-delivery-plugin](#demand-delivery-plugin) | 需求提交（project 支持显式无编号）与连续人工验收 | demand-commit、demand-acceptance；无专用初始化 | 核心无依赖，BOS 阶段条件使用 bos-plugin |
| [bos-plugin](#bos-plugin) | BOS 查询与跨技术栈需求处理 | [bos-init](../../plugins/bos-plugin/skills/bos-init/SKILL.md) | 无插件依赖 |
| [agent-context-kit](#agent-context-kit) | 项目上下文、宿主技能接入、需求交接 | [project-context-maintenance](../../plugins/agent-context-kit/skills/project-context-maintenance/SKILL.md) | 无插件依赖 |
| [agent-framework-evolution](#agent-framework-evolution) | 已验收业务需求反馈与通用能力打包 | [agent-framework-evolution-init](../../plugins/agent-framework-evolution/skills/agent-framework-evolution-init/SKILL.md) | 无插件依赖 |
| [coding-iris-plugin](#coding-iris-plugin) | IRIS 前后端开发、知识查询、DEV→PRD 需求移植与部署 | [coding-iris-init](../../plugins/coding-iris-plugin/skills/coding-iris-init/SKILL.md) | 无插件依赖 |
| [document-generation-plugin](#document-generation-plugin) | 按模板和素材生成业务文档 | [generate-document](../../plugins/document-generation-plugin/skills/generate-document/SKILL.md)；无专用初始化 | 无插件依赖 |
| [extract-doc](#extract-doc) | 文档解析和结构化落盘 | [extract-doc-ingest](../../plugins/extract-doc/skills/extract-doc-ingest/SKILL.md) | 无插件依赖 |
| [i18n-iris-plugin](#i18n-iris-plugin) | IRIS 页面、字典与打印国际化 | [i18n-project-init](../../plugins/i18n-iris-plugin/skills/i18n-project-init/SKILL.md) | coding-iris-plugin |
| [iris-codegraph](#iris-codegraph) | IRIS/ObjectScript 图谱构建与查询 | [iris-codegraph](../../plugins/iris-codegraph/skills/iris-codegraph/SKILL.md) | coding-iris-plugin |
| [codegraph-query](#codegraph-query) | 现有前端或脚本 CodeGraph 索引查询 | [codegraph-query](../../plugins/codegraph-query/skills/codegraph-query/SKILL.md) | iris-codegraph |
| [iris-cure-form-dev](#iris-cure-form-dev) | CA/CR 治疗表单开发、响应式改造与部署 | [cure-form-init](../../plugins/iris-cure-form-dev/skills/cure-form-init/SKILL.md) | extract-doc、coding-iris-plugin |
| [iris-external-reg](#iris-external-reg) | 第三方预约挂号专用接口开发 | [iris-external-reg](../../plugins/iris-external-reg/skills/iris-external-reg/SKILL.md) | extract-doc、coding-iris-plugin |
| [iris-imedical-doctor-ai](#iris-imedical-doctor-ai) | 医生站 AI 集成与兼容验证 | [iris-imedical-doctor-ai-init](../../plugins/iris-imedical-doctor-ai/skills/iris-imedical-doctor-ai-init/SKILL.md) | coding-iris-plugin |
| [imedical-ui](#imedical-ui) | 公司 UI 规范及截图/浏览器评审 | [imedical-ui-init](../../plugins/imedical-ui/skills/imedical-ui-init/SKILL.md) | 无插件依赖 |
| [iris-ui](#iris-ui) | IRIS CSP＋HISUI 的公司 UI 规范落地适配 | [iris-ui-init](../../plugins/iris-ui/skills/iris-ui-init/SKILL.md) | coding-iris-plugin、imedical-ui |
| [iris-interface-dev](#iris-interface-dev) | 通用接口文档解析、字段匹配与实现 | [iris-interface-init](../../plugins/iris-interface-dev/skills/iris-interface-init/SKILL.md) | extract-doc、coding-iris-plugin |

接入入口不一定是纯初始化 skill：例如 project-context-maintenance、extract-doc-ingest 和两个图谱入口也承担日常任务。是否生成薄索引以 manifest 的 thinIndex.excludeSkills 为准；不能仅按 initSkill 字段排除。

## demand-clarification-plugin

直接开发、BOS 和受管开发共用同一份需求基线，在已有任务记录中写明交付目标、要保留的行为、用户已确认的变化和验收例。见[使用示例](capability-guide.md#demand-clarification-plugin)。

## demand-delivery-plugin

| Skill | 用途 | 类型 |
|---|---|---|
| [demand-commit](../../plugins/demand-delivery-plugin/skills/demand-commit/SKILL.md) | standard/project 提交计划、本地提交与验证，project 可显式 --no-id | 上游快进后用只读复核定位交集。标版新提交推送前检查消息，Git 2.54+ 可按仓启用本地格式钩子 |
| [demand-acceptance](../../plugins/demand-delivery-plugin/skills/demand-acceptance/SKILL.md) | 连续人工验收、实仓提交推送后按需补标版 BOS、主子混合交付/无代码跳过、交付回执与编号汇总 | `--pass` 验收通过并交付，支持编号列表或多行编号＋标题。默认当前工作区来源，最终实仓目标单独核实。`--worktree [路径]` 指定来源 |

接入与已删除旧入口的迁移见 [迁移说明](../demand-delivery-migration.md)。

## bos-plugin

BOS 与需求交付按 manifest 的阶段声明复用能力；缺失提示与调用检查见[可用性依赖](../plugin-availability.md)。

跨技术栈的 BOS 只读查询与已有需求处理，按需求复用项目已启用插件，无 IRIS 插件强依赖。详见 [插件说明](../../plugins/bos-plugin/README.md)。

夜跑在既有调度器上使用 2.1 单批次多仓、启动前预检及自动回执，普通 2.0 兼容，见[运行契约](../night-policy.md#schema-21-启动契约)。

| 入口 | 中文用途 | 入口类型 |
|---|---|---|
| [bos-init](../../plugins/bos-plugin/skills/bos-init/SKILL.md) | 个人身份初始化、明确接入和项目发现 | 初始化入口 |
| [bos-demand-entry](../../plugins/bos-plugin/skills/bos-demand-entry/SKILL.md) | 从Git、主题/资料或工作记录生成需求、回填编号；代码可按主子归属衔接提交 | 日常入口；支持给其他组提需，--work 工作记录；名称按[标版标签规则](../../plugins/bos-plugin/skills/bos-demand-entry/SKILL.md#需求名称与标版标签各类来源共用)逐条判断 |
| [bos-demand-query](../../plugins/bos-plugin/skills/bos-demand-query/SKILL.md) | 个人开发待办、工作量，或人员/组列表、详情和附件元数据 | 默认待办；`--todo [日期或范围]` / `--workload 日期或范围`，可叠加 `--proj` / `--dev`，支持 `--sort` / `--order` 日期排序，只读 |
| [bos-demand-handle](../../plugins/bos-plugin/skills/bos-demand-handle/SKILL.md) | 需求实施验证、授权提交与标版提交后日志补录衔接 | 日常入口 |
| [bos-code-update-log](../../plugins/bos-plugin/skills/bos-code-update-log/SKILL.md) | 标版实仓提交的日志预览、主子共享映射与授权补录 | 明确 repo/ref/完整 SHA。交付工具可读取结构化补录结果 |

无独立 rules；执行流程见 bos-demand workflow，配置与 CLI 见插件 references。示例与边界见 [使用指南](capability-guide.md#bos-plugin)。

## agent-context-kit

项目上下文、宿主技能接入、需求交接。详见[插件说明](../../plugins/agent-context-kit/README.md)和[manifest](../../plugins/agent-context-kit/.agents-plugin/plugin.json)；[使用示例](capability-guide.md#agent-context-kit)。

### Skills

| 入口 | 中文用途 | 入口类型 |
|---|---|---|
| [coding-agent-adaptation](../../plugins/agent-context-kit/skills/coding-agent-adaptation/SKILL.md) | 默认适配项目技能；`--agent` 适配 Codex、WorkBuddy、CodeBuddy 原生 Agent；目录与规则 MD 依据见 [source.md](../../plugins/agent-context-kit/skills/coding-agent-adaptation/references/source.md) | 日常入口 |
| [project-context-maintenance](../../plugins/agent-context-kit/skills/project-context-maintenance/SKILL.md) | 初始化、维护或优化项目上下文，补齐并走查受影响的规则路由 | 日常入口 |
| [task-handoff](../../plugins/agent-context-kit/skills/task-handoff/SKILL.md) | 为需求建立交接并跨会话接续 | 日常入口 |

### Rules

本插件没有独立 rules 目录；执行约束见所用 SKILL.md 及其条件引用。

辅助资料：[templates](../../plugins/agent-context-kit/templates) · [scripts](../../plugins/agent-context-kit/scripts)。按 skill 的引用选择所需资料，不需要逐个加载或执行。

## agent-framework-evolution

已验收业务需求反馈与通用能力打包。详见[插件说明](../../plugins/agent-framework-evolution/README.md)和[manifest](../../plugins/agent-framework-evolution/.agents-plugin/plugin.json)；[使用示例](capability-guide.md#agent-framework-evolution)。

### Skills

| 入口 | 中文用途 | 入口类型 |
|---|---|---|
| [agent-framework-evolution-init](../../plugins/agent-framework-evolution/skills/agent-framework-evolution-init/SKILL.md) | 接入反馈与能力打包入口 | 纯初始化，直接读取源文件 |
| [agent-framework-feedback](../../plugins/agent-framework-evolution/skills/agent-framework-feedback/SKILL.md) | 按共享准入筛选已验收需求；授权时形成隔离待审补丁 | 日常入口 |
| [reusable-content-packaging](../../plugins/agent-framework-evolution/skills/reusable-content-packaging/SKILL.md) | 将已验证经验打包为可复用能力 | 日常入口 |

### Rules

本插件没有独立 rules 目录；执行约束见所用 SKILL.md 及其条件引用。

## coding-iris-plugin

三个编码入口共用[开发复用](../../plugins/coding-iris-plugin/rules/iris_coding_general.md#开发复用)，新增实现前定位已有能力并核对消费者契约，最终 Review 检查重复逻辑与公共化风险。

直接编码和 BOS 需求处理均执行[需求代码自测](../../agents/_shared/testing-protocol.md#需求代码自测)。涉及可执行行为的变更在本地验证通过前用合成数据实跑。

IRIS 远端连接统一入口：[会话管理、既有项目更新与回退](iris-managed-sessions.md)。普通查询正常连接，由管理进程复用和回收；真实宿主回执与服务端资源证据分别验收。

开发方式由当前 ContextRoot 的 `config/iris-development.json` 独立选择，profile 只引用。offline 路由[统一离线协议](../../plugins/coding-iris-plugin/references/iris-offline-development.md)：支持回执源码、人工目录和完整 XML，经冻结基线、本地修改/检查、Review、Pack 与独立 Verify 后交用户现场验证。connected 保留既有服务器同步与发布保护；普通更新不切换方式。源码/XML 薄入口与 PowerShell 核心随插件分发，人工导出仍单独取得 ZIP。

IRIS 前后端开发、知识查询、XML 包、代码基线与部署，支持可选 DEV→PRD 需求移植。connected 下，`iris-code-baseline` 负责版本范围和初始当前源码采集；`project`＋`intent-first-on-demand-export` 的开发同步、现场保护及复审统一见[项目开发协议](../../plugins/coding-iris-plugin/references/project-demand-development.md)，由 source-sync.js 对已有或缺失的待修改文件先同步、有变化先提交，再开始修改。通用提交归 demand-delivery-plugin，标版补录归 bos-plugin。详见[插件说明](../../plugins/coding-iris-plugin/README.md)和[manifest](../../plugins/coding-iris-plugin/.agents-plugin/plugin.json)；[使用示例](capability-guide.md#coding-iris-plugin)。

### Skills

| 入口 | 中文用途 | 入口类型 |
|---|---|---|
| [coding-iris-init](../../plugins/coding-iris-plugin/skills/coding-iris-init/SKILL.md) | 初始化 IRIS 编码能力，默认生成必要本地配置并 Check | 纯初始化，直接读取源文件；已启用项目更新自动补缺文件，资格与基线分别报告 |
| [iris-backend-coding](../../plugins/coding-iris-plugin/skills/iris-backend-coding/SKILL.md) | 按统一命名、格式及类/方法/变量注释规范实现、复核 ObjectScript 后端 | 日常入口 |
| [iris-coding](../../plugins/coding-iris-plugin/skills/iris-coding/SKILL.md) | 路由混合或边界不明的 IRIS 开发 | 日常入口 |
| [iris-demand-promote](../../plugins/coding-iris-plugin/skills/iris-demand-promote/SKILL.md) | 将 DEV 已提交需求移植到 PRD 本地仓库 | 日常入口 |
| [iris-deploy](../../plugins/coding-iris-plugin/skills/iris-deploy/SKILL.md) | 规划和执行 IRIS 部署，原授权内诊断及有限安全恢复，编译后仅回填核对通过的 Storage | 日常入口 |
| [iris-deploy-package](../../plugins/coding-iris-plugin/skills/iris-deploy-package/SKILL.md) | 准备模块离线部署首包或增量包，支持目标版本兼容核对 | 交付包与现场清单 |
| [iris-xml-export](../../plugins/coding-iris-plugin/skills/iris-xml-export/SKILL.md) | 从确认环境导出准确对象范围的 XML 包，含图片，支持专用类／系统执行通道 | 日常入口；实际导出按目标和范围授权 |
| [iris-code-baseline](../../plugins/coding-iris-plugin/skills/iris-code-baseline/SKILL.md) | `--xtoc` 将本地源码 XML 转为 Git 源码树；按版本清单、Web 目录、通配符或 IRIS 类包采集实例当前代码；带回 XML 按对象编辑、增量/回退与独立 Verify | `iris-code-baseline --` 查看命令；XML 转换无需连接 |
| [iris-frontend-coding](../../plugins/coding-iris-plugin/skills/iris-frontend-coding/SKILL.md) | 按统一前端规范实现与复核 CSP、HTML、JavaScript、CSS、HISUI 前端 | 日常入口 |
| [iris-frontend-gb2312-promote](../../plugins/coding-iris-plugin/skills/iris-frontend-gb2312-promote/SKILL.md) | 提升明确历史 GB2312 工程的转换文件 | 日常入口 |
| [iris-imedical-knowledge](../../plugins/coding-iris-plugin/skills/iris-imedical-knowledge/SKILL.md) | 检索 wiki、菜单与技术参考 | 日常入口 |
| [iris-mcp-lookup](../../plugins/coding-iris-plugin/skills/iris-mcp-lookup/SKILL.md) | 核实 IRIS 元数据和官方 API 文档 | 日常入口 |
| [iris-menu-sync](../../plugins/coding-iris-plugin/skills/iris-menu-sync/SKILL.md) | 刷新项目本地菜单资料快照；已登记全量来源支持宿主定期采集 | 日常入口 |

### Rules

| 规则 | 何时读取、约束什么 |
|---|---|
| [iris_agentic_dev](../../plugins/coding-iris-plugin/rules/iris_agentic_dev.md) | 使用 IRIS MCP 时，核对能力边界与诊断方式 |
| [iris_coding_backend](../../plugins/coding-iris-plugin/rules/iris_coding_backend.md) | 修改 ObjectScript 时，遵循后端语法、分层和返回约定 |
| [iris_coding_frontend](../../plugins/coding-iris-plugin/rules/iris_coding_frontend.md) | 修改 CSP、JS、CSS、HISUI 时，遵循前端规范与条件 UI/i18n 门禁 |
| [iris_coding_general](../../plugins/coding-iris-plugin/rules/iris_coding_general.md) | IRIS 编码共用的编辑安全、风险分流和最小修改要求 |
| [iris_coding_index](../../plugins/coding-iris-plugin/rules/iris_coding_index.md) | 读取项目 profile 后，选择 IRIS 编码规则入口 |
| [iris_coding_workflow](../../plugins/coding-iris-plugin/rules/iris_coding_workflow.md) | 涉及脚本、MCP、上传、编译和远端验证时使用 |
| [iris_deploy_checklist](../../plugins/coding-iris-plugin/rules/iris_deploy_checklist.md) | 明确远端上传、编译、部署或验证时，执行对应清单 |
| [iris_gb2312_workflow](../../plugins/coding-iris-plugin/rules/iris_gb2312_workflow.md) | 仅明确历史 GB2312 工程的永久替换流程 |
| [iris_knowledge_lookup](../../plugins/coding-iris-plugin/rules/iris_knowledge_lookup.md) | 查询类 API、宏、SQL 元数据或官方文档时选择证据来源 |
| [sftp_server](../../plugins/coding-iris-plugin/rules/sftp_server.md) | 实际使用 SFTP 远端读取、上传、同步或命令执行时使用 |

辅助资料：[references](../../plugins/coding-iris-plugin/references) · [templates](../../plugins/coding-iris-plugin/templates) · [scripts](../../plugins/coding-iris-plugin/scripts)。按 skill 的引用选择所需资料，不需要逐个加载或执行。

## document-generation-plugin

将代码、截图、文字及现有文档整理为配置菜单介绍、纳标材料或其他业务文件。详见[插件说明](../../plugins/document-generation-plugin/README.md)和[使用示例](capability-guide.md#document-generation-plugin)。

## extract-doc

文档解析和结构化落盘。详见[插件说明](../../plugins/extract-doc/README.md)和[manifest](../../plugins/extract-doc/.agents-plugin/plugin.json)；[使用示例](capability-guide.md#extract-doc)。

### Skills

| 入口 | 中文用途 | 入口类型 |
|---|---|---|
| [extract-doc-ingest](../../plugins/extract-doc/skills/extract-doc-ingest/SKILL.md) | 将文档解析为 Markdown 和结构化数据 | 日常入口 |

### Rules

| 规则 | 何时读取、约束什么 |
|---|---|
| [extract_doc_index](../../plugins/extract-doc/rules/extract_doc_index.md) | 文档本地解析、结构化落盘与上下文体量约束 |

辅助资料：[scripts](../../plugins/extract-doc/scripts)。按 skill 的引用选择所需资料，不需要逐个加载或执行。

## i18n-iris-plugin

IRIS 页面、字典与打印国际化。详见[插件说明](../../plugins/i18n-iris-plugin/README.md)和[manifest](../../plugins/i18n-iris-plugin/.agents-plugin/plugin.json)；[使用示例](capability-guide.md#i18n-iris-plugin)。

### Skills

| 入口 | 中文用途 | 入口类型 |
|---|---|---|
| [i18n-bdp-trans-seed](../../plugins/i18n-iris-plugin/skills/i18n-bdp-trans-seed/SKILL.md) | 生成字典和表字段显示值翻译种子 | 日常入口 |
| [i18n-coding](../../plugins/i18n-iris-plugin/skills/i18n-coding/SKILL.md) | 实施前后端国际化改造 | 日常入口 |
| [i18n-csp-trans-sync](../../plugins/i18n-iris-plugin/skills/i18n-csp-trans-sync/SKILL.md) | 导出、比对或同步页面翻译 | 日常入口 |
| [i18n-page-trans-seed](../../plugins/i18n-iris-plugin/skills/i18n-page-trans-seed/SKILL.md) | 生成页面非字典文案翻译种子 | 日常入口 |
| [i18n-project-init](../../plugins/i18n-iris-plugin/skills/i18n-project-init/SKILL.md) | 初始化或检查项目 i18n 配置 | 纯初始化，直接读取源文件 |
| [i18n-text-extract](../../plugins/i18n-iris-plugin/skills/i18n-text-extract/SKILL.md) | 提取源码中的可翻译可见文案 | 日常入口 |
| [i18n-xml-print-template-sync](../../plugins/i18n-iris-plugin/skills/i18n-xml-print-template-sync/SKILL.md) | 编排服务器 XML 打印模板语言版本 | 日常入口 |
| [i18n-xml-template](../../plugins/i18n-iris-plugin/skills/i18n-xml-template/SKILL.md) | 翻译本地 XML 模板可见文本 | 日常入口 |

### Rules

| 规则 | 何时读取、约束什么 |
|---|---|
| [i18n_coding_backend](../../plugins/i18n-iris-plugin/rules/i18n_coding_backend.md) | 后端提示、错误和表显示值的国际化编码 |
| [i18n_coding_frontend](../../plugins/i18n-iris-plugin/rules/i18n_coding_frontend.md) | 前端可见文案的国际化编码 |
| [i18n_coding_print_backend](../../plugins/i18n-iris-plugin/rules/i18n_coding_print_backend.md) | 打印数据、模板选择和打印输出的后端国际化 |
| [i18n_dict_translate_facade](../../plugins/i18n-iris-plugin/rules/i18n_dict_translate_facade.md) | 后端字典或表字段显示值的共享翻译门面 |
| [i18n_dict_translation_seed](../../plugins/i18n-iris-plugin/rules/i18n_dict_translation_seed.md) | 生成或保存字典、表显示值翻译种子 |
| [i18n_extract_backend](../../plugins/i18n-iris-plugin/rules/i18n_extract_backend.md) | 提取 ObjectScript 或 CSP 服务端可翻译文本 |
| [i18n_extract_frontend](../../plugins/i18n-iris-plugin/rules/i18n_extract_frontend.md) | 提取 CSP、JS、CSS、HISUI 前端可翻译文本 |
| [i18n_field_classification](../../plugins/i18n-iris-plugin/rules/i18n_field_classification.md) | 链路定位后区分字典、页面文案与其它字段 |
| [i18n_hisui_widget_index](../../plugins/i18n-iris-plugin/rules/i18n_hisui_widget_index.md) | 判断 HISUI 自动翻译边界，避免重复包装 helper |
| [i18n_index](../../plugins/i18n-iris-plugin/rules/i18n_index.md) | 读取 i18n profile 后选择专项规则 |
| [i18n_language_catalog](../../plugins/i18n-iris-plugin/rules/i18n_language_catalog.md) | 解析目标语言、语言 ID 和代码 |
| [i18n_link_tracing](../../plugins/i18n-iris-plugin/rules/i18n_link_tracing.md) | 页面或打印国际化前定位实际调用链和数据形态 |
| [i18n_page_translation_seed](../../plugins/i18n-iris-plugin/rules/i18n_page_translation_seed.md) | 页面非字典翻译的生成、加载与回滚约束 |
| [i18n_translation_quality](../../plugins/i18n-iris-plugin/rules/i18n_translation_quality.md) | 生成医疗系统目标语言文案前核对翻译质量 |
| [i18n_verify](../../plugins/i18n-iris-plugin/rules/i18n_verify.md) | 核验国际化编码、提取、种子、模板和同步结果 |

辅助资料：[templates](../../plugins/i18n-iris-plugin/templates) · [scripts](../../plugins/i18n-iris-plugin/scripts)。按 skill 的引用选择所需资料，不需要逐个加载或执行。

## iris-codegraph

IRIS/ObjectScript 图谱构建与查询。详见[插件说明](../../plugins/iris-codegraph/README.md)和[manifest](../../plugins/iris-codegraph/.agents-plugin/plugin.json)；[使用示例](capability-guide.md#iris-codegraph)。

### Skills

| 入口 | 中文用途 | 入口类型 |
|---|---|---|
| [iris-codegraph](../../plugins/iris-codegraph/skills/iris-codegraph/SKILL.md) | 构建或查询 IRIS ObjectScript 图谱 | 日常入口 |

### Rules

| 规则 | 何时读取、约束什么 |
|---|---|
| [iris_codegraph_usage](../../plugins/iris-codegraph/rules/iris_codegraph_usage.md) | 构建或查询 ObjectScript 图谱，区分图谱候选和运行时证据 |

辅助资料：[scripts](../../plugins/iris-codegraph/scripts)。按 skill 的引用选择所需资料，不需要逐个加载或执行。

## codegraph-query

现有前端或脚本 CodeGraph 索引查询。详见[插件说明](../../plugins/codegraph-query/README.md)和[manifest](../../plugins/codegraph-query/.agents-plugin/plugin.json)；[使用示例](capability-guide.md#codegraph-query)。

### Skills

| 入口 | 中文用途 | 入口类型 |
|---|---|---|
| [codegraph-query](../../plugins/codegraph-query/skills/codegraph-query/SKILL.md) | 查询现有前端或脚本 CodeGraph 索引 | 日常入口 |

### Rules

| 规则 | 何时读取、约束什么 |
|---|---|
| [codegraph_query_usage](../../plugins/codegraph-query/rules/codegraph_query_usage.md) | 查询前端或脚本索引时，检查索引新鲜度并回源码核实 |

辅助资料：[scripts](../../plugins/codegraph-query/scripts)。按 skill 的引用选择所需资料，不需要逐个加载或执行。

## iris-cure-form-dev

CA/CR 治疗表单开发、响应式改造与部署。详见[插件说明](../../plugins/iris-cure-form-dev/README.md)和[manifest](../../plugins/iris-cure-form-dev/.agents-plugin/plugin.json)；[使用示例](capability-guide.md#iris-cure-form-dev)。

### Skills

| 入口 | 中文用途 | 入口类型 |
|---|---|---|
| [cure-assess-form-dev](../../plugins/iris-cure-form-dev/skills/cure-assess-form-dev/SKILL.md) | 按已批准规格开发 CA 评估表单 | 日常入口 |
| [cure-form-deploy](../../plugins/iris-cure-form-dev/skills/cure-form-deploy/SKILL.md) | 打包、发布、回读或回滚治疗表单 | 日常入口 |
| [cure-form-fragment](../../plugins/iris-cure-form-dev/skills/cure-form-fragment/SKILL.md) | 从完整表单提取唯一根 div | 日常入口 |
| [cure-form-init](../../plugins/iris-cure-form-dev/skills/cure-form-init/SKILL.md) | 初始化 CA/CR 表单开发能力 | 纯初始化，直接读取源文件 |
| [cure-form-lookup](../../plugins/iris-cure-form-dev/skills/cure-form-lookup/SKILL.md) | 开发治疗表单 Lookup | 日常入口 |
| [cure-form-requirement-adapter](../../plugins/iris-cure-form-dev/skills/cure-form-requirement-adapter/SKILL.md) | 将文档或模板快照转为表单规格 | 日常入口 |
| [cure-form-responsive](../../plugins/iris-cure-form-dev/skills/cure-form-responsive/SKILL.md) | 改造已有 CA/CR 表单响应式布局 | 日常入口 |
| [cure-form-review](../../plugins/iris-cure-form-dev/skills/cure-form-review/SKILL.md) | 评审 CA/CR 表单的视觉层级、填写动线和回显 | 开发流程与独立评审 |
| [cure-record-form-dev](../../plugins/iris-cure-form-dev/skills/cure-record-form-dev/SKILL.md) | 按已批准规格开发 CR 记录表单 | 日常入口 |
| [make-assess-form-responsive](../../plugins/iris-cure-form-dev/skills/make-assess-form-responsive/SKILL.md) | 兼容旧名称并转交响应式入口 | 旧名称兼容 |

### Rules

| 规则 | 何时读取、约束什么 |
|---|---|
| [cure_form_deploy](../../plugins/iris-cure-form-dev/rules/cure_form_deploy.md) | 治疗表单部署包、并发版本、写入、回读与回滚约束 |
| [cure_form_index](../../plugins/iris-cure-form-dev/rules/cure_form_index.md) | 选择 CA/CR、文档适配、响应式、Lookup 或部署入口 |
| [cure_form_workflow](../../plugins/iris-cure-form-dev/rules/cure_form_workflow.md) | CA/CR 从规格、实现到验证交付的流程与门禁 |

辅助资料：[references](../../plugins/iris-cure-form-dev/references) · [templates](../../plugins/iris-cure-form-dev/templates) · [scripts](../../plugins/iris-cure-form-dev/scripts)。按 skill 的引用选择所需资料，不需要逐个加载或执行。

## iris-external-reg

第三方预约挂号专用接口开发。详见[插件说明](../../plugins/iris-external-reg/README.md)和[manifest](../../plugins/iris-external-reg/.agents-plugin/plugin.json)；[使用示例](capability-guide.md#iris-external-reg)。

### Skills

| 入口 | 中文用途 | 入口类型 |
|---|---|---|
| [iris-external-reg](../../plugins/iris-external-reg/skills/iris-external-reg/SKILL.md) | 开发第三方预约挂号接口 | 日常入口 |

### Rules

| 规则 | 何时读取、约束什么 |
|---|---|
| [iris_external_reg_index](../../plugins/iris-external-reg/rules/iris_external_reg_index.md) | 第三方预约挂号接口的流程与职责边界 |

辅助资料：[references](../../plugins/iris-external-reg/references) · [scripts](../../plugins/iris-external-reg/scripts)。按 skill 的引用选择所需资料，不需要逐个加载或执行。

## imedical-ui

公司 UI 规范与评审，覆盖 BS 端 IHOS 海蓝、PURE 天蓝及明确采用活力蓝的手机端页面。开发与评审按适用基准读取同源标注。[插件说明](../../plugins/imedical-ui/README.md) · [manifest](../../plugins/imedical-ui/.agents-plugin/plugin.json) · [使用示例](capability-guide.md#imedical-ui)

### Skills

| 入口 | 中文用途 | 入口类型 |
|---|---|---|
| [imedical-ui](../../plugins/imedical-ui/skills/imedical-ui/SKILL.md) | 按场景读取公司规范并核对业务共性与风格差异 | 日常入口 |
| [imedical-ui-review](../../plugins/imedical-ui/skills/imedical-ui-review/SKILL.md) | 用截图或现有浏览器评审UI，报告出处、问题与未覆盖项 | 日常评审 |
| [imedical-ui-init](../../plugins/imedical-ui/skills/imedical-ui-init/SKILL.md) | 按既有流程接入公司UI能力，核对项目启用状态 | 纯初始化，直接读源文件 |

### Rules

| 规则 | 何时读取、约束什么 |
|---|---|
| [imedical_ui](../../plugins/imedical-ui/rules/imedical_ui.md) | 基准选择、共性适配、规范证据、业务范围与责任层 |

规范按对象、变体和证据强度查阅。[BS 来源目录](../../plugins/imedical-ui/references/source-catalog.md) · [活力蓝手机端参考](../../plugins/imedical-ui/references/vital-blue-mobile.md) · [证据底稿](../../vendor/imedical-ui-standards/README.md)

## iris-ui

IRIS CSP＋HISUI 对公司UI规范的落地适配，正式依赖 imedical-ui；验收后按 ui-self-regression 可用性阶段复用反馈能力，不形成反向强依赖。处理公共接入、布局与初始化故障及技术证据。详见[插件说明](../../plugins/iris-ui/README.md)和[manifest](../../plugins/iris-ui/.agents-plugin/plugin.json)；[使用示例](capability-guide.md#iris-ui)。

### Skills

| 入口 | 中文用途 | 入口类型 |
|---|---|---|
| [iris-ui](../../plugins/iris-ui/skills/iris-ui/SKILL.md) | 将标注映射到现有公共能力，完成 UI 改造、诊断和技术交付 | 日常入口 |
| [iris-ui-init](../../plugins/iris-ui/skills/iris-ui-init/SKILL.md) | 核对依赖并接入 UI 专项入口 | 纯初始化，直接读取源文件 |

### Rules

| 规则 | 何时读取、约束什么 |
|---|---|
| [iris_ui](../../plugins/iris-ui/rules/iris_ui.md) | UI 标注还原、业务共性与主题条件、初始化及兼容证据的实施闭环 |

辅助资料：[references](../../plugins/iris-ui/references) · [templates](../../plugins/iris-ui/templates) · [scripts](../../plugins/iris-ui/scripts)。[主题条件扫描器](../../plugins/iris-ui/scripts/check-theme-scope.js)只读显式源码并输出待判断候选；只读尺寸采集提供指定目标的几何证据。两者不代替 Console/Network、实际渲染或用户验收。

## iris-imedical-doctor-ai

医生站 AI 集成与兼容验证。详见[插件说明](../../plugins/iris-imedical-doctor-ai/README.md)和[manifest](../../plugins/iris-imedical-doctor-ai/.agents-plugin/plugin.json)；[使用示例](capability-guide.md#iris-imedical-doctor-ai)。

### Skills

| 入口 | 中文用途 | 入口类型 |
|---|---|---|
| [iris-imedical-doctor-ai](../../plugins/iris-imedical-doctor-ai/skills/iris-imedical-doctor-ai/SKILL.md) | 开发医生站 AI 集成能力 | 日常入口 |
| [iris-imedical-doctor-ai-init](../../plugins/iris-imedical-doctor-ai/skills/iris-imedical-doctor-ai-init/SKILL.md) | 初始化医生站 AI 开发入口 | 纯初始化，直接读取源文件 |

### Rules

本插件没有独立 rules 目录；执行约束见所用 SKILL.md 及其条件引用。

辅助资料：[references](../../plugins/iris-imedical-doctor-ai/references) · [templates](../../plugins/iris-imedical-doctor-ai/templates) · [scripts](../../plugins/iris-imedical-doctor-ai/scripts)。按 skill 的引用选择所需资料，不需要逐个加载或执行。

## iris-interface-dev

通用接口文档解析、字段匹配与实现。详见[插件说明](../../plugins/iris-interface-dev/README.md)和[manifest](../../plugins/iris-interface-dev/.agents-plugin/plugin.json)；[使用示例](capability-guide.md#iris-interface-dev)。

### Skills

| 入口 | 中文用途 | 入口类型 |
|---|---|---|
| [iris-interface-build](../../plugins/iris-interface-dev/skills/iris-interface-build/SKILL.md) | 实现接口源码与配置项 | 日常入口 |
| [iris-interface-dev-plan](../../plugins/iris-interface-dev/skills/iris-interface-dev-plan/SKILL.md) | 生成接口实施计划 | 日常入口 |
| [iris-interface-doc-ingest](../../plugins/iris-interface-dev/skills/iris-interface-doc-ingest/SKILL.md) | 按接口契约解析原始文档 | 日常入口 |
| [iris-interface-field-match](../../plugins/iris-interface-dev/skills/iris-interface-field-match/SKILL.md) | 诊断字段语义匹配与缺口 | 日常入口 |
| [iris-interface-init](../../plugins/iris-interface-dev/skills/iris-interface-init/SKILL.md) | 初始化接口开发工作区 | 纯初始化，直接读取源文件 |

### Rules

| 规则 | 何时读取、约束什么 |
|---|---|
| [iris_interface_index](../../plugins/iris-interface-dev/rules/iris_interface_index.md) | 选择文档解析、字段匹配、计划、实现或部署交接 |
| [iris_interface_review](../../plugins/iris-interface-dev/rules/iris_interface_review.md) | 审查解析字段覆盖和接口源码风险 |
| [iris_interface_workflow](../../plugins/iris-interface-dev/rules/iris_interface_workflow.md) | 接口解析到实现、验证交接的八步流程 |

辅助资料：[references](../../plugins/iris-interface-dev/references) · [templates](../../plugins/iris-interface-dev/templates) · [scripts](../../plugins/iris-interface-dev/scripts)。按 skill 的引用选择所需资料，不需要逐个加载或执行。

## 其它框架内容

| 类型 | 用途与入口 |
|---|---|
| Agent | 按角色分工；见[Agent registry](../../agents/agent-registry.md)，角色定义不是额外插件 |
| Workflow | 阶段化执行；见[Workflow registry](../../workflows/workflow-registry.md)和[调度手册](../agent-orchestration.md)，无子代理时可串行降级 |
| Vendor skills | 按插件依赖与场景加载的第三方能力；见[vendor](../../vendor)，required 与 optional 不等同于默认全量启用 |
| 根级独立 skill | 当前没有；以后新增应单独列出，不混入插件内部技能 |
| 源仓维护 skill | agent-kit-maintenance 只服务本仓维护，不部署业务工程，入口见源仓 AGENTS.md |

## 清单维护

本页与使用指南是导航和摘要，实际契约仍由 manifest、SKILL.md、rule 及其引用维护。新增、删除、重命名或改变入口行为时，同步更新对应清单行、示例和 README 入口；不要复制规则全文。核对插件的 skills/*/SKILL.md、rules/*.md 与 manifest，确保每个范围内文件均有链接，并检查链接和统计。新增根级 skill 或调整 vendor 边界时重新说明统计范围。纯文档更新随既有 docs 分发，无须修改插件启用状态或迁移配置。

## 项目知识库目录

项目知识库骨架、owner/扩展用途说明、README 受管区持续更新和授权迁移由 agent-context-kit 承接，入口见[目录治理](project-knowledge-layout.md)及 `project-context-maintenance`；旧说明接管复用 project-docs.js navigation-plan/apply，不新增并行插件。

## mobile-dev

Kotlin 业务需求由日常工作流自动加载 [Kotlin 开发规范](../../plugins/mobile-dev/references/kotlin-development.md)，开发前核对统一控件与配置，实施时处理协程、视图生命周期和存量数据，交付前核对跨端资源。

无插件依赖。初始化：[mobile-dev-init](../../plugins/mobile-dev/skills/mobile-dev-init/SKILL.md)；日常：[mobile-dev](../../plugins/mobile-dev/skills/mobile-dev/SKILL.md)；规则：[mobile_dev](../../plugins/mobile-dev/rules/mobile_dev.md)。覆盖 Android 开发、构建和日志优先排障。

配套 PC 源码更新包从 [`mobile-dev --pcp`](../../plugins/mobile-dev/skills/mobile-dev/SKILL.md#pc-源码出包) 进入。

建仓与现场交接：[mobile-project-repo](../../plugins/mobile-dev/skills/mobile-project-repo/SKILL.md)。收到现场源码后，两个入口共用[离线源码与 Git 基线](../../plugins/mobile-dev/references/offline-development.md)。

前端修改、导出和部署的编码策略见[前端编码契约](../../plugins/coding-iris-plugin/references/frontend-encoding.md)。按需项目确认一次后复用配置，上传按服务器目标生成无损产物。

前端导出在服务器编码已确认时从原字节解码并保留末尾换行，confirm 可附带本地文件校验目标可表示性。恢复状态使用工具返回的 poolId、blockingReasons 和 nextAction，核实写结果后由现有恢复入口自动采用可靠本地退出回执。具体入口见[编码契约](../../plugins/coding-iris-plugin/references/frontend-encoding.md)和[统一会话](iris-managed-sessions.md)。

业务知识和 UI 自然语言查询、索引及外发范围配置见[轻量混合检索](knowledge-retrieval.md)，日常由已有 knowledge/UI skill 路由。

插件支持通用、IRIS、XC、UI 组合及反选，按任务补装前复用项目授权，必需依赖被排除时展示完整链路。入口与迁移见[按需部署](plugin-deployment.md)。

项目插件管理入口：[plugin-management](../../plugins/agent-context-kit/skills/plugin-management/SKILL.md)，支持体系选择、补装、启用、禁用和恢复；停用前展示受影响依赖。
