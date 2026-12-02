# 来源、证据类型与画板覆盖

本文汇总 BS 端 IHOS／海蓝与 PURE／天蓝的画板及 PDF 证据，资料版本由清单固定。[BS 来源清单](../../../vendor/imedical-ui-standards/source-manifest.json) · [vendor 说明](../../../vendor/imedical-ui-standards/README.md)

手机端原型批次、画板、节点及 PDF 页码沿手机端参考定位。[活力蓝原型与 PDF 定位](vital-blue-mobile.md#原型与-pdf-定位)

## 如何使用证据

| 类型 | 应如何使用 | 完成核查 |
|---|---|---|
| 明确文字 | 保留必须、默认、建议、可选及场景和例外；按对应条款执行 | 规则含适用条件及出处 |
| 构件图形参数 | 确认控件类别、状态、描边与盒模型；通过原生组件核对目标表现 | 对象和坐标口径一致 |
| 组合页面示例 | 提炼分区与承载关系，保留字段/数量/宽度的示例身份 | 未将样本内容固化为默认 |
| 设计器操作 | 只说明原型编辑方式，不进入产品交互要求 | 与产品规则分开 |

定位必须包含资料包/批次、画板和完整节点 GUID；IHOS/PURE 可能复用同一画板或节点 GUID。画板 globalBounds 含设计画布原点，测局部位置先减去该原点；预览图像素与画板坐标分开。

仅一方提供的规范保留其适用范围。需要同时适配两风格时优先采用明确的兼容条款；真正冲突时记录双方证据与待确认点，不按目录新旧静默覆盖。规范涉及默认值、必填、权限或编辑流程时，先对照业务契约登记差异。

## 有效图层与参数提炼

回查图形时沿以下顺序完成；开发和评审使用同一判断，不从非空颜色字段直接推导可见效果。

1. 固定资料族、画板、构件类别及默认/悬浮/选中/禁用等变体；节点名称相同不代表状态相同。
2. 沿节点到画板检查 `visible`、`opacity` 及祖先状态。自身可见且不透明，仍可能被透明祖先隐藏；蒙版、裁切和叠放影响最终可见结果。
3. 分别核对 `fillEnabled` 和 `strokeEnabled`、实际 paint、颜色 alpha、描边宽度及位置。关闭的 paint、null paint 或零 alpha 不产生对应填充/描边；可见分隔线也可能由填充矩形组成。
4. 缺失字段只使用已证实的导出语义或组件默认值；未掌握默认时记为未知，不把缺省一律当作开或关。文本另查有效的分段样式，不能用外层 fill 覆盖星号等局部颜色。
5. 区分整体边界、背景、文字、图标与独立分隔线，再量相邻有效边界。预览只辅助确认组合，不把单个背景框尺寸当完整控件尺寸。
6. 提炼时保留来源事实和[适用范围／业务归属两个判断](style-differences.md#按对象语义判断共性)；不能从隐藏变体、关闭描边或一套状态升级出全局规则。运行时最终绘制由技术栈适配与实际页面核查确认。

以下是有效性反例，不是新增业务样式要求：

| 原始节点 | 来源 | 可复核事实及限制 |
|---|---|---|
| 面板背景 `a068f8f8-a516-4a41-988f-28ac5c098b5a` | [IHOS 控件-02](../../../vendor/imedical-ui-standards/ihos-seablue/res/控件-02布局/data.js) | 白色 fill/stroke 均有值，但 fillEnabled=false、strokeEnabled=false；不能据此宣称可见白底白边 |
| 标题背景 `1a5579f9-b35d-44a8-9463-df80bee6f6df` | [PURE 控件-02](../../../vendor/imedical-ui-standards/pure-controls/res/控件-02布局/data.js) | 白色 fill/stroke 均有值，但 fillEnabled=false、strokeEnabled=false；不能要求所有标题补白底或边框 |
| 占位文字 `9c75ac00-0568-4f74-89e8-2eb487913a0e` | [IHOS 控件-01](../../../vendor/imedical-ui-standards/ihos-seablue/res/控件-01按钮+表格+表单+其他控件/data.js) | visible=true、opacity=0；不作为当前可见文字边界 |
| 斜纹子组 `c428b63a-d5e3-431d-9176-a05dd00605bd` | [IHOS 控件-03](../../../vendor/imedical-ui-standards/ihos-seablue/res/控件-03HOS组补充控件/data.js) | 自身 visible=true、opacity=1，但祖先opacity=0；不能从该子组推出运行时斜纹要求 |

## 来源适用范围

PDF 是 **IHOS 风格**说明书，其“必须／默认”等条款首先约束 IHOS。PURE 需要对应导出标注、构件证据或明确的跨风格兼容条款支持；不能仅凭本插件同时支持两风格，将 IHOS 单方明文升级为 PURE 强制要求。参考中标“PDF pXX”的内容遵守此边界；缺少 PURE 证据时可作核查参考，但不能据此直接判 PURE 违规。p52 的“兼容纯净时10px”是明确跨风格条款。

## PDF 说明书

[规范说明书 V1.0](<../../../vendor/imedical-ui-standards/ihos-ui-v1.0.pdf>)，2025-12-24，54 页；物理页码定位，不是浏览器缩放后的坐标。字体条款只约束设计字体；运行字体沿目标工程。

| 物理页 | 内容 | 参考去向 |
|---|---|---|
| 5–13 | 目标、多主题、尺寸与色彩；三主题同交互仅指 IHOS | [风格差异](<style-differences.md>) |
| 14–15 | 字号、字重、设计字体与圆角；非运行字体要求 | [表单与操作](<forms-and-actions.md>) |
| 20–26 | 按钮主次/例外、表单与单复选；默认值/必填涉及业务 | [表单与操作](<forms-and-actions.md>) |
| 27–36 | 面板、页签、导航、树形控件 | [布局与导航](<layout-and-navigation.md>) |
| 37–39 | 表格对齐/行高/斑马纹、编辑模式及通用/小分页 | [表格与反馈](<tables-and-feedback.md>) |
| 40–44 | 提示、弹窗、遮罩及固定顶部渐变 | [表格与反馈](<tables-and-feedback.md>) |
| 44–45 | 5px基准；同背景10px/异背景0px；行距与弹窗内边距 | [布局与导航](<layout-and-navigation.md>) |
| 45–51 | 登录、首页与导航组合；只在对应场景采用 | [布局与导航](<layout-and-navigation.md>) |
| 52 | 查询与表格：兼容PURE时10px，仅IHOS时0px | [布局与导航](<layout-and-navigation.md>) |
| 53–54 | 弹窗尺寸/范围与遮罩、关于页；交互变化需业务核对 | [布局与导航](<layout-and-navigation.md>) |

## 按页面任务选画板

在下表对应资料包内按任务选行。整页开发、首次交付与整页评审先打开该行的「原图」看全貌，再按「首版对照」定位区域、读「证据性质与覆盖去向」中的适用条款。有明确部件、数值、状态差异时，沿同一行「数据」核实可见节点。引用保留资料批次、包、画板及所用页码或节点。IRIS 项目启用适配插件时可打开最后一列的 HISUI 示例；其他技术栈使用自身控件实现同一行为。

收到“新增工作清单”、待办列表或执行记录列表时，若主要任务是按条件查多条记录并对单行或勾选项操作，优先选标准查询页。若任务是展示指标和工作入口，转首页；录入单笔申请则走表单。

按使用场景选择标准查询、登录、首页、关于、导航/多面板、录入、固定操作弹窗、表格弹窗或控件。先定目标风格和具体变体，例如 PURE 查询选「布局-02标准查询页面」，含表格的多按钮弹窗选「布局-08纯表格的弹窗页面」。同一任务涉及两种风格时分别选板。PURE 缺少同名首页、IHOS 缺少同名申请录入或纯表格弹窗时，记录该风格的整页原图未覆盖，按已有同族构件继续核对。局部修正只取相关构件；布局改变或同一区域反复返修时，回到整页原图复核父容器与相邻区块。

## 资料包与批次

原目录名、内部项目标题和画板导出时间是三个字段，存在历史名称差异；原文照录，不能将内部旧标题当成目录批次。导出时间的原始毫秒值保留在 manifest，以下另显示 UTC 便于复核。

### ihos-seablue

- 原目录：【iMedical+iHOS】（海蓝）控件+布局标注-2026.06.22
- 内部标题：【iMedical iHOS】（海蓝）控件+布局标注-2026.05.27
- 包 GUID：`8ffc1d69-8182-41aa-a5ce-7ddd908d97b0`；画板数：13；artScale：1
- 包清单：[res/data.js](<../../../vendor/imedical-ui-standards/ihos-seablue/res/data.js>)

| 画板 | 证据性质与覆盖去向 | 画板 GUID | 底稿与原图 | 首版对照 | 业务可变项 | HISUI 示例 |
|---|---|---|---|---|---|---|
| 布局-01登录页-03居右 | [组合示例：登录变体；不推广为所有页面的固定比例](<page-patterns-and-supplementary.md>) | `9060096e-9f46-4f24-b633-52ac87e74b42` | [数据](<../../../vendor/imedical-ui-standards/ihos-seablue/res/%E5%B8%83%E5%B1%80-01%E7%99%BB%E5%BD%95%E9%A1%B5-03%E5%B1%85%E5%8F%B3/data.js>) · [原图](<../../../vendor/imedical-ui-standards/ihos-seablue/res/%E5%B8%83%E5%B1%80-01%E7%99%BB%E5%BD%95%E9%A1%B5-03%E5%B1%85%E5%8F%B3/preview.png>) | 确认登录表单在右侧，与另一侧插画相对；检查窄屏可达。 | 保持目标认证流程与登录内容。 | [示例](../../iris-ui/templates/bs/login.html?theme=vben&variant=right) |
| 布局-01登录页-02居左 | [组合示例：登录变体；不推广为所有页面的固定比例](<page-patterns-and-supplementary.md>) | `f81a142a-0bed-4b18-b0a2-4ff5b155996e` | [数据](<../../../vendor/imedical-ui-standards/ihos-seablue/res/%E5%B8%83%E5%B1%80-01%E7%99%BB%E5%BD%95%E9%A1%B5-02%E5%B1%85%E5%B7%A6/data.js>) · [原图](<../../../vendor/imedical-ui-standards/ihos-seablue/res/%E5%B8%83%E5%B1%80-01%E7%99%BB%E5%BD%95%E9%A1%B5-02%E5%B1%85%E5%B7%A6/preview.png>) | 确认登录表单在左侧；核对插画边界和长文本。 | 左右排布按所选变体。 | [示例](../../iris-ui/templates/bs/login.html?theme=vben&variant=left) |
| 布局-01登录页-01居中-02有框 | [组合示例：登录变体；不推广为所有页面的固定比例](<page-patterns-and-supplementary.md>) | `3e4a4027-2e40-4bde-b68c-616188a31684` | [数据](<../../../vendor/imedical-ui-standards/ihos-seablue/res/%E5%B8%83%E5%B1%80-01%E7%99%BB%E5%BD%95%E9%A1%B5-01%E5%B1%85%E4%B8%AD-02%E6%9C%89%E6%A1%86/data.js>) · [原图](<../../../vendor/imedical-ui-standards/ihos-seablue/res/%E5%B8%83%E5%B1%80-01%E7%99%BB%E5%BD%95%E9%A1%B5-01%E5%B1%85%E4%B8%AD-02%E6%9C%89%E6%A1%86/preview.png>) | 核对居中的登录组与有框容器。 | 框样式仅用于该登录变体。 | [示例](../../iris-ui/templates/bs/login.html?theme=vben&variant=framed) |
| 布局-01登录页-01居中-01无框 | [组合示例：登录变体；不推广为所有页面的固定比例](<page-patterns-and-supplementary.md>) | `ef343081-65ad-408b-b98e-b108666c60cd` | [数据](<../../../vendor/imedical-ui-standards/ihos-seablue/res/%E5%B8%83%E5%B1%80-01%E7%99%BB%E5%BD%95%E9%A1%B5-01%E5%B1%85%E4%B8%AD-01%E6%97%A0%E6%A1%86/data.js>) · [原图](<../../../vendor/imedical-ui-standards/ihos-seablue/res/%E5%B8%83%E5%B1%80-01%E7%99%BB%E5%BD%95%E9%A1%B5-01%E5%B1%85%E4%B8%AD-01%E6%97%A0%E6%A1%86/preview.png>) | 核对居中登录组与无框背景的层次。 | 登录字段沿现有认证契约。 | [示例](../../iris-ui/templates/bs/login.html?theme=vben&variant=unframed) |
| 布局-02首页 | [组合示例：面板/导航/页签/滚动；按责任层提炼结构](<page-patterns-and-supplementary.md>) | `92ecb839-50be-4b5f-9751-aaabc72d6e60` | [数据](<../../../vendor/imedical-ui-standards/ihos-seablue/res/%E5%B8%83%E5%B1%80-02%E9%A6%96%E9%A1%B5/data.js>) · [原图](<../../../vendor/imedical-ui-standards/ihos-seablue/res/%E5%B8%83%E5%B1%80-02%E9%A6%96%E9%A1%B5/preview.png>) | 核对全局固定信息区、指标与列表的空间分配及滚动。 | IHOS 此首页的比例仅按同场景明文采用。 | [示例](../../iris-ui/templates/bs/home.html?theme=vben) |
| 布局-03标准查询页面 | [组合示例：查询/操作/表格/分页；间距另有PDF兼容条款](<layout-and-navigation.md>) | `006f6c86-b8ed-4606-8a0f-a2db91af7357` | [数据](<../../../vendor/imedical-ui-standards/ihos-seablue/res/%E5%B8%83%E5%B1%80-03%E6%A0%87%E5%87%86%E6%9F%A5%E8%AF%A2%E9%A1%B5%E9%9D%A2/data.js>) · [原图](<../../../vendor/imedical-ui-standards/ihos-seablue/res/%E5%B8%83%E5%B1%80-03%E6%A0%87%E5%87%86%E6%9F%A5%E8%AF%A2%E9%A1%B5%E9%9D%A2/preview.png>) | 面板标题、查询条件和表格分区；沿查询、表级操作、当前行、分页逐区核对。 | 筛选行数、业务列、按钮数量按任务；两风格间距按明确兼容条款。 | [示例](../../iris-ui/templates/bs/query.html?theme=vben) |
| 布局-04系统级标签页+多面板页面 | [组合示例：面板/导航/页签/滚动；按责任层提炼结构](<layout-and-navigation.md>) | `c2e9f18c-7feb-4a6c-967e-ef8a36dbc00f` | [数据](<../../../vendor/imedical-ui-standards/ihos-seablue/res/%E5%B8%83%E5%B1%80-04%E7%B3%BB%E7%BB%9F%E7%BA%A7%E6%A0%87%E7%AD%BE%E9%A1%B5+%E5%A4%9A%E9%9D%A2%E6%9D%BF%E9%A1%B5%E9%9D%A2/data.js>) · [原图](<../../../vendor/imedical-ui-standards/ihos-seablue/res/%E5%B8%83%E5%B1%80-04%E7%B3%BB%E7%BB%9F%E7%BA%A7%E6%A0%87%E7%AD%BE%E9%A1%B5+%E5%A4%9A%E9%9D%A2%E6%9D%BF%E9%A1%B5%E9%9D%A2/preview.png>) | 辨认宿主页签与内容面板，核对滚动和当前标签。 | 页签数量、面板内容依任务。 | [示例](../../iris-ui/templates/bs/navigation.html?theme=vben&variant=tabs) |
| 布局-07关于页面 | [组合示例：关于信息与语言变体；占位内容不成为业务契约](<page-patterns-and-supplementary.md>) | `14cd5dc3-3661-40e4-aac8-ccda7afc3b51` | [数据](<../../../vendor/imedical-ui-standards/ihos-seablue/res/%E5%B8%83%E5%B1%80-07%E5%85%B3%E4%BA%8E%E9%A1%B5%E9%9D%A2/data.js>) · [原图](<../../../vendor/imedical-ui-standards/ihos-seablue/res/%E5%B8%83%E5%B1%80-07%E5%85%B3%E4%BA%8E%E9%A1%B5%E9%9D%A2/preview.png>) | 核对身份信息、版本信息与说明文案的分组。 | 实际展示字段与系统设置入口由产品和宿主决定。 | [示例](../../iris-ui/templates/bs/about.html?theme=vben) |
| 布局-05固定左菜单+右侧标签页面 | [组合示例：面板/导航/页签/滚动；按责任层提炼结构](<layout-and-navigation.md>) | `1faeaf79-a8c2-4b86-814a-893f676cc018` | [数据](<../../../vendor/imedical-ui-standards/ihos-seablue/res/%E5%B8%83%E5%B1%80-05%E5%9B%BA%E5%AE%9A%E5%B7%A6%E8%8F%9C%E5%8D%95+%E5%8F%B3%E4%BE%A7%E6%A0%87%E7%AD%BE%E9%A1%B5%E9%9D%A2/data.js>) · [原图](<../../../vendor/imedical-ui-standards/ihos-seablue/res/%E5%B8%83%E5%B1%80-05%E5%9B%BA%E5%AE%9A%E5%B7%A6%E8%8F%9C%E5%8D%95+%E5%8F%B3%E4%BE%A7%E6%A0%87%E7%AD%BE%E9%A1%B5%E9%9D%A2/preview.png>) | 核对固定左菜单与右侧页签、内容边界。 | 菜单项、权限和路由沿用宿主。 | [示例](../../iris-ui/templates/bs/navigation.html?theme=vben&variant=menu) |
| 布局-06含按钮的弹窗页面(固定按钮组合） | [组合示例：固定按钮/多按钮；不强制示例尺寸或按钮数量](<tables-and-feedback.md>) | `435e1fee-f940-457a-829d-641e2fac9b61` | [数据](<../../../vendor/imedical-ui-standards/ihos-seablue/res/%E5%B8%83%E5%B1%80-06%E5%90%AB%E6%8C%89%E9%92%AE%E7%9A%84%E5%BC%B9%E7%AA%97%E9%A1%B5%E9%9D%A2(%E5%9B%BA%E5%AE%9A%E6%8C%89%E9%92%AE%E7%BB%84%E5%90%88%EF%BC%89/data.js>) · [原图](<../../../vendor/imedical-ui-standards/ihos-seablue/res/%E5%B8%83%E5%B1%80-06%E5%90%AB%E6%8C%89%E9%92%AE%E7%9A%84%E5%BC%B9%E7%AA%97%E9%A1%B5%E9%9D%A2(%E5%9B%BA%E5%AE%9A%E6%8C%89%E9%92%AE%E7%BB%84%E5%90%88%EF%BC%89/preview.png>) | 核对标题、可滚动的内容、固定按钮组和关闭入口。 | 按实际操作与可用屏幕确定按钮和尺寸。 | [示例](../../iris-ui/templates/bs/dialog.html?theme=vben) |
| 控件-01按钮+表格+表单+其他控件 | [明确文字＋构件参数：表单、按钮、表格、分页及状态](<forms-and-actions.md>) | `2a94f2f9-0201-4d10-849c-c47bb6cb7351` | [数据](<../../../vendor/imedical-ui-standards/ihos-seablue/res/%E6%8E%A7%E4%BB%B6-01%E6%8C%89%E9%92%AE+%E8%A1%A8%E6%A0%BC+%E8%A1%A8%E5%8D%95+%E5%85%B6%E4%BB%96%E6%8E%A7%E4%BB%B6/data.js>) · [原图](<../../../vendor/imedical-ui-standards/ihos-seablue/res/%E6%8E%A7%E4%BB%B6-01%E6%8C%89%E9%92%AE+%E8%A1%A8%E6%A0%BC+%E8%A1%A8%E5%8D%95+%E5%85%B6%E4%BB%96%E6%8E%A7%E4%BB%B6/preview.png>) | 选取实际控件与状态；核对按钮主次、标签或表格行内对齐。 | 示例文字、数据和默认值依业务。 | [示例](../../iris-ui/templates/bs/controls.html?theme=vben) |
| 控件-02布局 | [明确文字＋构件参数：面板、导航、弹窗及渐变](<layout-and-navigation.md>) | `d523716c-e099-40e8-afdc-ad98a5988fd9` | [数据](<../../../vendor/imedical-ui-standards/ihos-seablue/res/%E6%8E%A7%E4%BB%B6-02%E5%B8%83%E5%B1%80/data.js>) · [原图](<../../../vendor/imedical-ui-standards/ihos-seablue/res/%E6%8E%A7%E4%BB%B6-02%E5%B8%83%E5%B1%80/preview.png>) | 选择对应的面板、导航或弹窗构件，核对边界、标题图标与有效背景。 | 仅比较相同构件及有效变体。 | [示例](../../iris-ui/templates/bs/controls.html?theme=vben) |
| 控件-03HOS组补充控件 | [补充构件/状态：按实际涉及控件取用，编辑器操作不转规则](<page-patterns-and-supplementary.md>) | `0ae03907-eaf0-48b5-a7cd-1a5a40517451` | [数据](<../../../vendor/imedical-ui-standards/ihos-seablue/res/%E6%8E%A7%E4%BB%B6-03HOS%E7%BB%84%E8%A1%A5%E5%85%85%E6%8E%A7%E4%BB%B6/data.js>) · [原图](<../../../vendor/imedical-ui-standards/ihos-seablue/res/%E6%8E%A7%E4%BB%B6-03HOS%E7%BB%84%E8%A1%A5%E5%85%85%E6%8E%A7%E4%BB%B6/preview.png>) | 按所用补充控件核对收展、选择与内容可达性。 | 控件数量与流程按业务，跨风格先查各自图层。 | [示例](../../iris-ui/templates/bs/controls.html?theme=vben) |

画板及预览尺寸、globalBounds、逐画板导出时间见 manifest 的本包记录；布局为1920×1080，控件展示板有不同尺寸，整板不能直接像素差比较。

### pure-controls

- 原目录：【纯净】控件标注-2025.10.15
- 内部标题：2025.07.28-纯净风格-控件+布局
- 包 GUID：`ace0223a-1464-4757-8764-1c7610c4fac1`；画板数：3；artScale：1
- 包清单：[res/data.js](<../../../vendor/imedical-ui-standards/pure-controls/res/data.js>)

| 画板 | 证据性质与覆盖去向 | 画板 GUID | 底稿与原图 | 首版对照 | 业务可变项 | HISUI 示例 |
|---|---|---|---|---|---|---|
| 控件-01按钮+表格+表单+其他控件 | [明确文字＋构件参数：表单、按钮、表格、分页及状态](<forms-and-actions.md>) | `2a94f2f9-0201-4d10-849c-c47bb6cb7351` | [数据](<../../../vendor/imedical-ui-standards/pure-controls/res/%E6%8E%A7%E4%BB%B6-01%E6%8C%89%E9%92%AE+%E8%A1%A8%E6%A0%BC+%E8%A1%A8%E5%8D%95+%E5%85%B6%E4%BB%96%E6%8E%A7%E4%BB%B6/data.js>) · [原图](<../../../vendor/imedical-ui-standards/pure-controls/res/%E6%8E%A7%E4%BB%B6-01%E6%8C%89%E9%92%AE+%E8%A1%A8%E6%A0%BC+%E8%A1%A8%E5%8D%95+%E5%85%B6%E4%BB%96%E6%8E%A7%E4%BB%B6/preview.png>) | 选取实际控件与状态；核对按钮主次、标签或表格行内对齐。 | 示例文字、数据和默认值依业务。 | [示例](../../iris-ui/templates/bs/controls.html?theme=pure) |
| 控件-02布局 | [明确文字＋构件参数：面板、导航、弹窗及渐变](<layout-and-navigation.md>) | `d523716c-e099-40e8-afdc-ad98a5988fd9` | [数据](<../../../vendor/imedical-ui-standards/pure-controls/res/%E6%8E%A7%E4%BB%B6-02%E5%B8%83%E5%B1%80/data.js>) · [原图](<../../../vendor/imedical-ui-standards/pure-controls/res/%E6%8E%A7%E4%BB%B6-02%E5%B8%83%E5%B1%80/preview.png>) | 选择对应的面板、导航或弹窗构件，核对边界、标题图标与有效背景。 | 仅比较相同构件及有效变体。 | [示例](../../iris-ui/templates/bs/controls.html?theme=pure) |
| 控件-03HOS组补充控件 | [补充构件/状态：按实际涉及控件取用，编辑器操作不转规则](<page-patterns-and-supplementary.md>) | `0ae03907-eaf0-48b5-a7cd-1a5a40517451` | [数据](<../../../vendor/imedical-ui-standards/pure-controls/res/%E6%8E%A7%E4%BB%B6-03HOS%E7%BB%84%E8%A1%A5%E5%85%85%E6%8E%A7%E4%BB%B6/data.js>) · [原图](<../../../vendor/imedical-ui-standards/pure-controls/res/%E6%8E%A7%E4%BB%B6-03HOS%E7%BB%84%E8%A1%A5%E5%85%85%E6%8E%A7%E4%BB%B6/preview.png>) | 按所用补充控件核对收展、选择与内容可达性。 | 控件数量与流程按业务，跨风格先查各自图层。 | [示例](../../iris-ui/templates/bs/controls.html?theme=pure) |

画板及预览尺寸、globalBounds、逐画板导出时间见 manifest 的本包记录；布局为1920×1080，控件展示板有不同尺寸，整板不能直接像素差比较。

### pure-layouts

- 原目录：【纯净】布局标注-2025.10.15
- 内部标题：2025.07.28-纯净风格-控件+布局
- 包 GUID：`ace0223a-1464-4757-8764-1c7610c4fac1`；画板数：14；artScale：1
- 包清单：[res/data.js](<../../../vendor/imedical-ui-standards/pure-layouts/res/data.js>)

| 画板 | 证据性质与覆盖去向 | 画板 GUID | 底稿与原图 | 首版对照 | 业务可变项 | HISUI 示例 |
|---|---|---|---|---|---|---|
| 布局-12右侧页签  | [组合示例：面板/导航/页签/滚动；按责任层提炼结构](<layout-and-navigation.md>) | `80f7b4a5-2e05-4492-a6e4-ba8cbb47a58f` | [数据](<../../../vendor/imedical-ui-standards/pure-layouts/res/%E5%B8%83%E5%B1%80-12%E5%8F%B3%E4%BE%A7%E9%A1%B5%E7%AD%BE/data.js>) · [原图](<../../../vendor/imedical-ui-standards/pure-layouts/res/%E5%B8%83%E5%B1%80-12%E5%8F%B3%E4%BE%A7%E9%A1%B5%E7%AD%BE/preview.png>) | 核对右侧页签、选中态与左方内容边界。 | 方位按该变体，名称按业务。 | [示例](../../iris-ui/templates/bs/navigation.html?theme=pure&variant=right-tabs) |
| 布局-02标准查询页面 | [组合示例：查询/操作/表格/分页；间距另有PDF兼容条款](<layout-and-navigation.md>) | `fb1a8f86-8061-4bb1-934d-eac47eeeeb3c` | [数据](<../../../vendor/imedical-ui-standards/pure-layouts/res/%E5%B8%83%E5%B1%80-02%E6%A0%87%E5%87%86%E6%9F%A5%E8%AF%A2%E9%A1%B5%E9%9D%A2/data.js>) · [原图](<../../../vendor/imedical-ui-standards/pure-layouts/res/%E5%B8%83%E5%B1%80-02%E6%A0%87%E5%87%86%E6%9F%A5%E8%AF%A2%E9%A1%B5%E9%9D%A2/preview.png>) | 面板标题、查询条件和表格分区；沿查询、表级操作、当前行、分页逐区核对。 | 筛选行数、业务列、按钮数量按任务；两风格间距按明确兼容条款。 | [示例](../../iris-ui/templates/bs/query.html?theme=pure) |
| 布局-03系统级标签页+多面板页面 | [组合示例：面板/导航/页签/滚动；按责任层提炼结构](<layout-and-navigation.md>) | `998b3fb0-919a-4dce-a035-31d783045d03` | [数据](<../../../vendor/imedical-ui-standards/pure-layouts/res/%E5%B8%83%E5%B1%80-03%E7%B3%BB%E7%BB%9F%E7%BA%A7%E6%A0%87%E7%AD%BE%E9%A1%B5+%E5%A4%9A%E9%9D%A2%E6%9D%BF%E9%A1%B5%E9%9D%A2/data.js>) · [原图](<../../../vendor/imedical-ui-standards/pure-layouts/res/%E5%B8%83%E5%B1%80-03%E7%B3%BB%E7%BB%9F%E7%BA%A7%E6%A0%87%E7%AD%BE%E9%A1%B5+%E5%A4%9A%E9%9D%A2%E6%9D%BF%E9%A1%B5%E9%9D%A2/preview.png>) | 辨认宿主页签与内容面板，核对滚动和当前标签。 | 页签数量、面板内容依任务。 | [示例](../../iris-ui/templates/bs/navigation.html?theme=pure&variant=tabs) |
| 布局-04多面板页面 | [组合示例：面板/导航/页签/滚动；按责任层提炼结构](<layout-and-navigation.md>) | `7fdf59fd-1a20-43f8-b5f3-f0f823cb5a95` | [数据](<../../../vendor/imedical-ui-standards/pure-layouts/res/%E5%B8%83%E5%B1%80-04%E5%A4%9A%E9%9D%A2%E6%9D%BF%E9%A1%B5%E9%9D%A2/data.js>) · [原图](<../../../vendor/imedical-ui-standards/pure-layouts/res/%E5%B8%83%E5%B1%80-04%E5%A4%9A%E9%9D%A2%E6%9D%BF%E9%A1%B5%E9%9D%A2/preview.png>) | 核对面板边界、相邻留白与各自滚动区域。 | 面板数量及顺序依业务。 | [示例](../../iris-ui/templates/bs/navigation.html?theme=pure&variant=panels) |
| 布局-05固定左菜单+右侧标签页面 | [组合示例：面板/导航/页签/滚动；按责任层提炼结构](<layout-and-navigation.md>) | `1a823527-68ec-4378-b4e8-36e10a98a2fb` | [数据](<../../../vendor/imedical-ui-standards/pure-layouts/res/%E5%B8%83%E5%B1%80-05%E5%9B%BA%E5%AE%9A%E5%B7%A6%E8%8F%9C%E5%8D%95+%E5%8F%B3%E4%BE%A7%E6%A0%87%E7%AD%BE%E9%A1%B5%E9%9D%A2/data.js>) · [原图](<../../../vendor/imedical-ui-standards/pure-layouts/res/%E5%B8%83%E5%B1%80-05%E5%9B%BA%E5%AE%9A%E5%B7%A6%E8%8F%9C%E5%8D%95+%E5%8F%B3%E4%BE%A7%E6%A0%87%E7%AD%BE%E9%A1%B5%E9%9D%A2/preview.png>) | 核对固定左菜单与右侧页签、内容边界。 | 菜单项、权限和路由沿用宿主。 | [示例](../../iris-ui/templates/bs/navigation.html?theme=pure&variant=menu) |
| 布局-06可折叠带三级菜单+分离式标签页+多面板 | [组合示例：面板/导航/页签/滚动；按责任层提炼结构](<layout-and-navigation.md>) | `1df39580-3b31-4ac1-93a2-4a659248c72a` | [数据](<../../../vendor/imedical-ui-standards/pure-layouts/res/%E5%B8%83%E5%B1%80-06%E5%8F%AF%E6%8A%98%E5%8F%A0%E5%B8%A6%E4%B8%89%E7%BA%A7%E8%8F%9C%E5%8D%95+%E5%88%86%E7%A6%BB%E5%BC%8F%E6%A0%87%E7%AD%BE%E9%A1%B5+%E5%A4%9A%E9%9D%A2%E6%9D%BF/data.js>) · [原图](<../../../vendor/imedical-ui-standards/pure-layouts/res/%E5%B8%83%E5%B1%80-06%E5%8F%AF%E6%8A%98%E5%8F%A0%E5%B8%A6%E4%B8%89%E7%BA%A7%E8%8F%9C%E5%8D%95+%E5%88%86%E7%A6%BB%E5%BC%8F%E6%A0%87%E7%AD%BE%E9%A1%B5+%E5%A4%9A%E9%9D%A2%E6%9D%BF/preview.png>) | 对照收展、三级菜单与分离式页签的结构和内容区域。 | 只检查目标工程实际使用的层级。 | [示例](../../iris-ui/templates/bs/navigation.html?theme=pure&variant=tree) |
| 布局-07含按钮的弹窗页面(固定按钮组合） | [组合示例：固定按钮/多按钮；不强制示例尺寸或按钮数量](<tables-and-feedback.md>) | `8fc966d4-37ff-47fa-837b-0e76c2771b50` | [数据](<../../../vendor/imedical-ui-standards/pure-layouts/res/%E5%B8%83%E5%B1%80-07%E5%90%AB%E6%8C%89%E9%92%AE%E7%9A%84%E5%BC%B9%E7%AA%97%E9%A1%B5%E9%9D%A2(%E5%9B%BA%E5%AE%9A%E6%8C%89%E9%92%AE%E7%BB%84%E5%90%88%EF%BC%89/data.js>) · [原图](<../../../vendor/imedical-ui-standards/pure-layouts/res/%E5%B8%83%E5%B1%80-07%E5%90%AB%E6%8C%89%E9%92%AE%E7%9A%84%E5%BC%B9%E7%AA%97%E9%A1%B5%E9%9D%A2(%E5%9B%BA%E5%AE%9A%E6%8C%89%E9%92%AE%E7%BB%84%E5%90%88%EF%BC%89/preview.png>) | 核对标题、可滚动的内容、固定按钮组和关闭入口。 | 按实际操作与可用屏幕确定按钮和尺寸。 | [示例](../../iris-ui/templates/bs/dialog.html?theme=pure) |
| 布局-08纯表格的弹窗页面(多按钮） | [组合示例：固定按钮/多按钮；不强制示例尺寸或按钮数量](<tables-and-feedback.md>) | `7cf6f7ef-5900-4487-86ae-f2949142cac1` | [数据](<../../../vendor/imedical-ui-standards/pure-layouts/res/%E5%B8%83%E5%B1%80-08%E7%BA%AF%E8%A1%A8%E6%A0%BC%E7%9A%84%E5%BC%B9%E7%AA%97%E9%A1%B5%E9%9D%A2(%E5%A4%9A%E6%8C%89%E9%92%AE%EF%BC%89/data.js>) · [原图](<../../../vendor/imedical-ui-standards/pure-layouts/res/%E5%B8%83%E5%B1%80-08%E7%BA%AF%E8%A1%A8%E6%A0%BC%E7%9A%84%E5%BC%B9%E7%AA%97%E9%A1%B5%E9%9D%A2(%E5%A4%9A%E6%8C%89%E9%92%AE%EF%BC%89/preview.png>) | 核对弹窗、表格工具栏、数据和分页各自的边界。 | 操作数量与可用状态按业务。 | [示例](../../iris-ui/templates/bs/grid-dialog.html?theme=pure) |
| 布局-09申请表单录入 | [组合示例：申请分组、底栏；业务字段/行为保持样例身份](<page-patterns-and-supplementary.md>) | `f2f45a67-930b-436e-b90c-c125f2a1e9f0` | [数据](<../../../vendor/imedical-ui-standards/pure-layouts/res/%E5%B8%83%E5%B1%80-09%E7%94%B3%E8%AF%B7%E8%A1%A8%E5%8D%95%E5%BD%95%E5%85%A5/data.js>) · [原图](<../../../vendor/imedical-ui-standards/pure-layouts/res/%E5%B8%83%E5%B1%80-09%E7%94%B3%E8%AF%B7%E8%A1%A8%E5%8D%95%E5%BD%95%E5%85%A5/preview.png>) | 对照录入分组、表单对齐与固定操作栏；长内容时主动作可达。 | 字段、必填、保存流程由业务确定。 | [示例](../../iris-ui/templates/bs/form.html?theme=pure) |
| 布局-10关于页面 | [组合示例：关于信息与语言变体；占位内容不成为业务契约](<page-patterns-and-supplementary.md>) | `5ae21eaf-b679-483f-a7b5-9ff0cbb82a3d` | [数据](<../../../vendor/imedical-ui-standards/pure-layouts/res/%E5%B8%83%E5%B1%80-10%E5%85%B3%E4%BA%8E%E9%A1%B5%E9%9D%A2/data.js>) · [原图](<../../../vendor/imedical-ui-standards/pure-layouts/res/%E5%B8%83%E5%B1%80-10%E5%85%B3%E4%BA%8E%E9%A1%B5%E9%9D%A2/preview.png>) | 核对身份信息、版本信息与说明文案的分组。 | 实际展示字段与系统设置入口由产品和宿主决定。 | [示例](../../iris-ui/templates/bs/about.html?theme=pure) |
| 布局-10关于页面-英文版 | [组合示例：关于信息与语言变体；占位内容不成为业务契约](<page-patterns-and-supplementary.md>) | `148b0946-839c-4f6f-aae3-9175b5a76a21` | [数据](<../../../vendor/imedical-ui-standards/pure-layouts/res/%E5%B8%83%E5%B1%80-10%E5%85%B3%E4%BA%8E%E9%A1%B5%E9%9D%A2-%E8%8B%B1%E6%96%87%E7%89%88/data.js>) · [原图](<../../../vendor/imedical-ui-standards/pure-layouts/res/%E5%B8%83%E5%B1%80-10%E5%85%B3%E4%BA%8E%E9%A1%B5%E9%9D%A2-%E8%8B%B1%E6%96%87%E7%89%88/preview.png>) | 核对英文长文案、版本信息在相同层次下的换行。 | 保留实际语言与翻译。 | [示例](../../iris-ui/templates/bs/about.html?theme=pure&variant=en) |
| 布局-11左侧页签 | [组合示例：面板/导航/页签/滚动；按责任层提炼结构](<layout-and-navigation.md>) | `53b99a0d-0427-4cd8-b80c-ee8810daa12a` | [数据](<../../../vendor/imedical-ui-standards/pure-layouts/res/%E5%B8%83%E5%B1%80-11%E5%B7%A6%E4%BE%A7%E9%A1%B5%E7%AD%BE/data.js>) · [原图](<../../../vendor/imedical-ui-standards/pure-layouts/res/%E5%B8%83%E5%B1%80-11%E5%B7%A6%E4%BE%A7%E9%A1%B5%E7%AD%BE/preview.png>) | 核对左侧页签、选中态与右方内容边界。 | 标签数量与文案按业务。 | [示例](../../iris-ui/templates/bs/navigation.html?theme=pure&variant=left-tabs) |
| 布局-01登录页-01默认 | [组合示例：登录变体；不推广为所有页面的固定比例](<page-patterns-and-supplementary.md>) | `187b72d9-b19c-4df3-aa39-000247486f5a` | [数据](<../../../vendor/imedical-ui-standards/pure-layouts/res/%E5%B8%83%E5%B1%80-01%E7%99%BB%E5%BD%95%E9%A1%B5-01%E9%BB%98%E8%AE%A4/data.js>) · [原图](<../../../vendor/imedical-ui-standards/pure-layouts/res/%E5%B8%83%E5%B1%80-01%E7%99%BB%E5%BD%95%E9%A1%B5-01%E9%BB%98%E8%AE%A4/preview.png>) | 核对默认登录组、介绍内容与品牌区域的关系。 | 产品文案、图像按工程提供。 | [示例](../../iris-ui/templates/bs/login.html?theme=pure&variant=default) |
| 布局-01登录页-02无特色介绍版 | [组合示例：登录变体；不推广为所有页面的固定比例](<page-patterns-and-supplementary.md>) | `221b5113-a780-463c-8d65-69d07953eaaf` | [数据](<../../../vendor/imedical-ui-standards/pure-layouts/res/%E5%B8%83%E5%B1%80-01%E7%99%BB%E5%BD%95%E9%A1%B5-02%E6%97%A0%E7%89%B9%E8%89%B2%E4%BB%8B%E7%BB%8D%E7%89%88/data.js>) · [原图](<../../../vendor/imedical-ui-standards/pure-layouts/res/%E5%B8%83%E5%B1%80-01%E7%99%BB%E5%BD%95%E9%A1%B5-02%E6%97%A0%E7%89%B9%E8%89%B2%E4%BB%8B%E7%BB%8D%E7%89%88/preview.png>) | 核对无特色介绍时登录组的对齐和留白。 | 首页功能、登录字段各自按业务决定。 | [示例](../../iris-ui/templates/bs/login.html?theme=pure&variant=simple) |

画板及预览尺寸、globalBounds、逐画板导出时间见 manifest 的本包记录；布局为1920×1080，控件展示板有不同尺寸，整板不能直接像素差比较。

## 首期覆盖结论

30个画板均已遍历数据与说明文字，规范按五份场景参考及风格差异归并。布局示例保留为结构依据，未由此宣称所有几何值均为明文规范；源预览图用于回查，不等同真实业务页面验收。IHOS天蓝/夜间及其它未收录资料不在本期提炼范围。
