---
name: imedicalxc-doctor-graylog-tool-kit
description: |
  Graylog 巡检的可复用基础库与薄 CLI（随 imedicalxc-doctor-graylog-error-triage 插件分发）。当需要读取 Graylog 的 ERROR / 慢请求两路日志、把原始条目聚成带 errorHash 的簇、判定归属（本组/基础设施/他组/无关/待定）与处置分类/严重度、或按 logger 与日志文案反查源码 log.* 语句位置时使用。不产出报告、不推送、不维护水位线。
---

# Graylog Toolkit（内嵌 skill）

可复用的 Graylog 巡检工具链：**查询客户端 + 日志解析 + 归属/处置规则引擎 + 薄 CLI**。零第三方依赖，Node >= 18，CommonJS。

只回答四个问题：

1. 怎么从 Graylog 取回 ERROR 与慢请求两路日志；
2. 怎么把原始日志解析成带 `errorHash` 的条目与簇；
3. 每条/每簇归谁（本组 / 基础设施 / 他组 / 无关 / 待定）、来源与处置分类、严重度；
4. 无堆栈簇的 `log.error` 语句在源码哪一行。

水位线、去重状态、报告渲染、通知推送属于消费方职责，不在本库内。

## 硬约束

1. **只读 Graylog**；连接信息只从 IDE mcp.json 或 `GRAYLOG_<ENV>_URL/_TOKEN/_COOKIE` 读取，不复制、不落盘、不回显。
2. 规则数据（组映射、异常类清单、关键词、忽略项）必须放配置；代码里只允许兜底默认值。新增项目差异走配置，不改库代码。
3. 水位线、去重状态、报告渲染、通知推送属于消费方职责，不得塞进本库。
4. 日志语句定位是**文案匹配**，不是堆栈证据；消费方渲染时必须标注口径，命中基础设施仓或代码级别不一致时必须提示。
5. 归属判定不得猜前缀：解析不出组名归 `unknown`，由消费方标「待定」。
6. **落盘内容必须脱敏**：`buildItem` 的 `message` / `fullMessage` 先 `maskSecrets` 再 `pii.sanitize`；脱敏在 `errorHash` 计算之前完成，之后不得再引入原始姓名或号码。

## 目录

| 路径 | 职责 |
|---|---|
| `lib/config.js` | 环境变量与 IDE mcp.json 连接解析；`createContext({ repoRoot, settingsPath })` 注入工程路径 |
| `lib/graylog-client.js` | Views / legacy 两种搜索、异步轮询、分页、ES 10000 窗口切片、ERROR+慢请求两路并集、traceId 邻域、水位线窗口计算 |
| `lib/log-parse.js` | 堆栈/慢请求解析、`errorHash` 簇键、URL 抽取、`source_*` 归一化 |
| `lib/items.js` | 脱敏（`maskSecrets` 凭据打码 + `pii.sanitize` 患者/医护/标识号码替换）、截断、`buildItem`、去重状态清理、原始文件清理 |
| `lib/pii.js` | PII 规则引擎：键名别名、中文标签、姓氏+停用词姓名判定、裸身份证/手机号校验 → 类型占位；`sanitize` 与闸门用的 `detect` 同源，规则可用配置 `pii` 段覆盖 |
| `lib/owner-index.js` | 归属索引：配置声明 ∪ 工作区源码扫描，`classify(item) → ownerKind/ownerGroup/origin/证据等级` |
| `lib/classify.js` | 规则引擎：聚簇、处置分类、严重度、分桶（`groupClusters`），规则全部来自配置 |
| `lib/log-site-locate.js` | 按 `logger_name` + 文案反查源码 `log.*` 语句（缓存可关） |
| `bin/imedicalxc-doctor-graylog-tool-kit.js` | 薄 CLI（JSON 输入输出） |
| `config/schema.json` | 配置 schema；`config/example.config.json` 为可跑样例 |

## 作为库使用

```js
const path = require('node:path');
const toolkit = require('<repo>/.agents/plugins/imedicalxc-doctor-graylog-error-triage/skills/imedicalxc-doctor-graylog-tool-kit');

const ctx = toolkit.config.createContext({ repoRoot: process.cwd() });
const conn = toolkit.config.resolveConnection(ctx, cfg, 'prod');
const window = { from: new Date(from), to: new Date(to) };
const result = await toolkit.client.fetchWindow(conn, cfg.environments.prod, cfg, window);

const items = result.messages.map((m) => toolkit.items.buildItem(m, cfg));
const index = toolkit.ownerIndex.buildIndex(cfg, { repoRoot: ctx.repoRoot });
const clusters = toolkit.classify.buildClusters(items, index, cfg);
const groups = toolkit.classify.groupClusters(clusters, cfg);
const sites = toolkit.logSiteLocate.locateLogSites(cfg, appOnlyClusters, { repoRoot: ctx.repoRoot });
```

规则数据全部来自配置（`ownerGroups` / `severity` / `disposition` / `classify`），代码里只有兜底默认值。换系统复用时只改配置，不改代码。

噪音硬过滤（采集与分类两侧都生效）：`filters.ignoreMessageIncludes` 为消息子串命中即丢弃；`filters.ignoreBusinessErrorLevels` 为统一日志「错误级别为：」中文值命中即丢弃，默认 `["信息"]`，置 `[]` 关闭。

## 作为 CLI 使用

```bash
node bin/imedicalxc-doctor-graylog-tool-kit.js validate-config --config config/example.config.json
node bin/imedicalxc-doctor-graylog-tool-kit.js collect  --config cfg.json --env prod --from 2026-11-22T00:00:00Z --to 2026-11-22T01:00:00Z --out raw.json
node bin/imedicalxc-doctor-graylog-tool-kit.js classify --config cfg.json --raw raw.json --out classified.json --repo-root /path/to/repo
node bin/imedicalxc-doctor-graylog-tool-kit.js locate   --config cfg.json --classified classified.json --raw raw.json --out sites.json
```

- `collect` 不维护水位线，一次调用一个窗口；水位线/去重/报告渲染由消费方负责。
- `classify` 输出 `{ stats, groups: { self, infra, external, unrelated, unknown }, clusters }`。
- `locate` 输出 `{ <errorHash>: { file, line, level, scope, loggerScoped, ambiguous, alternatives } }`。
- 退出码：0 成功 / 1 失败 / 2 配置或连接不可用。

## 消费方

- `imedicalxc-doctor-graylog-error-triage`（本 skill 所在插件）：`scripts/lib/*` 薄转发 + `scripts/config-env.js` 注入 `repoRoot` 与缓存目录；`scripts/collect-errors.js` / `scripts/classify-owner.js` 直接引用本库的客户端、条目构建与分类接口。行为与抽取前逐字节一致（同一份 classified 产物校验通过）。

## 安全边界

- Graylog 只读；不执行任何写操作。
- 输出中的 token、密码、Cookie 等由 `items.maskSecrets` 打码；`items.buildItem` 随后调用 `pii.sanitize`，把患者/医护姓名与住院号、就诊号、身份证、手机号等标识替换为类型占位，**落盘产物即脱敏文本**。`pii.detect` 与 `sanitize` 同源，消费方可直接用它在渲染/外发前做残留闸门。
- 日志语句定位只读本地源码。
- 只读 IDE mcp.json / 进程环境，不回显连接信息。

## 已知边界

- 日志语句定位是**文案匹配**，不是堆栈证据；命中基础设施仓或代码级别与采集侧不一致时，消费方必须在报告里标注。
- 归属扫描依赖本地仓库可读；仓库缺失时退化为配置声明的前缀，不会猜前缀。
- legacy 搜索仅 Graylog 3.x/4.x；配错时自动降级 views 并告警。