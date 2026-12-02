---
name: hisui-widget-index
description: HISUI 固定提交快照的控件与 JavaScript 源码索引，用于确认控件选型、API 参数、框架行为和自动翻译边界
task-affinity: [iris, frontend, hisui, reference, source-code]
tags: [HISUI, frontend, widget, coding-reference, source-code, line-number]
category: frontend
related:
  - ../rules/iris_coding_frontend.md
  - hisui-style-index.md
createdAt: 2026-04-24
updatedAt: 2026-12-01
---

# HISUI 前端编码参考与源码索引

本文用于日常 CSP / JavaScript / HISUI 前端开发。遇到控件选型、参数取值、继承关系、框架行为或框架文本处理边界不确定时，先查本索引，再按行号读取 JavaScript 源码确认。主题样式、语义 class、图标和多语言视觉资源改查同级 `hisui-style-index.md`。

| 项目 | 值 |
|---|---|
| **源码文件** | `.agents/vendor/hisui/dist/js/jquery.hisui.js` |
| **快速跳转** | 读取源码时按行号 slice，通常 `limit=100~200` |
| **校验日期** | 2026-12-01；固定提交 `8fe1070c0aa169595ce9de906686274f4a0505b5` |
| **当前版本与行号** | `.agents/vendor/hisui/upstream.json`、`.agents/vendor/hisui/source-index.json` |

> 搜索时优先用 `.fn.控件名`、`.messager` 等稳定入口；jQuery 局部别名和行号随构建变化。表中行号只适用于上述提交，快照升级后以 source-index.json 与实际源码重新定位。

目标 HIS 可能加载不同的主库、主题和应用层 helper。先核对页面实际脚本与文件摘要，再选择兼容 API；当前上游主库未提供 `$.fn.getValue`，DataGrid editor 取值用其 `actions.getValue(editor.target)`，不得用 harness shim 将应用层 helper 的缺失算作真实客户端通过。

## 前端编码指南

- 弹窗和流程确认优先使用 `$.messager.alert()`、`$.messager.confirm()`、`$.messager.confirm3()`、`$.messager.prompt()`、`$.messager.progress()`，避免手写不一致的弹窗 DOM。
- 轻量成功、失败、校验提示优先使用 `$.messager.popover()`；`type` 仅支持 `info/success/alert/error`。
- 表格列表优先查 `datagrid` / `treegrid`；涉及属性编辑、树形结构、分页和大数据渲染时，先确认继承关系和独立插件能力。
- 下拉选择按数据形态选控件：普通列表用 `combobox`，树形用 `combotree`，表格用 `combogrid`，业务查找下拉优先确认 `lookup`。
- 普通按钮使用 `linkbutton`；下拉菜单按钮使用 `menubutton` / `splitbutton`；右键或下拉菜单使用 `menu`。
- 表单输入按控件体系选型：校验用 `validatebox`，数字用 `numberbox` / `numberspinner`，日期时间用 `datebox` / `dateboxq` / `timeboxq`，文件用 `filebox`，布尔值用 `checkbox` / `radio` / `switchbox`。
- 不确定参数、事件名或返回值时，以本地 HISUI 源码为准，不按 EasyUI 文档或记忆推断。

## 2026-12-01 快照变化

- DataGrid 的 `autoRowPadding` 默认 `true`；`nowrap:false` 时自动添加 `datagrid-body-padding7`，pure/vben 增加单元格上下内距。需要保持原行高时先核对目标样式，再按实际需求设置 `autoRowPadding:false`。
- `$.messager.confirm` 支持 `{title,msg,icon,width,fn}` 对象参数；既有位置参数仍可用，长内容窗口按内容高度显示。
- `hstep` / `vstep` 新增 `direction`（水平 `ltr/rtl`、垂直 `ttb/btt`）与 `onBeforeSelect`；返回 `false` 可阻止实际步骤切换。
- `tabs.notTrans` 默认 `false`；设为 `true` 后标题更新保留原文。`timespinner` / `timeboxq` 调整左右方向键按时分秒段选中。
- lookup 的 `toolbar/btoolbar` 与 `selectRowRender` 联用高度预算、slider 禁用滑槽操作和窗口拖拽边界有修复；升级时按目标页面组合回归。
- 上游 jQuery 1.11.3 包保留版本标识并包含定向安全补丁；上游明确未修 CVE-2020-11022，不以版本字符串或快照通过认定全部漏洞已修复。

## 常见 API 陷阱

- 当前快照的 `layout("resize")` 忽略第二个尺寸对象（按 source-index 的 layout 定位 `$.fn.layout.methods.resize`）。非 fit 布局的宿主内容宽度改变时，先按所属容器口径设置 layout 元素宽度，再调用 `layout("resize")`；panel/dialog 的 resize 参数契约不能直接套到 layout。

- `$.messager.popover()` 的 `type` 仅支持 `info/success/alert/error`。
- `$.messager.alert()` 的 `type` 支持 `warning/question/error/info`。
- `popover` 有两套入口：`$.messager.popover()` 是消息提示；`$(selector).popover()` 是基于 `webuiPopover` 的元素弹出提示。
- 带 `~` 或“搜索定位”的行号不是稳定 API 入口，使用前必须重新搜索源码确认。
- 历史文件可能存在编码显示问题，编辑前确认实际编码，避免整文件重写造成无关 diff。

## 源码目录结构

```text
.agents/vendor/hisui/
├── dist/
│   ├── js/jquery.hisui.js        ← 主 JS，控件 API 定义在此
│   └── css/                      ← 样式与图标资源
│       ├── hisui.css / hisui.lite.css / hisui.lightblue.css
│       ├── hisui.pure.css / hisui.vben.css
│       └── icons/、locale/、images/
└── dist/plugin/                  ← datagrid 等独立增强插件
```

## 一、布局与容器

| 控件 | 定义行 | defaults | 继承关系 | 编码用途 |
|---|---:|---:|---|---|
| **panel** | 4635 | 4773 | 基类 | 基础面板容器，大多数容器控件的父类 |
| **window** | 5231 | 5308 | → panel | 浮动窗口 |
| **dialog** | 5441 | 5489 | → window | 对话框，常用于业务表单和二级操作 |
| **layout** | 8141 | 8208 | — | 五区布局（north/south/east/west/center） hisui-layout region 编写顺序必须是 north → south → east → west → center|
| **accordion** | 6337 | 6414 | — | 折叠面板 / 手风琴 |
| **tabs** | 7321 | 7463 | — | 标签页 / 选项卡 |

## 二、数据展示与表格

| 控件 | 定义行 | defaults | 继承关系 | 编码用途 |
|---|---:|---:|---|---|
| **datagrid** | 13743 | 15127 | → panel | 核心表格控件，列表、维护页、统计页优先确认 |
| **propertygrid** | 15399 | 15589 | → datagrid | 属性编辑表 |
| **treegrid** | 16385 | 17052 | → datagrid | 树形表格 |
| **pagination** | 2229 | 2295 | — | 分页栏 |
| **tree** | 3322 | 3619 | — | 树形控件 |

### Tree 节点与连线模式

普通层级树由原生 `tree-folder` / `tree-folder-open` / `tree-file` 区分分支与叶节点；展开命中区 `tree-hit`、复选框及标题图标是不同对象。已启用公司 UI 规范时，图标语义查[公司图标规范](../../imedical-ui/references/forms-and-actions.md#图标及业务确认)，图片、字体与状态取实际主题资源，不把普通节点图标推广到专用菜单或业务树。

当前 vendor 的 `tree.defaults` 为 `lines:false`、`autoNodeHeight:false`；先核对任务是否需要连线和变高节点，不能为恢复文件夹图标就一律关闭连线。源码 `view.render`（3559–3595 行）在两者均为 true 且测得标题高度大于 0 时生成 `tree-icon-lines`，走主题的连线图标模式；该分支不拼接节点 `iconCls`，普通分支才保留它。标注要求普通文件夹/叶图标时，应同时检查初始化 options、生成 DOM、formatter 高度与主题 CSS，再选最小配置；不能只加 `iconCls` 并假定生效。

### DataGrid 独立插件

| 插件文件 | 说明 |
|---|---|
| `dist/plugin/datagrid-cellediting.js` | 单元格点击 / 双击编辑 |
| `dist/plugin/datagrid-detailview.js` | 展开行显示详情 |
| `dist/plugin/datagrid-dnd.js` | 行拖拽排序 |
| `dist/plugin/datagrid-scrollview.js` | 大数据量虚拟滚动渲染 |

## 三、按钮与输入控件

| 控件 | 定义行 | defaults | 继承关系 | 编码用途 |
|---|---:|---:|---|---|
| **linkbutton** | 1926 | 1991 | — | 超链接按钮，支持图标和文本 |
| **validatebox** | 9457 | 9526 | — | 验证输入框基础 |
| **numberbox** | 10093 | 10189 | → validatebox | 数字输入框 |
| **spinner** | 10855 | 10962 | → validatebox | 微调器基类 |
| **numberspinner** | 11005 | 11059 | → spinner + numberbox | 数字微调器 |
| **timespinner** | 11299 | 11370 | → spinner | 时间微调器 |
| **searchbox** | 9156 | 9257 | — | 搜索输入框 |
| **filebox** | 22076 | 22156 | — | 文件选择框 |
| **switchbox** | 21171 | 21257 | — | 开关切换 |
| **checkbox** | 21446 | 21581 | — | 复选框美化 |
| **radio** | 21804 | 21946 | — | 单选框美化 |
| **slider** | 20129 | 20218 | — | 滑块 / 滑动条 |
| **triggerbox** | 23491 | 23584 | — | 触发按钮文本框 |
| **imedisabled** | 25204 | 25233 | — | 禁用 IME 输入法 |
| **label** | 26212 | 26238 | — | 表单标签增强 |

## 四、下拉组合框族

继承链优先按 `combo → combobox / combotree / combogrid / datebox` 理解；HISUI 增强查找类优先确认 `comboq` 和 `lookup`。

| 控件 | 定义行 | defaults | 继承关系 | 编码用途 |
|---|---:|---:|---|---|
| **combo** | 17589 | 17732 | — | 下拉组合框基类 |
| **comboq** | 22537 | 22691 | — | HISUI 增强版 combo 基类 |
| **combobox** | 18267 | 18401 | → combo | 下拉列表选择 |
| **combotree** | 18596 | 18685 | → combo + tree | 树形下拉 |
| **combogrid** | 18936 | 19011 | → combo + datagrid | 表格下拉 |
| **combogridmult** | 26450 | 26518 | → combo + datagrid | 多选表格下拉 |
| **datebox** | 19419 | 19468 | → combo | 日期选择 |
| **datetimebox** | 19751 | 19803 | → datebox | 日期时间选择 |
| **dateboxq** | 24193 | 24250 | — | HISUI 增强版日期选择 |
| **timeboxq** | 24941 | 25105 | — | HISUI 增强版时间输入 |
| **lookup** | 23114 | 23161 | → comboq + datagrid | 数据查找下拉 |
| **keywords** | 23303 | 23382 | — | 关键词标签云选择 |

## 五、消息提示系统

`$.messager` 入口在第 5750 行。业务提示、确认和进度遮罩优先使用该体系。

| 方法 | 定义行 | type 可选值 | 编码用途 |
|---|---:|---|---|
| **show** | 5751 | — | 显示自定义消息提示框 |
| **alert** | 5779 | `warning/question/error/info` | 警告或信息弹窗 |
| **confirm** | 5812 | — | 双按钮确认（OK / Cancel） |
| **confirm3** | 5845 | — | 三按钮确认（OK / No / Cancel） |
| **prompt** | 5872 | — | 输入提示弹窗 |
| **progress** | 5875 | — | 进度条遮罩 |
| **popoverSrcMsg** | 5922 | `info/success/alert/error` | popover 内部实现 |
| **popover** | 6013 | `info/success/alert/error` | 轻量气泡提示 |

### `$.messager.popover()` 关键参数

```js
$.messager.popover({
    msg: '',           // 必填：消息文本
    type: 'success',   // 仅支持 info/success/alert/error
    style: {
        top: 0,        // 空值为垂直居中，数字为距顶像素
        left: ''       // 空值为水平居中
    },
    timeout: 3000,     // 自动消失时间(ms)，>5000 才显示关闭按钮
    showSpeed: 'fast', // 动画速度：fast / slow
    showType: 'slide'  // 动画类型：slide / fade / show / null
});
```

## 六、菜单与交互控件

| 控件 | 定义行 | defaults | 继承关系 | 编码用途 |
|---|---:|---:|---|---|
| **menu** | 8636 | 8743 | — | 右键菜单 / 下拉菜单 |
| **menubutton** | 8853 | 8919 | → linkbutton | 下拉菜单按钮 |
| **splitbutton** | 8940 | 8982 | → linkbutton | 分裂按钮 |
| **menutree** | 25961 | 26023 | — | 菜单树导航，含搜索和折叠能力 |
| **draggable** | 1342 | 1466 | — | 拖拽组件 |
| **droppable** | 1502 | 1544 | — | 放置目标 |
| **resizable** | 1555 | 1750 | — | 调整大小 |

## 七、辅助控件

| 控件 | 定义行 | defaults | 编码用途 |
|---|---:|---:|---|
| **progressbar** | 3733 | 3792 | 进度条 |
| **tooltip** | 3979 | 4050 | 工具提示 |
| **popover** | 22199 | 22264 | 元素弹出提示，基于 `webuiPopover` |
| **calendar** | 10665 | 10724 | 日历面板 |
| **form** | 9932 | 9982 | 表单提交、加载、校验 |
| **hstep** | 24605 | 24653 | 水平步骤条 |
| **vstep** | 24777 | 24825 | 垂直步骤条 |

## 八、全局工具与框架入口

| 名称 | 行号 | 说明 |
|---|---:|---|
| `parser` | 868 | HTML 解析器，自动解析 `data-options` 等 |
| `_remove` | 4071 | DOM 移除辅助 |
| `$.hisui.styleCodeConfig` | 501 | 主题风格配置（default / pure / vben / lite / lightblue） |
| `$URL` | 26642 | 默认 Broker URL：`websys.Broker.cls` |
| `Level` | 26644 | 日志级别枚举（DEBUG / INFO / WARN / ERROR） |
| `Logger` | 搜索定位 | 控制台日志封装，使用前按源码搜索确认 |

## 框架文本处理边界

本节只记录 HISUI 前端编码时需要注意的框架文本处理边界；完整多语言改造规则应由目标工程自己的规则提供。

- `panel` / `window` / `dialog` 等容器标题通常由 HISUI 处理，改造前先查源码确认是否已经调用 `$.hisui.getTrans()`。
- `datagrid` / `treegrid` 列头 `title: "中文"` 默认属于 HISUI 自动翻译文本，通常不改成 `$g("中文")`。
- `$.messager.alert()`、`confirm()`、`prompt()`、`progress()` 等消息文本可能存在 HISUI 框架级文本处理；带变量、HTML 或动态拼接的文案需按目标工程规则判断。
- 含 HTML 标签且会被框架文本处理跳过的 tooltip / popover 文本，按目标工程前端规则处理。
- 即使代码不改，HISUI 自动翻译文本仍应进入翻译表，类型可记录为 `frontend-hisui`。

## 使用示例

```text
查 dialog 参数：       offset=5441  limit=100
查 datagrid 列定义：  offset=13743 limit=200
查 messager.alert：   offset=5803  limit=80
查 popover 实现：     offset=5961  limit=100
查 lookup 默认参数：  offset=23161 limit=120
查 menutree：         offset=25961 limit=120
```

## 维护要求

- 更新本文件时，先用源仓 `vendor/hisui/source-index.json` 和 `dist/js/jquery.hisui.js` 校验关键行号；业务项目读取对应 `.agents/vendor/hisui/` 路径。上游升级流程见 vendor/hisui/AGENTS.md，不能只覆盖旧 JS 或只同步图标。
- 若目标工程保留多个 HISUI 索引副本，需同步更新并校验内容一致。
- 本文件只记录通用 HISUI 前端编码经验和源码入口，不写入服务器、namespace、远程路径、业务页面清单或当前工程绝对路径。
