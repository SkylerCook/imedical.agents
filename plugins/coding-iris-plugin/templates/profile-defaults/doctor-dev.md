# doctor-dev 项目类型默认值

适用于医生站系列项目（DHCDoc 体系）。初始化时只有在用户显式选择 `doctor-dev` 类型后，才用本文件的值填充 profile，减少 TODO。所有默认值仍需通过代码探索或用户确认校验；若目标工程事实不同，以目标工程 profile 为准。

## 通用配置

- Web 技术：CSP / HISUI
- 是否使用 HISUI：是
- HISUI 主题 CSS：`.agents/vendor/hisui/dist/css/hisui.pure.css`
- 后端源文件编码：UTF-8
- 前端编码模式：必须根据目标工程 profile 和实际文件字节确认；`doctor-dev` 不提供编码默认值
- 常见 Web 根前缀：`imedical/web`（仅作为医生站项目候选值；写入 `.agents/config/project-env.json` 前必须确认）
- 常见 CSP 前缀：`imedical/web/csp`（仅作为医生站项目候选值；写入 `.agents/config/project-env.json` 前必须确认）
- 常见 Broker 路径：`csp/websys.Broker.cls`（仅作为医生站项目候选值；写入 `.agents/config/project-env.json` 前必须确认）

## 后端约定

- BLH 类命名模板：`<Entity>BLH`（如 `ApplyBLH`、`AttachBLH`）
- DATA 类命名模板：`<Entity>DATA`（如 `ApplyDATA`、`AttachDATA`）
- SQL 类命名模板：`<Entity>SQL`（如 `ApplySQL`、`AttachSQL`）
- 医生站组注册类必须直接或间接继承 `DHCDoc.Util.RegisteredObject`；新建类时核对完整继承链，不能仅继承 `%RegisteredObject`，也不因属于流式适配器等基础设施类而自行豁免。此要求只适用于医生站组，不推广到其它项目类型。
- 公共 Super 类：`DHCDoc.GetData.COM.Super`（提供 `GetCustomRows()` 通用 SQL-to-JSON），继承自 `DHCDoc.Util.RegisteredObject`；按职责选择是否使用 Super，不要求所有注册类都直接继承 Super。
- JSON 工具类：`DHCDoc.Util.FromJSON`、`DHCDoc.Util.JSONAdaptor`、`DHCDoc.Util.QueryToJSON`
- Broker 入口或调用封装：`DHCDoc.Util.Broker`（主 Broker），另有 `DHCAnt.COM.Broker`（抗菌药等专用）

## 前端约定

- CSP 框架页命名模板：`dhcdoc.<module>.<feature>[.hui].csp`（如 `dhcdoc.config.codedata.hui.csp`），各领域有独立前缀：`chemo.`、`dhcant.`、`reg.`、`doccure.`、`alloc.`、`doc.dental.ta.`
- CSP 内容页命名模板：`<feature>.show.csp`（由主页面 `<csp:Include>` 引入）
- JS 文件命名模板：`DHCDoc.<Module>.hui.js`（PascalCase HISUI 版）或 `dhcdoc/<module>/<feature>.js`（小写）
- 公共头默认使用 `<DOC:HEAD></DOC:HEAD>`，`notdefurl=1` 按控件请求需要选用，打印按需加 `needprint=1`。页面结构与会话验证见[医生站框架页](../csp-template.md#医生站框架页)。
- 后端调用 JS 封装：`runClassMethod()` / `serverCall()`（旧，post 到 `dhcapp.broker.csp`）；`$.req()` / `$.fetch()`（新，post 到 `DHCDoc.Util.Broker.cls`）
- 公共 CSS/布局类：`hui.pure.css`（Pure 主题）、`hui.vben.css`（Vben 主题）、`hui.com.css`（公共覆盖）
- 公共 JS 引用：`../scripts/dhcdoc/common/common.js`、`commonfun.js`、`hiscomponent.js`
