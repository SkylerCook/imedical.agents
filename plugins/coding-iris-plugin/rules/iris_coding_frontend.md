---
name: iris_coding_frontend
description: Use when implementing or modifying CSP, JavaScript, CSS, or HISUI frontend code.
task-affinity: [iris, csp, javascript, frontend, hisui, coding]
related:
  - iris_coding_general.md
  - ../references/hisui-widget-index.md
  - ../references/hisui-style-index.md
---

# 前端 CSP/JavaScript/HISUI 编码规则

修改前读取[前端命名与格式规范](../references/frontend-coding-format.md)，最终 diff 后按其清单复核。编码与 Review 共用规范，历史代码只提供业务和兼容证据；项目显式规范可覆盖默认值，脚本通过不代表完整规范通过。

## 技术栈

- 页面技术：CSP + HTML + CSS + JavaScript。
- UI 框架：HISUI，除非目标工程 profile 明确关闭。
- jQuery/HISUI 版本、主题、源码路径以 `.agents/config/iris_project_profile.md` 为准。

## UI 条件门禁

本节是前端 UI 条件读取的唯一入口。编码与 Review（包括只从本 rule 进入的审查）均读取当前 Context 的 `.agents/config/project.jsonc` 的 `plugins` 节，在修改前与最终 diff 后各判断一次；纯 Review 按任务与待审 diff 判断。目录存在只表示 `available`，不等于已启用。

新增可见业务页面或弹窗、改动整页布局都触发 UI 门禁。例如“新增工作清单”从目标页型进入，需求无须出现 UI 或样式关键词。局部修改按受影响对象核查。

UI 信号包括标注/原型还原、布局/滚动/尺寸、字体/颜色/边框/圆角、控件视觉与状态、标题图标、操作图标及树节点图标、按主题切换控件、弹窗适配、主题条件变更、主题兼容及首屏闪烁。

| iris-ui 状态 | 任务或 diff | 行为 |
|---|---|---|
| `enabled` | 无 UI 信号 | 继续普通前端流程，不追加 UI 专项规则 |
| `enabled` | 命中 UI 信号 | 读取 [UI 专项规则](../../iris-ui/rules/iris_ui.md)，由其核对当前启用集合、manifest 依赖版本与公司规范，再继续当前编码或 Review 流程 |
| `available`、`disabled` 或 profile 缺失 | 任意前端任务 | 保留原流程和项目已有约束，不自动加载或启用 UI 插件；不能将普通前端检查报告为公司 UI 规范已核对 |
| `enabled` | 命中 UI 信号且规则/依赖缺失或版本不兼容 | 报告能力包不完整或依赖不兼容，暂停依赖该能力的 UI 阶段；沿[已有更新流程](../../../docs/update-agents.md)补齐，保留显式禁用，不自行改启用集合 |

本门禁只条件读取规则，不自动切换完整 UI workflow，也不自动更新能力包或业务副本。门禁命中且依赖满足时，标题图标的面性/线性语义统一查[公司图标规范](../../imedical-ui/references/forms-and-actions.md#图标及业务确认)，HISUI 资源与状态实现查本规则的复用指针；不在编码层复制公司规范。

## 条件 i18n 门禁

标版开发沿下表决定何时加载专项能力。最终 Review 对完整需求记录 i18n 结论，纯前端任务同样适用。插件停用时按项目已有实现核查，依据不足时保持待复核。见[标版 i18n 复核](../../demand-delivery-plugin/skills/demand-commit/SKILL.md#标版-i18n-复核)。

前端任务必须读取目标工程 `.agents/config/project.jsonc` 的 `plugins` 节，并在修改前与最终 diff 后各判断一次。插件目录存在只表示 `available`，只有 `i18n-iris-plugin` 状态为 `enabled` 才能自动追加 i18n 能力。

以下任一情况属于 i18n 信号：

- 用户明确要求国际化、多语言、翻译提取、翻译种子或翻译同步。
- 任务或最终 diff 修改 `$g`、`$trans`、模板翻译 helper、翻译 key，或把已有字面量文案改为运行时表达式。
- 新增或修改用户可见文案，以及 `placeholder`、非框架自动翻译的 `title`、`tooltip`、`alt` 或 CSS `content`。

路由矩阵：

| i18n 状态 | 任务或 diff | 行为 |
|---|---|---|
| `enabled` | 无 i18n 信号 | 继续普通 IRIS 前端流程，不加载 i18n 规则 |
| `enabled` | 普通业务需求命中 i18n 信号 | 追加读取 `.agents/config/i18n_project_profile.md`、`.agents/plugins/i18n-iris-plugin/rules/i18n_index.md` 和 `i18n_coding_frontend.md`；只应用轻量编码门禁，不自动进入完整 i18n workflow |
| `enabled` | 明确 i18n 需求 | 切换到 `i18n-coding`；只有任务需要完整链路时才进入 `i18n-change` workflow |
| `available`、`disabled` 或 profile 缺失 | 普通前端需求且未修改已有翻译 helper/key | 不加载 i18n 插件，继续普通前端流程 |
| `available`、`disabled` 或 profile 缺失 | 直接修改已有翻译 helper/key | 不猜测 helper 语义；能保持原稳定 key 时保持，无法完成时停止并提示初始化插件或确认项目规则 |
| `available`、`disabled` 或 profile 缺失 | 明确 i18n 需求 | 停止并提示读取 `.agents/plugins/i18n-iris-plugin/skills/i18n-project-init/SKILL.md` |

门禁命中且插件为 `enabled` 时，在最终 diff 后、本地验证完成和提交人工验收之前，按 i18n profile 中的 JavaScript helper 名称检查本次新增及修改的全部 JS/CSP：

```powershell
node .agents/plugins/i18n-iris-plugin/scripts/check-i18n-helper-usage.js `
  --file <path> `
  --static-helper '$g' `
  --placeholder-helper '$trans'
```

多个文件重复传入 `--file`。命令只做静态读取。退出码 `1` 表示发现动态翻译 key，退出码 `2` 表示参数或文件读取错误。修正后重跑，取得退出码 `0` 再提交人工验收。将检查结果和覆盖文件放入现有验证证据，后续文件内容变化时重跑对应检查。已有 helper 的重构同样核对 key 稳定性。

## 编码策略

- 修改前运行 `frontend-encoding-cli.js check`，部署按[编码契约](../references/frontend-encoding.md)的服务器目标生成并验证产物。
- `project-utf8` 是 `utf8` 的兼容读取别名；`standard-gb2312` 只服务已明确确认的历史分支或旧工程，不得作为新任务或标版目录的默认候选。
- 每个触碰文件修改前后必须运行 `check-frontend-encoding.ps1 -ExpectedEncoding utf8 -ErrorOnMismatch`；ASCII 与 UTF-8 字节兼容，可以按已确认的 `utf8` profile 继续。
- 修改前运行 `frontend-encoding-cli.js check`，部署按[编码契约](../references/frontend-encoding.md)的服务器目标生成并验证产物。
- 正常完成只输出一行编码摘要；仅异常时展开 frontendRoot、候选来源、期望编码、检测编码和冲突原因。

## HISUI 优先原则

### 控件视觉与状态归属

- 按钮的普通、主操作、悬浮、焦点、禁用及等待状态，由 HISUI 控件 API 和当前主题提供的语义 class 管理。优先组合现有 class，不为修复某个状态另写业务版 hover/disabled 配色、透明度、滤镜或文字颜色。
- 出现悬浮文字消失、禁用对比异常等问题时，先核对实际主题、控件初始化、语义 class 和业务选择器优先级；优先移除冲突覆盖，恢复完整的原生状态组合，而非继续叠加更高优先级或 `!important`。
- 业务 CSS 主要负责间距、分组、尺寸和对齐；状态标签也先查框架现有能力。只有确认现有能力不足时才做局部最小适配，说明缺口，遵循下列主题复用原则，不更改控件的禁用语义。
- 本次差异改变控件视觉状态或交互时，在实际主题和控件中核对受影响的普通、hover、键盘焦点、disabled、waiting 状态及必要组合，检查文字可读性和禁用点击行为。容器间距或已明确的局部配置修改按[验证范围与停止条件](../../../agents/_shared/testing-protocol.md#验证范围与停止条件)选择检查；静态 CSS 检查不能冒充运行态验证。

### 通用复用顺序

- 所有前端编码，包括控件、通用布局、交互行为、状态效果、图标、插图和视觉样式，均优先复用 HISUI 已有能力。
- 复用优先级为：HISUI 控件/API → HISUI 语义 class、状态 class 和主题/多语言资源 → 目标工程公共组件及公共样式 → 页面级最小样式。
- 新建或改造 HISUI `datagrid` 时，作用于单张表的数据或编辑状态的表级操作（如新增、编辑、删除、保存、取消和重新加载）优先使用该表的原生 `toolbar`。简单按钮可使用配置数组，已有 CSP 控件或需要成组切换显隐时可传工具栏容器选择器。依赖勾选记录的批量操作放在该表的 `toolbar`，查询条件和查询按钮留在查询区。验证工具栏由目标表接管，核对空选、勾选和重新加载后的可用状态与实际操作对象。
- 单行操作放在对应行。目标工程已加载 `marybtnbar` 时，少量固定按钮可在表格加载后，对操作列的 `.datagrid-cell` 调用 `marybtnbar({url:"", toolbarMode:false, data:buttons, onClick:handler})`，回调绑定当前行。唯一高频动作可用 `autoCollapse:false` 并预留足够列宽，多动作按可用宽度核对折叠。图标、文字与行高对齐复用组件样式。需要院区维护或已有页面配置契约时沿用配置来源；固定按钮可直接用前端数组。

- 样式复用应引用 HISUI 提供的 API、语义 class 或稳定样式入口，不复制其颜色、边框、背景、图片路径或其它主题实现值，也不为多套主题维护页面级值映射。
- 业务 class 负责业务布局和页面差异，HISUI class 负责框架已有的视觉与状态能力；可组合使用两类 class，不通过业务 CSS 重新实现 HISUI 已有样式。
- HISUI 已管理背景、边框、字体或布局时，自定义样式只覆盖必要的单项属性，避免使用 `background`、`border`、`font` 等简写属性整体重置框架样式或改变盒模型。
- HISUI 没有稳定 API、语义 class 或 CSS 变量时，才增加最小兼容样式；如需跟随当前主题，优先读取并复用计算后样式，只赋必要的单项属性，不写死主题值。
- 使用 HISUI 样式或资源前，确认目标页面实际加载的全部主题和 locale CSS 均提供该能力；覆盖不完整时通过目标工程公共适配层保留兼容回退。
- 控件 API 不确定时，先读 `../references/hisui-widget-index.md`，再读 `.agents/vendor/hisui/dist/js/jquery.hisui.js` 源码确认；样式、图标或多语言资源不确定时，先读 `../references/hisui-style-index.md`，再检查对应主题 CSS、locale CSS 和页面实际引入关系。
- 不自造 HISUI 已有的按钮、弹窗、面板、表单控件、布局容器、状态效果或通用视觉资源。
- 新面板/分组区域使用 `hisui-panel`。
- 弹窗使用 `hisui-dialog` / `hisui-window` / `$.messager`。
- 表单输入使用 `hisui-combobox`、`hisui-validatebox`、`hisui-lookup`、`datebox`、`numberbox` 等标准控件。

### 业务失败提示

- **核对响应格式。** HTTP 成功却进入通用故障提示时，对照真实响应和前端解析配置。确认接口返回纯文本且请求封装支持时，在本次调用指定 `dataType: "text"`，由业务回调判定成功或拦截。网络、认证及解析异常沿用请求封装的故障处理。
- **复用原生弹窗。** 需要用户确认阅读的失败优先使用 `$.messager.alert`，在业务调用处传入简短正文，写清结果、已知原因和下一步。简单错误直接显示。已处理的动态正文按[条件 i18n 门禁](#条件-i18n-门禁)选用项目适用的 HISUI 消息入口，动态数据进入 HTML 正文时按文本转义。
- **按需记录明细。** 需要技术诊断时，可在当前失败分支用 `console.warn` 记录有助于定位且适合留在浏览器的明细。输出前去除凭据、患者信息及其他敏感数据。用户采取下一步所需的信息留在界面。
- **验证受影响的分支。** 按改动选取短提示、含长明细的拦截及成功路径作对照。对长提示检查摘要和确认按钮在视口内可见，核对业务结果与接口约定一致。改动响应解析时加验真实请求故障仍进入现有处理。

## CSP 结构

- 医生站新建框架页及 Review 对照[医生站框架页骨架](../templates/csp-template.md#医生站框架页)，复用公共头的平台验证，避免额外生成仅检查会话过期的 `OnPreHTTP`。
- 菜单、弹窗或 URL 直接打开主 CSP。通常由主 CSP 引入公共头、参数和脚本，并通过 `<csp:Include>` 引入承载主体 DOM 的 `show` 内容页；内容简单时，直接把主体写在主 CSP 的 `<body>` 内，沿用主页面命名。
- 新建或调整页面入口时，编码和 Review 按调用关系核对文件角色：每个新增 `show` 内容页都应能追溯到主 CSP 的 Include。发现入口直接打开 `show` 时指出调用位置并改指主 CSP；发现孤立 `show` 时指出文件，按用途接入主 CSP，或改为独立主页面并同步调用方。源码范围不足时标明待核对的入口。
- CSP 页面命名、JS 路径、CSS 路径以目标工程 profile 为准。
- 服务端代码只处理页面渲染前必要参数，不承载复杂业务逻辑；`<Server>` 等项目标签需先确认实现与注册情况。
- 运行期/编译期表达式和输出转义按[混合语言边界](../references/frontend-coding-format.md#html-与-csp)分别处理，不对 CSP 整文件套用 JS 或 HTML 格式化。
- 新建页面参考 [CSP 模板](../templates/csp-template.md)，项目路径按 profile 选择；自定义 HEAD 标签按模板的[项目专属接入](../templates/csp-template.md#项目专属接入)核对 CSR 匹配规则及依赖，不根据版本或项目类型推断支持。

## 页面布局

- 查询页优先使用 `hisui-layout`：north 查询条件，center datagrid。
- 表单排版优先复用目标工程公共样式，例如 label/value 表格布局。
- 自定义 CSS 仅限页面级微调，不覆盖公共框架样式。
- 固定格式控件应有稳定尺寸，避免 hover、加载文本或动态内容造成布局跳动。
- 弹窗内 panel 的留白优先由容器统一表达；子元素填满时核算 padding、border 和 margin，仅对需要的表单元素局部设置盒模型。
- 出现留白不对称、裁切或多层滚动条时，按[宽度、留白与滚动排查](../references/hisui-style-index.md#弹窗内面板的宽度留白与滚动)检查实际尺寸和初始化时机，再决定尺寸及滚动策略。

## JavaScript 组织

新建页面、调整组织结构或审查初始化链路时，读取[可选 JS 页面模板](../templates/javascript-page-template.md)，按依赖和容器契约选择普通/闭包模式；其它前端架构沿用自身生命周期。

- 页面脚本按闭包或目标工程已确认的组织与生命周期契约实现；命名和格式按前端规范，不从历史写法推断风格。
- 推荐顺序：常量配置、初始化入口、事件绑定、数据加载、数据采集、业务动作、工具函数。
- 一个函数只承担一个职责：初始化控件、发请求、转换数据、采集表单值应拆开。
- 后端调用使用目标工程 profile 指定的调用封装；若使用 `$cm(className, methodName, params, callback)`，类名和方法名不得硬编码为源工程专属值。
- DOM id 保持语义稳定，不随 UI 文案变化。
- 集中维护选择器，避免同一选择器字符串散落多处。

## 数据与交互

- 保存 JSON 顶层结构必须稳定，字段增删集中在采集函数内完成。
- HisUI `datagrid` / `treegrid` 插入、删除或重排列后，必须检查保存逻辑中是否存在 `editors[n]`、`columns[n]`、单元格下标等硬编码索引；索引会随列顺序偏移。
- 读取编辑器值时优先按 `editors[j].field` 或稳定字段名匹配，不优先依赖数组位置。若保留硬编码索引，必须逐项核对插列前后的字段对应关系。
- 表单值采集不读取显示文案作为业务值；lookup 保存 RowId，combobox 保存 code/id。
- 异步字典加载失败不得阻断其他字段初始化和表单回显。
- 后端返回数据进入控件前先归一化为稳定前端结构，例如 `{id, text}`。
- 远程 lookup/datagrid 使用分页接口，大数据量字典不得一次性加载到本地。

## 验证

- 默认做本地结构和引用检查；运行场景与结束条件统一按[共享测试协议](../../../agents/_shared/testing-protocol.md#验证范围与停止条件)选择。
- 最终 diff 按前端规范检查命名、格式、兼容基线及范围，并重新执行[UI 条件门禁](#ui-条件门禁)；独立 Review 传递规则与规范路径、用户/项目覆盖、UI 启用状态及已有检查结果，无独立 Agent 时明确报告串行自审。
- 前端文件变更后按配置的源码编码复检所有触碰文件，正常时只报告配置、文件数和保持的编码。
- 调整 DataGrid 列定义后，检查保存、校验、行编辑和回显逻辑中的 editor/列下标是否仍对应正确字段。
- 用户明确要求部署时，先通过 UTF-8 字节门禁，再直接上传原始源文件并验证。
- CSP 上传后使用 `scripts/iris-tools/compile-csp.js --documents <WebApp虚拟路径.csp> --execute`，通过 Atelier `action/compile` 编译明确目标；检查顶层及逐文档错误。默认直接编译指定 show.csp，不自动扩展父页面；生成类参数和页面功能另行验证。
- 修改前运行 `frontend-encoding-cli.js check`，部署按[编码契约](../references/frontend-encoding.md)的服务器目标生成并验证产物。

## 前后端接口契约与旧调用迁移

前端调用需要登录上下文的后端接口时，优先传入当前会话的 `sessionStr`。复用页面已有的当前会话值；医生站 Web 页面需要取值时调用 `websys_getSessionStr()`，将完整返回串按后端签名传入。命名参数写作 `sessionStr: websys_getSessionStr()`。新增接口同时约定该参数；已有接口扩参时保持旧调用兼容。后端取值沿 [OS004 登录上下文约定](../references/cls-coding-format.md#登录科室和用户os004)。

抽取共享 service 或替换请求封装前，对照现行后端签名、既有调用者及可用请求证据，逐个确认参数名的精确大小写、必填项、位置顺序或命名绑定、序列化与返回结构。不同接口可能使用不同拼写，不得统一改名后假定服务端兼容。

旧 Broker 与 Promise 请求封装是否等价须核对实际传输和错误语义；需要适配时按接口显式选择，不通过失败后换一种方式自动重试可能有副作用的请求。包装响应中的数组、状态和错误必须按真实契约读取；只有契约认可的缺省值才能转为空集合，不能用兜底空数组掩盖请求失败或结构不符。

模拟测试应断言实际请求键名、顺序或传输方式，并包含缺参、大小写错误、包装响应与服务错误；mock 一律返回成功不能证明兼容。缺失类、控件资源或环境配置时，分别记录环境证据与改动证据，不凭报错时间归因于重构。

### Broker 表单参数丢失

新增或修改 Broker 表单的请求契约时，用页面实际提交覆盖合法操作枚举、结构化数据或自由文本等受影响的字段。页面报缺参或校验失败，且实际请求已包含合法值或同参数直调成功时，沿实际 Broker 入口排查。

1. 核对页面实际加载的请求封装和浏览器发出的 HTTP 方法、`Content-Type`、相关请求头、字段名及是否有值。再核对服务端请求解析和方法绑定结果，找出第一个值丢失或变化的位置。诊断使用脱敏样本，业务字段仅记录名称、类型、长度、是否为空及是否与预期一致。
2. 同入口、同会话使用合法值做单变量对照，区分字段值、请求格式和绑定方式的影响。确认传输不兼容时，先查同工程中通过相同 Broker 正常提交同类字段的调用，核实平台支持的请求格式或单接口请求选项，按接口显式复用。保留入口安全策略、鉴权、业务校验、SQL 参数绑定和并发控制。
3. 用目标页面的正常提交入口验证业务响应。已确认目标字段在版本校验前解析并校验，且旧版本会在产生副作用前被拒绝时，可在授权范围内用旧版本探测参数是否到达，并回读确认数据未变。验证保存成功时，在授权范围内提交有效值，优先使用隔离数据。核对业务成功和独立回读，再复验受影响的正常输入与既有拒绝条件。
