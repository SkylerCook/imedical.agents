# imedical.agents

开发新增实现前自动查找并核对已有能力，最终 Review 复核重复实现与兼容风险。通用角色及 IRIS 三个编码入口共用[开发复用流程](agents/_shared/execution-guidance.md#开发复用)。

会话状态可直接查看当前阻断与下一步，恢复自动复用可靠本地退出回执，说明见[统一会话指南](docs/guides/iris-managed-sessions.md)。

配置更新保留人工内容，只补有实际值的缺项；已清理的空值和 TODO 模板行不会重建。编码确认支持混合换行，升级步骤见[更新说明](docs/update-agents.md)。

`imedical.agents` 为团队提供可复用的 Agent 角色、协作流程、插件、skills、模板和辅助脚本。项目差异与连接留在目标工程，能力包通过现有安装更新入口分发。

| 要完成的工作 | 入口 |
|---|---|
| 从工作台安装或更新 `.agents`、准备 Agent 接续请求 | [工程工作台](tools/agents-workbench/react/README.md) |
| 安装、更新、排查部署 | [更新 runbook](docs/update-agents.md) |
| 按业务任务选择能力 | [团队使用手册](docs/guides/usage-manual.md)、[能力目录](docs/guides/capability-catalog.md)、[使用指南](docs/guides/capability-guide.md) |
| 初始化 IRIS 项目 | [coding-iris-init](plugins/coding-iris-plugin/skills/coding-iris-init/SKILL.md)，复用已知配置，必要缺项集中确认，授权内生成索引 |
| IRIS 部署与故障恢复 | [部署入口](plugins/coding-iris-plugin/skills/iris-deploy/SKILL.md)、[统一会话](docs/guides/iris-managed-sessions.md) |
| 离线源码与 XML 交付 | [离线协议](plugins/coding-iris-plugin/references/iris-offline-development.md)、[人工工具](tools/README.md) |
| 连接与用法查询 | [连接配置](docs/guides/connection-configuration.md)、[插件工程参数](docs/guides/plugin-runtime-settings.md)、[统一帮助](docs/guides/capability-help.md) |
| 框架维护、变更历史与待办 | [维护入口](memory/agent-kit-maintenance-memory.md)、[维护资料](maintenance/README.md)；manifest 变更须完整重生成并校验 [plugin catalog](docs/guides/plugin-deployment.md#维护者校验) |

项目文档统一由 [docs](docs/README.md) 导航。版本更新细节和验收证据归维护日志与 owner 协议，当前版本查 manifest。xc 手册及待接入能力沿既有治理队列。

UI 标注落地按[对象与主题边界](plugins/imedical-ui/references/style-differences.md#按对象语义判断共性)拆分属性；IRIS 页面结合[实际布局与层叠](plugins/iris-ui/references/layout-lifecycle.md)核对可见结果。

## 快速理解

插件启用、禁用或恢复由 [plugin-management](plugins/agent-context-kit/skills/plugin-management/SKILL.md) 完成操作，再交给项目上下文维护核对当前工程路由；实际状态、项目入口与宿主加载分别确认。

治疗表单部署支持自动/手动方式，并显式提供完整事务包与 [轻量 SQL 覆盖通道](plugins/iris-cure-form-dev/references/cure-form-sql-cover.md)；后者仅覆盖已有单模板 content，保留备份、并发检查和回读门禁。

轻量 SQL 使用固定参数绑定兼容层，修复上游 write 参数遗漏；事务内预检与实际影响行数均须为 1，写入授权包含 MCP 临时执行载体。一个明确授权的清空/恢复样本已通过，不代表普通部署允许清空或所有实例已验收。

核心协作能力分三层：

```text
agents/      # 厂商无关的智能体 canonical 定义
workflows/   # 厂商无关的阶段化/多智能体协作流程
plugins/     # 可复用能力实现：rules、skills、templates、scripts、references
```

[tools/](tools/README.md) 是另行携带的人工工具源，独立于上述能力包分发；本机 ZIP 与已提交源文件分别管理，不把整个工具目录加入业务项目 `.agents`。[AI 开发基础离线物料](tools/ai-dev-offline/README.md)提供 Windows x64 固定原包、CodeBuddy VSIX、安全模板、PATH及VS Code用户默认PowerShell 7自动配置；另有 [GUI 安装与项目配置助手](tools/ai-dev-offline/GUI.md)，六项工具可选安装，支持程序路径自动定位、IRIS/Caché 项目连接、医院 HTTPS 证书的当前用户信任、VS Code 用户设置合并、日志导出和备份恢复。GUI 包去除 CodeBuddy，干净环境与远端验收边界见工具说明。

核心原则：

- 角色与 workflow 的 canonical 分别归 `agents/` 和 `workflows/`，可复用能力实现归 `plugins/`；工具 adapter 从事实源生成。
- Codex、Claude Code、OpenCode、CodeBuddy 等工具专属入口只是 adapter，可删除重建。
- 业务项目差异写入业务项目自己的 `AGENTS.md`、`.agents/config/`、`.agents/rules/`、`.agents/memory/`。
- IRIS 使用目标工程被忽略的 `.mcp.json`。BOS 使用 `BOS_MCP_CONFIG` 指向的分段仓外个人配置，0.19.0 起兼容 JSONC。真实连接信息与凭据只放在各 owner 支持的私有来源。 [BOS 配置与兼容](plugins/bos-plugin/references/usage.md#共享私有配置)

## 给 Agent 的落地入口

如果你是正在业务项目中执行安装或更新的 Agent，先判断 `.agents/` 状态，不要假设本地 runbook 已经存在：

能力包工具链需要 Node.js `>=22.5.0` 和 Git `>=2.25.0`；新离线部署默认使用 Node.js `24.22.3`（由 `tools/ai-dev-offline` 提供），最低兼容要求保持不变；Node.js 不属于 HIS 等业务系统的生产运行依赖。Git 基线来自 `sparse-checkout`，受支持的 Node 版本范围与平台验证按项目 runbook 和维护队列核实。

| 状态 | 下一步 |
|---|---|
| `.agents/docs/update-agents.md` 存在 | 读取它并执行安装或更新 runbook。 |
| `.agents/` 不存在 | 确认 Git `2.25.0+` 后，在业务项目根目录执行网络安装命令：`iwr -UseBasicParsing https://gitee.com/skyler-cook/imedical.agents/raw/master/scripts/install-agents.ps1 \| iex`。安装成功后再读取 `.agents/docs/update-agents.md`。 |
| `.agents/` 存在但 `.agents/.git` 不存在 | 停止并报告“非标准 .agents 目录”，请用户确认是否备份或删除后重新安装。 |
| `.agents/.git` 存在但缺少 `.agents/docs/update-agents.md` | 先执行 `.agents/scripts/update-agents.ps1 -ProjectRoot . -Mode DryRun`；若脚本也缺失，报告 `.agents` 部署不完整。 |

安装或更新完成后，再按这个顺序继续：

1. 读取业务项目根 `AGENTS.md`；若缺失，记录为项目上下文待补项，不要把本仓库根 `AGENTS.md` 复制过去。
2. 读取 `.agents/plugins/agent-context-kit/skills/project-context-maintenance/SKILL.md`，初始化或维护项目上下文。
3. 读取 `.agents/config/project.jsonc` 的 `plugins` 节，确认插件是 `available`、`enabled` 还是 `disabled`。
4. 读取 `.agents/agents/agent-registry.md` 和 `.agents/workflows/workflow-registry.md`，确认可用智能体和 workflow。
5. 按项目需要读取插件初始化 skill：
   - `.agents/plugins/bos-plugin/skills/bos-init/SKILL.md`
   - `.agents/plugins/coding-iris-plugin/skills/coding-iris-init/SKILL.md`
   - `.agents/plugins/i18n-iris-plugin/skills/i18n-project-init/SKILL.md`
   - `.agents/plugins/iris-interface-dev/skills/iris-interface-init/SKILL.md`
   - `.agents/plugins/iris-imedical-doctor-ai/skills/iris-imedical-doctor-ai-init/SKILL.md`
   - `.agents/plugins/iris-ui/skills/iris-ui-init/SKILL.md`
   - `.agents/plugins/imedical-ui/skills/imedical-ui-init/SKILL.md`
   - `.agents/plugins/imedicalxc-doctor-extend-engineer/skills/imedicalxc-doctor-extend-engineer/SKILL.md`

不要把本仓库根 `AGENTS.md`、根 `memory/` 或展示页文件复制到业务项目。可选的 `CLAUDE.md`、`CODEBUDDY.md` 兼容入口只需链接到项目自己的 `AGENTS.md`；检查器按解析后的目标判断，现有等价链接不应被重建，操作边界见[更新说明](docs/update-agents.md#windows-可选兼容入口)。

## 给人的手工操作

Windows x64 标准工程可用工作台首装。已有工程可在首页[复制更新提示词](docs/update-agents.md#使用工作台安装与更新)，交由当前工程的 Agent 执行。下面是直接使用 PowerShell 的操作。

工程级设置通过当前 ContextRoot 的 `project.jsonc` 维护。已有项目按[原更新流程迁移配置](docs/update-agents.md#工程配置迁移)；工作台表单和框架共用验证入口。

### 首次安装到业务项目

要求本机 Git `2.25.0` 或更新版本；安装脚本会使用 `git sparse-checkout`。如果版本过低，先升级 Git for Windows。

在业务项目根目录执行：

```powershell
iwr -UseBasicParsing https://gitee.com/skyler-cook/imedical.agents/raw/master/scripts/install-agents.ps1 | iex
```

这是首次安装时给 Agent 使用的明确入口。此时 `.agents/docs/update-agents.md` 还不存在，不能要求 Agent 先读本地 runbook。

如需先审阅脚本：

```powershell
iwr -UseBasicParsing https://gitee.com/skyler-cook/imedical.agents/raw/master/scripts/install-agents.ps1 -OutFile install-agents.ps1
notepad .\install-agents.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File .\install-agents.ps1
```

脚本会把本仓库作为独立 Git 仓库克隆到业务项目 `.agents/`，并拉取 `plugins/`、`agents/`、`workflows/` 等能力包内容，让用户和 Agent 能看到可用能力。

插件目录存在只表示能力 `available`，不表示当前业务项目已启用该插件。默认把 `agent-context-kit` 和承接原根级技能的 `agent-framework-evolution` 作为基础能力处理（显式 available/disabled 保留）；`bos-plugin`、`coding-iris-plugin`、`codegraph-query`、`iris-codegraph`、`extract-doc`、`i18n-iris-plugin`、`iris-interface-dev`、`iris-cure-form-dev`、`iris-external-reg`、`iris-imedical-doctor-ai`、`imedicalxc-doctor-extend-engineer`、`imedicalxc-doctor-perf-analysis-engineer`、`imedicalxc-doctor-data-extraction`、`imedicalxc-doctor-print-template-design`、`imedicalxc-doctor-card-reader` 等领域插件必须按 `project.jsonc` 的 `plugins` 节 状态和真实 init skill 显式接入。

### 更新已部署 `.agents`

先 dry-run：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .agents/scripts/update-agents.ps1 `
  -ProjectRoot . `
  -Mode DryRun
```

确认无阻塞后写入：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .agents/scripts/update-agents.ps1 `
  -ProjectRoot . `
  -Mode Write
```

安装与更新的 sparse 刷新共用 `scripts/refresh-agents-sparse.js`，通过参数传递规则，避免 Windows PowerShell 5.1 管道 UTF-8 BOM 导致首项未落盘；刷新后核验规则覆盖的已跟踪文件及 skip-worktree 状态，失败即停止。Node.js >=22.5.0 是能力包工具链前置依赖，不是业务系统生产依赖。

HISUI 等 `-text` 资产同时校验实际字节与 HEAD blob；历史 Windows CRLF checkout 在正常升级或 standard `Write -NoPull` 中安全收敛。自定义内容、二进制差异及链接停止并保留；`Check`、`DryRun -NoPull` 和 Overlay 只读检查，异常时阻断生成层。共享 capability 先在所属项目修复，再刷新模块；见 [更新说明](docs/update-agents.md#sparse-刷新与落盘验证)。

旧版部署若只检出了 `/scripts/*.ps1`，新版更新器会在可执行更新的 `DryRun`/`Write` 或自更新恢复阶段先补齐当前 sparse checkout 清单中的 `scripts/lib/**`，再加载 `WorkspaceContext.psm1`；`Check` 保持只读，只报告缺失而不修复。

standard 模式的更新器在 fetch 后比较本地 `HEAD` 与 upstream：一致时报告 `agents-up-to-date` 并跳过 pull，仅落后时才 fast-forward 并报告带旧/新 hash 的 `agents-updated`；本地领先或分叉会明确停止。普通 `DryRun` 仍会更新 capability Git 后预演项目生成层，若需保持 capability checkout 不变请使用 `Check` 或 `DryRun -NoPull`。

常用参数：

- `-Mode Check`：只检查，不拉取、不写入。
- `-NoPull`：基于本地 `.agents` 内容检查或重建。
- `-Plugin <name[]>`：只处理指定插件。
- `-ExcludePlugin <name[]>`：跳过指定插件。
- `-RuntimeAdapter <宿主>`：显式接入项目技能发现层，默认仅维护 `.agents/skills` 通用层，已有目录冲突保留。接入 skill 为 `coding-agent-adaptation`；先沿用用户明确的项目目录与项目已确认配置，未知机制再查 [source.md](plugins/agent-context-kit/skills/coding-agent-adaptation/references/source.md)。`WorkBuddy` 与 `WorkBuddyDonghua` 的项目 skills 共用 `.workbuddy/skills`，规则、记忆及用户级目录另行核对；命令与旧入口处理见 [技能适配](docs/coding-agent-adaptation.md)。
- 已启用插件的受管 skill/rule thin-index 在普通 `Write` 自动刷新描述等生成字段；一致时不重写，`Check` 对过期索引失败。自定义正文、来源冲突及链接保留并阻断，升级无需删除旧索引，详见 [更新机制](docs/update-agents.md#skill-thin-index-description)。
- 受管 Agent thin-index 在普通 `Write` 自动刷新，旧版生成入口直接迁移。`Check` 对过期索引失败，无法确认归属的入口保留并提示冲突。见 [Agent thin-index 更新机制](docs/update-agents.md#agent-thin-index)。
- `-ForceThinIndex`：兼容转发至生成器。Agent 在 `Write` 时可显式重写已确认归属的入口，插件继续按受管字段刷新。
- `-CleanupLegacyVendorSkills`：显式清理不再属于 enabled 插件 required 集合的受管 vendor thin-index；普通更新不清理。
- `-Detailed`：输出明细；日常不加，只看摘要。

如果由 Agent 托管更新，让它先读取 `.agents/docs/update-agents.md`，由 runbook 判断是否可从 `DryRun` 进入 `Write`。

### 多模块 Workspace Overlay

Overlay 同时支持引用已有源码的 Junction 和工作区自有的实体源码 Git。实体目录用 `path == target` 声明，例如 `{"path":"code","target":"code","gitRoot":"code"}`；实际只有一个 `code/` 目录。先完整更新共享 capability，再按授权接入实体入口；已有模块 Junction 无需迁移，更新不移动源码或自动初始化 Git。详见 [SourceRoot 契约](docs/workspace-overlay.md#sourceroot引用已有源码或持有本地源码)。

多个模块可以共享一个 canonical `CapabilityRoot`，同时把各自 `config`、`rules`、`memory` 和 `work` 保留在独立 `ContextRoot`。流程固定为 capability-once/context-many：先在标版根更新一次 capability，再对每个模块执行 `-NoPull` 的 DryRun/Write。模块 `.agents` 无须是 Git 仓库；其 `capability.json`、Junction 与 SourceRoot/GitRoot 必须通过解析和验证。刷新会在模块 `ContextRoot/scripts/` 生成 manifest-aware runtime adapter，包括将 `.agents/scripts/iris-mcp.js` 转发到共享 canonical helper；adapter 不写死 `CapabilityRoot` 绝对路径。

模块默认修改范围为 SourceRoot；理解依赖和调用链时可按需只读查看已声明 GitRoot 或项目注册表映射的相关仓库，读取不扩大写入授权。完整命令、读写边界、旧入口迁移和安全恢复策略见 [docs/workspace-overlay.md](docs/workspace-overlay.md)。 需求迁移保留工作区外的独立自定义技能目录链接，识别与保护边界见[需求入口迁移](docs/demand-delivery-migration.md#已部署项目更新)。

安装和更新先根据 enabled 插件 manifest 解析 `skillDependencies`，只为 required vendor skill 生成 `.agents/skills/<name>/SKILL.md` 项目通用入口；optional skill 由任务场景触发。常规流程不再写用户级 skill 目录；用户级 Claude Code/Codex vendor 同步必须显式指定 runtime 和 skill。项目技能适配支持命名宿主与显式自定义项目目录，见 [技能适配](docs/coding-agent-adaptation.md)；尚未核实发现机制的宿主直接读取技能源降级。

## 仓库结构

```text
imedical.agents/
|-- agents/      # 顶层智能体 canonical 定义
|-- workflows/   # 顶层协作流程 canonical 定义
|-- .agents/     # 本仓库维护所需的本地 Agent 上下文，不部署业务项目
|-- plugins/     # 可复用能力包
|-- vendor/      # 第三方源码资产、共享运行时资产和可同步运行时 skill（如 HISUI、iris-agentic-dev、iris-agentic-dev-skills、superpowers、word-reader）
|-- skills/      # 根级独立 skill 预留位置，目前为 0；项目入口由更新器生成
|-- rules/       # 仓库级通用规则预留入口
|-- docs/        # 随包部署的项目使用文档、稳定 runbook 与参考
|-- maintenance/ # 源仓治理、设计历史与验证证据，不部署
|-- scripts/     # 通用部署、更新和维护脚本
|-- releases/    # 插件与根级独立 skill 的源仓发布记录，不部署业务项目
|-- memory/      # 维护者记忆，不部署到业务项目
|-- AGENTS.md    # 本仓库维护入口，不部署到业务项目
`-- index.html   # GitHub Pages 展示页，不部署到业务项目
```

主要文档：

- `maintenance/design/ai-coding-workspace-kit-v0.2.0.md`：早期工作区设计，留在源仓供维护回看。
- `docs/update-agents.md`：给 Agent 执行的 `.agents` 安装与更新 runbook。
- `maintenance/governance/component-version-management.md`：插件与根级独立 skill 的源仓版本、发布记录和兼容审计规范。
- `memory/plan/multi-agent-architecture.md`：多智能体架构设计稿。
- `docs/agent-orchestration.md`：schema 2.0 调度 CLI、adapter、授权、验收和 beta 验证运行手册。

`docs/` 随能力包部署，`maintenance/` 与 `memory/` 仅留源仓；目录整理与旧工程更新行为见[文档迁移](maintenance/governance/documentation-layout.md)。已有工程通过正常安全快进删除旧受管文档并取得新路径，保留自定义内容；无需手工递归清理。

## 源仓组件版本管理

19 个插件以 `.agents-plugin/plugin.json` 为版本事实来源，目前没有根级独立 skill；以后新增的独立 skill 在 `SKILL.md` 声明自身版本，插件内部内容统一继承 owner 插件版本。发布记录位于 `releases/plugin|skill/<name>/<version>.md`，依赖版本范围通过 manifest 的 `dependencyVersions` 审计，同时保留原 `dependencies` 名称数组供现有更新器使用。

维护者精确暂存插件或独立 skill 的本次文件后运行：

```powershell
node .agents/skills/agent-kit-maintenance/scripts/validate-component-versions.js validate `
  --repo-root . `
  --staged --budget-ms 60000
```

这套能力只服务源仓维护，不接入业务项目安装、更新、thin-index 或 hook；现有部署与更新流程继续以 `docs/update-agents.md` 为准。

## 智能体、workflow 与调度

当前已落地首个领域样板：

- `agents/coordinator-agent/`、`explorer-agent/`、`planner-agent/`、`coding-agent/`、`review-agent/`、`testing-agent/`：通用角色定义。
- `agents/iris-change-agent/AGENT.md`：IRIS 复杂变更的正式协作入口。
- `agents/i18n-agent/AGENT.md`：IRIS 国际化需求处理智能体，复用通用调度内核和角色，保留领域阶段。
- `agents/i18n-agent/AGENT.md`：i18n-agent 的插件、规则、skill 和阶段绑定。
- `workflows/standard-change.workflow.md`：通用任务图、通信、恢复、验证和验收流程。
- `workflows/iris-change.workflow.md`：IRIS 领域协作流程。
- `workflows/i18n-change.workflow.md`：IRIS i18n 领域流程。
- `scripts/agent-orchestrator.js`：schema 2.0 事件驱动调度 CLI，生成统一 adapter action，不直接调用产品 API。
- 异步启动与完成分别通过 ACK/result 消费；可重复验收、按项目配置的空闲心跳与收尾见 [测试运行时](docs/testing-runtime.md)。默认串行可用，真实会话与业务验证独立取证。

BOS 普通与夜跑按需求复用项目已启用的领域插件，支持不同及混合技术栈，入口见 [BOS workflow](workflows/bos-demand.workflow.md#编码体系选择)。通过 `$bos-demand-handle --night` 发起夜跑，在原调度器上显式使用 schema 2.1：按[治理顺序](docs/night-governance.md)先基础探测、原预算内补齐项目适配与用例、定向复验，再详细 PLAN、授权、实体规则与监督 worker；联合源码、返修上限、预算/容量/截止、恢复及旧 run 兼容见[夜跑策略](docs/night-policy.md)。[分层验收](docs/night-acceptance.md)区分后端与 UI，最低自检、可交接状态和实际证据等级分别报告；真实项目与宿主试点仍由维护队列取证。

能力不足时按[退出夜跑转受监督串行](workflows/bos-demand-unattended.workflow.md#单-agent-降级)明确转换，保留隔离与原约束；客户端 RPC 诊断沿既有回执记录方法、错误类别和错误码，接口成功、停止确认与资源退出仍分别取证。[通用生命周期预检](docs/night-governance.md#客户端生命周期预检)已进入能力预检入口，启动事件、历史回读、ACK、终态与温和进程退出沿同一回执记录。

创建或接续 worktree 按[审阅交付](docs/guides/worktree-review.md)核对查看入口和固定基点；阶段完成及交接时按其中[恢复点规则](docs/guides/worktree-review.md#阶段提交与恢复点)执行已授权本地提交并交付剩余差异。入口由 Coding Agent、通用编码规则与项目模板触发，已有项目入口仅在授权维护时定点合并。开发测试库中本批获准创建的验收样本可按[测试协议](agents/_shared/testing-protocol.md#人工复验数据与收尾)保留供人工复验；样本定位、数据处置与临时资源退出分别核验。

i18n 流程：

```text
Explorer -> Classifier -> Coder -> Template/Seed -> Verifier
```

新运行使用 schema 2.0：`taskKind` 先将 `business-demand`、`framework-maintenance` 和 `other` 分流；业务需求走用户验收与 feedback，框架维护走独立 `maintenance-complete` 状态，运行时拒绝交叉调用。`executionPath: fast|full|guarded` 与 `orchestrationMode: serial|subagent|multi-session` 相互独立，状态通过 `events.jsonl` 投影到 `00-run-manifest.json`。协作计划、远程写入、commit、merge、push、部署和 feedback 写入分别授权。旧 schema 1.0–1.2 保持只读兼容。skill 内部短时只读子 Agent 提效不创建正式 run。

业务需求改变可执行行为时，开发者在最终 diff 自查后用合成数据实跑用例，通过后才标记本地验证完成。普通 BOS、夜跑和直接编码共用[需求代码自测](agents/_shared/testing-protocol.md#需求代码自测)。其它检查按[风险与停止条件](agents/_shared/testing-protocol.md#验证范围与停止条件)选取，未测效果保持待验。功能验证通过 `scripts/validation-evidence.js` 记录 suite、命令与受测内容指纹，无关 HEAD 变化仍可复用。版本门禁独立缓存，只检查暂存组件及直接依赖，Git 历史对象批量读取。默认 60 秒预算并输出阶段与耗时，未变化的历史发布问题单列，全仓检查保留给 CI、发布与明确审计。详见[组件版本规范](maintenance/governance/component-version-management.md)。

对应能力：

- 链路定位：`plugins/i18n-iris-plugin/rules/i18n_link_tracing.md`
- 数据分类：`plugins/i18n-iris-plugin/rules/i18n_field_classification.md`
- 编码改造：`plugins/i18n-iris-plugin/skills/i18n-coding/SKILL.md`
- 模板/种子：i18n 相关 seed、template、sync skills
- 验证：`plugins/i18n-iris-plugin/rules/i18n_verify.md`

业务项目更新后会生成通用 agent skill thin-index：

```text
.agents/skills/<agent-name>/SKILL.md
```

该入口只负责把只发现浅层 skill 的 Agent 路由到 `.agents/agents/<agent-name>/AGENT.md`、`AGENT.md` 的 YAML frontmatter 和默认 workflow；它不是工具专属 adapter。

后续如需工具原生入口，再从 canonical 生成：

```text
.codex/agents/<agent-name>.toml
.claude/agents/<agent-name>.md
.opencode/agents/<agent-name>.md
.codebuddy/agents/<agent-name>.md
```

这些 adapter 暂不实现；后续生成物也不是长期规则源。

## 新增 xc 源目录接入状态

新增 [业务理解](plugins/imedicalxc-doctor-business-understanding/AGENTS.md)与[提交周报](plugins/imedicalxc-doctor-commit-report/AGENTS.md)源目录尚缺插件 manifest、README 和发布记录，暂不作为已完成启用/依赖治理的能力。周报含文档登记、群消息及邮件发送，执行时须核对具体目标和有效授权；运行期配置外置不能证明 Git 历史已清理。接入与历史检查沿维护 backlog 推进。

## 插件概览

### bos-plugin

交付链路同步子进程关闭未使用的 stdin；正常更新完整能力包取得修复，宿主验证与临时 shim 退役边界见 [BOS 说明](plugins/bos-plugin/README.md)。

工作量测试阶段分类及页面数量差异按[个人查询与复核契约](plugins/bos-plugin/references/usage.md#工作量差异复核)处理；刷新原范围快照、比较编号集合，区分候选、计入及待核对。

提供跨技术栈的 BOS 只读查询与已有需求处理，无 IRIS 插件强依赖：

- [bos-init](plugins/bos-plugin/skills/bos-init/SKILL.md)：个人配置初始化与项目接入分别执行；Windows 可生成仓外私有配置并绑定用户环境变量，按待填字段展示[凭证来源](plugins/bos-plugin/references/usage.md#凭证来源与填写)，区分统一 access_key、个人查询凭证与日志 Key；只用一项可暂不填写另一段。项目接入才启用插件并生成四个日常入口。
- [bos-demand-query](plugins/bos-plugin/skills/bos-demand-query/SKILL.md)：默认个人待办，`--proj` 项目 / `--dev` 产品（非项目）可组合；`--todo [日期或范围]` 查个人开发待办（可不带日期，带日期按预计完成时间），`--workload 日期或范围` 查工作量（执行日期必填）；人员流转及状态组合见[个人查询口径](plugins/bos-plugin/references/usage.md#个人待办与工作量口径)。原人员/组、历史与编号详情查询继续可用；默认列表含创建时间，待办默认创建日期升序，可用 `--sort` / `--order` 指定其它日期及方向；必含需求号/标题，末尾默认追加发起人/发起组，可指定其它列或“只要需求串”，见[输出格式](plugins/bos-plugin/skills/bos-demand-query/SKILL.md#输出格式)。区分正文、图片和附件，不写回 BOS。
- [bos-demand-entry](plugins/bos-plugin/skills/bos-demand-entry/SKILL.md)：从 Git、主题及资料或工作记录生成需求文本/Excel；名称按[标版标签规则](plugins/bos-plugin/skills/bos-demand-entry/SKILL.md#需求名称与标版标签各类来源共用)逐条判断；支持给其他组提需，回填编号后仅代码按需衔接提交；结合上下文判断完成状态，已完成条目追加备注；无需查询凭据。
- [主子需求与代码归属](docs/demand-code-ownership.md)：业务按验收拆分，共享代码唯一归主需求，主子日志复用真实提交；明确无代码可跳过对应阶段。
- [bos-code-update-log](plugins/bos-plugin/skills/bos-code-update-log/SKILL.md)：为标版需求从已核验实仓 commit 生成预览并按授权补录。历史提交的消息格式有误时可按原 SHA 补录，预览阶段会指出无可登记文件的提交。worktree 先合入实仓，日志与需求查询共用私有配置文件。
- [bos-demand-handle](plugins/bos-plugin/skills/bos-demand-handle/SKILL.md)：按编号读取正文和相关媒体，已有充分原文时直接复用。提取验收条件后按技术栈实施、自查和验证。标版全部实仓提交校验成功后复用本次 repo/ref/hash 准备日志计划，再按明确 BOS 授权补录。IRIS 专项直达，正式协作按条件加载。

0.4.0 统一按 skill 分段的私有配置，旧平铺文件须明确迁移，运行时不回退旧连接来源；见插件配置说明。插件默认 available。个人查询可使用用户级入口，不要求启用业务项目；项目使用按 profile 接入。普通更新不修改私有配置、用户级入口或客户端设置。首次使用与已有用户迁移见 [配置说明](plugins/bos-plugin/references/usage.md)和[接入说明](plugins/bos-plugin/references/adoption.md)，流程见 [bos-demand workflow](workflows/bos-demand.workflow.md)。

### agent-framework-evolution

承接原根级 `agent-framework-feedback` 与 `reusable-content-packaging`，负责验收后的反馈审查及可复用能力打包；共享经验须通过新增价值、复用依据、验证边界和收益准入，无合格项正常结束；保持原技能名项目入口，默认只读；明确授权的源仓隔离待审补丁模式按统一契约执行，不从自动加载推导写入权限。插件说明见 [README](plugins/agent-framework-evolution/README.md)，新旧项目更新步骤见 [技能归属迁移](docs/skill-plugin-migration.md)。

### agent-context-kit

负责初始化、维护及日常优化业务项目上下文；围绕工程实际的定位、修改和验证路径改善编程体验，按目标读取流程，去重时保留约束和已有配置。规则入口断链或读取路径变化时，按[规则路由维护](plugins/agent-context-kit/skills/project-context-maintenance/SKILL.md#规则路由维护)补齐并走查，保留等价入口；普通维护不自动启动插件接入：

- `AGENTS.md` 主入口。
- `.agents/config/project_context_profile.md`。
- `.agents/rules/` 项目规则与按需路由。
- `.agents/memory/project-memory.md`。
- 插件 thin-index 入口。

常用入口：

- `plugins/agent-context-kit/skills/project-context-maintenance/SKILL.md`
- `plugins/agent-context-kit/skills/coding-agent-adaptation/SKILL.md`（原根级技能迁入，项目入口不变）
- `plugins/agent-context-kit/skills/task-handoff/SKILL.md`：通用需求交接与同机跨会话接续，按需启用、关键节点维护；材料由当前工作区的目录解析器定位，已接入治理的新任务用 ContextRoot/work，未接入和旧任务保留兼容路径。轻量脚本检查工作现场，不强制正式 run；见[交接运行说明](docs/task-handoff.md)。

### demand-delivery-plugin

插件的阶段可用性依赖由 manifest 声明，更新时提示、调用前检查；与要求 enabled 的强依赖分开，见[依赖协议](docs/plugin-availability.md)。

跨技术栈的需求提交与连续人工验收。demand-commit 支持 standard/project、精确文件计划、防漂移和本地提交校验；--plan 不提交，--commit 仅授权本地提交，project 暂无需求号可显式加 --no-id。[demand-acceptance](plugins/demand-delivery-plugin/skills/demand-acceptance/SKILL.md) 接收连续验收与断点恢复。`demand-acceptance --pass` 支持编号列表及多行“编号＋标题”，范围确定后登记通过并直接逐号交付。独立需求逐号交付，主子共享提交及明确无代码项先按[代码归属协议](docs/demand-code-ownership.md)分流，不将单个子项通过视为整组可提交。默认定位当前工作区来源，`--worktree [路径]` 显式指定来源；最终目标单独确认，BOS 前须取得实仓 commit，own/parent/none 混合组逐项及整组分别核验完成。默认先提交推送再补 BOS，日志缺口只暂停日志，Git 完成即释放发布权；代码已推送但 BOS 待补时单列状态，完整交付仍须全部适用回执。选用 BOS 写入时条件使用 bos-plugin。按项目 profile 接入并刷新 thin-index，已部署旧入口由更新器迁移。报告按[共享测试协议](agents/_shared/testing-protocol.md#结果与交接)分别统计人工补验与待用户验收结论，保留实际功能验证范围。处理报告固定包含本批全部需求号汇总（含基线已满足、无需新增代码项），状态分组另列；格式与完整性核对见 [编号汇总契约](plugins/demand-delivery-plugin/skills/demand-acceptance/SKILL.md#编号汇总契约)。

新通过项先准备隔离候选，再一次送审并执行推送与远端回查。远端确认后登记正式回执，旧批次从已有提交恢复。 [隔离候选发布](plugins/demand-delivery-plugin/references/acceptance-session.md#隔离候选发布)

日常交付回执把当前结论和待处理事项放在前面，按目标仓库列出提交和推送核验结果。 [交付回执示例](plugins/demand-delivery-plugin/skills/demand-acceptance/SKILL.md#交付回执)

框架推送新标版提交前检查实际提交对象的完整消息。Git 2.54+ 可对选定的标版业务仓另行启用本地格式钩子，已有钩子继续运行。 [标版提交格式](plugins/demand-delivery-plugin/skills/demand-commit/SKILL.md#提交格式)

交付快进后的[只读复核](plugins/demand-delivery-plugin/references/commit-upstream-check.md)列出上游提交和本地文件交集。批次可关联验收时的源码快照，交付时按差异标注复验范围。BOS 交付工具可读取[结构化补录结果](plugins/bos-plugin/references/code-update-log.md#请求与结果)。

### coding-iris-plugin

负责 IRIS/ObjectScript/CSP/JavaScript/HISUI 编码能力：

- ObjectScript 后端编码规则。
- 本地 [XML 转源码](plugins/coding-iris-plugin/references/iris-offline-development.md#xml-转独立源码目录)：用 `iris-code-baseline --xtoc` 将带回的 IRIS / Caché XML 整批转换为独立源码和可追溯清单。
- 受管 [按范围采集源码](plugins/coding-iris-plugin/references/iris-code-baseline.md#按路径通配符和类包)支持 Web 目录、通配规则和 IRIS 类包，并固定匹配结果供采集和续采。
- [模块离线部署包](plugins/coding-iris-plugin/skills/iris-deploy-package/SKILL.md)覆盖现场首装、跨版本交付与后续增量。
- 准确对象范围的 [XML 双通道导出](plugins/coding-iris-plugin/references/iris-xml-export.md)与[代码基线采集](plugins/coding-iris-plugin/references/iris-code-baseline.md)：版本清单限定对象集合，内容取确认实例当前状态；XML 包可含图片，代码基线在请求前排除图片并统计，初始缺失明确 partial。纯采集不强制 project 或初始化 Git，项目开发仍按条件进入源同步与冻结发布；跨进程操作排他与单批内部已获资格的只读会话池分别管理，不能把 worker 数视为实际 License 用量。类源、安装 XML、服务器能力和资源资格分别验收，见[本地与真实验收步骤](docs/guides/iris-xml-baseline-acceptance.md)。
- CSP、JavaScript、CSS、HISUI 前端统一使用 canonical `utf8`：标版、医院项目的源码、上传内容和服务器运行编码均为 UTF-8，实际文件字节检测是最终门禁；旧 GB2312 仅保留显式历史工程兼容，明确的 backend-only Overlay 则记录 `N/A (backend-only)`。
- 前端任务按目标工程 `project.jsonc` 的 `plugins` 节 执行条件 i18n 门禁：只有 i18n 已启用且任务或 diff 命中翻译 helper、翻译 key 或用户可见文案时，才追加 i18n 规则与稳定 key 检查；普通前端需求不进入完整 i18n workflow。
- 本地优先、按需上传/编译的工作流约束。后端编译后回读并仅回填 Storage，覆盖新增表和字段演进；失败区分远端已编译与本地未同步，受管夜跑保留源码冻结版本复审门禁，见 [部署契约](plugins/coding-iris-plugin/references/deployment-protection.md#编译后-storage-同步)。
- 已有显式 SQL Storage 类使用 `^` 分段时，新增持久化字段须同步填写 `SQLMap` 的新段位，编译后回读核对字段落位。部署拦截会提示先核对远端基线或如何修正上传候选。 [显式 SQL Storage 新增字段](plugins/coding-iris-plugin/references/deployment-protection.md#显式-sql-storage-新增字段)
- 前端编辑核对写入前后的换行、BOM 和文件尾，导出与上传沿既有编码约定。legacy GB2312 promote 仅用于明确指定的历史工程。 [前端编码契约](plugins/coding-iris-plugin/references/frontend-encoding.md)
- HISUI 控件/API 按需读取 `references/hisui-widget-index.md`，主题 CSS、locale CSS、语义 class、图标和插图按需读取 `references/hisui-style-index.md`；弹窗内面板留白、裁切与滚动异常见[宽度排查指导](plugins/coding-iris-plugin/references/hisui-style-index.md#弹窗内面板的宽度留白与滚动)。
- HISUI 资产固定到上游 `8fe1070`（2026-12-01），从 Gitee 的 `wanghc123/hisui` 检查更新。来源、构建与文件 SHA-256 见 [vendor 说明](vendor/hisui/README.md)；源仓具备只读检查、固定提交重建、校验与失败回滚入口，coding-iris-plugin 0.35.3 同步源码索引与新增 API/主题兼容说明。沿正常能力包更新分发，不改已有项目预览路径；上游已知资源缺项与实际 HIS 应用 helper 分开核对。
- iris-agentic-dev MCP server Windows x64 可执行文件（当前 **v1.7.1**）内置在 `.agents/vendor/iris-agentic-dev/`；Windows 安装/更新先识别适用的 IRIS MCP 配置，再检查 vendor exe；仅有通用工程配置时跳过。有可用 vendor 时只把既有 IRIS MCP `command` / `mcp.serverPath` 收敛到该项目相对路径，目标工程 `.mcp.json` 仍保存实际连接事实，其它连接字段和 MCP server 不变。Write 只有在重新读取并确认 `.mcp.json` 与既有 `project-env.json` 均已落盘后才报告成功；历史更新器的确定性两阶段兼容命令见更新 runbook。
- `iris-mcp-lookup` 统一查询当前实例类/方法签名、本地源码和 InterSystems 官方文档，并支持已知官方 URL 的 Fetch/WebFetch/Open 等价能力。
- 无原生 MCP 入口时，现有 `iris-mcp.js` 支持 `tools --names <工具名列表> --schema --json` 按需返回参数；`tools` / `call` 内置配置检查，使用方式见 [MCP 诊断规则](plugins/coding-iris-plugin/rules/iris_agentic_dev.md#诊断)。已部署项目正常更新，无配置迁移或兼容清理。
- `iris-demand-promote` 将已提交的 DEV 需求补丁移植到独立 PRD 按需导出仓库：PRD 服务器导出是目标基线，计划、确认、本地提交和验证分阶段执行，不授权上传、编译或生产部署。
- `demand-commit` 通用提交实现由 [demand-delivery-plugin](plugins/demand-delivery-plugin/README.md)维护。
- 官方 `iris-agentic-dev` v1.7.1 中 8 个通用 ObjectScript skill 以固定 commit 快照进入 `.agents/vendor/iris-agentic-dev-skills/`，由 coding 插件声明为 optional capability，避免全局加载；v1.7.1 配置/编译兼容与副本更新边界见插件规则和更新 runbook；新生成的 MCP 配置默认 `--no-skills`，由本仓库统一治理 skill 发现层。

常用 skill：

- `coding-iris-init`
- `iris-coding`
- `iris-backend-coding`
- `iris-mcp-lookup`
- `iris-demand-promote`
- `iris-frontend-coding`
- `iris-frontend-gb2312-promote`

### i18n-iris-plugin

负责 IRIS/ObjectScript/CSP/HISUI 国际化能力：

- 前后端 i18n 编码改造。
- JS/CSP 翻译 helper 稳定 key 静态检查；动态值必须通过占位符参数传入，检查器只读且按任务触发。
- 链路定位、字段分类和验证规则。
- 用户可见文本提取。
- 页面级翻译种子；默认 canonical 类为 `DHCDoc.I18n.PageTranslationSeed`，现有兼容项目可通过 profile 覆盖。
- 字典/表字段展示值翻译 SQL。
- XML 打印模板翻译。
- CSP 页面翻译导出、校验和同步。

常用 skill：

- `i18n-project-init`
- `i18n-coding`
- `i18n-text-extract`
- `i18n-page-trans-seed`
- `i18n-bdp-trans-seed`
- `i18n-csp-trans-sync`
- `i18n-xml-template`
- `i18n-xml-print-template-sync`

### extract-doc

负责本地文档读取与结构化落盘：

- 将 PDF、DOC、DOCX、XLS、XLSX 转换为 Markdown、结构化 JSON、字段摘要和诊断文件。
- 默认只在目标项目落盘产物，不把完整文档塞入会话上下文。
- 作为 `iris-interface-dev`、`iris-external-reg` 等业务插件的通用文档解析依赖；可选解析器不 vendor、不自动安装。

常用 skill：

- `extract-doc-ingest`

### codegraph-query

负责查询本地 CodeGraph SQLite 索引：

- 读取 `.codegraph/codegraph.db`，用于 indexed 前端/脚本侧符号定位、调用方/被调用方、route 和 1-hop impact 查询。
- 不构建或修改 `.codegraph` 索引；索引健康与同步仍使用 CodeGraph CLI。
- 查询结果只作为候选证据，最终结论必须回到源码、配置和测试核实。

常用 skill：

- `codegraph-query`

### iris-codegraph

负责 IRIS/ObjectScript 后端代码图谱构建与查询：

- 依赖 `coding-iris-plugin` 的批量导出能力和目标工程 `.mcp.json` 连接事实。
- 从 `.iris-codegraph-cache/` 与 `%Dictionary.*Definition` 构建 `.iris-codegraph/iris-codegraph.db`。
- 查询 class、method、callers、callees 和 impact；当前仅覆盖类/方法/属性/参数、继承和静态 `##class()` 调用。
- 图谱结果不替代 IRIS 源码核实、MCP 事实、编译或运行时验证。

常用 skill：

- `iris-codegraph`

### iris-interface-dev

负责 IRIS 接口开发的解析审计优先能力：

- 接口 DOCX、PDF、XLSX、XLS、DOC 文档转换委托 `extract-doc`，本插件负责接口 schema、字段诊断和开发语义。
- 字段表头映射、字段抽取、字段诊断和开发计划。
- 解析产物固定落盘到目标项目 `docs/interface/<doc-name>/`，不默认注入会话上下文。
- MarkItDown、python-docx、pdfplumber、openpyxl 均为可选依赖，不 vendor、不自动安装。
- `iris-interface-build` 负责本地 ObjectScript、JavaScript/CSP 与接口配置实现；编码规范、上传、编译、部署和远端验证复用 `coding-iris-plugin`。

常用 skill：

- `iris-interface-init`
- `iris-interface-doc-ingest`
- `iris-interface-field-match`
- `iris-interface-dev-plan`
- `iris-interface-build`

### iris-cure-form-dev

负责 IRIS/HISUI 的 CA 治疗评估与 CR 治疗记录表单自动化：

- 医院 DOCX、PDF、XLS/XLSX 解析委托 `extract-doc/structure-v1`，本插件负责治疗语义规格和人工确认门禁。
- 文档驱动的新表单默认从业务项目 `docs/` 读取需求；任务产物和运行态由 owner 目录契约解析，已接入治理的新任务归当前 ContextRoot/work，未接入或旧任务兼容 `docs/work/cure-form/`，显式路径与业务恢复快照保持。仅选定正式交付进入知识库，项目配置和规则保持原归属；多候选文件显式选择，见[目录治理](docs/guides/project-knowledge-layout.md#能力接入与兼容)。
- Excel 多模板通过显式 A1 边界生成只读摄取报告，并在审批后生成有序 fragment、JavaScript 和 Map composition changes；范围重叠和合并单元格边界截断保持为审批门禁。
- 获批规格可携带复杂模板 `fragmentHtml`/`javascript`，生成器验证根容器、响应式 class、字段 ID/缓存标签与模块接口；模板逻辑和表单入口分别以外部运行时路径写入模板/Map“引用JS”，独立预览只初始化实际存在的子模板脚本。
- 新建 CA/CR 表单直接创建正式模板；现有模板改造默认 versioned-clone，也支持明确授权的 in-place-overwrite，后者只覆盖原 content/Map showJS，保留组成和其它配置。共享模板默认版本化克隆，按引用拓扑验收合并。
- 响应式改造保留 HISUI `label.radio` 与 `i-label-box` / `m-label-box` 配对，并验证普通布局、表格布局和旧 WebView fallback；业务公共 CSS 不复制进插件。
- [cure-form-review](plugins/iris-cure-form-dev/skills/cure-form-review/SKILL.md) 接入 CA/CR 新建与界面改造，检查视觉层级、填写动线及回显。也可从单张治疗表单截图独立评审。
- canonical `preview` 从目标 profile 或现有页面解析六类 HISUI/公共资源并生成带 CSS 依赖哈希的完整页面；`preview-run` 通过本地 Chromium CDP 自动采集九档 Network、Console 与 HISUI 初始化结果，`preview-check` 只接受当前 gate/runner 并固化与 snapshot、changes、资源及依赖哈希绑定的部署前置凭证。
- 新建表单以 `expectedVersion=NEW` 判定，使用 `interaction-prepare`/`interaction-check` 生成部署前、部署后人工交互清单与哈希凭证；用户明确反馈整体通过即可确认，Agent 自测必须逐项记录，批量自动交互执行前必须另行获得用户明确确认。
- `common-migrate` 的优先 MapCode 与公共模板 RowID 由目标工程 `cure-form-common-migration-config/v1` 提供，插件 canonical 不保存业务种子。
- 生成普通部署、单 Map 合并、共享模板合并和零引用清理包，通过固定服务端事务类 `DHCDoc.Cure.AI.CureFormDeploy` 执行 dry-run、受控写入、回读和回滚；`cleanup` 仅处理孤儿模板，不替代正式 RowID 合并。
- 只允许 CA/CR；`MapType` 为空的病理模板始终排除。
- v0.7.0 明确自动/手动部署、5 分钟无进展/15 分钟总预算、未知写入禁止重试及纯 content + 配置 README 人工交付；预览自动列出文件链接，HISUI 使用只读 vendor 挂载，九档基线补充问题宽度/断点和切换/对齐断言，集成检查独占路径及冻结哈希。见[交付工作流](plugins/iris-cure-form-dev/references/cure-form-delivery-workflow.md)。
- ObjectScript/HISUI 编码、MCP 和静态资源上传编译复用 `coding-iris-plugin`。

常用 skill：

- `cure-form-init`
- `cure-form-requirement-adapter`
- `cure-assess-form-dev`
- `cure-record-form-dev`
- `cure-form-responsive`
- `cure-form-deploy`
- `cure-form-lookup`
- `cure-form-fragment`

### iris-external-reg

负责 IRIS 第三方预约挂号接口开发编排：

- 通过 `extract-doc` 解析接口规范并生成本地结构化产物。
- 生成并确认执行计划后，再进入 `DHCExternalService.RegInterface` 对接和 ObjectScript 实现。
- 编码、审查、上传、编译、部署与远端验证复用 `coding-iris-plugin`；未确认的数据源、状态码和院区映射不得猜测。

常用 skill：

- `iris-external-reg`

### imedical-ui

公司 UI 规范与评审，覆盖 BS 端 IHOS 海蓝、PURE 天蓝，以及项目明确采用的手机端活力蓝。BS 业务共性和风格差异按适用范围及有效图层取证。活力蓝按手机端原型核对构件状态、查询布局和宿主模板。[活力蓝手机端参考](plugins/imedical-ui/references/vital-blue-mobile.md)

- 规范与开发核对：[imedical-ui](plugins/imedical-ui/skills/imedical-ui/SKILL.md)；截图或浏览器评审：[imedical-ui-review](plugins/imedical-ui/skills/imedical-ui-review/SKILL.md)；接入直接读 [imedical-ui-init](plugins/imedical-ui/skills/imedical-ui-init/SKILL.md)。
- 插件说明提供按需读取路径。BS 沿 30 画板及 PDF 底稿追溯，活力蓝沿本地原型及 PDF 定位。完整公司原件保留于源仓本地批次，已提炼参考随常规更新分发。[插件说明](plugins/imedical-ui/README.md) · [vendor 说明](vendor/imedical-ui-standards/README.md)
- `iris-ui` 正式依赖本插件；未来 Java/HTML 适配直接依赖通用层，各自处理其框架接入。本期不创建未来适配插件，不修改业务或公共 CSS。

### iris-ui

将 imedical-ui 公司规范落实到 IRIS CSP＋HISUI，处理公共接入、控件API、布局与初始化生命周期，复用 coding-iris-plugin 的编码规则、HISUI 参考和部署入口。

- 初始化：直接读取 [iris-ui-init](plugins/iris-ui/skills/iris-ui-init/SKILL.md)；日常入口：[iris-ui](plugins/iris-ui/skills/iris-ui/SKILL.md)。
- 标注映射、实施自检、验收后的可选经验回归及匿名布局验证见 [插件说明](plugins/iris-ui/README.md)。相关 UI 修改在最终 diff 后使用 [主题条件扫描器](plugins/iris-ui/scripts/check-theme-scope.js)核对显式文件的候选，结合调用者与兼容基准判断；扫描不判定视觉通过。技术验证按风险选范围并及时停止，用户验收单独记录，项目原图和私有事实保留在目标工程。
- 0.2.0 起强依赖 `imedical-ui` 和 `coding-iris-plugin` 已启用且兼容；已有工程按[升级说明](docs/update-agents.md#公司-ui-规范与-iris-适配层)同步核对注册/profile，再按原完整流程更新并检查状态。现有前端入口仍按 UI 信号加载，不改普通前端任务；没有旧文件清理。

### iris-imedical-doctor-ai

传统页面迁移提供行为对照模板和可控异步测试辅助，覆盖完成信号、资源释放与混合任务；见插件验证参考。

面向 IRIS imedical 医生站的 AI 集成开发，支持嵌入、外挂及旁路接入，覆盖诊断服务复用、交互卡片、流式对话和病历联动。

- 复用 `coding-iris-plugin`；工程、原型和框架接口以当次任务核实结果为准。
- 初始化：`iris-imedical-doctor-ai-init`；开发：`iris-imedical-doctor-ai`。
- 快捷入口与业务校验分层、共享页面等价性、运行时接入、摘要语义及卡片 UI/状态交互按现有参考核对，提供脱敏回归场景。
- [插件说明](plugins/iris-imedical-doctor-ai/README.md) 与 [接入及验证](docs/guides/iris-imedical-doctor-ai.md)。

### imedicalxc-doctor-extend-engineer

负责 HIS 医生站第三方系统集成的全流程编排能力：

- 需求头脑风暴、设计、实施、测试、HIS 域验证和 CI/CD 交付的 10 步工作流。
- 医生站组与医院信息平台组的范围拆分。
- 中间件入口识别、前端契约提取和后端数据装配。
- BLH / DriverCom 分层开发、调用规范、医保/字典数据复用和 WebSysAddins 中间件开发。
- `imedicalxc-doctor-dbdata` 已精简为数据库查询核心规范，重点覆盖医保对照、基础数据统一对照和合并查询。
- 电子健康卡新厂家接入由主编排器按需加载，参照、映射方向和范围在目标工程核实，不批量回补既有厂家。
- thin-index wrapper 默认只暴露 `imedicalxc-doctor-extend-engineer` 主编排器入口，9 个子 skill 由主编排器按需读取；v1.0.1 精准清理旧受管电子健康卡入口，兼容步骤见[插件 README](plugins/imedicalxc-doctor-extend-engineer/README.md)。
- 四个 superpowers 流程 skill 是 required capability；`word-reader` 是 DOC/DOCX 输入触发的 optional fallback。它们通过 `.agents/vendor/` 分发，但只按 enabled 插件依赖进入项目发现层。

常用 skill：

- `imedicalxc-doctor-extend-engineer`

### imedicalxc-doctor-perf-analysis-engineer

负责 HIS 医生站接口性能分析与优化：

- Controller、BLH、Service、Mapper 全链路追踪。
- N+1 查询、重复调用、批量调用和前端加载性能分析。
- Graylog 日志分析和标准化性能分析报告输出。
- thin-index wrapper 默认只暴露 `imedicalxc-doctor-perf-analysis-engineer` 主编排器入口；init skill 和 reference 由主编排器按需读取。

常用 skill：

- `imedicalxc-doctor-perf-analysis-engineer-init`
- `imedicalxc-doctor-perf-analysis-engineer`

### imedicalxc-doctor-data-extraction

负责 HIS 数据抽取与第三方接口对照文档生成：

- 扫描和分析 `@OpenApi` Controller。
- 生成第三方接口对照文档、字段映射和差异说明。
- Feign 接口代码生成和 API 文档生成作为辅助能力。
- 核对并修正已有 API 文档的服务地址、入参/出参类型与字段（`feign-doc-audit.js` 支持 `paths`/`fields`/`io`/`lint`）。
- thin-index wrapper 暴露 `imedicalxc-doctor-data-extraction` 与 `feign-api-doc-audit` 两个入口；后者审计已有 Feign API 文档。

常用 skill：

- `imedicalxc-doctor-data-extraction`
- `feign-api-doc-audit`

### imedicalxc-doctor-print-template-design

负责 HIS 打印模板设计和改造：

- 路径 A：从 Word/docx 或图片生成可导入 `.xlsx` 模板，覆盖主模板、扩展模板、UUID 重生成和 Sheet4 返回参数字段修正。
- 路径 B：在既有模板上补齐字段、按接口返回值重构返回参数、把编码与主键回退到目标模板以覆盖更新，并支持布局微调。
- 参考 `plugins/imedicalxc-doctor-print-template-design/skills/imedicalxc-doctor-print-template-design/references/xlsx-template-anatomy.md` 获取包结构、Sheet 列语义、元素 JSON 与校验清单。
- thin-index wrapper 暴露 `imedicalxc-doctor-print-template-design` 入口。

常用 skill：

- `imedicalxc-doctor-print-template-design`

### imedicalxc-doctor-card-reader

负责 HIS 医生站读卡设备接入配置：

- 根据设备厂商、型号生成厂商/型号通用字典数据（`ct_dic_commondict`）。
- 生成设备接口参数配置（`ct_pa_card_hard_manager`），关联厂商、型号和版本字典。
- 字典目录、操作人、厂商/型号/版本关联均按 code 动态解析，不写死 id。
- `run_prefix` 默认 `C:/Program Files (x86)/Java/jdk-1.8/bin/java.exe`，目标库现状明确不同时先确认。
- 默认只生成 SQL；写库需明确授权，连接信息不进入插件。
- 当前仅支持 SQL 操作，后续读卡操作按新 skill 扩展。
- thin-index wrapper 暴露 `imedicalxc-doctor-card-reader` 入口。

常用 skill：

- `imedicalxc-doctor-card-reader`

## 推荐接入流程

完成 `.agents/` clone 只代表能力包已进入业务项目，不代表项目上下文已完成。

推荐顺序：

1. 安装或更新 `.agents/`；首次安装时使用上文网络安装命令，已部署项目按 `.agents/docs/update-agents.md` 执行 runbook。
2. 读取 `project-context-maintenance`，初始化或维护项目上下文。
3. 检查业务项目根目录 `AGENTS.md`；若缺失或过期，由项目上下文维护流程补齐或更新，不作为安装 `.agents/` 的前置阻塞。
4. 根据项目成熟度设置 `contextMode`：
   - `codebase-complete`：本地代码基本完整。
   - `intent-first-on-demand-export`：代码零散、刚新建，或后续按需导出文件。
5. 生成或维护：
   - `.agents/config/project_context_profile.md`
   - `.agents/rules/project.md`
   - `.agents/memory/project-memory.md`
6. 先 dry-run，再 write 生成 `agent-context-kit` thin-index。
7. 查看 `.agents/config/project.jsonc` 的 `plugins` 节；未启用插件保持 `available`，不要自动生成它们的 thin-index。
8. 按依赖顺序初始化需要的领域插件，例如先启用 `coding-iris-plugin`、`extract-doc`，再接入相应领域插件；`iris-ui` 还需先接入 `imedical-ui`。依赖以各 manifest 为准，未启用插件不自动启用，显式禁用冲突保留。其它可选插件包括 `codegraph-query`、`imedicalxc-doctor-extend-engineer`、`imedicalxc-doctor-perf-analysis-engineer`、`imedicalxc-doctor-data-extraction`、`imedicalxc-doctor-print-template-design`、`imedicalxc-doctor-card-reader`。
9. 如需启用提交前差异降噪 hook，由用户在业务项目根目录显式运行 `.agents/scripts/install-git-hooks.ps1 -ProjectRoot .`；安装/更新 `.agents` 只分发 hook 模板和脚本，不自动修改 `core.hooksPath`。
10. 按需要读取 `agents/agent-registry.md` 和 `workflows/workflow-registry.md` 使用顶层智能体。

业务项目事实写入业务项目自己的上下文层，不写入本仓库插件或维护记忆。

## 生成层与 Git 边界

`.agents/` 是独立 Git 仓库时，目标工程本地生成层应写入 `.agents/.git/info/exclude`：

```gitignore
/config/
/memory/
/rules/
/skills/
/scripts/
```

不要把 `/agents/` 或 `/workflows/` 加入 `.agents/.git/info/exclude`。它们是能力包正式内容，应随 `.agents` 更新。

如果业务项目需要私有 Agent 或 workflow 差异：

- 项目事实和选择写入 `.agents/config/agent_*_profile.md`。
- 项目长期规则写入业务项目 `AGENTS.md` 或 `.agents/rules/project.md`。
- 临时交接报告写入业务项目 `docs/agent-reports/`，是否入库由业务项目决定。
- 通用修正先去工程化，再提交回 `imedical.agents`。

## Thin-Index

已启用插件默认采用 `plugin-reference-thin-index`：

1. 插件保留在 `.agents/plugins/<plugin-name>/`。
2. 在 `.agents/rules/` 和 `.agents/skills/` 生成浅层入口。
3. Agent 读到 thin-index 后必须继续读取插件真实文件。

未启用插件即使目录存在，也只作为 `available` 能力展示，不生成浅层入口。

插件 thin-index 生成逻辑只维护根：

```text
scripts/generate-plugin-thin-index.ps1
```

插件内同名脚本只能作为 wrapper 转发参数。Agent thin-index 使用独立 `scripts/generate-agent-thin-index.ps1`，不复用 plugin thin-index 逻辑。

## 安全边界

- 不写服务器地址、账号、密码、token、namespace、远程路径或任何敏感连接信息。
- IRIS 连接事实保存在目标工程被忽略的 `.mcp.json`；BOS 个人身份与连接配置按[配置说明](plugins/bos-plugin/references/usage.md)使用仓外私有文件或环境变量，普通框架更新不写入这些配置。
- 非敏感项目差异写目标工程 `.agents/config/`。
- 插件、agents、workflows 只保存通用规则、流程、模板和脚本。
- 不把业务项目私有事实写入本仓库维护记忆。

## 维护约定

- 维护本仓库自身时，优先读取根 `AGENTS.md` 和 `.agents/skills/agent-kit-maintenance/SKILL.md`；源仓根 `.agents/` 是受版本控制的仓库本地上下文，不在业务项目 sparse checkout 部署清单内。业务项目如果历史遗留 `.agents/skills/agent-kit-maintenance/`，运行 `.agents/scripts/update-agents.ps1 -ProjectRoot . -Mode Write` 仍会兼容清理该目录。
- 新增长期通用能力时，先判断应放入 `agents/`、`workflows/`、`plugins/`、`rules/`、`references/`、`skills/`、`templates/` 还是 `scripts/`。
- 更新共享知识、UI/HISUI 参考或恢复向量构建时，使用源仓 [knowledge-maintenance](.agents/skills/knowledge-maintenance/SKILL.md)，复用现有导入和检索脚本完成资料与索引一致性维护。

- 修改插件目录结构时，同步检查 `.agents-plugin/plugin.json`、插件 `AGENTS.md`、插件 README、仓库 README 和相关 docs。
- 提交插件能力变更时，同步检查并按需更新插件 `AGENTS.md`、插件 README、manifest、相关 skill/rule/reference/template、仓库 README、维护记忆、相关 docs 和测试；不要只提交插件实现而遗漏说明、记忆或验证入口。
- 如果插件变更影响业务项目安装、更新、thin-index、vendor 同步、启用状态或兼容清理，必须同步更新 runbook 或测试，并说明已部署项目的处理方式。
- 对已部署业务工程有影响的变更，必须说明同步步骤和兼容清理策略。
- 历史文件不为风格统一单独重命名；只有在明确迁移窗口中才同步 stale 清理、README、AGENTS 和引用。

## 展示页与双远端同步

当前仓库同时维护两个远端：

- `origin`：Gitee 主仓库，日常维护、业务项目 `.agents` 部署和安装脚本以此为准。
- `github`：GitHub 镜像仓库，主要用于 GitHub Pages 发布展示页。

展示页：[https://skylercook.github.io/imedical.agents/](https://skylercook.github.io/imedical.agents/)

组内体系与部署分享文稿位于 `demo/presentation/imedical-agents-team-sharing/index.html`。该 HTML 演示仅作为源仓展示与培训资产，不属于业务项目 `.agents` sparse checkout 或运行入口。

提交后分别推送：

```powershell
git push origin master
git push github master
```

如果其中一个远端失败，先处理失败原因，不要在另一个平台手工补提交，避免历史分叉。

`coding-iris-plugin` 的 `deploy-frontend.js` 为 direct/guarded 复用所选通道的传输、逐文件最终目标校验和 CSP 编译；通道与检查边界、阶段观测及配置见[工具说明](plugins/coding-iris-plugin/scripts/iris-tools/README.md)，当前版本以 manifest 为准。默认本地计划、显式执行；源仓变化不代表业务项目副本已更新。

未命中项目按需分支的开发部署默认 direct；显式 guarded 和旧 `--demand` 命令保留原基线行为，见[部署契约](plugins/coding-iris-plugin/references/deployment-protection.md)。已确认 `project` ＋ `intent-first-on-demand-export` 时，[项目开发协议](plugins/coding-iris-plugin/references/project-demand-development.md)的同步、复审及冻结发布优先；传输模式和既有部署授权不能代替当前发布版本的批准。

部署保护的 Question 使用固定决定代码和工具无关结果；不同交互能力按选项/文本降级，无回复保持停止。

## 按需辅助与自主执行

guidanceMode（auto/concise/assisted）、executionPath 和 orchestrationMode 相互独立。硬约束保留，方法可调整，辅助按信号读取；普通编码不例行加载维护或反馈。通用 session adapter 与 codex-session 兼容，正式 run 完成要求新鲜指纹证据。项目入口需按 docs/update-agents.md 定点迁移。

实现与验证边界见 maintenance/validation/agent-evolution.md；真实跨模型/跨宿主提效及非本机平台仍待取证，不能用静态规则检查替代。

纯初始化 skill 由插件 manifest 的 `thinIndex.excludeSkills` 排除；已启用项目更新会精准清理旧受管 init 薄索引及历史遗留空目录，日常入口继续保留。详见 [迁移说明](docs/update-agents.md#纯初始化-skill-薄索引迁移)。

提交同步与接续：demand-delivery-plugin 独立完成同步，复用 upstream 钩子去重；上游无交集且需求内容和消息未变时由 Agent 复核、重新 plan 并沿用已有授权，见 [接入协议](plugins/demand-delivery-plugin/references/commit-upstream-check.md)。

项目技能目录也可在 `ContextRoot/config/project_context_profile.md` 的“技能适配目录”章节逐行填写，再执行 `coding-agent-adaptation` 补齐缺失链接；普通更新不自动执行此清单。示例见 [技能适配](docs/coding-agent-adaptation.md)。

## 项目知识库目录治理

框架通过 agent-context-kit 的[目录治理](docs/guides/project-knowledge-layout.md)统一项目 docs 骨架、能力目录声明、当前工作区运行资料及授权归类。目录说明由 owner 和本地扩展驱动，覆盖用途、典型产物、边界与保留周期；普通更新检查并刷新 README 受管区，保留人工正文。首次部署显式批准；无标记旧 README 用 `navigation-plan` 精确评审后追加受管区，存量迁移另按具体计划备份/回退。能力默认值与显式项目配置分别保留；standard/Overlay 均不跨工作区整理。目录与说明检查不等于逐文件已归类，实现和本机回归不等于业务项目已部署或跨平台矩阵通过。


### mobile-dev

[移动端开发](plugins/mobile-dev/README.md)：Android Java/Kotlin 开发与日志优先排障，运行故障先主动读取设备日志。通过 mobile-dev-init 显式接入；不自动升级项目工具链或部署应用。

配套 PC 源码用 [`$mobile-dev --pcp`](plugins/mobile-dev/skills/mobile-dev/SKILL.md#pc-源码出包) 出更新包。

mobile-dev 提供 mobile-project-repo 建仓入口：复用项目既有约定创建空私有仓，建完交付现场 AI 提交提示词，支持现场旧源码历史未知的纳管分支。

IRIS 远端连接统一入口：[会话管理、既有项目更新与回退](docs/guides/iris-managed-sessions.md)。普通查询正常连接，由管理进程复用和回收；真实宿主回执与服务端资源证据分别验收。

Atelier Web 文档路径编码修复及已部署工程更新方式见[统一会话说明](docs/guides/iris-managed-sessions.md#web-文档路径编码修复)。

发布适配器配置指纹一致性修复见 [coding 插件说明](plugins/coding-iris-plugin/README.md#发布配置指纹一致性0275)。

Codex 原生 Agent：显式 `-RuntimeAdapter Codex -Agent` 首次生成项目 TOML，普通更新刷新已有受管文件；自定义内容保留。技能操作入口复用 coding-agent-adaptation，说明见 [宿主适配](docs/coding-agent-adaptation.md#codex-原生-agent)。

WorkBuddy / CodeBuddy 原生适配已加入既有 --agent 入口，共用 .codebuddy/agents 薄入口；PowerShell 显式 -RuntimeAdapter WorkBuddy（或 CodeBuddy）-Agent，默认仍为 Skill。源定义只维护 AGENT.md，客户端实际调用待验。

前端按需项目首次确认服务端编码后复用配置，修改前和部署入口执行检查，UTF-8 本地源码按服务器目标无损上传。见[编码契约](plugins/coding-iris-plugin/references/frontend-encoding.md)。

## 会话故障恢复更新（0.28.1）

发送阶段诊断、框架会话预算与更新步骤见 [统一会话指南](docs/guides/iris-managed-sessions.md)。

需求经验审计已回归 XML 同步长流、空响应兼容处理和 SQL 列序说明，详见各 owner README 及维护日志。

业务知识、UI 规范与 HISUI 参考支持[轻量混合检索](docs/guides/knowledge-retrieval.md)，默认提供无需 API 或数据库的 BM25 与来源引用；公司向量库按需选装，连接通过 KNOWLEDGE_RAG_CONFIG 私有 JSON 管理，OpenAI 保留按需接入。

新项目默认基础安装，插件与必需 vendor 资源按需落盘。支持通用／IRIS／XC／UI 组合和“全选排除 XC”，依赖冲突展示完整链路。已有项目通过显式迁移接入，见[插件按需部署](docs/guides/plugin-deployment.md)。

项目插件管理入口：[plugin-management](plugins/agent-context-kit/skills/plugin-management/SKILL.md)，支持体系选择、补装、启用、禁用和恢复；按需启用自动生成并验证发现入口，入口更新保护其它插件与自定义内容，停用前展示受影响依赖。

### 工程工作台

Windows x64 工作台 ZIP 随带便携 Node 24、界面字体和离线手册，解压后可双击启动并选择工程。标准工程可直接首装并检查落盘结果。已有工程在首页复制固定更新提示词，交给当前工程的 Agent 沿原流程处理，完成后回工作台重新读取。工作台还提供工程连接、个人连接、插件和知识索引的管理入口。项目规则、业务插件初始化以及宿主实际加载可按需接续到 Agent。各发行版本的离线能力、Overlay 范围和工作台版本恢复方式见[工作台说明](tools/agents-workbench/react/README.md)，日常操作见[团队使用手册](docs/guides/usage-manual.md)。
