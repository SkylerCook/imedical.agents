# 连续验收批次协议

按需使用：已有台账能准确恢复时直接复用；明确批次需要机械校验、多个交付者或跨会话恢复时才创建此索引。正式 run 仍由既有 orchestrator 管理。辅助脚本不执行 Git/BOS，不授予权限，不证明真实服务结果；回执来自实际执行工具和独立核对。

## 建立与定位

一个批次共享一个目标工程内的任务目录，例如 `docs/acceptance/<batch>/`。目录使用项目约定，避开 `.agents`、`.git` 和能力源码。现有 `session.json` 应续接；需求/仓库/动作范围变化需明确核对并另建批次，保留旧回执，不能手改 hash 绕过边界。

在实际 CapabilityRoot 下调用：

```text
node <CapabilityRoot>/plugins/demand-delivery-plugin/scripts/acceptance-session.js --help
node <script> init --directory <task-dir> --input-file <input.json>
node <script> status --directory <task-dir> --id 123
node <script> next --directory <task-dir>
node <script> report --directory <task-dir> --kind accepted
node <script> report --directory <task-dir> --kind delivered --format csv
```

`<script>` 表示上述脚本路径；每个写命令从 `--input-file` 或 `--stdin` 二选一读取 JSON。输入文件按任务临时文件约定保存并收尾清理，也可用工具结构化 stdin 避免 Shell 引号错误。只读命令无需输入。

下方示例用于标版 BOS 批次。按[日志适用范围](../../bos-plugin/references/code-update-log.md#适用范围)判定，非标版使用 `deliveryActions: ["commit", "push"]`，authorize 同样只记录适用动作，脚本会将 BOS 标为 `not-applicable`。混合需求按适用动作分批；旧非标版批次含 bos-log 时，沿本节动作范围变化约定另建当前批次，复用并核验已有 Git 回执、保留旧日志取证，避免重复 Git 写入，当前交付不再等待旧日志。

`init` 输入（路径替换为目标工程事实，仓库文件须精确到相对路径）：

```json
{
  "projectRoot": "<ProjectRoot>",
  "deliveryActions": ["commit", "bos-log", "push"],
  "demands": [{
    "id": "123", "title": "输入框清空后恢复默认值",
    "automatic": {"status": "passed", "evidenceRefs": ["evidence/123.md"], "gaps": ["原生打印未测：需在实际打印环境执行并核对输出"]},
    "repositories": [{
      "key": "frontend", "root": "<CanonicalGitRoot>",
      "remote": "origin", "ref": "refs/heads/dev",
      "files": ["pages/editor.js"]
    }]
  }]
}
```

BOS 批次的 repositories.root/ref 表示已确认实仓和完整目标分支，不能从来源 worktree 推定；ref 在不包含 push 时也必填。`deliveryActions` 明确本批次约定，包含 commit；BOS/push 按真实需要选择，不能根据初始化配置推断授权。用户明确调用 demand-acceptance 开展验收交付时，按技能“调用与授权”复用该批次授权；authorize 保存真实调用原话与适用动作，无需用户重复确认。旧批次保留已有授权范围与限制，恢复不能自动补齐未授权动作。push 必须有明确 remote 和完整分支 ref。同一真实仓库使用一个 key；不同 key/别名不能指向同一仓库。Agent 还应通过现有 Git/Overlay 工具核对实际 common-dir、来源与目标，不以目录字符串代替仓库身份。

## 接收和发布

各命令输入：

| 命令 | JSON 输入与结果 |
|---|---|
| authorize | `{"actor":"user","quote":"<本对话真实授权原话>","actions":["commit","bos-log","push"]}`，绑定本批次 scopeHash；仅记录已存在的授权 |
| decide | `{"id":"123","actor":"user","quote":"<真实验收原话>","status":"passed"}`；可带待验来源 `snapshot`；也支持 failed/deferred，自动证据不会产生人工结论 |
| claim | `{"id":"123","owner":"delivery-a","worktrees":{"frontend":"<ActualWorktree>"}}`；单号唯一交付者，活动写入者不能共用同一 worktree |
| publish | `{"id":"123","owner":"delivery-a"}`；核对 Git 动作授权并取得所涉仓库 commit/push 发布权；BOS 授权在自身 record 阶段检查 |
| record | `{"id":"123","owner":"delivery-a","phase":"commit","status":"succeeded","receipt":{...},"durationMs":1250}`；phase 可选 commit/bos/push，status 可选 running/failed/unknown/succeeded |
| release | `{"id":"123","owner":"delivery-a"}`；未开始提交或恢复 `push/blocked` 后尚未重试时释放，不回退工作区 |
| reconcile-bos | `{"id":"123","owner":"delivery-a","actor":"user","quote":"<核对结论原话>","status":"succeeded","receipt":{...}}` 或 status=not-submitted；用于未知结果的明确核对；已证实成功也可按下文使用 Agent 回读证据 |

真实原话须由 Agent 从人类对话核对，不能把别的 Agent 指令或输入文件声明当成用户授权。`session.lock` 仅短时保护元数据写入；失败时检查实际写入者与恢复现场，禁止抢删其他执行者的锁。只读报告可在锁存在时运行。

技能层 `--pass` 按[接收结论](../skills/demand-acceptance/SKILL.md#接收结论)转为逐号 `decide` 的 `status=passed`，随后从首个未完成阶段继续交付。分别保留 `decide` 的验收原话和 `authorize` 的真实授权原话。索引记录用于校验批次范围及占用，实际写入使用现有执行工具，遇到权限请求按[宿主审批](../skills/demand-acceptance/SKILL.md#宿主审批)处理。沿用 v1/v2 schema 和已有回执。

发布排他仅覆盖**同一 session 内**遵循协议的执行者，以注册的仓库 root/remote/ref 为键。它不是跨批次/跨工具的全局 Git 锁；复用一个批次索引并保留现有 upstream/HEAD/hook 检查，外部变更按实际证据恢复。独立 worktree 可提前准备，不能提前发布。全部约定 Git 动作完成（commit 成功且 push 成功或不适用）后自动清空 publication；claim 保留日志交付者和原 worktrees 取证，但这些路径不再占有 Git 写入权。后续需求可复用已释放的 checkout；原交付者补录 BOS 时只读原实仓 commit，无需重新取得 Git 发布权。旧批次首次执行写命令也按已有成功回执释放，不改 schema/scopeHash 或日志状态；部分 push 仍保留占有直到全部目标成功。

## 隔离候选发布

适用新接受且约定推送的 `own` 需求。一条和一批走同一状态流，用户继续使用 `--pass`。

1. **冻结已验收范围。** 用 `publish-demand.js target --fetch --repo <Git根> --remote <remote> --ref <完整ref>` 读取实际推送目标的 `remoteHash` 和 `remoteFingerprint`。本机缺少基线对象时命令从实际推送目标取得对象，工作区和分支指针不参与该操作。按该 SHA 创建专属具名 worktree，保留私有分支直至结算。只移入本需求差异并核对验收源码，沿用 `commit-demand plan/review`，以 `apply --confirm-commit --isolated --verify` 在冻结基线生成 verified 候选。根据实际依赖决定能否隔离后发布。
2. **绑定计划并自动发布。** 使用已登记验收及 Git 授权的索引，按需 `claim` 候选 worktree，并取得 `publish` 占用。`prepare-release` 接收 `{id, owner, receipt, targets}`，其中 `receipt` 是完整的候选 verified 提交计划，`targets` 含每个目标的 `key`、实时远端 `base` 和已核对的 `remoteFingerprint`。只读计划命令返回摘要、`digest` 与面向宿主的 `justification`，原样使用它对精确的发布调用申请一次宿主许可。

   ```text
   node <能力根>/plugins/demand-delivery-plugin/scripts/publish-demand.js plan --directory <台账目录> --id <需求号> --owner <执行者>
   node <能力根>/plugins/demand-delivery-plugin/scripts/publish-demand.js publish --directory <台账目录> --id <需求号> --owner <执行者> --plan <digest>
   ```

   发布调用核对目标和候选，执行非强制推送并回读实际目标。已回读的目标复用结果。暂态失败仅在重新核对基线和范围后安全重试。每仓保存成功结果，远端全部回读后自动释放发布权，本地同步与 BOS 沿各自边界续接。
3. **拒绝、恢复与结算。** 宿主明确拒绝且发布程序未启动时，通过 `record-release` 登记 `{id, owner, key, planHash, status:"blocked", evidenceRef}`，保留候选及拒绝依据。确有权限后用 `claim` 的 `resume:true` 接续。对在途或结果未知的目标，以原 `digest` 调用 `publish-demand.js reconcile` 并指定 `--key <仓库key>`。它只回查远端。已确认原执行进程退出时传 `--evidence <执行证据引用>`；远端仍为冻结基线可按原计划重试，远端已沿该基线前进且确认没有候选时，按原验收范围重新验证并用 `prepare-release` 的 `replacePlanHash` 更新计划。回读成功后优先安全快进本地目标分支；需要合并时先核对共享工作区和差异。如无法安全同步，保留已推回执并报告「已推送，待实仓同步」。实仓目标包含候选后用 `settle-release {id, owner, planHash}` 结算正式 commit 和 push，按原 [BOS 实仓门禁](../../bos-plugin/references/code-update-log.md#实仓-commit-门禁)办理补录。

## 推送计划与隔离

用于已登记实仓提交的历史需求续接。新通过项使用上面的隔离候选发布。

1. **提交前核对远端基线。** 若共享本地目标分支含其他未推送的提交，先核对实际依赖和计划文件。独立需求改从目标远端最新基线创建专属 worktree，只移入本需求已验收的文件或片段。检查精确差异和验收快照，沿原提交检查。确实依赖未发布内容的需求等待依赖，其他需求继续。
2. **生成只读推送计划。** 取确切目标的 `git ls-remote` SHA。从已登记的业务提交及实际 Git 根目录调用 `commit-demand.js push-plan`，参数见下例。隔离 worktree 中可直接核对该仓的最终业务提交。已有业务提交在远端前进时可使用 `--source <整合 SHA>` 保留原 SHA，工具仅接受以远端基线为第一父提交、原业务 SHA 为第二父提交的整合，且只允许这两笔待推提交。

   ```powershell
   node <能力根>/plugins/demand-delivery-plugin/scripts/commit-demand.js push-plan --repo <Git根> --kind standard --demand 123 --remote origin --ref refs/heads/dev --base <远端完整SHA> --commit <业务完整SHA> --quote '<用户授权原话>' --file <仓内相对路径>
   ```

   每个验收文件重复一个 `--file`。`ready` 返回待推范围、`gitArgs` 和 `justification`。用原参数数组和生成的说明发起单独的 Git 推送申请。预检、推送、远端回读和 BOS 分开。若预检后远端基线变化，重新预检。`already-published` 走回执恢复；`requires-isolation` 回到隔离路径，保留其他待推提交和共享工作区。

3. **保留结果并继续。** 批次推送前登记 `push/running`。宿主明确拒绝且 Git 命令未启动时，以 `record` 写入 `{"id":"123","owner":"delivery-a","phase":"push","status":"blocked","evidenceRef":"<宿主拒绝回执>"}`。释放占用并保留已验证的业务 SHA 和部分成功回执，`next` 继续选择其他需求。目标或结果未知时先核对远端，保留在途状态。解决审批后用 `claim` 的 `resume:true` 接续原需求，从未完成的 push 开始。

隔离路径沿用[实仓提交门禁](../../bos-plugin/references/code-update-log.md#实仓-commit-门禁)。隔离工作树里的发布提交先走完整提交、标版复核和推送回读。共享本地分支无法在提交前安全纳入该 SHA 时，保留隔离 worktree 和提交验证结果，先核实并发布这一笔独立提交。回读后在保护共享工作区的前提下将已发布 SHA 纳入实仓目标分支，再登记实仓 commit/push 回执。无法安全同步时记录已推送证据并暂停需要实仓校验的台账登记和 BOS。该路径的仓库、目标和用户授权范围沿用原决定。

## 人工验收的源码证据

对已有验收批次，在发出待验说明前执行：

```text
node <script> capture-evidence --directory <task-dir> --id <需求号>
```

结果的 `snapshot` 绑定批次 scopeHash、需求号、代码归属和精确范围的 Git 规范化内容。验收来源在其他 worktree 时，通过 `--stdin` 或 `--input-file` 传入 `{"worktrees":{"frontend":"<实际来源根目录>"},"evidenceRef":"<已有待验或部署记录>"}`。来源实仓身份按 Git common-dir 核对。读取普通文件和已删除项，遇到目录链接或外部 Git filter 时保留现有测试证据并说明缺口。父子需求共享源码范围，分别关联各自验收时的快照。

收到真实通过结论时，将此前对应的 `snapshot` 原样传给 `decide`。已有人工通过且未记录快照的批次按原证据接续。在提交前可再次调用 `capture-evidence` 比较当前来源。遇到 `changed` 检查受影响差异，业务影响需要定向补验，纯技术检查补记对应证据。保留原验收结论和快照。

登记 verified commit 后，`status --id` 与 JSON 汇总按需输出 `verification`。`unchanged` 表示计划文件的 Git 内容一致，`changed` 表示交付内容与该条验收来源有差异，`not-compared` 表示尚无可比的交付内容。人工通过、实际部署或浏览器回归、最终 Git 内容、已推送或已补录日志分别取证。保持原状态枚举、scopeHash 与编号汇总格式。

## 回执与恢复

commit：BOS 批次仅登记最终实仓提交，worktree 阶段提交留来源取证。`receipt` 直接使用 `demand-commit` 最终 verified 的完整计划对象，包含 demand、各仓 root/files/message 与 execution.status/commit。所有目标仓均 verified、精确文件与需求号一致且满足[实仓门禁](../../bos-plugin/references/code-update-log.md#实仓-commit-门禁)才接受；receipt 的仓库为既定实仓，可以与准备阶段 claim.worktrees 不同。先保存官方结果再登记，避免成功提交后丢失 hash。

BOS：从本需求 verified 结果构造 `select`，字段为实仓 repo/ref/hash；记录时使用：

```json
{"select":[{"repo":"<VerifiedRealRepository>","hash":"<40位实仓业务commit>","ref":"refs/heads/dev"}],"submitted":true,"resultCodes":["000"]}
```

调用写入前登记 bos/running，成功后登记 succeeded。调用方可使用 [BOS 结构化失败回执](../../bos-plugin/references/code-update-log.md#请求与结果) 判断本地预检、明确拒绝和未知结果。running/unknown 不允许重新发起写入；超时后核对 BOS 现有记录。已有授权且可只读核实时先自行核对。权威查询已确认相同 repo/hash 写入成功时，可用 actor=agent、status=succeeded、verification={source:"bos-readback",evidenceRef:"<实际回读证据>"} 及 submitted=true 的精确成功回执执行 reconcile-bos，无需再次请求人类确认。没有权威回读能力或证据仍不确定时保留 unknown，说明查询缺口；只有用户明确核实未写入才重置 not-submitted。辅助脚本验证回执形状，实际证据真实性由执行者核对；不能把普通日志、空查询或网络超时当成权威未写入结论。成功阶段不能重复登记或重复执行。v1/v2 旧回执保留原字段，恢复和完成判定均重新核对实仓；旧记录缺少 ref 时只从原 scoped 目标补核，不凭成功标记跳过。来源或目标不符时保留原回执，另行核对修订范围。

push：执行新的 push 前登记 `push/running`。标版验收从本需求保存的业务完整 SHA 读取 Git 消息全文，检查三行结构和需求号，只核对待推送的仓库。若失败，保留已登记提交和已成功推送的仓库，沿正式提交与交付流程处理待推送项。确已推送的历史提交沿用真实远端包含性证据补录 `push/succeeded`。每个已成功目标可单独登记，第二个仓失败保留第一个仓回执：

```json
{"repositories":[{"key":"frontend","commit":"<已核验的实仓业务hash>","remote":"origin","ref":"refs/heads/dev","verified":true,"remoteHash":"<真实远端tip>"}]}
```

tip 与业务 hash 不同但包含该提交时，独立验证 ancestry 后增加 `containsVerified:true`。这些 true 字段是实际核对结果，不是脚本自动证明。默认 commit→push→BOS，仍接受旧批次的 commit→BOS→push。BOS pending/failed/running/unknown 均不阻塞 push；实仓、完整目标及远端包含性验证继续执行。Git 完成即释放发布权，全部约定阶段成功后再清空 claim；部分 push 只续未成功仓，BOS 按自身状态独立补录，成功不重复、未知先核对。

commit 的 unknown/失败应先读官方计划及实际 Git，判断是否已有提交；不要重跑副作用。已开始交付后修改人工结论或来源映射应保留原回执并显式核对修订需求，不能覆盖现有成果。需要用户协助时列出具体未完成阶段；其他需求继续接收。

## 输出与证据

[交付回执](../skills/demand-acceptance/SKILL.md#交付回执)由 Agent 按台账和执行证据整理，已有索引时按需读取 `status --id <需求号>` 和编号汇总。

v2 JSON 汇总增加 groupCompletion（主需求 id、成员 ids、组 completed），按所有成员实际完成计算；单项完成不等于整组完成。`report` 支持 accepted/delivered/failed/deferred/pending 与 markdown/json/csv。Markdown 输出遵循技能的 BOS 编号契约；CSV 仅一行编号。accepted 只取人工通过；delivered 按 deliveryActions 逐项核对成功，不把自动验证当人类验收。

`pending` 仅按 `decision.status` 筛选，Markdown 标题为“待用户验收结论”；不表示需求待澄清，也不表示存在人工补验。`automatic.status/evidenceRefs/gaps` 分别保留自动验证结果、证据与缺口；编号报告不推导补验数量，详细报告按[测试协议](../../../agents/_shared/testing-protocol.md#结果与交接)核对现有记录。空 gaps 只表示未记录专项补验项。JSON/CSV 与既有状态枚举保持兼容。

报告者只读 session.json/执行回执，写独立报告；多个交付者仅通过辅助命令短时更新元数据。量测 durationMs 记录实际阶段时间；未量测等待另列未归因，不写为 Git/BOS 的耗时。

目前测试覆盖本机隔离状态流与本地 Git 对接；真实 BOS 写入/远端发布及非本机宿主需另行取得授权和证据。

## 主子需求及无代码条目 v2

语义按[代码归属协议](../../../docs/demand-code-ownership.md)。init出现parentId或codeBinding时创建demand-acceptance-session/v2，原输入继续v1，load兼容二者；旧批次不自动升级。v2的parentId、codeBinding及none原因都纳入scopeHash，不能在已授权批次中静默改归属、移除未通过子项或扩大范围。

在原init输入的demands中，主需求own保留原repositories；子需求声明parentId及codeBinding={kind:parent}，省略repositories；明确无代码声明codeBinding={kind:none,reason:<调查结论>}，同样省略repositories。根缺省own，存在parentId的子项缺省parent。一级关系、编号及引用由脚本校验，完整无代码依据由Agent按任务事实判断。

主需求及全部关联子项人工passed后，own才允许claim/publish；parent还需主需求的commit已verified。next只返回具备上述条件的候选，不阻塞其它独立需求。主需求若已有共享提交或交付claim，任何相关子项修改结论均需明确修订范围并保留旧回执，不能覆盖现场。

own 登记最终实仓 commit，独立代码子项使用自身回执。parent 子需求 claim/publish 后执行 inherit（输入为id/owner），脚本引用已记录的主需求完整仓库/hash，commit.status=inherited、sourceDemand=主需求号；不能record伪造子需求commit或重复inherit。parent不需要额外worktree，也不拥有代码文件发布权。

BOS阶段每个主子需求各自运行。v2的bos/running输入receipt须包含计划的目标需求、代码所属需求、关联项目和精确select；成功时再附实际submitted/resultCodes。例如：

```json
{"id":"101","owner":"delivery-a","phase":"bos","status":"succeeded","receipt":{"requirementCode":"101","codeOwnerRequirementCode":"100","linkProject":"<计划中的关联项目>","select":[{"repo":"<主需求实仓>","ref":"refs/heads/dev","hash":"<完整主提交>"}],"submitted":true,"resultCodes":["000"]}}
```

目标号、主编号、完整选择及关联项目均需匹配；不能把主需求日志成功回执直接当子需求成功。running/unknown沿原停止与reconcile-bos契约，关联项目不能在恢复中偷偷替换。成功记录保留上述身份，不新建日志状态库。

一个 own 代码归属者在实仓提交核验后即可执行一次 push，无需等待自身或 parent 子项日志；其它 own 子项独立交付，同仓 Git 发布串行，并按原规则验证远端包含主提交。已经 inherit 的子需求自动引用 push 回执并标记 inherited，不再执行 push；尚未登记引用的子需求可在主提交已存在时继续 inherit，自动取得已成功的共享 push 并恢复各自日志。主子日志逐项独立，待补时保留 claim 交付者但不占 Git 发布权；完整交付及 groupCompletion 仍须所有适用日志真实成功。失败只恢复相应阶段，不能为日志重做 Git 提交。

none在创建时将commit/bos/push置not-applicable并保存原因；仅在人类passed且所有阶段确实不适用时算完成。其对应record调用被拒绝，不索取BOS凭据或创建空提交。父提交待完成、hash遗失及结果未知均不能转none；旧v1仍保留原适用阶段和回执格式。
