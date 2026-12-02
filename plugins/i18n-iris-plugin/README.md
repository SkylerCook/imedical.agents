# i18n-iris-plugin

0.3.2 补齐 manifest projectDirectories 的用途、典型产物、边界和生命周期，供项目受管目录说明复用。已接入工程通过普通更新刷新受管区；无标记 README 按[目录说明升级](../../docs/guides/project-knowledge-layout.md#持续目录说明)评审接管。目录默认值、显式配置和旧任务恢复位置沿原契约，不迁移或清理业务资料。

本插件所有自有 skill 的帮助请求（`--help`、查看用法）先按[统一帮助协议](../../docs/guides/capability-help.md)展示帮助并结束，优先于插件启用、连接检查和业务前置。源定义随正常能力包更新分发，已有 thin-index 继续读取 source；帮助不自动启用插件。

0.2.6：修正四个种子/同步技能的 frontmatter 首行，正常更新并刷新 thin-index 后恢复真实 description，无配置迁移或清理。helper 检查对 `.js` 扫描 JavaScript；对 `.csp`/`.html`/`.htm` 仅扫描客户端 script 和 on* 事件属性，排除服务端 script、`<% %>`、`#(...)#`/`##(...)##`、普通 HTML 文本及属性。模板 `${...}` 内调用同样检查；诊断行列对应原文件。它是静态检查，不替代 CSP 编译或浏览器运行验证。

`i18n-iris-plugin` 是面向 IRIS/ObjectScript/CSP/HISUI 工程的通用 i18n Agent 能力包，覆盖：

- 前后端 i18n 编码改造。
- 前端复用 coding owner 的[编码契约](../coding-iris-plugin/references/frontend-encoding.md)，按需项目首次确认后持续按源码与服务器目标配置检查、转换及部署。
- 前端翻译 helper 稳定 key 门禁：静态 helper 只接收字面量，运行时值通过占位符 helper 参数传入，并由只读 Node.js 检查器阻断动态 key。
- [HISUI 动态消息展示](rules/i18n_coding_frontend.md#已处理动态消息的展示)涵盖已处理正文、静态标题和翻译条目提取。
- 用户可见文本提取和翻译表生成。
- 页面级非字典翻译种子生成。
- 页面翻译种子默认收敛到 canonical `DHCDoc.I18n.PageTranslationSeed`，并保留目标工程 profile 覆盖。
- 字典/表字段展示值翻译 SQL 生成。
- XML 打印模板翻译。
- 已确认 XML 模板链路的打印模板导出、校验和同步。
- XML 打印模板远端保存遇到临时类 `Execute+...<SYNTAX>` 时，复用既有本地产物并自动切换 Base64 分块 fallback，避免重复导出和翻译。
- CSP 页面翻译导出、校验和同步。
- 新工程 i18n 初始化。
- i18n 任务 Step 0 启动契约：开工即确定运行模式、创建 manifest、声明文件所有权，并分别确认翻译数据写入与业务代码部署授权。
- 需求交付遵循共享生命周期：i18n 业务需求设置 `taskKind=business-demand`，本地验证后停在 `acceptance-pending`；只有用户明确验收后才做 feedback 只读审查，经验新增、命中更新和框架反馈仍需逐项授权。纯框架维护使用独立 `framework-maintenance` 生命周期，不进入需求验收或 feedback。

## 项目目录治理（0.3.0）

本插件通过 manifest 的 projectDirectories 声明 XML 打印模板、原文、术语表和 CSP 同步恢复目录。目标项目明确启用目录治理后，默认归入 docs/delivery；未接入项目保留旧路径，显式参数及有效 i18n profile 优先。首次接入、预建与存量迁移需分别授权，普通更新不移动文件。解析命令、目录优先级与旧任务恢复见 [项目 i18n 产物目录](references/project-directories.md)。

## 设计原则

- 插件包只提供通用能力，不绑定具体工程。
- 目标工程差异写入 `.agents/config/i18n_project_profile.md`。
- MCP 连接信息以目标工程 `.mcp.json` 为唯一事实来源。
- 页面级翻译默认沿用 `^websys.TranslationD("PAGE",...)`。
- 页面翻译种子默认类为 `DHCDoc.I18n.PageTranslationSeed`，默认相对源码路径为 `DHCDoc/I18n/PageTranslationSeed.cls`；本地完整路径从项目 backend SourceRoot 解析。稳定公共方法为 `SetPageTrans` / `KillPageTrans`，语言聚合方法为 `Load{LANG}Translation` / `Kill{LANG}Translation`。
- 插件携带 `templates/DHCDoc/I18n/PageTranslationSeed.cls` canonical 源模板；页面翻译种子任务可在目标类缺失时据此创建，但初始化和能力包更新不得覆盖业务源码。
- 字典翻译默认沿用 `BDP_Translation`。
- 固定默认类不合并字典翻译 SQL 或 XML 模板同步；目标工程已有不同页面翻译机制时，通过 `.agents/config/i18n_project_profile.md` 覆盖，不修改通用 skill/rule。

## 已部署项目兼容

- 更新能力包只更新插件 canonical 内容，不覆盖目标项目已有 `.agents/config/i18n_project_profile.md`。
- 旧 profile 若仍包含 `TODO: Package.UploadPageTrans.cls` 或其它未确认占位值，应在下一次页面翻译任务开始前改为 `DHCDoc.I18n.PageTranslationSeed`，并将相对源码路径收敛为 `DHCDoc/I18n/PageTranslationSeed.cls`。
- 已验证存在其它兼容种子类的项目继续保留原 profile 覆盖；不得仅为命名统一迁移业务类。
- 能力包更新、profile 调整均不授权上传、编译或加载翻译；这些远程动作仍按当前任务单独确认。
- 已部署项目若目标类缺失，先在本地页面翻译种子任务中从 canonical 模板创建并完成 diff/依赖检查；不得把“插件已有模板”解释为已部署、已编译或已加载。
- 更新后，只有 `project.jsonc` 的 `plugins` 节 中 `i18n-iris-plugin` 为 `enabled` 且任务或 diff 命中 i18n 信号时，coding-iris 前端路由才追加 i18n 规则；普通前端需求不会自动进入完整 i18n workflow。

## 标准目录

```text
i18n-iris-plugin/
|-- .agents-plugin/
|   `-- plugin.json
|-- AGENTS.md
|-- README.md
|-- rules/
|-- skills/
|-- scripts/
`-- templates/
```

## 安装模式

默认使用 `plugin-reference-thin-index`：

- 插件保留在 `.agents/plugins/i18n-iris-plugin/`。
- 使用插件内置脚本生成浅层 thin-index；该脚本是 wrapper，实际委托根 `scripts/generate-plugin-thin-index.ps1`。
- 目标工程 `.agents/rules/` 和 `.agents/skills/` 只放 thin-index，指向插件内真实 rules/skills。
- 首次初始化入口不依赖 thin-index；AI 应直接读取 `.agents/plugins/i18n-iris-plugin/skills/i18n-project-init/SKILL.md`。

规则 thin-index 会传播源 rule 的 `description` 和 `task-affinity`，用于浅层发现和任务筛选。`task-affinity` 只是路由提示；匹配后仍必须继续读取 thin-index 中 `source` 指向的插件真实 rule。`references/` 只由真实 rule/skill 按需引用，不生成浅层 `.agents/rules/` 入口。

Skill thin-index 会传播真实 `SKILL.md` 的 `description`，用于浅层能力发现；匹配后仍必须继续读取 `source` 指向的插件真实 `SKILL.md`。

`i18n-project-init` 是 bootstrap skill，负责安装、检查、生成 profile 和调用 thin-index 脚本。安装完成后的日常能力入口才通过浅层 thin-index 触发。

生成前先 dry-run：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .agents/plugins/i18n-iris-plugin/scripts/generate-plugin-thin-index.ps1 `
  -PluginPath .agents/plugins/i18n-iris-plugin `
  -ProjectRoot . `
  -Mode DryRun `
  -ExcludeSkill i18n-project-init
```

确认后写入：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .agents/plugins/i18n-iris-plugin/scripts/generate-plugin-thin-index.ps1 `
  -PluginPath .agents/plugins/i18n-iris-plugin `
  -ProjectRoot . `
  -Mode Write `
  -ExcludeSkill i18n-project-init
```

如需后续通过浅层入口重新检查、升级或重建索引，可以去掉 `-ExcludeSkill i18n-project-init`，为 bootstrap skill 也生成 thin-index。

同时支持：

- `copy`：兼容模式，复制 rules/skills/templates 到目标工程 `.agents/`。
- `plugin-reference`：纯插件模式，只保留插件目录，不生成 thin-index；仅适用于 Agent 明确支持插件发现的场景。

## 接入目标工程

1. 将本插件放到目标工程 `.agents/plugins/i18n-iris-plugin/`。
2. 确保插件内置 thin-index 脚本存在：`.agents/plugins/i18n-iris-plugin/scripts/generate-plugin-thin-index.ps1`。
3. 首次初始化时直接读取 `.agents/plugins/i18n-iris-plugin/skills/i18n-project-init/SKILL.md`。
4. 将 `templates/AGENTS.i18n-snippet.md` 合入目标工程 `AGENTS.md`。
5. 从 `templates/i18n_project_profile.template.md` 生成目标工程 `.agents/config/i18n_project_profile.md`。
6. 配置目标工程 `.mcp.json`。
7. 使用 `i18n-project-init` 或 thin-index 脚本做初始化检查。

更多步骤见 `templates/i18n-init-guide.md`。

## 前端 helper 静态检查

根据目标工程 `.agents/config/i18n_project_profile.md` 中的 helper 名称，在人工验收前对最终新增和修改的 JS/CSP 执行：

```powershell
node .agents/plugins/i18n-iris-plugin/scripts/check-i18n-helper-usage.js `
  --file path/to/page.js `
  --file path/to/page.csp `
  --static-helper '$g' `
  --placeholder-helper '$trans'
```

检查器只读文件且仅使用 Node.js 内置模块。退出码 `0` 表示通过，`1` 表示发现动态翻译 key，`2` 表示参数或文件读取错误；错误包含文件、行、列和规则代码。

## 按需辅助与收尾

遵循 agents/_shared/execution-guidance.md（源仓根；部署态为 .agents/agents/_shared/）。guidanceMode 默认 auto，可选 concise/assisted；辅助程度不改变授权、编码及领域契约。方法允许合并或重排，IRIS 编码共用 iris_coding_general 的风险分流。业务验收后按信号加载 feedback，无信号不例行报告。现有工程按 docs/update-agents.md 定点合并项目入口，普通能力包更新不重写用户 AGENTS/profile。

纯初始化入口 `i18n-project-init` 直接读取插件内真实 SKILL.md，manifest 的 `thinIndex.excludeSkills` 将其排除出浅层技能列表。已启用项目常规更新时，Check/DryRun 只报告旧受管索引，Write 精准删除；自定义文件和链接保留。迁移边界见能力包 [更新说明](../../docs/update-agents.md#纯初始化-skill-薄索引迁移)。

XML 同步对空 JSON 自动切换兼容流导出，无法确认时报告存在性未知。长载荷回退逐块解码写流并精确比较回读内容，真实旧实例仍需验收。已有项目正常更新插件即可取得，配置沿用。

按需部署时，由 manifest 的 runtimeResources 与 required skill 依赖取得必需 vendor 资源；可选资料随任务触发补装，流程见[插件按需部署](../../docs/guides/plugin-deployment.md)。

运行参数保存在当前 ContextRoot 的 `config/project.jsonc` 的 `pluginSettings.i18n-iris-plugin` 节。 现有工程沿原更新器 Write 迁移已识别字段。
