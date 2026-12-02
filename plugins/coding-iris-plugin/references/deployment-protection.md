# 开发部署与可选基线保护

已确认 `project` 需求且 `intent-first-on-demand-export` 时先执行[项目按需导出开发协议](project-demand-development.md)，使用部署前同步、复审和冻结发布门禁；标版沿原有分支。该项目分支即使使用 direct 传输，也不跳过 source plan 和生产批准；contextMode 不决定需求类型。

## 默认开发部署（direct）

明确目标环境、文件范围并取得部署授权后，直接使用本地文件更新目标。不要求需求号、Git 基线会话、干净工作区或 fetch/pull；已有明确授权不重复确认。部署仅允许将编译后核对通过的 Storage 回填到本次指定的本地类文件；暂存区和 Git 历史保持不变。

- 后端：`node compile.js --project-root <workspace> --files <project-relative.cls|mac|inc...> --execute`。
- 前端：`node deploy-frontend.js --project-root <workspace> --source-root <frontend> --files <project-relative-files...> --execute`，SSH 信任参数沿用。
- 无 `--execute` 只输出本地计划，不连接服务器。计划输出不代表远端检查已通过。
- 默认 `direct`；显式 `--mode guarded --demand <id>` 启用下文的基线会话和三方合并。兼容旧命令：仅带 `--demand` 或 `--decision` 时仍选择 `guarded`；`--mode direct --demand <id>` 可显式使用 direct。`--decision` 仅限 guarded。

执行前对整批文件完成路径、重复目标、UTF-8、NUL、冲突标记、JS 语法与 Storage 检查，失败不写入。direct 按本地文件更新，不合并部署开始前已有的服务器代码差异；需要保留或合并此类差异时选择 guarded。本地类未包含 Storage 时，先在上传产物中保留服务器 Storage。显式差异按[新增字段条件](#显式-sql-storage-新增字段)核对。

每文件上传前复核本地字节和远端快照，发现检查期间变化立即停止。后端及显式 Atelier 前端使用时间戳条件上传；SFTP 前端使用预期哈希检查和原子替换。上传后回读验证，整批成功后编译；内容未变的后端/CSP 也执行编译以确认当前结果。并发保护不能阻止其它工具在本次部署结束后写入。

### 前端通道选择

项目确认支持 Atelier Web doc 读写后，在私有 `project-env.json` 设置 `web.frontendTransport="atelier"`；部署入口优先复用 Atelier doc 导出、条件 PUT、最终 SHA-256 回读和 CSP 批量编译，无 SFTP/Python 依赖。`--source-root` 显式指定包含 `csp/`、`scripts/`、`css/` 的本地根；目标取 `web.basePath`、`web.cspBasePath`，不复用 SFTP 物理路径。JS/CSS 不触发编译，未变化 CSP 仍编译。

SFTP 是明确选择的 fallback：设置 `web.frontendTransport="sftp"` 并保留已有 SFTP 配置、SSH 信任与 vendor 依赖；旧项目省略该字段保持原 SFTP 行为。未知通道停止，Atelier 认证、时间戳、条件写入、回读或编译失败均停止，不自动切到 SFTP。Atelier 模式拒绝 SFTP 专属 CLI 参数；两条通道均复用既有配置目标核对、TLS 设置、direct/guarded 和夜跑授权边界，不放宽证书校验。

受管 PLAN 的 `deploymentTargets` 取事前本地部署计划中的 `targetId`：后端为实际 Class 文档名，CSP/Atelier 为虚拟文档，SFTP 静态资源使用实际目标路径的摘要标识。执行入口在远端连接前重新解析并与声明集合核对；切换通道或配置需重新预检，不把物理路径或连接事实写入 PLAN/Agent 规则。

Atelier 按 UTF-8 原产物发送 BOM 与换行；服务器若规范化字节使哈希回读不一致，则保持失败结果并核对服务端状态，再决定是否明确改用 SFTP。源仓合成回归不证明具体服务器支持相同的 Web doc 读写语义。

受管夜跑已绑定发布快照时，前后端仍以原源码路径校验仓库归属、Git 基线和远端映射，实际部署字节固定读取快照并逐次核验摘要；后续开发修改不进入本次产物。快照不可回写。编译生成新的 Storage 时只报告原类的回填建议并停止等待源码复审，保留 `remoteCompilation=compiled`，不修改开发工作区或冻结文件；没有快照的旧 run 保持原流程。

输出 `iris-direct-deploy/v1`，包含逐文件状态和编译诊断；只有 `verified` 表示工具验证通过。预检失败或确证未发出的上传恢复耗尽为 `blocked`，编译失败为 `compile-failed`，写入开始后的错误为 `failed-or-unknown`，编译后核对/回填失败为 `storage-sync-incomplete`，携带失败阶段和已处理文件。批次不保证远端事务性，不自动回滚，也不创建持久会话；安全恢复按下节执行，不把整批重新执行当作恢复。业务功能仍需对应验证。

## 失败恢复与授权

失败先暂停后续写入、读取诊断并核实已执行状态。技术失败不使已有授权自动失效：目标环境、文件集合、通道和授权用途未变时，Agent 继续完成授权内的排查与安全恢复，不逐工具重复确认。修复本地代码须已在原任务修改范围内；只要求部署不隐含修改代码。源码变化仍经过原有检查、复审和冻结发布门禁，生产批准不能跨冻结摘要沿用。

`deploy-recovery.js` 为 direct/guarded 的逐文件读取（含编译后回读与发布最终回读）和确证未发出的上传共享每批 **2 次额外尝试**，依次等待 250/1000ms。仅识别连接重置、连接拒绝、临时 DNS 或超时等明确瞬时错误；每次仍经过原通道、source plan 和夜跑期限门禁。回执 `recovery` 保存上限、操作、目标标识、错误码和恢复结果。正常步骤不消耗恢复额度。

- **读取失败**：在当前步骤重读；部分已上传时继续剩余步骤，编译后回读恢复只重读，不重传或重编译。Atelier 必须已有可复用会话；首次响应丢失且未取得 Cookie，或返回 `sessionUncertain` 时停止，不通过重新认证恢复。Cookie 身份与注销核实沿[统一会话](../../../docs/guides/iris-managed-sessions.md)。
- **上传明确未发出**：仅结构化 `beforeSend=true` 且错误属于瞬时故障时，重新比较本地原字节和远端预期哈希，再按原条件上传。本地或服务器变化立即停止。超时、连接断开或回读哈希匹配本身均不能证明旧写请求已结束，不能据此推断“未执行”。
- **明确编译错误**：返回 `compile-failed` 和诊断，Agent 先定位原因；原任务包含修复时可修复后经原入口部署，无需再次请求同范围部署授权。相同输入不重复编译。guarded 保留已上传快照，并将本次状态记为 `compile-failed`，不为已知错误生成未知结果 resume 问题。
- **未知上传或编译结果**：保持停止，先按原准入允许的只读入口核实上传状态和编译结果；源码哈希相同不证明编译成功。503 冷却、未知 owner 和冲突写风险沿 `iris-remote` 恢复协议；普通只读与可证明不冲突的操作可以继续，但不会解除原未知写记录。无法消除的不确定性带已查证据请用户决定；编译请求不自动重放。

503、认证/TLS、并发差异、Storage 语义、源码/冻结变化、预算或公共准入阻断均不自动重试。旧 SFTP 批量 worker 无可证明的瞬时错误及未发出证据，保留停止和逐文件回执，不重启 worker、换通道或整批重跑。独立 `compile-csp` 仍只提交一次编译请求；旧 `writing/failed-or-unknown` 会话不自动迁移为可恢复或成功。

**首次执行之外最多自动重试 2 次，第二次仍失败立即停止本次部署并汇报**：列出失败原因、已完成与未执行步骤、重试次数及待处理事项。额度跨本批操作共享；Agent 不得通过重新执行命令、重建 adapter 或另建批次重置计数，也不自动开始下一轮排障/修复/部署循环。用户后续明确要求继续处理后才开始新一轮，原有未知结果核实、范围及冻结门禁仍适用。

只有需要用户提供配置/权限、扩大范围、覆盖并发修改、决定 Storage/生产内容或处置未消除的未知结果时才提问；达到重试上限则直接停止汇报，不追加“再试一次”式确认。`needs-user-input` 先读取 reason 和私有证据：本地语法等已获修改授权的问题先处理；只有涉及决定 token 或上述人工边界时才呈现问题，保留原 token 校验。

## Storage 预检停止后的处理

`storage-review-required` 保留原有拦截条件。按回执的 `details.cause` 和 `details.hint` 处理：

- `remote-storage-drift` 表示 guarded 读到的远端 Storage 已偏离部署基线。先只读核对远端类、会话基线和最近一次部署回执，查明是否有编译回填或其他变更。再次编译无法消除基线差异。
- `candidate-storage-change` 表示待上传源码的 Storage 变更未通过预检。默认 `%Storage.Persistent` 类新增持久属性时只新增 `Property`，保留既有 Storage，由部署工具编译并核对回填。确认使用 `^` 分段的显式 SQL Storage 时按下节处理。其他类型或无法识别的映射先核对实际存储策略和差异。

## 显式 SQL Storage 新增字段

已有类使用 `%Storage.SQL`（或其 Caché SQL Storage 类型）映射 `^` 分段的全局节点时，在同一个 CLS 中声明新持久化 `Property`，并在既有数据 `SQLMap` 中添加它的 `Data`。映射名取有效 SQL 字段名，属性声明了 `SqlFieldName` 时用其值。根据现有数据与写入逻辑核实可用段号，填写 `<Delimiter>"^"</Delimiter>` 和大于该节点已映射最大段号的 `<Piece>`。历史段号和访问路径随原定义保留。

单独新增一个 SQLMap 索引时，支持既有行 Global 的独立分支：首下标为 0，第二下标为与该 Global 各映射均可区分的固定名称，尾部按原字段顺序完整保留行 ID。可使用字段等值或不等值与字符串常量的简单条件并用 & 连接。上传及编译回读核对映射。源表历史行补建是独立操作；仅有 SQLMap 时，不能假定同名类索引已登记或可传给 %BuildIndices。补建需核对条件命中与排除样本。

部署检查识别同一数据节点内的明确单段映射。新段号须互不重复，既有映射、存储类型、活动 Storage 和全局访问配置须匹配基线。子节点、嵌套分隔符、同一 Global 上存在可能重叠的数据映射等无法证明位置的情况按 `storage-review-required` 停止。direct 以部署前读到的服务器定义核对，guarded 还要求服务器 Storage 与已有会话基线或最近部署快照一致。按需发布继续核对既有冻结源码和服务器基线，合格的映射随已复审产物上传。

## 编译后 Storage 同步

后端 direct/guarded 共用 Atelier doc 回读。上传校验及编译后校验共用成员边界解析，兼容类成员之间及 ObjectScript 方法结束前的空行格式化。方法内部空行、字符串、注释和 XData 保持严格比较。显式 SQL Storage 以字段与段号核对上传及编译回读，支持同一数据节点内 `Data` 的序列化排序和 XML 排版；编译后映射内容变化返回 `post-compile-sql-storage-changed`。已知编译失败后，guarded 使用已验证的实际上传回读继续比较。默认存储继续核对编译器生成的变化。Storage 删除、既有块顺序变化、重复名称及业务代码变化均停止。宏/include 必须保持回读一致。

整批验证通过后，复核服务器快照及全部本地原始字节，将本次明确部署的类同步为已验证的编译后源码，保留本地 UTF-8 BOM 和换行习惯。包括服务器格式化结果、生成的 Storage，以及 guarded 已成功合并并部署的内容。本地源码与服务器内容一致后才报告 verified，普通部署自动完成此步骤。每个文件在原目录创建独占临时文件，替换前再次比较原字节，原子替换后回读，finally 清理本次临时文件。并发修改停止覆盖，文件批次不保证事务性，失败可能已经同步部分文件。

新建持久化类、已有类新增字段、无 Storage 的普通业务类及相同内容重复部署均走同一流程。内容一致时不写本地；部署前 Storage 冲突仍阻断。guarded 保存同步后的 local 和 deployed 快照，供下次增量部署使用，Git 历史和暂存区保持原状。

结果包含 localStorageSync.status/files、逐文件 storageSynced/localSha256（兼容旧字段名，storageSynced 表示已回写编译后源码）；后端 sha256 对应编译后回读内容（规范化 UTF-8 文本），localSha256 对应实际本地字节。direct 编译后核对或回填失败返回 storage-sync-incomplete，remoteCompilation=compiled；guarded 保留 needs-user-input 和未知结果恢复门禁，并报告同样的远端编译与本地同步状态。不得把远端已编译但同步未完成报告为 verified，也不自动重传、重编译或回滚。

编译回执继续用 `compiled` 表示编译响应未报告错误，使用 `documentOutcomes` 表达逐目标证据。能够归属到目标类的原生信息可报告 `regenerated` 或 `up-to-date`，已返回目标错误为 `failed`，资料不足为 `unverified`。这些字段记录编译器所报告的结果，生成产物与业务行为分别验收。修改生成器、include 或其他编译期依赖时，指定受影响的生成产物或真实调用场景，在授权目标回读或实跑。若增量跳过后产物仍旧，沿当前项目授权处理定向重编译，复核生成结果及对应入口，避免只凭编译退出状态确认生效。

受管夜跑仍保留冻结版本门禁：本地回填改变源码指纹时返回 review-pending、deploymentStatus=verified、reason=storage-sync-requires-source-review，并归档回执、挂起交接。需按既有流程复审并重新冻结后继续，不把 Storage 同步伪装为原版本验收，也不自动放宽授权或重置状态。普通部署不增加确认步骤。

已部署工程按正常能力包更新取得脚本和规则；无需配置迁移、会话重建或旧文件清理。旧失败/未知会话仍须按原恢复流程核实，不自动迁移为成功。

## 可选基线保护（guarded）

以下会话、三方合并、人工决定及状态管理仅适用于 guarded。前后端上传共用 deploy-guard.js。服务器合并代码先进入私有部署产物，编译验证通过后按上文同步到本地源码；暂存和提交继续遵守独立授权。

## 建立会话

仅在用户或项目要求 guarded 时建立会话；direct、仅分析或明确不部署的任务不额外建立。已有会话复用，不能为部署重建历史；需求号缺失或基线不明时先通过 Question 确认，不自动 stash/rebase。

在需求修改前执行 `node deploy-guard.js init <GitRoot> <需求号>`：工作区须干净、有 upstream，pull --ff-only 成功后固定基线。已有修改必须由用户确认修改前提交，执行 `init <GitRoot> <需求号> <base-ref> --confirm-baseline`。不得自行把 HEAD 当成修改前版本。

执行部署时自动 fetch；upstream 有未集成更新则停止。用户完成集成并确认后执行 `rebase <GitRoot> <需求号> <新基线> --confirm`。该操作保留首次合并记录及部署快照。

## 部署入口

- 前端：`node deploy-frontend.js --project-root <workspace> --source-root <frontend> --mode guarded --demand <id> --files <project-relative-files...> --execute`，SSH 信任参数沿用。
- 后端：`node compile.js --project-root <workspace> --mode guarded --demand <id> --files <project-relative.cls|mac|inc...> --execute`。
- 一个批次限一个 GitRoot。后端文件顺序为调用方已核实的依赖编译顺序。
- 后端使用既有 Atelier 连接配置及编译能力，源码接口为 doc；未知导出格式停止。宏和 include 必须有可确认的 ROUTINE 声明。
- 原 compile.js 位置参数上传被阻止；缺少需求会话不能回退旧上传路径。
- 无 --execute 不连接服务器。部署之前仍须已有明确用户授权。

服务器等于本地时跳过；等于基线时上传本地；首次其它差异执行三方文本合并。后续以最近成功本地快照和部署产物应用增量。首次合并后远端再次变化停止。每文件上传前再次读取，上传后回读；条件上传能力见下方验证说明，不能阻止其它工具随后写入。

全批合并检查完成后才写入。后端 UTF-8、前端配置编码、NUL、冲突标记和 JS 语法检查内置；部署后按业务范围验证实际读写。Storage 变更按[新增字段条件](#显式-sql-storage-新增字段)核对，远端删除、新增碰撞和无法确定的后端格式进入人工处理。`--decision` 只作用于合并选择，选定产物仍执行 Storage 和语法检查。

## 人工处理

返回 needs-user-input 时，先按[失败恢复与授权](#失败恢复与授权)读取 reason 和私有证据，完成可独立推进的诊断。确实需要人工决定时，使用当前可用且允许本类确认的 Question 工具；工具不可用则简短文字提问。列明 reason、文件、基线和 localHash/remoteHash，说明选项影响；不得自动生成授权决定。

用户明确授权本次重新合并或覆盖后，可创建私有 JSON：`{"action":"merge|overwrite","token":"响应中的 token"}`，通过 --decision 传入。token 绑定需求、环境、文件、基线、本地和服务器内容，版本改变即失效。碰撞、删除若选择覆盖须明确告知会恢复/替换远端文件。默认选项是暂停协调。

安全恢复不适用或耗尽后，写入中断、未核实回读或未知编译结果保留 failed-or-unknown，并持续阻止后续执行。先核对服务器，仍需对新返回 token 明确授权 `{"action":"resume","token":"..."}` 才能恢复。resume 不自动解决冲突或再次覆盖，仍会按文件检查。完整编译回执明确失败的本次新结果按 `compile-failed` 处理；旧 unknown 状态不据此自动解除。

## 状态与清理

记录位于用户主目录 .iris-deploy-state，路径由本地仓库与需求哈希隔离，环境进一步哈希隔离。快照不含连接密码，但含源码，应仅供当前用户访问。缺失/损坏记录停止，不从现有服务器重建；已有记录不能通过重复 init 重置。

会话锁仅保护本机同需求并发。进程中断留下锁时，应确认没有存活部署进程，再由用户授权清理锁，不能自动抢锁。

需求结束执行 `close <GitRoot> <需求号> unused --confirm` 清理正文快照并保留哈希审计。关闭后不得自动重开。部署临时目录在 finally 清理。

Git 提交只依据业务工作区；合并服务器内容后的运行结果应标记为混合产物验证，不代表纯 Git 版本已验收。无后台监控、自动回滚和远端锁。

## 验证

`node --test plugins/coding-iris-plugin/scripts/iris-tools/tests/deploy-guard.test.cjs` 使用临时 Git 仓库与模拟远端。真实服务验证仅限另行授权的独立测试文件/类，不自动上传业务文件。

后端更新携带导出结果 ts 的 IF-NONE-MATCH 条件，不设置 ignoreConflict；实现依据 [InterSystems VS Code ObjectScript 客户端](https://github.com/intersystems-community/vscode-objectscript/blob/master/src/api/index.ts)。前端采用上传前及临时文件上传完成后的目标哈希复核，再原子替换并立即校验最终目标。direct/guarded 共用传输实现，每次执行一条连接；guarded 保留编译后检查。哈希检查与 rename 之间仍有竞争窗口，不能宣称原子条件写入；两者仍不能阻止随后发生的其它工具写入。逐文件结果、耗时和强杀清理边界见[工具说明](../scripts/iris-tools/README.md)。

## Question 能力兼容

部署脚本不调用任何厂商的提问 API。所有停止结果保留 status / reason / details，并增加 question（iris-deploy-question/v1）；choices 使用固定 code、可显示的 label / description，以及 recommendedAction=pause。recommendedAction 仅用于安全建议，不能作为已收到的回答。

| 当前能力 | Agent 行为 |
|---|---|
| 支持选项并允许本类确认 | 按返回 choices 展示。保留 code 与本次工具请求中选项的映射，不把显示序号作为决定代码。 |
| 仅支持文本，或工具禁止授权确认 | 在允许的文本通道说明文件、原因、影响和可选决定，请用户明确回答。 |
| 工具暂不可用 | 使用普通对话提问，不伪造工具结果。 |
| 异步提问 | 让部署保持停止，收到关联本次请求的真实回复后再继续；期间可做独立只读工作。 |
| 非交互任务 | 输出 needs-user-input 后退出，交由调用方展示与恢复。 |

工具的选项上限不足时，只展示本问题相关的选项，或先只读查看再提出具体写入决定；不要为了凑数量把不同后果合并成同一个选项。选项与自由文本冲突、范围含糊或无法判断回复对应哪次问题时，继续澄清。

固定代码：pause（暂停）、inspect（只读查看）、merge（重新合并）、overwrite（覆盖指定文件）、resume（核实未知结果后恢复）。脚本不解析自然语言。Agent 依据本轮明确用户回复生成机器决定，不按关键词、默认项、超时或笼统的“继续”自动推断覆盖授权；具体写入动作及文件已明确的确认可沿用，不反复询问。

pause / inspect 不生成写入授权；即使误传给部署入口也立即停止。写入决定仍使用 {action, token}，可选 schema=iris-deploy-decision/v1；旧格式兼容。token 必须来自本次停止结果，不能按按钮文本生成或复用其他问题的 token。label 可翻译或调整，code 不变。过期或无效决定不回退为自动部署。

没有回复、取消或工具超时，均保持停止。Agent 不自动创建决定文件、不重复调用部署“试试看”；用户完成处理后重新检查。question 不包含工具名称，私有会话也不依赖某个提问工具的会话 ID。兼容性由该协议和 Agent 的能力选择实现，本期不新增厂商 SDK 或工具适配插件。

可用写入选项按停止原因收敛：再次覆盖可重新合并/覆盖；合并冲突只提供查看处理或明确覆盖；未知部署结果只提供核实后的 resume；Git、Storage、编码等问题不提供绕过选项。
