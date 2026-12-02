# iMedicalXC Doctor Commit Report

`imedicalxc-doctor-commit-report` 是医生站信创产品迭代周报插件：确定性采集 + 数据库变更检测 + LLM 语义分析，产出医生站团队的周度提交汇总、变更影响评估与数据库脚本执行提醒报告，并将 1-2★ 低星问题经腾讯文档 MCP 登记到《信创版产品迭代每周问题登记》。

## 插件定位

- 只承载可复用的工作流定义与确定性采集/检测/推送脚本。
- 人员名单、工作站清单、时间窗、输出目录等项目差异写入 `config/commit-report.json`（相对于本插件目录），不硬编码在插件脚本中。

## 使用约束

- 全程只读 git 仓库（log / show），不触发远端上传、编译、数据库写入；唯一例外：低星问题登记经 tencent_docs MCP 写入《信创版产品迭代每周问题登记》。
- 令牌与个人邮箱不入库：QQ 令牌、提交人邮箱、收件人/抄送人一律从环境变量读取（见「环境变量」小节）；`config/commit-report-push.json`、`config/commit-report-state.json` 为本地文件，已被 `config/.gitignore` 忽略，模板为 `commit-report-push.template.json`。
- 评估依赖 `imedicalxc-doctor-business-understanding` 插件做高风险提交的深度链路分析；代码影响取证依赖 `imedicalxc-doctor-codegraph`（步骤 ③.5 先调用 `scripts/query_commit_impact.py` 输出 `code-impact` 证据，再调用 `scripts/query_front_back_chain.py commit-impact` 输出 `front-chains` 界面 / 菜单证据；索引或前端链路库缺失时降级为「无调用图证据」/「无页面入口证据」）。
- 数据新鲜度前置：采集脚本对每个仓库比对采集 ref 与本地远程跟踪引用，落后即中止（不自动 fetch）；前端链路库按源指纹（`meta.source` / `meta.frontChainIndex`）判断提交是否晚于索引覆盖点，`frontIndexFresh=false` 不得写成「无页面入口证据」。
- 常量类变更（docsconfig）不在方法图，步骤 ③.5 对 `/constant/` 路径做「常量 → 消费方法 → 入口 → 页面」反查（`reverseProbe`，confidence=`partial-reverse`）；同需求号多提交按 `unitId` 归并，`uiEntries` 为空的提交注入兄弟证据 `siblingUi`。

## 环境变量（敏感配置，不入库）

维护位置（任一即可；脚本优先读进程环境变量，其次读 `<仓库根>/.qoder/settings.local.json` 的 `commitReport.env`）：

| 变量 | 必需性 | 用途 |
|---|---|---|
| `COMMIT_REPORT_QQBOT_TOKEN` | QQ 推送必需 | QQ 机器人 API 访问令牌；缺失时 `push-qq-bot.js` 报错并打印维护位置 |
| `COMMIT_REPORT_REPORTER_EMAILS` | 可选 | 提交人姓名→邮箱 JSON 映射，用于 git 作者邮箱匹配；缺失时仅按姓名/别名匹配 |
| `COMMIT_REPORT_EMAIL_RECIPIENTS` | 可选 | 逗号分隔收件人，覆盖实时解析 |
| `COMMIT_REPORT_EMAIL_CC` | 可选 | 逗号分隔抄送人，覆盖实时解析 |

## Skill 路由

- 汇总工作流入口：`skills/imedicalxc-doctor-commit-report/SKILL.md`

## 内置脚本

- `scripts/config-env.js`：运行期敏感配置解析工具。`getEnv` / `requireEnv` / `getJsonEnv` 优先读进程环境变量，回退 `.qoder/settings.local.json` 的 `commitReport.env`；缺失时输出统一的「维护位置」提示（shell 或 settings 的 commitReport.env，详见 SKILL.md）。
- `scripts/render-report.js`：确定性报告渲染器。读取同目录 `raw-commits` / `classification` / `evaluations` / `db-changes`（`code-impact` / `front-chains` 可选，用于校验调用图与界面证据计数），渲染 `commit-report-<label>.md` 第一至第六章；渲染前做结构化校验——哈希三方对账、工作站与枚举合法性、评估必填字段、`impactRatingStage`（preliminary / final）与 `impactRatingInitial` 合法性、四段测试建议、低星具体问题、门急诊应急工作站 2★ 上限、调用图与界面证据计数一致性；初评阶段在第一章标注评级时点、第三章评级行带「（初评）」并在第四章注明「归档即登记、回评后回写」；错误 `exit 1` 且不写文件，告警打印后继续渲染。`--label` 必填，`--generated-at` 固定生成时间，`--output-dir` 改输出目录，`--config` 换配置，`--no-preserve-registration` 不保留已有第七章；默认重渲染自动保留步骤⑥写入的「七、低星问题登记」。
- `scripts/build-issue-rows.js`：读取某期 evaluations.json，筛出 1-2★（rating ≤ 2）条目（登记阈值是质量星级，不以 `impactRatingStage` 作为前置闸门——初评期照常登记，且登记行不留任何评级时点标记，备注列留给负责人填处理结果），渲染《信创版产品迭代每周问题登记》9 列标准行值（含负责人=提交人、完成状态=未完成）；条目含 `issueItems`（多个独立问题的逐项明细，由评估环节产出）时按问题拆为多行，同一提交多行共享同一「提交」值，输出 `issue-rows-<label>.json`（含 fileId/sheetId），供 Agent 经 tencent_docs MCP 按「提交」列短哈希去重后批量写入。回评定档后由步骤 ⑨ 按短哈希回写本期行（维持低星→不变；上调超过 2★→改星级并在备注标「撤销跟踪」；新增问题→补行）。
- `scripts/build-eval-packs.js`：确定性切包器（周报分类 / 评估的子 Agent 输入）。`--kind classification` 把窗口内全部提交按 `config.batching.classificationSize`（默认 30 条/包）切成分类包；`--kind eval` 只为【流程修改 / 业务调整】提交按 `evalSize`（默认 9 条/包）切评估包，包内合并分类草案、diffstat、关键 diff 摘录（≤`maxDiffLines` 行）、调用图证据摘要（入口 / 调用方 / 契约计数 / 常量反查 / 兄弟证据 / `riskFlags` 高风险二三类机械触发）与界面证据摘要，超限按梯度裁剪到 ≤`maxPackBytes`（默认 40KB）。输出 `classify-packs|eval-packs/batch-NN.json` + `index.json`；主 Agent 只读控制台摘要与索引，不读原料大文件。
- `scripts/eval-pack-lib.js`：切包与校验共用的确定性工具（参数解析、配置与目录解析、需求号归并、证据计数与 render-report 同口径、前端链路库覆盖点判定）。
- `scripts/validate-evals.js`：子 Agent 片段的确定性校验与合并。`--kind classification` 校验哈希覆盖 / 枚举后合并 `classification-<label>.json`；`--kind eval` 校验必填字段、星级、四段式测试建议、低星具体问题、门急诊应急 2★ 上限与页面防编造（引用的 `.html` 必须出现在评估包证据中），按 `code-impact` / `front-chains` 现算注入 `impactEvidence` 与 `ui` 计数、按 `riskFlags` 补 `highRiskAuto`，合并 `evaluations-<label>.json`（`mergedBy=validate-evals`）。校验失败批次退回重跑，`--allow-degraded` 留档并告警。
- `scripts/collect-commits.js`：遍历 src/ 下 20 个子仓库，按时间窗 + 11 人白名单过滤并排除 merge，输出 `raw-commits-<label>.json`（UTF-8 无 BOM）。`--label` 显式指定期号（缺省取 since 所在月份 `YYYY-MM`），采集源取 config `ref`（默认 `origin/master`）。采集前做新鲜度 preflight（逐仓库比对 ref tip 与本地远程跟踪引用，落后即中止；`--allow-stale` 显式放行），结果写入 `meta.freshness` / `meta.sourceStale`；每条提交带 `unitId`（需求号归并键），`meta.units` 汇总同需求多提交。提交人邮箱从 `COMMIT_REPORT_REPORTER_EMAILS` 补充，不入库。
- `scripts/detect-db-changes.js`：扫描 Java 提交 diff，检测四类数据库脚本执行提醒——PO 数据结构修改、新增系统标准配置（ST_CODE + 配置项）、新增系统标准提醒（HisBusinessException 字典表提醒码，含常量链、`其他常量 + "字面量"` 拼接式与静态导入/通配静态导入的跨类跨仓库解析）、新增代码表缓存配置（DocCacheUtils PO 首次使用；非首用的复用调用归入 `cacheReuses` 仅存档、不计入提醒；两类缓存记录均解析 PO 的 `@TableName` 表名，供按表名维护的代码表缓存管理使用），输出 `db-changes-<label>.json`。
- `scripts/push-qq-bot.js`：QQ 机器人推送适配器（NapCat/OneBot HTTP API）。读取报告 Markdown 与同目录 `db-changes-<label>.json`，发送开场、提交人分布、数据库脚本执行提醒（四类计数 + 明细 + 执行方案推荐 + 试用阶段说明「当前为试用运行阶段，更新阶段出现疑问可联系变更负责人咨询」，PO 改走腾讯文档 DDL 登记表格、其余三类经信创标准环境维护）、低星问题清单（@提交人）、问题处理提醒（两类并集：经本机 tencent-docs MCP 只读《信创版产品迭代每周问题登记》得到的「表内待更新」行，与同目录 `evaluations-<label>.json` 中 `rating ≤ 2` 且短哈希未登记的「本期未登记」条目（按 `issueItems` 逐问题计一条，缺该文件时回退报告第四章）；按负责人去重 @ 并附未登记条数；两类合计为 0 才跳过，读表失败仍发未登记部分并标注）后上传报告文件。支持 `--only=<段>` 分段推送（opening/distribution/db/issues/pending/closing/upload，默认全部）与 `--dry-run` 预览（仅打印不发送；试运行演练/补推用）。配置见本地 `config/commit-report-push.json`；访问令牌取环境变量 `COMMIT_REPORT_QQBOT_TOKEN`，缺失时报错并提示维护位置。
- `scripts/build-db-email.js`：从 `db-changes-<label>.json` 生成功能及数据变更通知邮件正文，双份输出——`db-change-email-<label>.html`（发送用正式排版 HTML，全部内联样式）与 `db-change-email-<label>.md`（Markdown 存档）。正文含「背景与目标」（背景/目标/阅读说明，说明推演范围仅作为项目组已有测试用例的补充）、第一章功能变更影响（含本期数量与评级分布；子章节格式，每条含岗位工作站/功能模组/需求类型/提交人/仓库/改造功能点/测试方式建议 7 项标注，测试方式建议取自 evaluations JSON 的 `testSuggestion` 字段——由 LLM 在步骤④评估时基于 diff 实际改动生成；评级说明按 evaluations 的 `impactRatingStage` 追加「初评 / 已定档」时点）与第二章数据变更（2.1 变更明细表 + 2.2 操作说明四子章节）。可选 `--note=<文本>` 在正文顶部插入高亮「更正说明」、`--subject-suffix=<文本>` 给标题加后缀（重发更正版用）；可选 `--evaluations=<evaluations-<label>.json>` 启用第一章；可选 `--classification=<classification-<label>.json>`（缺省自动读同目录同名文件）让岗位工作站以分类产物为准，缺失该提交时回退仓库映射并告警。邮件经邮箱 MCP `send_email` 发送（标题固定「信创版功能及数据变更通知」，`body` 取 html 文件全文、`html` 为 `true`；改标题时把改过 subject 的配置副本经 `email-send-via-stdio.py --config` 传入，不改共享配置）；收件人/抄送人由 `scripts/resolve-email-recipients.py` 在发送前动态解析并写回本地 `commit-report-push.json` 的 `email.recipients` / `email.cc`（该文件不入库）；也可用 `COMMIT_REPORT_EMAIL_RECIPIENTS` / `COMMIT_REPORT_EMAIL_CC` 直接指定。
- `scripts/build-impact-table.js`：独立功能变更影响表生成器。读 evaluations JSON + raw-commits JSON + `config/it-shape-mapping.json`（IT形态汇总.xlsx 提取的映射数据），输出 `impact-table-<label>.html`（邮件附件用）。测试方式建议列取自 evaluations 的 `testSuggestion` 字段（LLM 生成），缺失时显示「（待评估环节补充）」；评级说明按 `impactRatingStage` 追加「初评 / 已定档」时点。
- `scripts/resolve-email-recipients.py`：发送数据变更通知邮件前解析收件人/抄送人。收件人取腾讯文档【信创版HIS数据库升级脚本汇总表格】「脚本执行负责人」页签「负责人邮箱」列去重（OpenAPI：`GET /sheetbook/v2/{bookID}/sheets-info` + `GET /spreadsheet/v3/files/{fileID}/{sheetID}/{range}`）；抄送人取网易企业邮 CardDAV 通讯录「信创-研发-医生站」「信创-研发-监督人」分组（Apple 风格 group 卡片）成员邮箱去重。数据源与列位置见 `email.recipientSource` / `email.ccSource`；凭据运行时从环境变量或本机 Qoder 设置读取，不落盘脚本与配置。收件人/抄送人可用 `COMMIT_REPORT_EMAIL_RECIPIENTS` / `COMMIT_REPORT_EMAIL_CC` 直接指定（优先于实时解析）。
- `config/standard-config-entry.json`：stCode → 系统标准配置维护入口映射（环境、页面 `bsp/prdlinemodule/html/standard.type.mgr.html`、菜单「基础配置 > 系统标准配置」、`known` 具体模块路径），供评估步骤 ④【联调】段对配置类提交补维护入口；未命中的 stCode 用 `fallback` 通用路径。
