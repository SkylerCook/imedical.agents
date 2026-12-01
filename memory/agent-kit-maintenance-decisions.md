# imedical.agents 长期维护决策

## 框架维护优先目标

既有能力的价值评估、候选取舍和每次框架提交的实测记录按[框架能力评估与升级](../maintenance/governance/framework-capability-review.md)执行。

唯一原则入口为根 [AGENTS.md 的框架维护首要原则](../AGENTS.md#框架维护首要原则)。License 处理针对实际可能放大连接占用的批量操作；大量 SQL 插入、读写由工具复用连接、串行及退出处理。普通任务不要求资格登记、历史退出证明或 License 观测；已有文件导出治理保留，不为此次修复再造一套机制。


本文件记录 `imedical.agents` 能力包仓库的长期决策和稳定边界。当前状态摘要见 `agent-kit-maintenance-memory.md`，近期维护流水见 `agent-kit-maintenance-log.md`，后续计划见 `agent-kit-maintenance-backlog.md`。

## IRIS 开发方式与离线材料

- contextMode 只描述上下文范围，developmentMode 的唯一机器事实源是当前 ContextRoot/config/iris-development.json；profile 引用，不复制。缺省旧行为兼容，非法值阻断。offline 不要求连接/环境资格，缺连接不等于离线；connected 保留既有保护与授权，切换方式不释放锁或清除未知结果。
- 离线复用编码、Review 与交付 owner，源码助手只维护 coding 插件 canonical，人工 ZIP 构建取同一份。输入原件、实际源码 Git、冻结私有快照分别保存；任务范围不扩大为其它需求，XML 不维护第二份可编辑 UDL。原生 MCP/IDE 的边界由 Agent 规则声明，机器拦截只覆盖受管入口；本地 Verify 不替代现场漂移核对、编译或验收。

- IRIS 初始化默认生成必要私有配置并 Check；已启用项目普通 Write 更新只补缺文件，保留既有字节与缺省模式。配置完成、远端资格、before-edit 服务器基线分别报告；connected 项目按需分支先同步并提交变化的 export 基线再修改，不能以本地文件存在替代同步。细节统一归 coding owner。

## BOS 个人配置与分发

- 默认个人查询是便捷入口，不是 BOS 只读能力的边界；同一适配层支持上游已声明参数，显式口径与默认值分别表达，参数支持与真实服务验收分别取证。字段契约与调用迁移由 bos-plugin 的 usage 维护。

- BOS 联网能力共用仓外私有 JSON 和 BOS_MCP_CONFIG 路径绑定，按实际 skill 名分段，各自读取自己的凭据；查询身份覆盖与连接凭据分别处理。普通框架更新只分发已启用插件能力，不迁移个人文件；旧格式转换由明确迁移请求执行，运行时不猜测或跨段回退。公司默认地址归插件 company-defaults，不以维护者本机配置作为公共事实。

## 内容分层

- 上下文语义继续归 agent-context-kit；仅当前需求明确为 project、按需上下文且 IRIS 已启用时路由 coding owner 的单一项目开发协议。standard/project、contextMode、taskKind、执行路径与授权分别判断，公共角色和机制共用，rules/skills/agent 条件加载分支，不维护重复正文。该项目分支的部署前同步与冻结发布优先于旧 direct；服务器层与原子需求层分开追加、不重写历史，无变化不建空 export。两环境独立本地 Git，回滚追加新提交，提交与部署各自核有效授权。

- 远端准入复用本地共享目录的跨进程排他，不建设全局 License 服务；只覆盖已接入入口，原生 MCP、IDE 与其它客户端明示为外部边界。503 短时冷却、未知写不重放；受管新增写风险只归 SessionManager，公共准入保留排他与历史检查。恢复须核实本地退出和写结果，注销未确认只作警告；License 观测不作为普通业务门禁，普通交付聚焦业务结果。Cookie/keepalive、logout 或进程退出都不等于 License 回落；真实资格按目标、版本、通道和范围取证，单次观察不形成通用批量阈值。

- XML 包与代码基线统一归 coding owner 的[导出协议](../plugins/coding-iris-plugin/references/iris-xml-export.md)和[基线协议](../plugins/coding-iris-plugin/references/iris-code-baseline.md)：版本 XML 定义范围，实例返回定义内容；包的二进制载荷与基线图片预筛分别验证。纯采集不自动进入项目 Git 状态机；单批内部只读会话池不改变跨进程排他或写入串行，资格依实际目标及运行时重新核验。专用类源、已验证安装 XML 与服务器实际能力分开；用户级旧入口沿显式迁移，普通更新不删除。XML 解析使用固定 vendor 依赖，来源与许可证归 vendor 说明，不扩大为业务 npm 安装。

- 人工源码导出与带回 XML 编辑分别交付：独立 Windows PowerShell 工具无需 Agent／Node.js／MCP；导出仅增加可读来源 URL 与 Namespace，原始字节由离线 Prepare 保存到 .baseline，Pack 只交付修改后的完整源码、对应原件、对象清单、说明与 manifest，Verify 可比较现场新快照。旧导出补来源须匹配原 target，不改原回执或脚本摘要；准备开发基线后另目录补采，不用 Resume 覆盖。完整源码 XML 的离线修改归 [coding 协议](../plugins/coding-iris-plugin/references/iris-offline-development.md)，按对象 XML 保留原包与元数据，生成同对象集合的增量、回退、说明和 manifest 并独立校验。范围清单不能补造源码，回退包不是现场即时备份；本地核对不授予导入/编译/发布权限，也不绕过已知资源阻断。一次现场证书、401 或兼容观察按样本保留，不推广为所有目标的处理规则。

- 人工导出器串行复用真实 CSP 会话 Cookie；缺失、丢失、身份变化或歧义时停止，不逐文件重新认证。只对本次观察到的已知会话发送无凭据退出，响应符合预期与实际 License 回落分别记录；新进程空跑不能清除旧进程退出未核对的事实。传输诊断复用稳定错误码，仅记录异常链类型、系统状态和安全分类，不将原始异常消息写入回执。不同 Windows 登录会话、机器、入口别名与其它客户端仍是本机互斥的外部边界。

- 人工版本导出复用同一个 exporter，不另建采集实现：维护者从唯一版本 XML/范围表生成包内去重清单，完全重复可合并，大小写冲突阻断；不修改原 XML，不复制一套长期维护的版本源。运行时无 Node.js，医院补充和 Web 前缀映射显式输入，选择及输入摘要绑定 Resume。版本只定义范围，不自动识别安装版本或补造历史源码；全仓与医生站范围明确分开，不自动向高版本回退。构建器从唯一交付助手取入，不把整个 tools 加入分发。

- 项目使用文档统一放 docs/ 并随能力包部署；源仓治理、设计历史和验证证据归 maintenance/，不进入 sparse。稳定操作入口保留，新增指南/参考分组。文档迁移优先依赖 Git 安全快进清除旧受管路径与空目录；自定义文件保留，本地改动停止，不新增宽泛删除。

- 源仓普通提交采用暂存组件版本门禁，功能测试与版本校验独立取证；无关 HEAD 变化不使内容证据失效。已登记且未变化的历史发布结构问题保留技术债，不重复人工处理，不阻断无新增问题的局部提交；完整审计继续保留历史问题。规则唯一正文见 maintenance/governance/component-version-management.md。

- 治疗表单插件的项目任务产物和运行态由 owner 目录契约解析，已接入治理的新任务使用 ContextRoot/work，未接入或旧任务兼容 `docs/work/cure-form/<task>/`，以 Map/source/preview/verification/manual-deploy 与 private 分层；框架能力及项目配置/规则保持其原归属，已接入治理的新任务运行态进入当前工作区的 ContextRoot/work，旧任务沿兼容路径恢复，均不写共享能力资产。该决策不迁移 Overlay 配置，不移动既有备份/凭证，显式旧输出路径保持兼容。预览 HTTP 只读挂载受允许的 vendor 根，并隔离 private；自动与手动部署是独立选择，原 RowID 覆盖与灰度是另一策略维度。

- `agents/` 放厂商无关的智能体 canonical 定义，包括 agent registry、`AGENT.md`（含 YAML frontmatter） 和共享交接协议；不放工具专属生成物或业务项目私有事实。
- `workflows/` 放厂商无关的多智能体/阶段化 workflow canonical 定义，包括 workflow registry 和 `*.workflow.md`；workflow 必须支持不具备子代理能力时的单 Agent 串行降级。
- `rules/` 只放长期约束、工作流规则和任务路由，不放大体量查找表、API 目录或源码索引。
- `references/` 放按需查阅的参考资料，例如查找表、控件/API 目录和源码索引；默认不参与 rule thin-index 生成。
- `vendor/` 放第三方源码资产、共享运行时资产和 vendor skill fallback（如 HISUI dist、iris-agentic-dev Windows x64 可执行文件、superpowers、word-reader）；只为 enabled 插件声明的 required vendor skill 生成项目 thin-index。
- `skills/` 负责任务流程编排，必要时按任务类型读取对应 rules 或 references。
- `scripts/` 放可复用自动化；插件专属脚本放在对应插件目录，不复制到共享脚本目录，除非插件初始化流程明确要求。
- 维护记忆只写摘要、状态、决策和下一步，不复制完整规则、长段脚本说明或一次性命令输出。
- 工具专属入口只作为 adapter 生成物，例如 `.codex/agents/`、`.claude/agents/`、`.opencode/`、`.codebuddy/agents/` 或 Hermes/WorkBuddy 入口映射；adapter 可删除重建，不反向成为规则源。

## 命名约定

- skill 目录使用 kebab-case。
- rule 文件使用 snake_case，即单词间使用 `_`，例如 `i18n_verify.md`、`i18n_link_tracing.md`、`iris_coding_frontend.md`。
- reference 文件使用 kebab-case。
- script 文件使用 kebab-case。
- 智能体目录使用 kebab-case + `-agent` 后缀，例如 `coordinator-agent`、`i18n-agent`。
- 智能体主定义固定为 `AGENT.md`，结构化元数据统一放在该文件的 YAML frontmatter。
- workflow 文件使用 kebab-case + `.workflow.md` 后缀，例如 `i18n-change.workflow.md`、`standard-change.workflow.md`。
- 交接报告模板使用 kebab-case + `.template.md` 后缀，例如 `fact-report.template.md`。
- 插件包目录和 manifest `name` 使用稳定能力包名，允许采用“能力/对象 + 技术域 + plugin/kit”的历史命名，例如 `agent-context-kit`、`coding-iris-plugin`、`i18n-iris-plugin`；已部署插件目录名不为风格统一重命名。
- 插件内部 skill 名优先面向任务触发，采用“技术域/对象 + 任务”的 kebab-case，例如 `project-context-maintenance`、`iris-coding`、`iris-backend-coding`、`iris-frontend-coding`、`i18n-coding`、`i18n-page-trans-seed`。
- bootstrap 初始化 skill 可保留历史插件名前缀，例如 `coding-iris-init`、`i18n-project-init`；如需改名，先新增兼容入口并说明迁移策略，不直接替换。
- rule 名以规则所属技术域为前缀并使用 snake_case，例如 `iris_coding_*`、`i18n_*`；规则文件常作为规则索引、thin-index 文件名和 Markdown 链接目标，继续使用 `_`，不要为了匹配插件目录名或 skill 的 kebab-case 把已稳定 rule 改成另一套前缀。
- 对外文档中应明确区分：插件包名是部署和能力包边界，skill 名是 Agent 触发入口，rule 名是规则路由入口；三者不要求字面顺序完全一致，但同一插件内新增项必须沿用既有主轴。
- 历史文件不为风格统一单独重命名；只有在明确迁移窗口中才同步 thin-index stale 清理、README、AGENTS 和 skill 引用。

## Thin-Index 决策

- thin-index 生成逻辑只维护根 `scripts/generate-plugin-thin-index.ps1`。
- 各插件同名脚本只能作为 wrapper 转发参数，避免插件之间产生运行时依赖和脚本副本漂移。
- stale 清理只应删除由插件生成、且源文件已失效的 thin-index；不得删除业务项目自定义 `.agents/rules/`。
- 独立分发单个插件时，若仍使用 `plugin-reference-thin-index`，必须同时带上根 canonical 脚本，否则选择 `copy` 或手工 thin-index。
- Agent thin-index 不复用 `generate-plugin-thin-index.ps1`；由独立 `scripts/generate-agent-thin-index.ps1` 从 `agents/*/AGENT.md` 和 `AGENT.md` 的 YAML frontmatter 生成 `.agents/skills/<agent-name>/SKILL.md`，只做浅层 skill 路由。
- 受管 Agent 入口包括可识别的历史生成模板。普通 Write 刷新内容差异，Check 报告过期并失败。自动刷新和显式 Force 均保护自定义内容、未知归属及链接。
- 调度内核不硬编码产品 API；`serial`、`subagent`、`codex-session`、`human` 统一使用 action/result contract，由宿主 capability probe 后执行。工具原生配置生成仍不作为 canonical 来源，能力不可用时按 workflow 串行或人工降级。

## 组件版本治理

- 插件是主要发布、依赖和兼容单元；根级独立 skill 单独演进。插件内部 skill、rule、reference、template 和 script 继承 owner 插件版本，不维护独立 SemVer。
- 版本限定为严格 `MAJOR.MINOR.PATCH`。`0.x` breaking 使用下一 minor，`1.x+` breaking 使用下一 major；发布记录位于根 `releases/plugin|skill/<name>/<version>.md`，提交后不可修改或删除。
- 原 `dependencies` 名称数组继续作为当前更新器契约；版本范围旁路写入 `dependencyVersions`，`0.x` 默认约束在同一 minor，`1.x+` 默认约束在同一 major。
- 维护者专用 Node 工具只在源仓 `.agents/skills/agent-kit-maintenance/scripts/` 做 inventory、变更校验和 Git ref 兼容比较，不部署业务项目，不接入 install/update、thin-index 或 hook。
- breaking 比较只接受 `plugin|skill:<name>@<version>` 精确授权；版本倒退、依赖不兼容和发布记录缺失不可绕过。v1 不创建业务项目 `component_versions.json`，也不强制 Git tag。
- 现有部署和更新流程必须保持不变；任何 updater 集成需要新的独立决策、兼容设计和授权。

## 部署边界

- sparse 落盘验证不能用 Git 状态干净代替资产字节完整性：对 tracked `-text` 且无 filter/working-tree-encoding 的文件比较实际字节与 HEAD blob。仅在干净 checkout、完整计划都能证明为历史 CRLF→LF 差异时修复；自定义内容、二进制差异、链接或并发变化停止并保留。只读模式与 Overlay 不修复共享 capability，由其所属 standard 更新入口收敛。

- 已部署业务工程的 `.agents/` 是独立能力包仓库；能力包更新后应先更新 `.agents`，再按启用插件重建 thin-index。
- standard 模式保持业务根内独立 `.agents` Git；workspace-overlay 模式允许模块 `ContextRoot` 无 `.git`，但必须由 `WorkspaceRoot/.agents/capability.json` 明确声明共享 `CapabilityRoot`、local/shared 目录和 SourceRoot/GitRoot。解析器不得扫描父目录或 sibling 推断这些根。
- workspace-overlay 采用 capability-once/context-many：先在 canonical 标版根更新 capability，再对各模块以 `-NoPull` 刷新 ContextRoot。模块刷新不得 fetch/pull 或改写 CapabilityRoot Git，只能维护 ContextRoot 本地生成层和 manifest 受管 Junction。
- overlay 的 shared path 必须是指向 manifest 精确目标的 Junction；SourceRoot 的 path/target 不同时保持精确目标 Junction，相同时允许工作区内实体目录并验证实际 Git 归属与路径隔离；local path 必须是物理目录。契约见 docs/workspace-overlay.md。自动修复只作用于 ContextRoot 内受管且目标错误的 shared Junction，不覆盖实体源码、普通目录、文件或本地目录。
- 根目录 `memory/` 是维护者记忆，不得加入 `scripts/install-agents.ps1` 或 `scripts/update-agents.ps1` 的 sparse checkout 路径。
- 根目录 `releases/` 是维护者发布审计记录，不加入业务项目 sparse checkout。
- 根 `tools/` 是另行交付的人工工具源，整体不加入业务项目 sparse 或 thin-index。说明、源码就近维护一份；`tools/dist/` 只保留被 Git 忽略的本机正式 ZIP，打包暂存与解压夹具按任务清理。已授权本机示例只留本机包，源仓提交不自动发布该 ZIP 或其私有内容；原包恢复材料沿所属任务保留。
- `memory/plan/` 是维护者计划子目录，存放实施计划和设计文档，不部署到业务项目。
- 根目录 `AGENTS.md` 只服务本仓库维护，不部署到业务项目 `.agents/`。
- 根目录 `agents/` 和 `workflows/` 是能力包正式内容，已加入 `scripts/install-agents.ps1` 和 `scripts/update-agents.ps1` 的 sparse checkout 路径，部署到业务项目 `.agents/agents/` 和 `.agents/workflows/`。
- 更新器新增运行时依赖时必须兼容旧 sparse checkout 自举：新版脚本在加载新增运行时模块前，可在自更新恢复、`Write` 或允许拉取的 `DryRun` 中以当前完整运行时清单收敛干净的独立 capability Git checkout；`Check` 和显式 `DryRun -NoPull` 保持只读。恢复失败必须停止，不得覆盖 dirty checkout。
- standard 更新器在 fetch 后必须按 `HEAD...@{upstream}` 区分相同、仅落后、仅领先和分叉：相同时报告 `agents-up-to-date` 并跳过 pull，仅落后时执行 `pull --ff-only` 并报告旧、新 hash；领先或分叉必须停止，不能统一误报为 `agents-updated`。无远端更新仍继续 sparse checkout 和项目本地生成层检查。普通 `DryRun` 保持“更新 capability 后预演本地生成层”的既有契约；严格不更新 capability 时使用 `Check` 或显式 `DryRun -NoPull`。
- 根 `scripts/iris-mcp.js` 是通用 MCP 调用的可选 helper，必须随安装/更新部署；standard 项目直接使用 canonical 文件，workspace overlay 必须在本地 `ContextRoot/scripts/` 生成读取 manifest 并转发到 `CapabilityRoot` 的 JS adapter，不复制规则实现或嵌入 capability 绝对路径。CLI 与原生 MCP 均沿[统一会话协议](../docs/guides/iris-managed-sessions.md)接入管理进程，以真实调用回执确认受管；CLI 退出只释放请求端，服务端会话由管理进程回收。XML 等显式资格试验、共享 owner 和借用 Broker 会话仍沿 owner 生命周期。普通单会话允许 pending，明确禁用、offline、写入授权和未知结果恢复约束保持；管理层矩阵与实际 vendor、License 归属分别验收。helper 不得成为 canonical 规则源，必须按当前 MCP schema 的 `mode` / `action` 区分读取与状态变更、默认拦截写入和远端执行，并把 `check_config` 风险作为诊断信号而非仅凭默认 namespace/port 阻断工具发现。
- 根目录 `skills/` 是能力包正式内容，部署到业务项目 `.agents/skills/`，不再承载维护者专用例外。
- 源仓根 `.agents/skills/agent-kit-maintenance/` 是受版本控制的仓库本地维护上下文，不在安装/更新 sparse checkout 部署清单内，也不参与 thin-index。业务项目中的 `.agents/` 仍是独立能力包仓库，不得把源仓 `.agents/` 部署成嵌套 `.agents/.agents/`。
- `.agents/plugins/**` 默认全量拉取用于能力发现；插件目录存在只表示 `available`，是否已启用以目标项目 `.agents/config/plugin_profile.md` 为准。
- 更新脚本按插件状态分流：`available` 不合并配置、不生成 thin-index；`enabled` 参与常规更新；`disabled` 默认跳过；领域插件依赖未启用时必须停止。
- 插件 canonical 名称变更时，manifest 必须声明 `legacyNames`；更新器按旧名称继承 `plugin_profile.md` 状态并在 Write 时收敛为当前名称，同时清理指向已删除插件 rule/skill 源文件的受管 thin-index。不得让已启用插件因重命名静默退回 `available`。
- 根目录 `index.html`、`.github/` 和 `.nojekyll` 只服务展示页和 GitHub Pages，不部署到业务项目 `.agents/`。
- `scripts/tests/` 只服务能力包仓库自测，不部署到业务项目 `.agents/`。
- standard 模式的 `.agents/.git/info/exclude` 应继续忽略 `/config/`、`/memory/`、`/rules/`、`/skills/` 和 `/scripts/` 这些本地生成层；workspace-overlay 的 ContextRoot 不要求存在 `.git/info/exclude`，由 WorkspaceRoot 所属仓库忽略本地生成层。
- `.agents/work/` 是导出 staging 等本地临时工作层，必须由生成层 ignore 隐藏，不进入业务提交。
- `.agents/.git/info/exclude` 不应忽略 `/agents/` 或 `/workflows/`；业务项目私有 Agent/Workflow 差异应写入 `.agents/config/agent_*_profile.md` 或业务项目自己的规则/文档。
- 对手工 full clone 到 `.agents/` 的工程，必须重新执行安装脚本启用 sparse checkout；仅靠 `.git/info/exclude` 不能隐藏已跟踪的维护者记忆文件。
- 根目录 `vendor/` 放第三方源码资产、共享运行时资产和 vendor skill fallback，随 `/vendor/**` 部署，但不是默认安装列表。插件以厂商无关 `skillDependencies` 声明 capability；更新器只为 enabled 插件的 required skill 生成 `.agents/skills/` 通用入口，optional 按任务触发。用户级运行时同步必须显式指定 skill/runtime，核心 manifest 和 resolver 不写工具目录或工具专属调用名。
- Windows x64 安装/更新在已存在 IRIS MCP 配置且 vendor exe 可用时，默认把 `.mcp.json` 对应 server 的 `command` 和既有 `project-env.json` 的 `mcp.serverPath` 收敛到 `.agents/vendor/iris-agentic-dev/windows-x64/iris-agentic-dev.exe`。该迁移只允许修改可执行文件路径，不创建连接配置、不改其它 MCP server、args、env 或连接字段；Write 必须写后重读两份目标并在失败时按原始字节回滚，DryRun/Check 只报告，缺失、无效或歧义状态必须保留原配置并停止 Write 收敛。当前受支持更新器用自重启完成同轮升级；无法假定任意历史进程具备新逻辑，因此 runbook 保留两次 Write 的确定性兼容流程。
- 第三方 vendor skill 快照必须记录上游仓库、固定 commit/version 和许可证；vendor 内的上游 `SKILL.md` 保持原文，工具名兼容映射、路由和本仓库安全约束放在插件自己的 rule/skill/reference 中。除非插件核心流程不可缺少，否则外部 skill 默认声明为 `optional`。
- HISUI 上游未跟踪完整构建/分发产物：源仓按固定 Git 提交重建核心，Git 外分发文件另行固定输入摘要；核心与分发来源不能合并宣称为同一提交构建。维护区使用少量锁定 Less/UglifyJS/CleanCSS 复用上游配方，jsdom 只用于回归，均在任务临时目录安装，不扩大业务安装/更新依赖。构建输入优先固定提交已跟踪的 lib 文件，仅旧提交缺失时回退同提交根 JSON2 或已固定 Bootstrap Switch，并记录实际来源摘要。理由、构建及已知资源缺项见 maintenance/hisui-build/README.md。
- 当底层 MCP 同时提供内置 skill/KB/学习工具，而本仓库已通过 vendor 和 manifest 治理同类能力时，新生成配置和 fallback helper 默认关闭底层 skill toolset；目标工程确有需要时只能通过本地配置显式开启，不能绕过本仓库远程动作和敏感信息门禁。
- 已部署工程的 vendor 迁移默认非破坏：普通 Write 不清历史 thin-index，用户级副本永不自动删除；只有 profile 经确认后，显式 cleanup 才能删除可证明由 `.agents/vendor/` 生成且已不需要的项目 thin-index。

## 入口决策

- 自有 skill / Agent 帮助的公共规则唯一来源为 [capability-help](../docs/guides/capability-help.md)，各源定义只保留前置条件路由，参数继续归 owner。帮助先于业务前置并展示后结束；规则、路径和更新细节在该协议维护，不复制到索引模板。vendor 与源仓维护入口的部署边界保持。

- 历史只读 Agent run schema 1.2 使用阶段 `attempts[]`、capability matrix、远程动作终态、`finalization` 和限定 verification scope 表达暂停恢复及最终验证门禁；validator 继续兼容 schema 1.0/1.1。
- `check_config` 只核对配置定位，真实连通以当次无副作用网络探针为准。自动发现生效且探针成功时，`config_file=null` 不构成配置失败；单一工具的瞬时失败只降级对应 capability。
- Independent Verifier 只能在所有远程动作终态、无 suspended attempt 且验证范围冻结后启动。报告、summary、manifest 和 feedback 不属于业务验证版本。
- i18n 页面翻译种子默认使用 `DHCDoc.I18n.PageTranslationSeed`，backend SourceRoot 内 canonical 相对路径为 `DHCDoc/I18n/PageTranslationSeed.cls`；`SetPageTrans` / `KillPageTrans` 是稳定单条接口，语言聚合使用 `Load{LANG}Translation` / `Kill{LANG}Translation`，带批次号的方法继续按需求生成。目标工程已验证存在兼容实现时允许 profile 覆盖，字典翻译 SQL 与 XML 模板同步不并入该类。

- IRIS 当前前端源码、上传内容和服务器运行编码统一使用 canonical `utf8`；组合仓库名称、目录结构和 Git 仓库角色不得改变当前编码默认。`project-utf8` 仅作为 `utf8` 的兼容读取别名，`standard-gb2312` 仅用于用户明确指定的历史工程。
- Overlay manifest 明确至少声明一个 `backend` SourceRoot 且没有 `frontend` SourceRoot 时，profile 使用 canonical `N/A (backend-only)`；无法从声明证明 backend-only 时继续阻断，不扫描父目录或 sibling 猜测源码。后续新增 frontend 时必须重新通过字节门禁再规范化为 `utf8`。
- 实际文件字节检测始终是修改与上传的最终门禁。UTF-8 或纯 ASCII 可安全规范化 profile；真实 GB2312、mixed、UTF-16 或 unknown 必须停止并报告，不自动批量转码业务源码。
- 已部署插件配置迁移由 manifest 声明、根更新器通用调用；领域推导逻辑留在插件迁移脚本，不硬编码到根更新器。
- 采用数字需求号与 standard/project 格式的需求提交由 demand-delivery-plugin 的 `demand-commit` 统一收尾；旧技能/CLI 已移除，更新器负责项目引用、owner 状态与默认配置迁移；支持自然语言及显式 `$demand-commit --plan|--commit`。`--plan` 只生成计划和完整 commit message，不执行 pull/commit，也不追问是否提交；`--commit` 视为本地提交明确授权并直接执行 plan/apply/verify。`standard/project` 默认值来自项目 AGENTS 指向的配置或当前用户明确指定，不得从目录、`contextMode`、remote 或代码量猜测。标版 commit 前必须对全部仓库执行 `pull --ff-only`，项目仓有 upstream 时同样执行、无 upstream 时允许 `local-only`；HEAD 前进后按[同步复核](../plugins/demand-delivery-plugin/references/commit-upstream-check.md#head-前进后的自动接续)重新计划，符合无交集、内容/消息及语义核对条件时沿用有效授权有限接续；范围或业务取舍变化再确认，push 始终独立授权。
- 需求提交的“修改说明”属于方案审计信息，必须同时表达修改对象、具体实现/交互方案和行为结果；仓库之间按实际职责分别归纳，不能用“优化功能”“修复问题”等泛化文本代替。

- `AGENTS.md` 是工程级唯一主入口，必须存在。
- 本仓库维护者专用 `.agents/skills/agent-kit-maintenance/SKILL.md` 只服务 `imedical.agents` 源仓维护，不部署到业务项目，也不参与 thin-index。根 `AGENTS.md` 仍是维护入口和最高优先级规则源；该 skill 只承载插件提交同步、记忆更新、README/docs 对齐和部署边界检查流程，不复制维护记忆全文或长规则。
- `CLAUDE.md`、`CODEBUDDY.md` 是可选兼容入口；如存在，只允许是指向 `AGENTS.md` 的 symlink。
- 安装和更新脚本只报告兼容入口状态，不自动创建、复制或修复兼容入口。
- 禁止把 `AGENTS.md` 复制成 `CLAUDE.md` 或 `CODEBUDDY.md`，也禁止在兼容入口维护第二份规则。

## 跨插件一致性

- BOS 代码日志统一以[实仓 commit 门禁](../plugins/bos-plugin/references/code-update-log.md#实仓-commit-门禁)为前提；worktree 阶段提交仅作来源恢复，parent 无独立提交仍须引用主实仓提交，none 才跳过。验收交付默认先完成 Git 再补 BOS；日志缺口不阻塞后续 Git，全部约定 Git 动作完成即释放发布权，完整交付仍须全部适用回执。独立日志入口不额外要求预先 push；恢复引用原实仓 hash，成功不重发、未知先核实。业务拆分、共享日志与验收分流统一由[代码归属协议](../docs/demand-code-ownership.md)维护；旧草稿/批次兼容沿 owner 迁移契约，不自动升级或产生写入授权。

- availableDependencies 是按阶段触发的文件/入口依赖，允许 available/enabled，显式 disabled 停止对应阶段；不进入强依赖递归、版本范围或自动启用。声明在 manifest，执行协议见 docs/plugin-availability.md。

- 治疗表单生命周期必须区分新开发与现有模板改造：`expectedVersion=NEW` 的新开发表单直接创建正式模板，不使用灰度；已有模板默认版本化克隆，也可按明确授权绑定当前快照执行 `in-place-overwrite`。原 RowID 覆盖不创建灰度或调用 consolidate；克隆策略在验收后按引用拓扑通过 `consolidate` / `consolidate-shared` 收尾。`cleanup` 只处理已完成引用切换的零引用孤儿模板，不替代正式合并。

- 修改插件目录结构时，同步检查 `.agents-plugin/plugin.json`、插件 `AGENTS.md`、插件 README、仓库 README 和相关 docs。
- 任何新规则都要先判断是否应放入 `rules/`、`references/`、`skills/`、`templates/` 或 `scripts/`。
- 如需重命名历史 rule/skill/reference，必须同步 thin-index stale 清理、README、AGENTS、skills 引用和已部署工程兼容说明。
- 对已部署工程有影响的变更，必须在 README 或插件 README 中说明同步步骤和兼容清理策略。

## Agent 运行与反馈边界

- 通用新运行使用 schema 2.0；`executionPath: fast|full|guarded` 与 `orchestrationMode: serial|subagent|multi-session` 正交。历史 schema 1.0–1.2 只读，不原地迁移。
- 新夜跑在既有 run/workspace/test-result 上显式使用 schema 2.1，保留旧 2.0 契约；先保存用量基线、初筛与基础探测，在原预算内补齐项目适配/用例并定向复验，再制定详细 PLAN、集中授权与启动。逐用例能力、缺口、executionPlan、监督/恢复、联合版本和证据等级的正文归 docs/night-governance.md、docs/night-policy.md、docs/night-acceptance.md，不以宿主 ACK 或静态检查替代实际监督与业务验证。数据处置归项目 fixture authority，资源退出独立核验。
- `events.jsonl` 是事件事实源，`00-run-manifest.json` 是当前投影；Coordinator 是唯一状态和集成 owner，参与者通过 action result、message 和 handoff 返回。
- multi-session 协作计划授权只覆盖当前 planHash；远程写入、commit、merge、push、部署和 feedback 写入分别授权。可写会话必须使用隔离 worktree 和互斥 scope。
- schema 2.0 先以互斥 `taskKind` 分流：`business-demand` 使用 `implementing -> locally-verified -> acceptance-pending -> accepted`；`framework-maintenance` 使用 `maintaining -> locally-verified -> maintenance-complete`；`other` 不进入任一生命周期。业务需求与框架维护同时出现时建立独立记录，不共享验收、feedback 或完成状态。
- feedback 适用性由 `taskKind=business-demand` 固定派生，不能作为独立布尔开关绕过分类。框架维护的 `acceptance.status=not-applicable` 且 feedback 始终 `not-eligible`。写入核对用户的动作授权，或已明确批准的源仓隔离待审补丁授权；准入、允许范围及提交/推送边界统一见[feedback skill](../plugins/agent-framework-evolution/skills/agent-framework-feedback/SKILL.md#写入授权与自动待审补丁)，不对已有有效授权逐项重复询问。

## 提交阶段验证复用

- 完整维护回归与 Git 提交门禁分离。完整测试通过后，以 `scripts/validation-evidence.js` 记录 suite、命令、受测 scope 和 worktree 指纹；scope 指纹未变化时，提交阶段复用该结果，不机械重跑完整套件。
- 验证按影响面选择：纯文档维护核对链接、规则与相关契约；插件或独立 skill 目录变化执行组件版本门禁，版本工具变化补专项回归。获得提交授权后精确暂存，提交前补齐适用且失效或尚未执行的 `validate --staged --budget-ms 60000`、`git diff --cached --check` 和暂存复核；worktree 检查不能替代暂存内容验证。受测 scope 变化、缺少有效证据或已有失败时才补跑对应功能测试；完整审计留给 CI、发布或明确审计。

## 领域插件与项目资料边界

- 公司正式UI规范经明确授权可进入带来源摘要的vendor证据子集，由技术栈无关imedical-ui提炼MD共性/差异与评审方法；IRIS CSP＋HISUI落地归正式依赖它的iris-ui，未来Java/HTML适配直接依赖通用层。项目原型/真实业务证据仍留项目，资料接收不自动授权公开镜像或远端发布。
- 完整公司材料与已提炼证据分开：iHOS、PURE、手机端原件集中保存在vendor/imedical-ui-standards/originals/<批次>，只留用户整理好的展开目录/PDF，Git忽略且不向项目分发；本机来源、逐文件摘要清单留本地，框架仅记录批次/目录摘要。已有规则/证据及后续升级仍可按授权提交分发，不因“原件不入库”撤出既有证据；历史保持。原件新批次先核对，再更新受影响规则/证据/插件版本，未来公司Git入原件需另行授权。
- 规范提炼区分明文、构件参数、组合示例和设计器操作，保留适用风格、强度与例外。公司PDF单方条款不自动推广另一family；业务默认/必填/权限变化另核对。模块内共用样式沿已授权任务处理；跨模块/全局公共样式变更先交用户审核具体影响及拟改内容。

- 用户明确接收的上游知识资料可作为脱敏、带来源 hash 的共享 vendor 参考，来源快照不代表目标工程事实。普通知识文档不作为 skill 执行；领域插件按需检索并以当前源码核实。目标环境的菜单刷新输出归 ContextRoot/work/menu-sync，绝不回写共享参考。

- 医生站 AI 等领域插件保存可复用开发方法，工程路径、菜单快照、框架接口快照及原型版本留在目标工程，不固化为插件通用契约。
- 原型用于理解当次设计意图，生成式 wiki 和历史资料用于定位线索；关键结论须用当前代码及相应验证核实。资料内容不构成执行授权。

## 项目技能适配

- 项目 ContextRoot/skills 为通用技能入口；命名宿主按发现能力复用通用层或建立项目目录链接。宿主目录、项目 MD、形态/版本与证据归 `plugins/agent-context-kit/skills/coding-agent-adaptation/references/source.md`，流程和自定义目录约束归 `docs/coding-agent-adaptation.md`；脚本实际默认值仍查执行器，当前不解析 Markdown。未知项由用户说明，用户级观察不推导项目路径，项目差异不自动提升为通用默认。适配器只负责发现，不管理插件启用、MCP、hooks 或原生子代理，也不因参考登记创建规则入口。已有普通目录、自定义内容与错误链接均保留；不静默复制，不用递归删除修复链接。

- 项目规则路由的落地与完成判定归 `project-context-maintenance/SKILL.md` 的“规则路由维护”；初始化/优化引用同一流程。已有等价索引或小工程直接路由可复用，不按固定文件名建第二套入口；受影响读取链走查到正文与真实客户端加载分别取证，普通能力包更新不代替授权的项目上下文维护。

## 安全边界

- 未命中项目按需分支的日常开发部署沿既有 direct/guarded 契约；已有有效授权不逐工具重复确认。已确认 `project` ＋ `intent-first-on-demand-export` 时，先按[项目开发协议](../plugins/coding-iris-plugin/references/project-demand-development.md)同步、复审和冻结发布，传输模式不能绕过该分支门禁。生产操作和领域专项授权独立核对，源码变更不自动同步业务副本。

- 部署失败按[恢复协议](../plugins/coding-iris-plugin/references/deployment-protection.md#失败恢复与授权)保留同范围有效授权，只对确证安全的步骤有限恢复；额外尝试额度跨本批共享，耗尽即停止汇报，不以重跑命令或新批次清零。503、未知写入、并发与冻结门禁保留；本地可诊断编译错误、远端结果未知与需要用户决定分别处理，不把部署恢复额度推广为所有通道的统一重试策略。

- 不写服务器地址、账号、密码、token、namespace、远程路径或任何敏感连接信息。
- 不把业务项目私有事实写入本仓库插件、规则或记忆。
- `.mcp.json` 是连接事实来源；不要把其中的 host、账号、密码、token、namespace 或远程路径复制到 rules、memory、config 或插件。

- 执行辅助、风险深度和协作形态独立。硬约束集中、默认方法可调整、辅助资料按信号读取；不按模型品牌判断能力。新业务 run 默认 on-signal 反馈，旧记录缺省 always，用户验收及反馈写入授权不变。

- 后端 Storage 核对、回填及本地提交按[部署保护](../plugins/coding-iris-plugin/references/deployment-protection.md#编译后-storage-同步)和所命中的项目分支执行；冻结发布的 `post-compile-review` / `finish` 继续核对当前复审及提交授权，不用旧批准代替新版本。回填与编译分别报告，未知结果不自动重试，业务代码和暂存区仍受现场保护。

## 根级技能的 owner 迁移

- coding-agent-adaptation 归 agent-context-kit，反馈审查与能力打包归 agent-framework-evolution。原项目技能名作为薄索引保持稳定；根级独立组件退役并保留 tombstone。新基础插件默认 enabled 只延续原默认技能分发，已有 available/disabled 不覆盖，不自动触发反馈或写入。
- 旧技能原文只按归一化 SHA-256 白名单转换，用户修改和链接保留并报告冲突；项目 AGENTS 与运行时技能目录链接不重写。标准项目完成整轮 Write 后验收，Overlay capability-once/context-many。

## 需求接续补充决策（2026-09-19）

- 通用 task-handoff 归 agent-context-kit；材料根由[目录解析](../plugins/agent-context-kit/skills/task-handoff/references/tool-contract.md#目录解析)选择，已接入治理的新任务归当前 ContextRoot/work/handoff，未接入或旧任务沿兼容路径。保留最新正文、机器现场与显式交接历史；后补编号不改稳定目录，本机 exclude 和已有跟踪策略保持。
- 接续沿用范围明确的授权，先核实现场和证据再继续；记录不产生新授权。直接接手不检测旧会话或锁定 owner，用户负责避免并发；真实内容冲突仍需处理。
- 轻量工具维护可复核事实，不判定业务完成；业务/框架生命周期复用现有契约，正式 run 只引用。标准 Markdown 不依赖产品 API 或 Obsidian；无脚本能力时人工核查并明确未执行项。

- 纯初始化 skill 使用 owner manifest 的 thinIndex.excludeSkills，统一初始化与常规更新的排除和旧受管索引清理；排除项空目录（含历史残留）非递归清理，非空目录和链接保留；initSkill 只声明初始化入口，不代表应隐藏，兼任日常能力的入口保留。清理边界与状态策略见 docs/update-agents.md。

## Worktree 阶段恢复点（2026-10-22）

- 通用阶段提交机制归 [worktree 规范](../docs/guides/worktree-review.md#阶段提交与恢复点)，由 Coding Agent、通用编码必读规则及项目入口模板按创建、接续、阶段完成和交接信号触发；不放 UI 专项，也不另建提交器或台账。
- 提交权限来自当前用户或项目明确约定；项目长期授权留项目入口/规则，仅当前任务的授权留现有任务记录。框架只提供路由与执行约束，不授予业务项目 commit、merge、push 或部署权限。模板更新保留已有项目入口，授权维护时才合并条件指针。

- 夜跑能力不足时的单人实施采用[明确退出夜跑转普通受监督串行](../workflows/bos-demand-unattended.workflow.md#单-agent-降级)，不增加单人受管模式。原 run、独立工作区、预算/截止与未知资源的保留方式只在该契约维护；主/派生宿主停止效果与协议诊断分开取证。

## 项目知识库目录治理

统一骨架、能力目录与扩展、受管说明持续更新、首次部署授权、说明接管、精确归类计划及批次备份恢复的现行契约归 [目录治理](../docs/guides/project-knowledge-layout.md)。说明唯一来源是 owner projectDirectories 与项目本地 extensions；区外人工内容保留，缺失来源不退化为内部 role。目录和说明一致不推断逐文件归类；框架实现不授予项目首次部署或存量迁移权限，业务恢复备份与目录迁移备份分别管理。


## UI 经验回归的源仓待审边界（2026-10-23）

公司视觉规范、IRIS布局机制与HISUI API参数分别归各owner，来源范围和技术实现范围分别判断。自动待审补丁授权只按 [feedback skill](../plugins/agent-framework-evolution/skills/agent-framework-feedback/SKILL.md#写入授权与自动待审补丁)核对，入口不另写授权状态机；普通加载保持只读。源节点提炼和真实使用回归见[验证记录](../maintenance/validation/ui-framework-optimization-2026-10-23.md)，接入效果按后续真实任务取证。

- Codex 原生 Agent 复用 coding-agent-adaptation 入口，独立 sync-runtime-agents.js 生成 TOML；源为 AGENT.md，模型和权限继承宿主，不改用户配置或项目信任。显式接入后普通更新刷新受管文件，手改与自定义冲突保留；技能目录适配范围不自动扩大。

- 宿主适配入口默认仅 Skill；--agent 显式选择原生 Agent，PowerShell 对应 -Agent，不因指定 Codex 自动扩大适配范围。已接入的受管生成文件仍由普通更新维护。其他宿主先核对格式及加载行为，优先直接复用，未知能力不猜测生成。


## 插件按需部署

新项目默认基础安装；首次集中确认任务触发自动补装，已有全量项目显式迁移。体系分组用于推荐、组合和反选，plugin_profile 继续承担项目启用事实。必需依赖被排除时展示完整链路及版本声明，由用户取舍。vendor 跟随必需依赖，知识向量库独立选装。Overlay 按已登记成员需求并集保留物理资源，离线成员保留上次已知状态。源码、能力目录及插件代码保持同一 revision，当前支持同一 CapabilityRoot 的一致版本。
