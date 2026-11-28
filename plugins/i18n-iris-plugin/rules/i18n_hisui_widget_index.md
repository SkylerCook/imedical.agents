---
name: i18n_hisui_widget_index
description: HISUI i18n 自动翻译边界与源码索引，涵盖静态文案和已处理动态消息的展示
task-affinity: [i18n, frontend, hisui, reference, auto-translation]
tags: [i18n, HISUI, frontend, auto-translation, source-code]
category: i18n
related:
  - i18n_coding_frontend.md
  - i18n_extract_frontend.md
createdAt: 2026-04-24
updatedAt: 2026-11-28
---

# HISUI i18n 自动翻译边界索引

本文只记录 HISUI 与 i18n 相关的自动翻译边界和源码确认入口，不作为通用前端编码指南。

执行前先读取 `.agents/config/i18n_project_profile.md`，确认目标工程是否使用 HISUI。

| 项目 | 值 |
|---|---|
| **源码文件** | `.agents/vendor/hisui/dist/js/jquery.hisui.js` |
| **用途** | 确认 HISUI 自动翻译边界，避免重复包裹 helper |

## 核心原则

- HISUI 已自动翻译的文案，编码阶段不再包 `$g()`、`$trans()`、`#(..Get())#` 或其它 helper。
- HISUI 自动翻译文本仍必须进入翻译表，通常标记为 `frontend-hisui`。
- 是否自动翻译不确定时，先查 `.agents/vendor/hisui/dist/js/jquery.hisui.js`，再决定是否改代码。
- 含变量、HTML、动态拼接或框架会跳过的文本，按 `i18n_coding_frontend.md` 判断是否需要额外处理。

## 常见自动翻译边界

- `datagrid` / `treegrid` 列头 `title: "中文"` 默认属于 HISUI 自动翻译文本。
- `panel` / `window` / `dialog` 等容器标题通常由 HISUI 处理，改造前应查源码确认是否调用翻译函数。
- `tooltip` 和元素 `popover` 的具体翻译行为按各自的控件入口确认。

## 消息正文

当前随包 HISUI 的这些 `$.messager` 入口会先将正文交给 `$.hisui.getTrans`，再调用对应的直接展示入口。处理已填入变量的正文时，按[前端编码规则](i18n_coding_frontend.md#已处理动态消息的展示)选用右列，并在目标环境可能使用其他 HISUI 版本时核对实际加载的 API。

| 自动处理正文 | 直接展示正文 |
|---|---|
| `alert` | `alertSrcMsg` |
| `confirm` | `confirmSrcMsg` |
| `confirm3` | `confirm3SrcMsg` |
| `prompt` | `promptSrcMsg` |
| `popover` | `popoverSrcMsg` |

`show` 和 `progress` 也会调用 `getTrans` 处理正文，当前随包版本未提供对应的 `*SrcMsg`。标题仍由窗口或面板自身处理，`alertSrcMsg` 的默认静态标题可继续自动翻译。

`getTrans` 在 `$g` 可用且字符串未命中标签或 `&nbsp;` 判断时会提交整段文本。含这些标记的正文会原样返回。需要 HTML 排版时，先处理可见文案，再按渲染上下文转义并组装 HTML。纯文本动态消息使用已确认的直接展示入口。

## 提取与编码要求

- `datagrid` / `treegrid` 列头保持源语言 `title` 值，不得仅因提取翻译表而改成 `$g("中文")`。
- HISUI 自动翻译文本在提取阶段进入翻译表，类型记为 `frontend-hisui` 或 project profile 指定的等价类型。
- 已确认非 HISUI 自动翻译的静态文本，按 `frontend-extra` 处理。
- 目标语言翻译生成时仍需读取 `i18n_translation_quality.md`。

## 源码确认入口

以下行号只作为当前 HISUI 版本的快速定位线索。使用前应在 `.agents/vendor/hisui/dist/js/jquery.hisui.js` 中重新搜索确认。

| 关注点 | 搜索建议 |
|---|---|
| HISUI 翻译函数 | `getTrans`、`$.hisui.getTrans` |
| datagrid 列头 | `.fn.datagrid`、`title`、`getTrans` |
| treegrid 列头 | `.fn.treegrid`、`title`、`getTrans` |
| messager | `$.messager`、`alertSrcMsg`、`confirm3SrcMsg`、`show`、`progress` |
| popover | `popoverSrcMsg`、`$.messager.popover`、`.fn.popover` |
| tooltip | `.fn.tooltip`、`content`、`getTrans` |

## 禁止事项

- 不把本文件扩展成通用 HISUI 控件选型或前端编码手册。
- 不在本文件写服务器、namespace、远程路径、业务页面清单或当前工程绝对路径。
- 不因 HISUI 文案需要入翻译表，就要求编码阶段重复包翻译 helper。
