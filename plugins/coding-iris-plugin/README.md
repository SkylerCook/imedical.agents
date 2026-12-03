# coding-iris-plugin

Broker 表单出现缺参或校验错误时，按[排查指引](rules/iris_coding_frontend.md#broker-表单参数丢失)从实际请求和服务端取参定位。已有工程通过正常能力包更新取得指引。

HISUI 2026-12-01 固定快照的新增 API、默认行内距及主题/locale 兼容边界见控件与样式参考；已有项目按正常能力包更新成套取得，不改预览配置、不自动部署 HIS 资源。

IRIS 通用、前端及后端编码入口共用[需求代码自测](../../agents/_shared/testing-protocol.md#需求代码自测)。改变可执行行为的业务需求用合成数据实跑通过后，才完成本地验证。已有项目正常更新取得插件及共享协议，Overlay 先更新共享 CapabilityRoot 再刷新 ContextRoot。

显式 SQL Storage 支持部署独立分支上的单个新增索引，适用条件和历史数据验证见[部署契约](references/deployment-protection.md#显式-sql-storage-新增字段)。

Windows x64 的 CLS Review 检查新增声明的有效 ProcedureBlock，受管源码 Pack 以冻结原件再次检查 OS002。两处同时检查新增 ObjectScript 方法的点号块缩进（OS003）以及变更行直接读取登录科室或用户的调用（OS004）。

标版业务数据与业务配置的新增存储按 [OS005](rules/iris_coding_backend.md#标版业务数据与业务配置存储os005) 使用有结构的表；后端 Review 根据实际用途判定。

新增表、字段、类和方法的文档要求沿用 [CLS 注释规范](references/cls-coding-format.md#注释与空行)，OS006 检查必需标签。

后端 Review 在改动传统错误处理或命名空间切换时，分别执行 [OS007](rules/iris_coding_backend.md#传统错误处理os007) 和 [OS008](rules/iris_coding_backend.md#命名空间切换os008)。

0.34.6 为框架离线源码 Pack 增加 [CLS 禁用写法门禁](references/iris-offline-development.md#cls-源码出包门禁)。

0.34.5 通过[工程配置迁移](../../docs/update-agents.md#工程配置迁移)接管开发库、Web／SFTP、远程策略、会话后端、需求交付、目录编码及菜单设置。初始化沿项目配置入口填写，框架消费者从当前 ContextRoot 解析。旧来源冲突时保留文件并报告字段。

开发复用覆盖 iris-coding、前端与后端直接入口，按[通用规则](rules/iris_coding_general.md#开发复用)自动查找候选、核对契约并复核最终 diff。已有项目使用正常能力包更新同时取得插件、agents/ 与 workflows/；Overlay 更新共享 CapabilityRoot 后按现有流程刷新 ContextRoot。规则随下一次任务读取生效，配置迁移和旧文件清理均无需执行。

0.29.0 增加状态下一步指引、失败发送阶段和自动本地退出证据，旧配置可直接读取，实际更新步骤见[统一会话指南](../../docs/guides/iris-managed-sessions.md#诊断与自动恢复证据0290)。编码 confirm 可附带 --files 在写配置前校验目标可表示性。

0.28.3 同时兼容需求类型和导出覆盖表的单 CR，已确认服务器编码的前端导出通过原字节保持末尾换行，具体边界见[编码契约](references/frontend-encoding.md)。

coding 0.28.3 修复 confirm 替换字段时吞掉 CRLF 中 LF 的问题，兼容历史单 CR；更新器复用 Pending 区块并合并重复区块。普通更新同时取得插件与根 scripts 后生效，已确认编码的迁移检查保持原文件字节。

初始化在有效授权内复用已知连接、定位本机运行时并生成受管索引，缺项集中确认。配置生成器先校验结构并报告全部必要字段，保留已有 MCP 扩展设置。源码和目标编码沿 [编码契约](references/frontend-encoding.md) 分开配置，旧工程普通更新即可取得修复。

coding 0.27.6 修复原生 XML 导出预检的启动竞态。managed-sessions-v4 vendor 完成连接发现后再建立工具服务，连接不可用与目标不一致分别报告。预检明确未派发时保留实际退出回执，历史警告带 generation/historical 标记。

IRIS 初始化与部署连接缺省 `tlsVerify=false`（MCP 为 `IRIS_TLS_VERIFY=false`），项目显式 `true` 仍保留。显式开启校验的 Atelier 在支持 API 的 Node 中合并默认与系统 CA；专用 CA 保持优先，不改全局信任。

0.27.3：删除普通查询、上传和编译的 License 资格/证据门槛，移除 MCP 历史退出证明的前置检查；迁移不再生成 qualification.pending。保留连接复用、串行、实际退出与写冲突保护，既有大批量文件导出治理不变。普通 Cookie 续期直接复用新值，不再要求格式登记；完整更新根 scripts、插件与 managed-sessions-v3 vendor/摘要；既有更新迁移自动删除无效登记、历史退出证明和多余默认字段；已有真实导出证据、连接及私有扩展保留，无需人工清理，详见[更新说明](../../docs/update-agents.md)。


0.27.2：收缩[会话阻断与恢复](../../docs/guides/iris-managed-sessions.md#状态与恢复)。受管未知写只保存一份记录；临时执行载体 PUT 的明确 405 拒绝不再封锁后续写入，Cookie 告警按实际请求结果判断风险。本地退出与写结果已核实时，注销未确认保留警告即可恢复；普通交付不要求 License 观测。完整更新根 scripts 与插件后结束旧管理会话、重启宿主 MCP，历史风险保留原核实流程，无私有配置迁移。

调用 `iris-code-baseline --` 可查看 [Skill 命令清单](skills/iris-code-baseline/SKILL.md#命令)。0.34.0 起支持按 Web 目录、通配符和 IRIS 类包采集当前源码。受管入口将匹配结果保存为精确 TXT，再复用现有计划、采集和续采。已有项目正常更新后使用。见[按路径与类包](references/iris-code-baseline.md#按路径通配符和类包)。

0.27.0 将范围清单统一为 TXT，移除 ProjectItem XML 基线读取/生成；doctor 清单、框架与人工工具共用同一格式。迁移见[代码基线协议](references/iris-code-baseline.md)；源码 XML 导出与交付不变。

0.26.2：普通部署复用脚本回执，按[验证契约](rules/iris_deploy_checklist.md#验证)分别报告文件部署与业务验收；附加通道异常按影响分流。正常能力包更新取得规则，已有 thin-index 入口不变，无配置迁移或旧文件清理；不改变 Cookie、上传及安全门禁。

0.24.4：初始化及重新部署默认执行[本地配置生成与 Check](skills/coding-iris-init/SKILL.md#本地配置初始化与已有项目补齐)。已启用项目的普通 Write 更新通过现有 `configMigrations` 自动创建缺失配置，available/disabled 不处理，DryRun/Check 只读；保留已有文件和旧模式缺省，不猜环境、不启用远端策略。机器声明缺失时先生成兼容旧默认值的空声明，模式/环境与真实资格集中报告待确认；Agent 按事实补字段，已有恢复材料先核实指纹。也可单独运行 `source-sync.js configure`；配置、资格与基线分别验收，不连接医院、不自动建 Git 或创建假基线，无旧材料迁移/清理。

0.24.3：项目按需分支的待修改文件，无论本地是否存在，都先完成[before-edit 同步](references/project-demand-development.md#修改前与部署前同步)，有变化先提交 export 基线，再开始需求修改。普通 `export.js` 直接写源码在请求前指向 source-sync，probe／独立 staging 用于参考；`--kind` 接收本次明确类型，否则沿项目默认值。正常更新能力包及已启用规则取得修正，旧直写调用改走 source-sync，无配置或恢复资料迁移。

0.24.2：统一 Windows 8.3 短路径与长路径的比较，修复源码 Git 归属及独立源码/XML交付误报越界。共享根解析接受已声明目标的物理等价路径，PowerShell 根与子路径使用同一规范化方式；逃逸和链接保护保持。正常更新取得修复，人工 ZIP 重建取入同一核心；无业务配置或旧回执改写。

0.24.1：前后端专项入口恢复帮助优先于开发方式与业务前置的顺序；帮助只展示协议后结束，正常执行仍先分流 developmentMode。同步回归夹具复用物理临时目录，兼容 macOS 系统临时路径别名，运行时的链接保护保持。普通更新取得 source 修正，已有 thin-index 继续指向同一 owner；无配置迁移或旧文件清理。

0.24.0：[开发方式与离线交付](references/iris-offline-development.md)独立使用 `ContextRoot/config/project.jsonc` 的 `irisDevelopment` 节 的 developmentMode，不新增 contextMode。offline 提前阻断受管医院连接，connected 保留原同步、准入和发布；缺省旧行为不变，非法值停止。源码助手迁入插件唯一实现，支持回执/人工目录、真实 Git 归属与范围冻结；XML 编辑对象在源码 Git、冻结原包在私有任务区，均经 Review、Pack 和独立 Verify 后待现场验收。人工 ZIP 从同一助手构建，无 Node/框架运行依赖。完整更新能力包并刷新 ContextRoot，再由授权维护补齐开发方式；普通更新不改配置、连接、锁或旧任务，不自动迁移旧基线。

0.23.2：菜单同步复用共享 workspace 校验，兼容 Overlay 的实体源码目录；源码文件映射、部署预检与 XML 工具沿同一根解析器。先完整更新共享 CapabilityRoot，再刷新 ContextRoot；旧 Junction 无需迁移。实体入口另按 [Overlay 契约](../../docs/workspace-overlay.md#sourceroot引用已有源码或持有本地源码)接入，不改变离线协议、服务器能力或部署授权。

0.23.1 修复 XML 导出协议进入[离线修改流程](references/iris-offline-development.md#固定处理路径)的失效锚点。完整更新能力包取得修正；脚本与人工 ZIP 不变，无配置迁移或旧文件清理。

0.23.0 增加[现场聚合 XML 带回后由本地 AI 修改](references/iris-offline-development.md)：识别源码与 Project 元数据，按对象 XML 编辑，默认交付仅含修改对象的 changes.xml、对应 rollback.xml、变更说明及摘要 manifest。保留完整类结构和原包，以独立 Verify 核对，不连接实例、不自动导入编译。人工源码导出独立归源仓 tools/iris-code-export/，可直接带 ZIP，无需框架或 skill，不随 .agents 分发；普通能力包更新只取得 XML helper 与路由说明，无配置迁移或旧文件清理。

0.22.1 部署失败按[失败恢复与授权](references/deployment-protection.md#失败恢复与授权)先诊断，在原授权内完成有上限的安全恢复；明确编译错误返回诊断，未知写入与编译继续保护。逐文件入口记录 `recovery`；旧 SFTP 批量 worker 不自动重放。正常完整能力包更新取得，无配置迁移或旧文件清理；旧 unknown 会话仍按原协议核实，业务副本和真实服务另行验证。

模块首装、跨版本与增量交付使用 [iris-deploy-package](skills/iris-deploy-package/SKILL.md) 核对对象、前端落点和初始化数据，生成包与现场清单。

0.22.0 新增 [iris-xml-export](skills/iris-xml-export/SKILL.md) 与 [iris-code-baseline](skills/iris-code-baseline/SKILL.md)。前者按确认范围导出指定环境当前对象的 XML，支持专用类及无预部署类的系统执行通道；后者维护版本清单并采集当前实例代码，图片在请求前排除并统计，初始缺失保留 partial。两者复用 workspace、私有连接与受管资源；只有取得目标资格才启用只读多会话，版本 TXT 清单 不表示历史源码。

按正常能力包更新并刷新 enabled 索引取得两个入口；Overlay 先更新共享 capability，再逐模块 `-NoPull` 刷新。可选 `DHCDoc.Util.XmlPackage` 需单独准备和授权部署，类缺失不阻断其它 coding 能力，普通更新不覆盖服务器类、创建 Git 或登记资格。基线状态归 ContextRoot/work/source-sync/baselines，XML 正式交付和恢复目录由 manifest `projectDirectories` 声明。旧全局技能按明确范围单列迁移；详细步骤见[更新说明](../../docs/update-agents.md#iris-xml-导出与代码基线coding-022)，实际项目、服务端和跨平台结果分别核实。

0.22.0 同时收紧已有 source-sync 行为，标记为 breaking：超过 5 条需新版 readBatch 资格，旧 bulkQualification 文件不足；日常已知服务器基线对象 404 阻断；初始 partial 的成功子集 apply 需审阅并传 `--accept-partial` token。迁移说明见[更新 runbook](../../docs/update-agents.md#source-sync-022-迁移)。XML execute 默认 WS terminal（API v7／IRIS 2023.2+），HTTP `--executor mcp` 为单独资格选项，披露 vendor 最多 3 次内部尝试；客户端不自动换路或重复 Export。

0.21.1 补齐 manifest projectDirectories 的用途、典型产物、边界和生命周期，供项目受管目录说明复用。已接入工程通过普通更新刷新受管区；无标记 README 按[目录说明升级](../../docs/guides/project-knowledge-layout.md#持续目录说明)评审接管。目录默认值、显式配置和旧任务恢复位置沿原契约，不迁移或清理业务资料。

0.21.0：需求已明确为 `project` 且采用 `intent-first-on-demand-export` 时接入[项目开发协议](references/project-demand-development.md)，按需求刷新服务器基线、保护现场并分层提交，部署前重新同步和复审冻结。`standard` 沿既有分支；上下文模式不能推导需求类型。前端优先复用已确认支持的 Atelier，公共远端准入只覆盖已接入工具；真实 License 资格、旧服务器兼容及资源退出须在授权窗口取证。正常更新后，由授权项目维护配置私有策略和各环境本地 Git；不自动初始化 Git、启用模式、连接服务器或迁移旧恢复材料。

本插件所有自有 skill 的帮助请求（`--help`、查看用法）先按[统一帮助协议](../../docs/guides/capability-help.md)展示帮助并结束，优先于插件启用、连接检查和业务前置。源定义随正常能力包更新分发，已有 thin-index 继续读取 source；帮助不自动启用插件。

前端编码与 Review 的 UI 条件读取统一由[前端规则门禁](rules/iris_coding_frontend.md#ui-条件门禁)维护，覆盖修改前、最终 diff 和只走 rule 的入口；HISUI 参考补充 Tree 模式、panel 边框及原生内容尺寸口径。通过正常更新取得，无配置迁移、自动启用或业务资源发布。

0.20.3：前后端必读的通用规则增加 worktree 创建、接续、阶段完成及交接时的[恢复点路由](../../docs/guides/worktree-review.md#阶段提交与恢复点)，已有本地阶段提交授权按约定执行，验收与合并/push 等权限保持独立。正常更新后由通用编码入口读取，无项目配置迁移或运行器变更。

0.20.2：前端验证按[共享协议的风险与停止条件](../../agents/_shared/testing-protocol.md#验证范围与停止条件)选择，控件状态检查限定本次实际改变的表现。已明确的局部配置可完成必要静态检查后交付，未测效果保留待验；沿正常更新取得，无配置迁移或运行时变更。

0.20.1：前端入口按项目启用状态与 UI 信号条件读取 [iris-ui 专项规则](../iris-ui/rules/iris_ui.md)，普通前端任务保持原流程。规则加载条件以[前端规则门禁](rules/iris_coding_frontend.md#ui-条件门禁)为准；通过正常更新取得能力，显式启用 UI 插件后生效，无配置迁移或旧文件清理。

0.19.7：受管部署接入可选 `night-convergence/v1` 剩余预算，在现有 transport 边界复核并限制等待；超时保留未知写及收尾，不能据此宣称远端已取消。普通调用及未启用扩展的旧批次保持原行为。正常更新能力包后新批次按[收敛接口](../../docs/night-policy.md#返修收敛与按需依赖)准备，旧 run 不迁移，无私有配置或旧文件清理。

0.19.0：夜跑绑定的 compile/deploy-frontend/run-acceptance 在执行前复核预检、授权、多仓来源、额度与截止，并自动归档真实回执。使用 `--work-item <id> --environment-alias <alias>`；run 从 Overlay 取得，可用 `--run-directory` 显式复核。普通非夜跑入口兼容。CLS 清单和部署共用 Class 声明解析，解析失败明确停止。通过正常能力包更新取得，新 profile 接入见[夜跑契约](../../docs/night-policy.md#schema-21-启动契约)，不修改私有配置或自动启动业务测试。

0.17.1：同步 HISUI 固定提交快照的控件/样式索引、源码行号、主题与 locale 清单；版本身份来自 `.agents/vendor/hisui/upstream.json`，资源缺项见 resource-warnings.json。正常能力包更新即可取得参考，实际 HIS 的应用层 helper 和运行版本须按任务核对，无业务源码或配置迁移。

需求提交使用 demand-delivery-plugin 的 demand-commit，标版补录使用 bos-plugin 的 bos-demand-entry；本插件不再提供兼容技能或 CLI。已部署项目由更新器迁移引用与启用状态，见 [迁移说明](../../docs/demand-delivery-migration.md)。

0.16.0：移除需求交付旧入口，更新器负责已部署项目的引用与启用状态迁移。此前 0.15.9：部署、CSP 编译和 SFTP 配置入口共用 workspace 校验结果；目录缺失、错误链接及无效 manifest 在配置读取和远端连接前停止并返回非零退出码。能力包必须为有效安装（含 CapabilityRoot 的 .git）；direct 仍不要求业务源码 Git 仓库或基线会话。 `commit-demand verify` 可对 committed/verified 计划重复执行，并精确比较提交与计划的文件集合（含中文路径和重命名两端）。随正常能力包更新生效，无配置迁移或清理。

前端项目确认支持 Atelier Web doc 读写后，可通过私有 `web.frontendTransport="atelier"` 复用受保护导出、条件上传、SHA-256 回读和 CSP 编译；SFTP 为明确选择的 fallback，旧项目省略字段保留 SFTP。失败停止，不自动换通道；通道、字节和冻结发布边界见[部署保护](references/deployment-protection.md#前端通道选择)。

前端 SFTP 工具已纳入 `.agents/vendor/sftp-server/`：修复路径/忽略规则、原子上传与 SHA-256 回读校验、超时及结构化错误。新项目默认禁用 SFTP；旧项目更新时自动迁移可识别的 SFTP 启动路径（显式 custom 除外），保留连接参数。Python 依赖按带哈希锁文件单独安装，升级器不自动安装依赖。主机密钥与服务器原子替换兼容要求见 [SFTP runtime](../../vendor/sftp-server/README.md)。正常更新取得新入口，既有配置不自动迁移或清理，业务副本需自行同步。

CLS 编码与 Review 共用[命名与格式规范](references/cls-coding-format.md)：用户明确要求、项目显式规范、框架默认值依次适用；历史代码只提供业务与兼容证据。格式化仅处理本次真正新增代码，原有代码的功能修改不附带风格调整；diff 的 + 行不自动等同新增代码。新建类先按后端流程核对 profile、同职责类和公共基类，适配模板 Extends，Review 核对继承依据。Agent 检查命名和表达式，共用清单检查提取后的业务规则重复和稳定标识归属；Parameter 默认使用合法的 UpperCamelCase。可选脚本检查成员边界、EOF 及有限的 Parameter 声明/引用命名，歧义提示人工核对，不替代 IRIS 编译，不作为提交门禁。新增注册类/DTO、表类及成员共用 [注释约定](references/cls-coding-format.md#注释与空行)：非表类明确职责，方法说明参数/返回契约并引用结构，变量用自然语言说明非显然含义；Param 按参数名区分，属性补充说明和索引注释按需，兼容历史标签。完整方法头示例保留空参数、返回状态和 Debug 调用形式，使用通用类名；不执行其中调用。Agent 完成注释 Review，现有格式脚本不承担标签解析或文档生成。

CSP、HTML、JS、CSS 编码与 Review 共用[前端规范](references/frontend-coding-format.md)，默认 ES5、4 空格和双引号；CSP 按语言区域审查，模板区分通用语法与项目专属接入。复用现有 HISUI、编码、i18n 和接口规则，不新增格式化器或门禁。

[可选 JS 页面模板](templates/javascript-page-template.md)分别说明普通页面与闭包页面的适用条件、唯一初始化入口和可选生命周期；不将医生站 helper 作为所有前端的依赖。

0.15.6 通过普通能力包更新分发，无配置迁移、业务代码迁移或旧文件清理。无需安装全局 formatter；不自动同步真实业务工程。独立 Review 由调用方传入统一规范及项目覆盖，无子 Agent 时串行复核。

`coding-iris-plugin` 是面向 IRIS/ObjectScript/CSP/JavaScript/HISUI 工程的通用 Agent 编码能力包。

## 能力范围

编码入口使用规则指针和可检查的完成条件，完整 i18n 矩阵、编码策略及部署会话协议各由原 owner 维护。已部署工程通过常规能力包更新及 thin-index 刷新取得新描述与正文；无需配置迁移或额外兼容清理，不自动改写项目 AGENTS 或同步业务源码。

- iMedical 知识检索：[iris-imedical-knowledge](skills/iris-imedical-knowledge/SKILL.md) 使用共享 vendor 参考与项目当前菜单。模型根据任务信息缺口自主决定是否查询，无需用户点名，不固定为开发前置步骤；源码核实优先。指定来源但菜单快照缺失时返回警告并继续查询共享参考，不要求先同步菜单；损坏快照仍报错。
- 菜单资料同步：[iris-menu-sync](skills/iris-menu-sync/SKILL.md) 通过已有 MCP 采集，sync-menu.js 提供离线 plan/apply、差异、完整性校验与原子快照切换；支持全量及指定组。更新后重建 enabled 插件 thin-index；无需新连接或 npm，项目快照不会被 vendor 更新覆盖。协议见 [menu-knowledge-sync](references/menu-knowledge-sync.md)。

  已审阅并登记的全量来源由 `refresh-menu.js` 固定完成启用组动态采集、完整性检查、断点恢复和异常差异停止，可由宿主月度调用；无变化不通知。0.20.6 补齐既有采集流程的可重复入口，正常更新能力包后按协议登记，不迁移或清理旧快照，不自动部署服务端。

- ObjectScript 后端编码规则：BLH/DATA/SQL 分层及[类名后缀大小写（OS011）](references/cls-coding-format.md#分层类名后缀os011)、SQL 返回约定、ObjectScript 语法风格、Broker 接口习惯。
- CSP/JavaScript/HISUI 前端编码规则：框架页/内容页拆分、HISUI 控件及原生视觉状态优先（含悬浮/焦点/禁用/等待）、JS 组织方式、前端数据回显及[业务失败提示](rules/iris_coding_frontend.md#业务失败提示)。
- 工作流规则：本地优先；导出、编译、Broker 调试和配置同步优先使用 IRIS 开发主力脚本；MCP 作为辅助能力补上下文、只读验证或覆盖脚本未覆盖场景。
- 部署编排：`skills/iris-deploy/SKILL.md` 负责远端部署入口、清单生成、确认门禁和验证编排，上传、编译、部署和远端验证按 `rules/iris_deploy_checklist.md` 逐项执行。
- 项目开发：[source-sync 协议](references/project-demand-development.md)管理测试默认、正式显式授权、按需导出及双环境独立本地 Git；已有需求历史追加 export/需求层，不重写提交。
- 需求移植：`skills/iris-demand-promote/SKILL.md` 将已提交的 DEV 需求补丁移植到独立 PRD 按需导出仓库；先导出 PRD 服务器基线，再做三方应用，只创建本地 PRD 提交。它是项目开发的一条可选路径。


- 前端源码与服务器目标编码分别配置，标版采用 UTF-8，按需项目首次确认后复用。
- 前端编码保护：实际文件字节检测是最终门禁；正常任务静默处理，完成时只报告一行摘要。
- 前端 i18n 条件门禁：以目标工程 `project.jsonc` 的 `plugins` 节 为事实来源，只有 i18n 已启用且任务或 diff 命中翻译 helper、翻译 key 或用户可见文案时才追加 i18n 规则和稳定 key 检查；普通前端需求不加载完整 i18n workflow。
- 兼容读取：旧 `project-utf8` 规范化为 `utf8`；旧 `standard-gb2312` 只服务用户明确指定的历史工程，不能再由目录或仓库角色推断。
- Backend-only：Overlay manifest 明确只声明 `backend`、未声明 `frontend` 时，profile 规范化为 `N/A (backend-only)`，不扫描父目录或 sibling 猜测前端源码。
- Legacy GB2312 提升：仅在明确的历史工程中，确认后删除源文件并将 `{name}.gb2312.{ext}` 更名回原文件名，可选 MCP/SFTP 上传。
- HISUI 控件参考：控件选型、API 和 JavaScript 行为按需读取 `references/hisui-widget-index.md`。
- HISUI 样式与资源参考：主题 CSS、locale CSS、语义 class、图标和插图按需读取 `references/hisui-style-index.md`；弹窗内 panel 的留白、裁切或滚动异常按其中[宽度排查](references/hisui-style-index.md#弹窗内面板的宽度留白与滚动)处理。源码内置在 `.agents/vendor/hisui/`。此指导随正常能力包更新分发，无配置迁移或兼容清理，不自动修改业务页面。
- iris-agentic-dev MCP server：Windows x64 可执行文件内置在 `.agents/vendor/iris-agentic-dev/windows-x64/iris-agentic-dev.exe`，目标工程无需自行查找工具位置。
- IRIS 开发主力脚本：通过 `scripts/iris-tools/` 提供部署清单生成、导出、编译、Broker 调试和环境配置同步。
- MCP 能力说明：`rules/iris_agentic_dev.md` 记录 IRIS MCP 能力矩阵，`rules/sftp_server.md` 记录 SFTP MCP 能力矩阵和安全边界。
- IRIS 知识查询：`skills/iris-mcp-lookup/SKILL.md` 统一路由当前实例元数据、本地源码和官方文档，支持已知 `docs.intersystems.com` URL 的 Fetch/WebFetch/Open 等价能力。
- 官方 ObjectScript skills：从 `iris-agentic-dev` v1.7.1 固定快照选择 8 个通用 skill，部署在 `.agents/vendor/iris-agentic-dev-skills/`，全部按 optional capability 触发，不默认生成浅层入口。

## 标准目录

```text
coding-iris-plugin/
|-- .agents-plugin/
|   `-- plugin.json
|-- AGENTS.md
|-- README.md
|-- references/
|-- rules/
|-- skills/
|-- templates/
`-- scripts/
```

## 安装模式

默认使用 `plugin-reference-thin-index`：

1. 将本插件放到目标工程 `.agents/plugins/coding-iris-plugin/`。
2. 首次初始化时直接读取 `.agents/plugins/coding-iris-plugin/skills/coding-iris-init/SKILL.md`。
3. 初始化/迁移流程在目标工程 `.agents/scripts/` 生成编码脚本薄 wrapper，实际实现由插件 canonical 脚本维护。
4. 初始化流程直接调用插件内置 `scripts/generate-plugin-thin-index.ps1`；该脚本是 wrapper，实际委托根 `scripts/generate-plugin-thin-index.ps1`。
5. 初始化流程根据 `templates/iris_project_profile.template.md` 生成或提示创建 `.agents/config/iris_project_profile.md`。
6. 在浅层 `.agents/rules/` 和 `.agents/skills/` 生成 thin-index。

规则 thin-index 会传播源 rule 的 `description` 和 `task-affinity`，用于浅层发现和任务筛选。`task-affinity` 只是路由提示；匹配后仍必须继续读取 thin-index 中 `source` 指向的插件真实 rule。`references/` 只由真实 rule/skill 按需引用，不生成浅层 `.agents/rules/` 入口。

Skill thin-index 会传播真实 `SKILL.md` 的 `description`，用于浅层能力发现；匹配后仍必须继续读取 `source` 指向的插件真实 `SKILL.md`。

默认 dry-run：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .agents/plugins/coding-iris-plugin/scripts/generate-plugin-thin-index.ps1 `
  -PluginPath .agents/plugins/coding-iris-plugin `
  -ProjectRoot . `
  -Mode DryRun `
  -ExcludeSkill coding-iris-init
```

确认后写入：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .agents/plugins/coding-iris-plugin/scripts/generate-plugin-thin-index.ps1 `
  -PluginPath .agents/plugins/coding-iris-plugin `
  -ProjectRoot . `
  -Mode Write `
  -ExcludeSkill coding-iris-init
```

`coding-iris-init` 是 bootstrap skill，默认从 thin-index 排除，避免安装完成后再次触发安装流程。

### 更新已部署工程

已部署过 `.agents/` 的业务工程，先在业务项目根目录重新执行 imedical.agents 一键部署脚本，使 `.agents/` 独立仓库拉取最新插件内容；再重建本插件 thin-index：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .agents/plugins/coding-iris-plugin/scripts/generate-plugin-thin-index.ps1 `
  -PluginPath .agents/plugins/coding-iris-plugin `
  -ProjectRoot . `
  -Mode Write `
  -ExcludeSkill coding-iris-init `
  -Force
```

workspace-overlay 模式不在每个模块中重复拉取插件：先更新共享 `CapabilityRoot`，再从 capability 脚本入口用 `-NoPull` 刷新模块 `ContextRoot`。IRIS 工具统一解析 workspace context：`project-env.json` 与 profile 来自 `ContextRoot`，插件/模板/vendor 来自 `CapabilityRoot`，工具源码写入限制在声明的 SourceRoot，`--from-git` 在各自 GitRoot 执行并映射回 WorkspaceRoot 逻辑路径。Agent 可按当前需求只读搜索和查看已声明 GitRoot 或项目注册表明确映射的相关仓库，读取不扩大修改或部署权限；边界与旧项目入口迁移见能力包根 `docs/workspace-overlay.md`。前端编码迁移只扫描 `sourceRoots[name=frontend]`；明确只有 `backend` 时写入 `N/A (backend-only)`，无法从 manifest 判定业务类型时才要求人工复核，不通过扫描父目录或 sibling 猜测源码根。

0.15.0 将日常开发部署默认改为 direct，无需需求号或 Git 基线会话；0.21.0 起此默认仅适用于非按需导出工程。`--mode guarded --demand <id>` 保留三方合并，旧命令仅带 `--demand` 保持 guarded。已有明确部署授权不重复确认；按需导出工程先执行上述项目协议。

重建脚本委托根 canonical thin-index 脚本执行：生成阶段只处理当前 `PluginPath`，stale 清理阶段会扫描 `.agents/rules/` 中所有指向 `.agents/plugins/*/rules/*.md` 的 thin-index，并移除源文件已不存在的旧 rule 入口，例如迁移到 `references/` 的 HISUI 控件参考入口。目标工程自定义规则不会被清理。

## 接入目标工程

1. 将 `templates/AGENTS.coding-iris-snippet.md` 合入目标工程 `AGENTS.md`。
2. 基于 `templates/iris_project_profile.template.md` 创建 `.agents/config/iris_project_profile.md`。
3. 检查目标工程 `.mcp.json` 是否包含实际需要的 IRIS/SFTP 能力。
4. 运行 thin-index dry-run，确认无冲突后再 write。
5. 前后端边界不明或混合编码任务使用 `iris-coding`；明确前端/后端任务直接使用专项 skill。按需导出模式先执行项目开发协议，其它工程默认 direct，仅要求 guarded 时在首次修改前完成或复用 Git 基线；i18n 条件矩阵和检查命令统一由前端规则维护。
6. 业务需求按[交付生命周期](../../agents/_shared/delivery-lifecycle.md)完成本地验证后进入 `acceptance-pending`，不自动加载 `demand-commit`；只有用户要求生成提交信息、明确要求提交，或显式调用 `$demand-commit --plan|--commit` 时才读取交付类型并路由，commit 不改变验收状态。
7. `fast/full/guarded` 只决定开发路径深度，不跳过项目入口、profile、通用安全规则和命中的前后端/i18n/HISUI 规则。轻量并行仅允许最多两个临时只读子 Agent，主 Agent保持唯一写入者。
7. 明确的纯后端任务可直接使用 `iris-backend-coding`，明确的纯前端任务可直接使用 `iris-frontend-coding`。
8. 明确要求部署、上传、编译、SFTP 同步、CSP 编译或远端部署验证时，使用 `iris-deploy`。
9. 用户明确处理历史 GB2312 工程，并要求把转换文件替换源文件时，使用 `iris-frontend-gb2312-promote`。
10. 查询 IRIS 类、方法签名、宏、SQL 元数据或官方文档时，使用 `iris-mcp-lookup`。

## IRIS 知识查询与官方 vendor skills

`iris-mcp-lookup` 默认只读，按问题选择：

- `iris_symbols` / `docs_introspect`：当前实例类、方法、签名与继承关系。
- `iris_symbols_local`：本地 `.cls/.mac/.inc`。
- `iris_doc mode=get/head`：当前实例中的类或例程文档；它不用于查询官方文档站。
- 当前运行器网页读取能力：已知 `docs.intersystems.com` URL；Claude Code 可显示为 `Fetch` / `WebFetch`。
- `iris_doc_search`：只有当前 `tools/list` 实际包含该工具时才使用；内置 v1.7.1 已复核包含该工具。

内置 v1.7.1 的完整合并 toolset 已复核为 81 个工具；helper 与新生成的 `.mcp.json` 默认使用 `--no-skills` 后为 70 个。新增多实例、跨环境比较、持久会话、namespace/database、journal/audit、HL7、Mermaid 和 Storage 解析等能力，具体边界见 `rules/iris_agentic_dev.md`。`iris_coverage` 仍属于远端测试/监控能力，不属于知识查询默认路径；使用前必须取得任务级授权并确认 IRIS `gmheap >= 256 MB`。

官方 vendor skills 来源和 commit 见 `.agents/vendor/iris-agentic-dev-skills/UPSTREAM.md`。当前选择：

- `objectscript-review`
- `objectscript-guardrails`
- `objectscript-sql-patterns`
- `objectscript-list-patterns`
- `objectscript-navigation`
- `objectscript-unit-test`
- `objectscript-debugging`
- `objectscript-tdd`

它们在 manifest 中均为 optional。任务命中后直接读取 `.agents/vendor/iris-agentic-dev-skills/skills/<name>/SKILL.md`；上游原文中的工具名可能与内置 MCP 版本不同，执行前必须读取 `rules/iris_knowledge_lookup.md` 并按当前 `tools/list` schema 映射。`objectscript-tdd` 只有在任务已授权远端编译和测试时才能触发。

已部署业务工程更新 `.agents` 后，重新为 enabled `coding-iris-plugin` 生成 plugin thin-index，即可获得 `iris-mcp-lookup`、`iris-demand-promote`与 `iris_knowledge_lookup` 浅层入口。更新器同时执行 `demand-delivery-type-v1`：从明确项目上下文填充 `standard/project`，无法确定时写入 `TODO` 并提示用户补全。optional vendor skills 不会自动生成浅层入口；需要用户级运行时副本时，按 `docs/update-agents.md` 显式选择具体 skill 和 runtime。

## IRIS 开发主力脚本

`scripts/iris-tools/` 中的 Node.js 脚本是 IRIS 工程的首选执行路径：

- `export.js`：从 IRIS 导出 `.cls/.mac/.inc/.int/.js/.csp/.css`；支持 `--probe --json` 只读探测和 `--staging-dir` 临时导出。
- `promote-demand.js`：按需求号执行 DEV→PRD 的 plan/apply/continue/verify；同名仓库按 DEV/PRD 绝对路径身份隔离临时计划，`continue` 重新校验双方 HEAD 并拒绝未暂存或未跟踪状态。不同需求号的独立 DEV 提交强制分别形成 PRD 提交，只有 `fix(123,456):...` 这类 DEV 联合需求提交才允许保留为一笔；独立需求共享文件时，用 `--prior-plan` 链接上一笔已验证计划。本脚本不上传、编译或部署远端。

- `compile.js`：上传并编译本地类文件；在 workspace-overlay 中同时接受 `backend/src/...` 逻辑路径，并把远端文档名规范化为不含 `backend/src` 前缀的类文档名。
- `debugger.js`：保留 Web Broker 人工调试，新增可导入 callBroker 与 `--json --stdin` 机器验收；TLS、有限请求、业务断言与授权分开核验。见 [分层验收](../../docs/night-acceptance.md)。
- `sync-env-config.js`：仅当 `.agents/config/project-env.json` 是事实来源时，从它生成 `.mcp.json`。
- `prepare-deploy-manifest.js`：根据文件列表或 git diff 生成 IRIS 部署 JSON 清单；只做本地分析，不执行上传、编译或远端写入。

目标工程 `.agents/scripts/iris-mcp.js` 是通用 MCP helper，用于在 Agent 环境未直接暴露 IRIS MCP 工具时稳定启动 `iris-agentic-dev`、执行 `check_config`、列出工具和转发 `tools/call`。该脚本不实现业务能力；`iris_doc`、`iris_query`、`iris_info` 等能力仍由 MCP server 自身处理。helper 会摘要版本、连接、`check_config.capabilities` 和 fallback 风险，显式分类 v1.2.6 的 78 个工具，并按 `mode` / `action` 精确拦截文档编辑、SQL 写入、Global 写删、namespace 创建、多实例注册变更、持久会话、容器切换、SCM 变更、测试、覆盖率等远端状态变化；尚未分类的未来工具默认也进入授权门禁，只有用户明确要求后才允许使用 `--allow-write`。

新生成配置默认 `mcp.includeBuiltInSkills=false`，对应 `--no-skills` / `IRIS_NO_SKILLS=true`，避免上游 skill registry、KB 和学习工具与本仓库 vendor skills 重复。确需这些内置工具时，只在目标工程本地把该字段设为 `true`。如需进一步减少工具噪声或从 MCP 暴露面隐藏高风险工具，可在目标工程私有 `.iris-agentic-dev.toml` 中设置 `disabled_tools`，或通过 `.mcp.json` 的本地 `env` 设置 `IRIS_DISABLED_TOOLS`。这不会自动授予其余工具写权限，也不会修改插件 profile。

首次使用前先确认配置事实来源：

- 已有活动档案时，从 `project.jsonc` 的 `irisConnections.active` 读取目标，再用 `sync-env-config.js --check-profile` 核对绑定。
- 首次配置或接管既有连接，沿[工程连接初始化](templates/coding-iris-init-guide.md)承接本机连接、凭据引用和目标宿主。

常用调用：

```powershell
$demand-commit --plan
$demand-commit --commit
node .agents/plugins/coding-iris-plugin/scripts/iris-tools/export.js <文件标识符>
node .agents/plugins/coding-iris-plugin/scripts/iris-tools/compile.js --files <文件路径...> --execute
node .agents/plugins/coding-iris-plugin/scripts/iris-tools/debugger.js --class <ClassName> --method <MethodName>
node .agents/plugins/coding-iris-plugin/scripts/iris-tools/prepare-deploy-manifest.js --files <path...>
node .agents/plugins/coding-iris-plugin/scripts/iris-tools/prepare-deploy-manifest.js --from-git --base HEAD
node .agents/plugins/coding-iris-plugin/scripts/iris-tools/promote-demand.js plan --demand <id> --dev-root <path> --prd-root <path>
node .agents/plugins/demand-delivery-plugin/scripts/commit-demand.js plan --project-root <path> --kind <standard|project> --demand <id> --subject <menu-summary> --title <full-title> --type <type> --file <path> --modification <description>
node .agents/plugins/demand-delivery-plugin/scripts/commit-demand.js apply --plan <plan.json> --confirm-commit --verify
node .agents/plugins/coding-iris-plugin/scripts/iris-tools/promote-demand.js plan --demand <next-id> --dev-root <path> --prd-root <path> --prior-plan <verified-plan.json>
node .agents/scripts/iris-mcp.js tools --names iris_doc --schema --json
node .agents/scripts/iris-mcp.js call iris_doc "{...}" --json
```

`.agents/config/project-env.json` 和 `.mcp.json` 可能包含账号、密码、服务器地址等敏感信息，应由目标工程本地维护，不提交到业务项目版本库。

MCP helper 的 `tools` / `call` 已包含配置检查，已知参数可直接调用；按需 schema、JSON 输出与真实连接验证见 [MCP 诊断规则](rules/iris_agentic_dev.md#诊断)。旧命令与带标签输出保持兼容。已部署工程正常更新能力包与已启用规则即可，无配置迁移、常驻服务或旧文件清理。

## Legacy 前端 GB2312 提升流程

只有用户明确处理尚未迁移到当前 UTF-8 标准的历史工程，并要求把 UTF-8 前端源文件永久转换为 GB2312 时：

1. 使用 `iris-frontend-gb2312-promote`。
2. 该技能调用目标工程 `.agents/scripts/convert-gb2312-upload.ps1`。
3. 转换后先展示 JSON 结果。
4. 用户确认后，删除源文件并将 `{name}.gb2312.{ext}` 重命名为原文件名。
5. 用户再次确认后，才通过 MCP/SFTP 上传替换后的原文件。

## 前端编码保护

前端编码配置、首次确认、修改前检查与上传转换统一按[编码契约](references/frontend-encoding.md)执行。

前端流程同时读取 `.agents/config/project.jsonc` 的 `plugins` 节：只有 `i18n-iris-plugin` 状态为 `enabled` 且修改前或最终 diff 命中 `$g`、`$trans`、翻译 key、用户可见文案或 `placeholder` / `title` / `tooltip` / `alt` 时，才追加 i18n profile、规则与 helper 静态检查。明确 i18n 需求切换到 `i18n-coding`；普通业务需求只应用轻量门禁，不自动进入完整 workflow。未启用 i18n 时不猜测 helper 语义，也不因插件目录存在而加载能力。

明确的 backend-only Overlay 不适用前端字节门禁，profile 固定使用 `N/A (backend-only)`，前端导出入口会明确停止且不写 source/staging。若 manifest 后续新增 `frontend` SourceRoot，须按编码契约确认目标并验证实际源码。

修改前后执行 `frontend-encoding-cli.js check --project-root . --files <files...>`。上传由部署入口按已确认目标编码生成产物，编码冲突与不可表示字符会阻止上传。

## 去项目化边界

本插件不保存服务器地址、namespace、账号、密码、token、远程路径、业务页面清单、业务类名前缀或项目专属基类。这些内容只能存在于目标工程 `.agents/config/iris_project_profile.md` 或 `.mcp.json`。
## 部署可靠性要点

- 已有显式 SQL Storage 类使用 `^` 分段时，新增持久化字段须同步填写 `SQLMap` 的新段位，受管部署在编译后核对既有和新增的字段位置。遇到 `storage-review-required`，按提示核对远端基线或修正待上传映射。已有工程正常更新即可取得。 [显式 SQL Storage 新增字段](references/deployment-protection.md#显式-sql-storage-新增字段)
- 类文件部署先整组上传依赖切片，再按依赖顺序编译；不要边上传边逐个编译。
- 前端部署自动按服务器目标编码转换，严格回读上传字节，源码保持原样。
- Legacy GB2312 转换只用于用户明确指定的历史工程；临时件远端文件名仍映射回原始目标文件名，不能据此推断当前标版仍使用 GB2312。
- CSP 上传后使用 `scripts/iris-tools/compile-csp.js --documents <WebApp虚拟路径.csp> --execute`，通过 Atelier `action/compile` 编译明确目标；检查顶层及逐文档错误。默认直接编译指定 show.csp，不自动扩展父页面；生成类参数和页面功能另行验证。
- 插件不保存服务器地址、账号、namespace、token、Cookie 或远端绝对路径。

## 脚本配置来源

脚本运行所需环境值统一来自目标工程本地私有文件 `.agents/config/project-env.json`：

- `iris.namespace`：类上传、编译、导出使用的 IRIS namespace；脚本不提供项目化默认值。
- `web.basePath`：IRIS Atelier doc API 下的 Web 根前缀，用于 JS/CSS/Broker 路径。
- `web.cspBasePath`：IRIS Atelier doc API 下的 CSP 前缀，通常是 `<web-root-prefix>/csp`。
- `web.brokerPath`：Broker 请求路径；未配置时仅在 `web.basePath` 已配置时使用 `csp/websys.Broker.cls`。
- `web.cookie`：可选 Broker 调试 Cookie；也可用 `debugger.js --cookie "<cookie>"` 临时传入。Cookie 属于敏感值，只能放在本地私有配置或命令行临时参数中。

缺少必要配置时脚本应直接报错，避免静默拼出错误路径。

前端上传加编译固定使用 `scripts/iris-tools/deploy-frontend.js`：direct/guarded 共用单连接传输，逐文件最终目标校验通过后批量 Atelier 编译；失败先诊断并按上述协议有限恢复，不临时生成脚本或自动换通道。参数及耗时口径见 `scripts/iris-tools/README.md`。

后端编译成功后回读类定义，仅将核对通过的 Storage 回填到本次指定的本地类文件，覆盖新增表与字段演进；保留本地代码、BOM/换行和暂存区。回填失败报告远端已编译、本地未同步；受管夜跑源码变化按既有冻结版本门禁复审。已部署项目正常更新能力包即可取得，无配置迁移或旧文件清理；详见 [Storage 同步契约](references/deployment-protection.md#编译后-storage-同步)。

## 开发部署与可选基线保护

日常开发部署默认使用 direct：明确目标、文件和授权后执行，不要求需求号、Git 基线会话或 fetch/pull；保留路径、编码、Storage、并发变化、回读和编译检查。需要跨版本三方合并时显式选择 `--mode guarded --demand <id>` 并建立保护会话。旧命令仅带 `--demand` 时继续按 guarded 执行，不静默降低已有保护。完整契约见 references/deployment-protection.md（从插件根解析）；无 `--execute` 始终只生成本地计划。

部署 Question 兼容：停止结果提供工具无关 question 协议，固定决定代码；Agent 按能力采用选项或文字确认。暂停/查看/无效决定不写入。详见 references/deployment-protection.md。

前端规则补充旧调用迁移的接口契约检查：参数大小写、命名/位置绑定、Broker 传输与响应结构按接口核实，失败不得伪装为空集合或自动换通道重试。此次指导资料更新不修改请求运行时；已部署项目通过既有更新流程取得规则，无业务配置迁移。

## 按需辅助与收尾

遵循 agents/_shared/execution-guidance.md（源仓根；部署态为 .agents/agents/_shared/）。guidanceMode 默认 auto，可选 concise/assisted；辅助程度不改变授权、编码及领域契约。方法允许合并或重排，IRIS 编码共用 iris_coding_general 的风险分流。业务验收后按信号加载 feedback，无信号不例行报告。现有工程按 docs/update-agents.md 定点合并项目入口，普通能力包更新不重写用户 AGENTS/profile。

纯初始化入口 `coding-iris-init` 直接读取插件内真实 SKILL.md，manifest 的 `thinIndex.excludeSkills` 将其排除出浅层技能列表。已启用项目常规更新时，Check/DryRun 只报告旧受管索引，Write 精准删除；自定义文件和链接保留。迁移边界见能力包 [更新说明](../../docs/update-agents.md#纯初始化-skill-薄索引迁移)。

- 提交与全局 upstream 检查去重：见 [协议](../demand-delivery-plugin/references/commit-upstream-check.md)，复用进程级 hooks.requireUpToDate 配置，手动提交保持原检查。

## BOS 需求衔接

已启用 [bos-plugin](../bos-plugin/README.md) 的工程可从 bos-demand-handle 进入 IRIS 开发，复用已核对需求事实与原始授权；BOS 不是本插件硬依赖。提交仍使用 demand-commit：有效“验收后提交”预授权在验收后直接执行，裸调用缺少模式时一次提示 --plan / --commit。

提交计划支持 Overlay SourceRoot 的 Junction 入口和真实路径，并在 Apply 前重新核验归属；新增、删除文件沿最近现存父目录解析，逃逸链接或声明范围不符时停止。无需业务配置迁移，普通框架更新分发修复。

部署配置支持 Overlay 显式 `projectEnvFallback`：模块文件优先，仅缺失时读取声明的主仓文件；具体范围、冲突停止与源码隔离规则以 [部署清单](rules/iris_deploy_checklist.md#部署配置继承) 为准，不切换项目根或生成副本。

0.25.0：CLI 与原生 MCP 接入用户级会话管理，普通查询单会话复用、排队及空闲注销，不以历史批量资格 pending 一刀切阻断。已有项目通过 configMigrations 更新；保留明确禁用与旧恢复状态，自定义入口待适配。宿主重启和实际回执是验收项；见[统一会话手册](../../docs/guides/iris-managed-sessions.md)。

带回 XML 后用 `iris-code-baseline --xtoc` 离线生成可进 Git 的源码树。已有工程通过正常更新取得 Skill 和脚本，Overlay 按现有流程刷新 ContextRoot。见[XML 转源码](references/iris-offline-development.md#xml-转独立源码目录)。

离线交付自 0.26.0 起检查原始 Git 基线及打包后源码漂移，并保留输入 XML 换行格式；旧任务迁移见[离线开发](references/iris-offline-development.md#git-原始基线与交付一致性)。

0.26.1 修复会话身份未知时的部署恢复：禁止重新认证，保留已有 Cookie 的有限只读恢复。更新须同时取得框架运行时与匹配的 `managed-sessions-v2` vendor，旧恢复材料和私有格式配置保留；接入、宿主重启及回执验证见[统一会话手册](../../docs/guides/iris-managed-sessions.md)。

受管恢复读取修复（coding 0.27.1）：direct SFTP 部署将当前工作区及需求类型传入 CSP 编译；显式 `inspect/read` 在 managed-single-session 且资格 pending 时只允许声明文档的 GET 和自身注销。该入口保留共享阻断、当前 token、死 owner 与写结果核实，不接受普通写入，也不自动清锁或重放。更新需同时取得 owner 及根 scripts，保留私有配置和历史恢复资料；无需迁移。

工具诊断补齐：正常测试断言失败继续返回原结果；JSON-RPC 无效参数/方法及明确 namespace 不存在的拒绝不触发未知写阻断。其它未知执行错误继续阻断，并经 IPC、原生 MCP 和 CLI --json 向原调用方保留工具响应与错误码；响应正文不写会话协调文件。共享实例仍串行执行，普通失败与仅注销未确认不再永久封锁全池；未知写按目标范围隔离，影响不明的脚本保留 namespace 写保护，只读诊断与无冲突操作继续。

## 发布配置指纹一致性（0.27.5）

发布适配器复用 source-sync 的配置指纹计算，包含显式 developmentMode，修复 connected 项目配置未变却在上传前误报 publication-environment-changed。缺省模式保持旧指纹；真实配置、模式、源码和服务器漂移仍阻断。正常更新 coding 插件即可，无配置迁移或历史状态清理；旧失败计划核实未写入后重新执行部署前同步和复审，不手改冻结记录。

## 前端编码确认与部署

前端修改、导出和部署沿[编码契约](references/frontend-encoding.md)。按需项目首次确认后复用配置，UTF-8 本地源码可部署为 GB2312、GBK 或 GB18030。CSP 同样适用，上传后编译并回读。升级步骤见[更新说明](../../docs/update-agents.md#前端编码分离coding-028)。

## 会话故障恢复更新（0.28.1）

请求发送前拒绝与已确认成功结果的处理、默认 12 的框架会话预算及项目升级步骤见 [统一会话指南](../../docs/guides/iris-managed-sessions.md)。

持久化字段变更按后端规则分别核对属性声明、Storage 映射和 SQL 列序；`SqlColumnNumber` 实际控制 SQL 投影列顺序。

业务知识、UI 规范与 HISUI 自然语言查找可使用[轻量混合检索](../../docs/guides/knowledge-retrieval.md)，复用根 scripts、本机授权策略和离线降级。

按需部署时，由 manifest 的 runtimeResources 与 required skill 依赖取得必需 vendor 资源；可选资料随任务触发补装，流程见[插件按需部署](../../docs/guides/plugin-deployment.md)。

运行参数保存在当前 ContextRoot 的 `config/project.jsonc` 的 `pluginSettings.coding-iris-plugin` 节。 现有工程沿原更新器 Write 迁移已识别字段。

受管源码的[正式 Review](references/iris-offline-development.md#正式-review)自动绑定冻结任务范围，标版纯前端包同样核对 i18n 结论。已有工程更新能力包后使用原任务基线。

首次编写后端实现前，Agent 从[CLS 落笔前检查](rules/iris_coding_backend.md#cls-落笔前检查)读取完整规范和适用 OS 条款；正式 Review 复用相同入口。已有工程随能力包更新取得。

0.34.12 的受管 Review 和 Pack 增加 [$GET 第一实参检查 OS010](references/cls-coding-format.md#取未定义变量的值os010)。已有工程更新能力包后生效。

0.34.7 的受管 Review 和 Pack 增加[时间戳写入门禁 OS009](rules/iris_coding_backend.md#时间戳写入os009)。已有工程正常更新即可使用。
