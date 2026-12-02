# BOS 代码更新日志：接口与配置

字段映射来源为 Qtz HIS（`qiupeng.qtz-his` 1.6.69）`dist/extension.js` 的只读行为分析，不是上游正式协议文档；没有复制上游实现代码，上游改版后需要重新核对。

## 适用范围

当前仅标版（`standard`）需求开发需要提交 BOS 代码更新日志。复用项目已确认的需求类型及本次需求事实；BOS 需求号、插件启用或凭据齐全均不能代替标版判定。其它类型（包括 `project`）跳过日志计划、凭据读取、授权请求和提交，日志记为不适用，不列补录待办，也不影响交付完成。类型尚未明确时先核对现有项目配置和上下文，继续独立开发与 Git 交付；确认标版后才进入日志流程。主子需求分别按自身类型判定。

## 实仓 commit 门禁

BOS 代码更新日志只消费已确认实仓目标分支中的真实 commit。先从项目约定或已确认上下文取得实仓与目标 ref，再核对 Git 身份及提交历史；不能把当前修复分支解释为最终目标。linked worktree 的提交仅作为开发来源和恢复点，先按交付流程合入实仓。

每个 select 项必填 `repo`（实仓根目录）、`ref`（完整 `refs/heads/...`）与 `hash`（完整40位提交）。脚本独立核对真实 Git 根、git-dir/common-dir、实仓当前分支及 hash 对目标 ref 的祖先关系；共享对象库能查询到 hash 不代表已合入。路径链接按物理身份解析，普通 submodule 的 gitdir 文件正常支持；linked worktree 路径即使指向已合入提交仍拒绝作为日志来源。

merge/fast-forward 保留原 hash 时从实仓重新核验；cherry-pick/squash 改变 hash 时使用最终实仓 hash。已有有效实仓提交直接复用，不额外制造空提交。none 在调用前记录不适用及原因；parent 仍属有代码交付，引用主实仓提交分别登记。

plan、submit 和导出的写入函数均执行门禁。每条提交都须从 Git 提取至少一个可登记的文件路径，零增删行数的文件仍可登记。未提取到文件时报告仓库和完整 SHA，整次计划或提交在读取日志配置、联网之前停止。核对完整 SHA 后选择包含实际文件改动的提交。

最终写入函数再次读取实仓提交并生成 payload。`submit(input, config, fetchImpl, userCode)` 与 CLI 接受互斥的 `select`、`bindings` 或 `recovery`。Git 选择必须具备实仓 commit 证据，推送沿项目流程独立执行。

旧调用需显式补齐已核实的 ref、实仓路径及最终 hash；保留原回执，已确认成功的不重发，未知结果先核对。目标变化沿交付协议修订范围，不能手改旧授权绕过门禁。

## 命令与配置

从已加载 skill 的真实目录解析 `../../scripts/bos-code-update-log.js` 的绝对路径，以 Node.js >=22.5.0 执行：

```text
node <脚本绝对路径> defaults
node <脚本绝对路径> repos [--workspace <目录>] [--depth <层数>]
node <脚本绝对路径> commits --repo <实仓路径> --ref refs/heads/<目标分支> [--limit <条数>]
node <脚本绝对路径> plan '{"select":[{"repo":"<实仓路径>","ref":"refs/heads/<目标分支>","hash":"<完整提交>"}]}' [--user <Git用户>]
node <脚本绝对路径> submit '{"select":[{"repo":"<实仓路径>","ref":"refs/heads/<目标分支>","hash":"<完整提交>"}]}' --confirm [--user <Git用户>]
```

`defaults` 离线校验本技能配置，只输出来源标记、token 是否已配、关联项目和超时，不返回 token。`repos` 有深度限制，识别 `.git` 目录与 submodule/worktree 的 gitdir 文件，跳过隐藏目录和 node_modules，不跟随目录链接枚举。枚举结果不代表日志资格。`commits` 经实仓与目标 ref 核对后列出该分支最近提交；`plan` 返回 payload 与摘要，不联网。未确认的 `submit` 返回摘要、退出码 1，不发请求。正常结果为 stdout JSON，错误为 stderr 和退出码 1。

配置文件与需求查询共用 `BOS_MCP_CONFIG`，路径和初始化约定见 [共享配置](usage.md)，Key 获取路径与三种凭证的区别见[凭证来源与填写](usage.md#凭证来源与填写)。本技能只读顶层 `bos-code-update-log` 段：

| 字段 | 要求 | 用途 |
|---|---|---|
| `connection` | 公司连接填写 `company` | 从 [公司默认值](company-defaults.json) 的 `codeUpdateLogUrl` 读取地址 |
| `url` | 自定义连接填写，与 `connection` 二选一 | HTTPS 地址，不含用户信息、查询参数或 fragment |
| `token` | 必填，不能为 TODO | `Authorization: Bearer <token>`，与需求查询 token 独立 |
| `linkProject` | 必填，不能为 TODO | 关联研发项目 |
| `timeout` | 可选，默认 30000 | 正整数毫秒数 |
| `enabled` | 可选 | `false` 只禁用本技能 |

`plan` 和 `submit` 均先验证实仓选择，再校验本技能段。`configSource` 为 `private-file:bos-code-update-log`。不读编辑器设置、需求查询凭据或日志专用连接环境变量，不进行配置来源回退。公司地址是组织默认值，不据 URL 路径推断生产/测试用途，实际环境与账号权限分别验证。

## 提交信息与聚合

常规格式由 [demand-commit](../../demand-delivery-plugin/skills/demand-commit/SKILL.md) 维护。首行是 `<type>(<需求号>):<菜单名称>`，正文包含 `修改说明:`。standard 的 `需求描述:` 只用于切分。任一提交缺少需求号、菜单或修改说明时，常规计划停止。独立历史补录按下一节处理。

一次选择明确的实仓 repo/ref/完整 hash；同需求号组成一条 payload，同需求的仓库/提交进入 `Repository`。菜单名称和修改说明按选择顺序分别去重、换行合并，不丢弃后续仓库的说明。重复选择同一仓库提交只处理一次。`UserCode` 来自 `--user` 或首个仓库的当前 Git user.name。

需求处理在全部实仓提交 verified 后自动准备日志，选择映射、独立授权、失败恢复与已确认结果去重以 [bos-demand workflow](../../../workflows/bos-demand.workflow.md#提交后的-bos-代码更新日志) 为准。CLI 的选择内去重只作用于单次调用，不提供服务端幂等或跨次提交去重；不得据此自动重试。plan 与 submit 复用同一选择及明确的提交用户，期间配置或选择变化须重新核对计划。

## 历史提交补录

对已核实的单一标版需求，真实代码提交的原始首行仍能确认归属，但旧格式不完整时，用下列输入运行原有 `plan`。

```json
{
  "recovery": {
    "requirementCode": "12345",
    "select": [
      {
        "repo": "<实仓根目录>",
        "ref": "refs/heads/<目标分支>",
        "hash": "<真实代码提交的完整 SHA>",
        "menuNames": "<已核实的菜单>",
        "modifyDesc": "<已核实的修改说明>"
      }
    ]
  }
}
```

1. 逐仓核实同一需求的真实代码提交。脚本从原消息的标准前缀或旧式「数字编号 空格 标题」首行核对归属。首行编号无法确定、与目标需求不一致，或正文中的 `需求描述:` 编号与首行冲突时停止。仅日志字段不完整的提交填写已核实的菜单和修改说明，字段齐全的提交沿用原消息。已有空提交里的可信说明可以作为资料，其 SHA 可记录在说明中。版本、变更文件和行数从真实代码提交读取。
2. 展示 `plan` 的最终需求号、关联研发项目、完整 SHA、变更统计和说明。仓库摘要通过 `metadataSource` 标出来自原提交的 `git-commit`，或来自已核实材料的 `confirmed-recovery`。`recovery.scopeHash` 绑定 BOS 地址、关联项目、需求号和完整实仓/ref/SHA 集合。
3. 对同一范围检查当前任务或验收回执，并通过权威的 BOS 页面或既有查询渠道核对已登记的版本。已有验收会话继续使用其 `running`、`unknown`、`succeeded` 状态。未决或结果未知时按 [验收回执规则](../../demand-delivery-plugin/references/acceptance-session.md) 核对，保持原状态直到证据足够。
4. 仅在已有本次 BOS 写入授权，并完成最新一次范围完整的查重且无未决请求时，复用同一 `recovery` 运行 `submit --confirm`。传入顶层 `readback`，其中 `scopeHash` 取自本次 `plan`，`evidenceRef` 指向可复核的本次证据。CLI 按下表处理 `status`。

| `readback.status` | 条件与结果 |
|---|---|
| `not-found` | 本次权威回查覆盖同一项目、需求及全部提交，确认没有重复记录或未决请求。允许发起一次 POST。 |
| `succeeded` | 权威回读或已有成功回执确认同一范围已经登记。返回 `alreadySubmitted: true`、`submitted: false` 和 `evidenceRef`。 |
| `unknown` | 有未决请求、部分提交已见或证据无法核实完整范围。停止并核对。 |

工具核对回读的范围标识与字段，查询和证据真实性由调用方核实。每次独立提交前重新查重。请求超时或连接中断后保留原证据并核对 BOS，旧的 `not-found` 只对应当次请求之前的状态。

## 请求与结果

向已配置地址 POST JSON **数组**。每项字段为：

| 字段 | 来源 |
|---|---|
| `TradeCode` | 固定 `1000` |
| `UserCode` | `--user` 或 Git 用户 |
| `RequirementCode` | 提交首行的数字需求号 |
| `MenuNames` / `ModifyDesc` | 原提交的解析与聚合结果，历史补录可提供已核实的缺失说明 |
| `LinkProject` | 本技能的 `linkProject` |
| `Repository[].Project` | origin 路径末段去掉 `.git`，无 origin 时使用仓库目录名 |
| `Repository[].CodeRepositoryVersion` | 完整提交 hash |
| `Repository[].ModifyFiles` | 文件列表，换行分隔 |
| `Repository[].AddLines` / `DelLines` | git numstat 合计，二进制记 0 |

拒绝重定向。HTTP 2xx 且响应对象或非空数组中的每个 `ResultCode` 均为 `000` 才报告成功；非 JSON、缺失结果码、任一失败码均失败。错误与成功结果中的已知 token 脱敏。超时/连接异常不自动重试，可能已有服务端写入，先核对再决定。

`submit --json-errors` 为交付工具提供可解析的 JSON，失败仍返回非零退出码。默认 CLI 保持现有输出。

| `phase` | `outcome` | 下一步 |
| --- | --- | --- |
| `preflight` | `not-attempted` | 本次没有发请求。修正本地输入，或沿用已核实的 `alreadySubmitted` 历史回执。 |
| `submit` | `rejected` | HTTP 401/403 或单项明确业务拒绝。按返回原因处理，保存已取得的证据。 |
| `submit` | `unknown` | 接口结果无法确定。先按需求、项目及提交回读。混合成功/失败的多项响应同样先核对。 |
| `submit` | `succeeded` | 用 `submitted: true` 和 `resultCodes` 记录精确回执。 |

拒绝或未知结果包含已取得的 `httpStatus` 或 `resultCodes`，错误说明已脱敏。未知结果省略 `submitted`，避免把未收到回执误记为未写入。

## 与上游的差异与验证范围

保留上游字段映射和数字需求提交格式。上游编辑器设置改为按技能分段的仓外共享文件；选择范围由明确实仓 repo/ref/hash 决定，必须满足实仓门禁，不限制是否已推送；确认通过 `--confirm`；超时统一 30000ms；多仓不同说明全部保留；提交后不询问或执行 push。

来源工程曾报告该默认地址上的单账号接口样本，不能替代本框架版本的验收。本次回归只使用合成数据、隔离 Git 仓库和 mock HTTP，不连接或写入真实 BOS。Windows/macOS/Linux、Node 22/24 由现有 CI 矩阵执行，配置存在不等于结果通过；真实地址、账号权限及服务端去重策略仍需各自取证。

## 主子需求复用提交

普通select保持原行为。新输入与select互斥：

```json
{"bindings":[
  {"requirementCode":"100","codeOwnerRequirementCode":"100","select":[{"repo":"<实仓GitRoot>","ref":"refs/heads/<目标分支>","hash":"<完整40位主提交>"}]},
  {"requirementCode":"101","codeOwnerRequirementCode":"100","select":[{"repo":"<实仓GitRoot>","ref":"refs/heads/<目标分支>","hash":"<同一个完整主提交>"}]}
]}
```

plan/submit均接受该JSON，不新增命令。Agent只从已确认的主子关系、各自编号和实仓 verified 提交结果构造映射；编号为数字字符串，映射必须使用完整hash。CLI验证真实commit中的需求号等于codeOwnerRequirementCode，缺失或不一致停止，不能只提供任意目标号覆盖解析结果。代码来源未知时保留待处理，不用none掩盖缺证据。

每个目标需求独立生成payload，RequirementCode使用目标编号；Repository的hash/文件/行数及菜单、原修改说明来自同一真实提交，子需求说明附共享主需求和hash。summary额外提供codeOwnerRequirementCode供回执关联。提交说明与历史不改写，BOS页面及服务端接口不改动。

单次调用按目标编号、关联项目、真实Git仓库身份与完整hash去重；linked worktree 来源被拒绝；相同实仓的重复选择去重，不将不同子需求误当重复。关联项目为本次配置中的固定LinkProject。跨次去重继续复用任务/验收回执，不新增全局数据库；已确认成功的不重发，未知结果先核对。共享统计表示复用同一提交，不宣称各子需求独立新增同一批代码。

明确none的条目由调用方先记录代码日志not-applicable及原因，不调用plan/submit、不读取日志凭据。select为空、缺少hash或只有未完成提交仍报错，不等价于无代码。新协议的批次回执需同时保存目标编号、代码所属编号、linkProject和精确select，见[验收批次](../../demand-delivery-plugin/references/acceptance-session.md#主子需求及无代码条目-v2)。
