# IRIS UI

本插件所有自有 skill 的帮助请求（`--help`、查看用法）先按[统一帮助协议](../../docs/guides/capability-help.md)展示帮助并结束，优先于插件启用、连接检查和业务前置。源定义随正常能力包更新分发，已有 thin-index 继续读取 source；帮助不自动启用插件。

负责 [imedical-ui](../imedical-ui/README.md) 在 **IRIS CSP＋HISUI** 中的落地适配：公共 head/body 接入、资源加载、控件 API、布局及初始化生命周期。公司共性规范和截图/浏览器评审归通用层；本层先复用 HISUI 和工程公共能力，保留业务契约。

新建页面从[BS 页型与画板](../imedical-ui/references/source-catalog.md)选择原型与离线示例。示例可从安装后的插件就地打开，主题参数为 `?theme=pure` 或 `?theme=vben`。可直接打开[标准查询示例](templates/bs/query.html)，核对面板接缝以及左侧统计、右侧翻页的布局。首版整页和局部变更的验证范围见[首版页面与整页改造](rules/iris_ui.md#首版页面与整页改造)。

固定操作栏可打开[评分弹窗示例](templates/bs/dialog.html?theme=pure&variant=rating)，并按[已验收弹窗对照](references/verified-cases.md#已验收弹窗的开发与评审对照)验证回显、历史、关闭及保存。

## 使用

通过现有安装/更新流程取得插件，调用 [iris-ui-init](skills/iris-ui-init/SKILL.md) 核对并启用，再使用 [iris-ui](skills/iris-ui/SKILL.md)。目录存在只表示 available；启用沿用项目的 plugin_profile，不新增 UI 连接或工程配置。

0.2.0 正式依赖 `imedical-ui` 和 `coding-iris-plugin`，两者须 enabled 且版本兼容。已有工程从 0.1.0 升级时，按正常流程核对并接入 `imedical-ui`，同步项目注册表和 profile，再完整刷新 Context；显式禁用或冲突保持待处理。更新器出现 `plugin-dependency-missing` 时可能仍返回 0，必须核对状态及实际入口，不能只看退出码。只做 UI 评审使用 [imedical-ui-review](../imedical-ui/skills/imedical-ui-review/SKILL.md)。未来 Java/HTML 适配插件直接依赖通用层，不经过 IRIS 层。

模块部署遵循[框架更新 runbook](../../docs/update-agents.md)和[Overlay 两阶段流程](../../docs/workspace-overlay.md)：共享能力在所属根工作区更新一次，再由项目既有模块管理入口以 `-NoPull` 刷新指定模块并验证。源仓未发布或更新受阻时，报告正式部署待完成；手工同步和单独生成薄索引不算框架更新部署。

0.2.1 按共享测试协议明确验证范围与停止条件，补充空工具栏及模板预览边界案例；同时取得 coding-iris-plugin 0.20.2 的条件化前端验证指导。已明确的局部修改不默认建立浏览器矩阵，未测效果保留待验。沿正常更新取得，无业务资源、连接配置或旧文件清理。

0.2.2 补齐业务共性的主题条件审查和最终 diff 核对，依赖 imedical-ui 0.1.1 与 coding-iris-plugin 0.20.4。共性判断、适配入口与兼容证据沿[UI 规则](rules/iris_ui.md)，任务模板沿用原记录；新增工具随插件正常分发，不接入业务运行时或 Git 阻断 hook。

0.3.0 补充原生边界、树配置及实际主题初始化的实施自检，沿既有匿名 HISUI 夹具核对内容增减、侧栏和重复打开。UI 经验回归按[条件入口](references/verified-cases.md#经验回归入口)复用 agent-framework-feedback；具体授权仍由原 owner 解释。

例如：“按这组标注调整申请页，保留业务逻辑”“定位折叠侧栏后留白，检查其它主题是否受影响”。纯后端需求继续使用原编码入口；本插件不取代通用前端编码规范。

0.3.13 补充[公共行按钮单元格接入案例](references/verified-cases.md#公共行按钮的单元格接入)，并在[首行对齐方法](references/layout-lifecycle.md#多行输入框标签首行对齐)中明确业务布局与原生必填标识的责任边界。沿正常插件更新取得，无新增配置或清理步骤。

0.3.15 强化标注间距、实际层叠及父子边界的读取指针，按属性保留卡片表面与另一 family 基准；公司语义沿 imedical-ui 0.2.2。匿名夹具增加对应正反例，不新增采集 API、业务 CSS、配置或门禁。正常更新取得，业务页面现存覆盖仍需按当前差异复核。

## 按需资料

- [标注读取](references/design-annotations.md)：确认画板、尺寸、视觉目标与业务边界。
- [布局生命周期](references/layout-lifecycle.md)：公共接入、承载留白、多行输入框标签首行对齐、动态尺寸、首屏及重复打开。
- [已验证案例](references/verified-cases.md)：有前后对照的匿名机制与适用限制。
- [UI 任务模板](templates/ui-task.md)：较长任务需要落盘时复用；已有台账可直接补充相应字段。

编码与 HISUI 选型复用 [iris-frontend-coding](../coding-iris-plugin/skills/iris-frontend-coding/SKILL.md)，验证及交付复用 [testing-protocol](../../agents/_shared/testing-protocol.md)。工程图稿、截图和完整需求台账留在目标工程。

## 只读主题范围扫描

涉及 UI 修改的最终 diff 后，将本次相关源码逐个传给 [check-theme-scope.js](scripts/check-theme-scope.js)：

```text
node <CapabilityRoot>/plugins/iris-ui/scripts/check-theme-scope.js --project-root <WorkspaceRoot> --file <精确文件> [--file <精确文件> ...]
```

仅接受显式 CSP、CSR、HTML、JS、CSS 文件，路径通过现有 Workspace/Overlay resolver 核对；不遍历目录或全仓。输出 JSON 包含主题选择器、HISUI 主题读取、可识别同文件 helper 及调用的文件、行号、类型和覆盖限制。结果是待 Agent 核对的候选，合法主题差异同样会出现；成功返回 `0`，输入或读取失败返回 `2`。不改源码，不自动判违规或删除分支，零候选不代表 UI 通过。

Agent 结合实际 diff 沿现有搜索核对动态封装、跨文件间接判断和直接共用调用者，再依规则归类共性或有据差异。有效结果在相关内容未变时复用；不为已知小修改重复扫描。源仓专项为 `node --test scripts/tests/iris-ui-theme-scope.tests.js`。

## 只读浏览器测量

[collect-ui-metrics.js](scripts/collect-ui-metrics.js) 提供 `collectUiMetrics(options)`。调用者先明确目标 frame，再使用该 frame 中已有的全局函数，或将独立函数源码交给浏览器工具的只读 `evaluate`，显式调用：

```javascript
collectUiMetrics({
    targets: [
        { name: "query-panel", selector: "#queryPanel" },
        { name: "content-panel", selector: "#contentPanel" }
    ]
});
```

`name` 使用不含业务标识的技术标签。测量函数只读取尺寸、滚动和限定计算样式；零匹配或多匹配报告未测量，由调用者核对目标。输出不包含输入 selector、DOM 文本、表单值或 URL。真实页面优先将独立函数源码交给现有工具的只读 evaluate，不安装全局函数；整份脚本会注册 `window.collectUiMetrics`，仅供独立夹具或已明确需要该入口的环境。无需把脚本加入业务页面 asset；Node 可使用其 CommonJS 导出，浏览器加载方式按当前工具核实，不假定动态 import 可用。测量结果辅助诊断，不能判定与标注视觉一致或代替用户验收。截图、Console、Network 和实际加载版本仍由适用工具按当前任务核对。

源仓可运行 `node --test scripts/tests/iris-ui.tests.js`。真实浏览器夹具使用 `node scripts/tests/fixtures/iris-ui-server.cjs`，仅监听回环地址并输出入口；在交互终端输入 `stop` 结束。夹具覆盖匿名控件与布局，执行器仍使用当前宿主工具。`/?theme=pure&width=625` 与 `/?theme=vben&width=625` 分别使用 PURE、实际 iHOS 海蓝（vben＋bgseablue）；CSS、JS 标识在初始化前设置，先核对页面 `resourceStatus` 与 `fixtureStatus`。场景动作、匿名观察和恢复方式见[夹具回归](references/layout-lifecycle.md#匿名夹具回归)。

## 部署与验证边界

部署使用 [iris-deploy](../coding-iris-plugin/skills/iris-deploy/SKILL.md) 和现行[部署契约](../coding-iris-plugin/references/deployment-protection.md)。direct 不合并部署开始前已有的服务器差异；已有 guarded 能力有需求及基线前提。项目要求增量保留他人修改时，先核对现行能力能否满足，缺少可靠基线或出现冲突即停在写入前；本插件没有新增自动合并拦截器。内容相同是否编译按实际部署模式和项目约定判断，不能把跳过上传当成跳过编译。

专项测试及平台验证以仓库实际测试结果为准。浏览器测量通过只证明目标范围的技术结果；真实环境、业务链路与用户视觉验收分别交付。后续新增经验先补适用范围和对照证据，再决定是否提升为共性规则。
