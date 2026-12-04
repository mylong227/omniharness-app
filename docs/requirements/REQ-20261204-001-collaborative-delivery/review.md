# OmniHarness 需求CR、当前代码差异与落地切入点

日期：2026-12-04（Asia/Shanghai）<br>
审查对象：原需求说明书v1.0及实现步骤v1.0。<br>
修订结果：[需求v1.1](requirements.md)、[实现步骤v1.1](implementation.md)。<br>
测试设计：[详细测试用例与回归保护](test-plan.md)。

## 1. CR结论

原方案可以作为功能方向，但不宜直接按v1.0泛化描述开工。确认了2项P1、4项P2设计缺口，已在v1.1文档修订；另补充预算、认证和回归入口约束。

这些发现针对需求与实施方案的落地完整性，不是宣布现有产品出现6个运行故障。本次产品源码未改，测试定义已读取，产品测试与构建未运行。

### CR-01 [P1] 跨仓库依赖不能沿用当前直接合并提交的路径

- 原文位置：实现v1.0 WP-08第252行起、WP-09第267行起；需求MR-03/MR-05。
- 触发：公共类型、接口、前端属于不同Git库，下游直接依赖另一仓库任务。
- 源码证据：`src/apps/server/services/delivery/TaskExecutionService.ts:65`取得当前工作区，第71行对每个上游artifact执行git merge；`IntegrationService.ts:65`起把所有任务成果合入一个候选。当前Order只有单一repo/base。
- 影响：跨库SHA不属于当前Git库，不能直接视为同库可合并成果；可能合并失败，或为了跑通而错误引入另一个仓库文件。只加repositoryRefs字段无法完成正确多仓库交付。
- 修订：依赖区分顺序、同仓库提交、跨仓库合同/制品；只对同仓库执行受控merge。候选按repoId分区集成、检查，再组成提交映射。
- 切入点：WP-01、WP-08、WP-09；TaskExecutionService、IntegrationService、DeliveryOrderState、相关DTO。
- 必须测试：TC-MR-02、TC-MR-03、TC-MR-04。保留REG-01/02原同库行为。

### CR-02 [P1] 团队/云端接入不能执行本地进程死亡恢复

- 原文位置：实现v1.0 WP-14第348行起，尤其共享任务重建步骤。
- 触发：云任务仍在运行，客户端或共享控制服务重新建立项目对象。
- 源码证据：`DeliveryProject.ts:58`构造时无条件调用repository.recover；`DeliveryRepository.ts:58`起将running/paused交付转needs_attention，并把运行或排队任务、尝试改成interrupted。
- 影响：远端活任务可能被误判中断，后续恢复产生重复执行、错误计费或迟到回执覆盖。
- 修订：按运行位置注入恢复策略。本地真实死亡沿用旧规则；客户端重连不修改执行状态；共享控制方重建先核对租约、代次和资源真实状态。
- 切入点：WP-14、WP-17；DeliveryProject构造、Repository.recover、云端协调入口。
- 必须测试：TC-CS-03、TC-CS-04、TC-CS-05、TC-COMP-04，保留本地中断历史。

### CR-03 [P2] 强制每次尝试创建新工作区可能丢失原任务修正

- 原文位置：需求v1.0 MR-04第129行起；实现WP-07第237行起。
- 触发：用户修正了受管工作区中的问题后重新执行；或新增repoId后重算旧工作区路径。
- 源码证据：`TaskWorkspaceManager.ts:11`按order/planVersion/task定位工作区；第16—23行核对路径、共同Git目录和分支；`TaskExecutionService.ts:65`复用current.workspace，而第73—76行只为新尝试创建独立环境。
- 影响：将任务工作区误改为“每次从base重建”会丢掉人工修正；全量改路径会破坏旧记录定位、Git元数据及清理归属。
- 修订：任务工作区按交付/计划/仓库/任务隔离；临时目录和端口按尝试隔离。同一任务可校验后复用成果。旧路径只映射不移动，新路径加入稳定repoId。
- 切入点：MR-04、WP-02、WP-07、WP-24。
- 必须测试：TC-MR-05、TC-MR-06、TC-COMP-03，保留REG-08原清理行为。

### CR-04 [P2] 扩展DTO时必须同步严格解析和版本分发

- 原文位置：实现v1.0 WP-01第145行起、WP-02第160行起。
- 触发：保存包含新状态或移除repo/base字段的记录后再次读取。
- 源码证据：`DeliveryStoredState.ts:11`只接收schema1；第18行要求绝对repo与base；第22行限定交付状态，第49行附近限定任务状态。Repository每次读取经过严格解析。
- 影响：漏改解析边界会写得进、读不出；一条非法记录可能使整个旧文件被拒绝，不能用放松所有校验解决。
- 修订：把DTO、解析器、schema分发、双读单写和往返校验列为同一变更；旧格式原字节及证据保留，未知版本拒绝写入。
- 切入点：WP-01、WP-02、WP-24。
- 必须测试：TC-COMP-01、TC-COMP-02、TC-COMP-05，保留REG-07损坏记录保护。

### CR-05 [P2] 已验收交付的远端失败返修缺少状态衔接

- 原文位置：需求v1.0 AR-01第341行起；实现WP-20/WP-22。
- 触发：已accepted的本地候选发布PR后，远端CI或后续评审要求修改。
- 源码证据：`DeliveryOrderState.ts:9`拒绝修改accepted/archived；`TaskOrchestrator.ts:33`拒绝启动这两种状态；`IntegrationService.ts:97`的accept仅固定本地验收状态，不发布或合并源分支。
- 影响：直接复用旧任务返修会被拒绝；为跑通而放开终态守卫，会使已验收历史悄悄变化。
- 修订：旧终态记录不可变，按授权创建关联返修交付或转人工；继承预算和返修链，不能通过新交付重置限制。新代码重新审批；PR与费用状态存在关联记录中。
- 切入点：AR-01、WP-20～WP-22，不能通过删除assertMutable修复。
- 必须测试：TC-AR-07、TC-AR-08、TC-COMP-06、TC-UI-04。

### CR-06 [P2] 六子任务容量目标与现有五任务边界矛盾

- 原文位置：需求v1.0 NFR-03第519行起。
- 源码证据：`DeliveryInput.ts:40`限定1—5任务；`DeliveryProject.ts:120`AI提示只规划1—5；`TaskCenterController.ts:75`到5条不再添加。每单并发1—3，DeliveryService全局执行3、检查1。
- 影响：按原六任务基线验收会被正常校验拒绝；只改其中一处会导致AI、UI、服务端不一致或放大并发。
- 修订：本期容量基线改为最多5个子任务，保留原并发；未来扩容作为独立合同与容量变更。
- 切入点：NFR-03、WP-23；若扩容需同步解析、提示、UI与容量管理。
- 必须测试：TC-COMP-07、TC-MR-08，包含第6任务和并发4拒绝场景。

## 2. 需要明确但不认定为已成立缺陷的补充

### 2.1 本地quota不等于货币硬预算

原WP-05已要求权威金额预留，因此不能认定它要求错误复用QuotaService。需要补明：当前`quotaService.ts:102`按模型档位倍率调整token额度，第117行合计按模型数量变化；第170—174行用量读取失败退化为零，只是旧展示合同。

新货币预算独立记账。模型切换、模型数量和旧用量降级不能改变货币上限或释放占额。新账本不可用时拒绝新增支出，不把降级零用量视为余额充足。对应TC-BC-07/08/09。

### 2.2 传输认证、成员授权与项目防串分别保留

`transport/serverAuthGuard.ts:25`起已有回环默认、非回环令牌和HTTP/WS来源限制，不应把当前代码描述成“完全没有认证”。它不等于多人组织身份或操作级授权。

`modules/delivery.ts:9`将请求repo交给`DeliveryService.project`；后者第31行拒绝与当前Git根不一致的请求。v2多仓库协议不能通过删除此守卫来接收任意路径。

v1保持旧合同；v2使用项目、已注册仓库及作用域版本，同时执行成员权限。对应TC-IAM-01/02/07/08、TC-COMP-08和REG-21～24。

### 2.3 现有检查与发现处理不可被自动化削弱

`VerificationService.ts:20`将非本任务检查记录为skipped，候选集成仍执行全部检查；`DeliveryOrderState.verified`检查revision和未解决发现；`DeliveryProject.resolveFinding`区分P3接受和有证据驳回。

自动返修须复用这些质量规则，不能把“没有新报错”当作所有问题已关闭。对应TC-AR-03/04、TC-COMP-06和REG-10～14。

## 3. 六项功能当前代码对照

“未形成闭环”限于本次审阅的交付链和注册入口；不代表内核或其他工具绝无相关基础能力。

| 功能 | 已核实能力 | 与本期目标差异 | 首要切入点 |
|---|---|---|---|
| 多仓库 | 单repo/base/target；DAG；worktree；依赖提交merge；失效传播 | 无本期多repo合同、跨库消费类型及候选映射 | DTO、StoredState、DeliveryService、Execution/Integration |
| PR | 本地Git提交封存幂等；候选提交与检查绑定；本地accept | 现有delivery RPC没有本期PR发布、同步、合并生命周期 | 新远端适配接现有候选，不改变accept |
| 云端 | 本地准备环境、端口、临时目录、锁文件安装、进程控制；有内核sandbox公开对接面 | 不能据此当作云资源创建、租户隔离、外部归档、回收计费 | EnvironmentManager复用准备规则；新增云端协调 |
| 多人 | ServerAuthGuard传输防护、repo作用域守卫、前端generation隔离 | 缺本期组织成员、操作授权、共享事务及审批分离的交付接线 | 认证边界上增加身份/授权，保留旧安全合同 |
| 返修 | 人工resolveFinding、重跑、候选历史、前次发现传入执行 | 缺自动触发、分类、返修链上限、终态关联流程 | Repair编排调用现有执行/检查，不另写质量规则 |
| 成本 | local-budget token展示、用量reported/estimated/not_reported | 缺产品货币账本、多层原子占额、价格版本及云端对账 | 独立Budget入口覆盖直接generate和内核execute |

补充：FleetRegistry/FleetPatchApplier已有车道与本地补丁读取/确认应用，不能将其直接认定为多仓库交付或远端PR功能。自动生成的内核sandbox对接文件不应手改。

## 4. 当前代码证据索引

源码基线：[固定提交](https://github.com/mylong227/omniharness-app/tree/99cef7d0b5b9224692b1f036f5711ee7d9203496)。代码引用均使用下表的仓库相对路径与行号：

`omniharness-app@99cef7d0b5b9224692b1f036f5711ee7d9203496`

| 相对路径与行 | 本次确认的事实 |
|---|---|
| src/types/delivery/DeliveryOrder.ts:6 | 单仓库字段、状态、candidate及acceptedCommit |
| src/types/delivery/DeliveryTask.ts:3 | dependsOn、workspace、attempts |
| src/types/delivery/DeliveryCandidate.ts:7 | 单一候选提交、revision和证据 |
| src/apps/server/modules/delivery.ts:9 | repo作用域绑定及当前delivery RPC集合 |
| src/apps/server/services/delivery/DeliveryService.ts:15 | 全局执行3、检查1；第27—31行当前根校验 |
| src/apps/server/services/delivery/DeliveryProject.ts:58 | 构造恢复；第120行单仓库AI计划；第168行accept入口 |
| src/apps/server/services/delivery/DeliveryInput.ts:22 | 并发1—3；第40行任务1—5 |
| src/apps/server/services/delivery/DeliveryStoredState.ts:9 | schema1、repo/base及状态严格解析 |
| src/apps/server/services/delivery/DeliveryRepository.ts:51 | requestId去重；第58行本地恢复；第102行原子替换 |
| src/apps/server/services/delivery/TaskWorkspaceManager.ts:11 | 旧路径、共同Git目录和分支校验、历史清理 |
| src/apps/server/services/delivery/TaskExecutionService.ts:65 | 旧工作区复用、依赖合并、独立尝试环境 |
| src/apps/server/services/delivery/IntegrationService.ts:65 | 单候选合并；第97行本地验收 |
| src/apps/server/services/delivery/DeliveryTargetGuard.ts:15 | 基准漂移阻止集成与验收 |
| src/apps/server/services/delivery/DeliveryOrderState.ts:9 | 终态不可变、输入版本与下游失效 |
| src/apps/server/services/delivery/DeliveryEnvironmentManager.ts:26 | manual/lockfile准备及版本核对 |
| src/apps/server/services/delivery/VerificationService.ts:17 | 检查证据、跳过、环境和revision |
| src/apps/server/services/delivery/TaskReviewService.ts:18 | 独立只读generate评审，不假称执行测试 |
| src/apps/server/services/quotaService.ts:94 | token面板口径，不是硬货币余额 |
| src/apps/server/transport/serverAuthGuard.ts:25 | 传输安全边界 |
| web/src/ui/features/delivery/TaskCenterController.ts:24 | generation及选择隔离；第75行最多5任务 |
| vitest.config.ts:59 | delivery/fast/chrome分组与串行资源用例 |

## 5. 落地顺序和变更止损

1. 先锁定v1兼容行为和既有回归锚点，冻结当前代码基线。
2. 先实现新合同/解析、仓库归属、依赖类型；保留v1读写路径，不一次替换全部交付逻辑。
3. 接入按仓库候选和独立远端操作，原accept仍是原语义。
4. 完成货币账本与全付费入口，再开放共享、云端及自动返修。
5. 团队/云端使用专属恢复策略，验证重连、接管和迟到回执后再扩大使用。
6. 返修先支持可变任务；终态关联返修在预算和轮次跨交付约束完成后开放。

发现以下情况应停止扩大范围，修复当前切片：既有保护用例失败、v1记录无法读取、原工作区丢成果、项目串状态、重复PR、重复占额、活沙箱被误恢复、未知费用被归零。不得先修改原测试预期或删守卫来继续推进。

## 6. 本次验证和真实限制

- GitHub读取：git ls-remote返回main/HEAD=99cef7d；隔离git clone完成，HEAD一致。初次交付缓存目录不是Git仓库的探测失败已保留，未作为当前提交证明。
- 本地核对：定向读取上述源码、现有测试定义和vitest配置；进行了一个独立只读复审，主审核实其恢复、解析与quota证据。
- 文档：本轮CR保留源v1.0，新增v1.1及本报告与测试设计；仓库历史副本只规范引用路径和Markdown换行，正文与原引用行号保留，副本与原稿摘要分列。
- CR轮次未执行：产品构建、已有产品测试、新功能测试、浏览器、深度自动化、云资源开通、远端写入、提交与发布。本次文档归档提交与推送单独处理，不代表产品功能发布。
- 因此，本次结论是需求与代码差异审查和测试设计，不是新功能已通过运行验收，也不承诺现有测试今天已重新全部通过。

文档检查环境：Windows 10、Python 3.11.3、Git 2.29.1.windows.1。执行validate_review.py，整条检查命令退出码0；核对79项需求的实现/用例映射、28工作包、64设计用例、24回归组、来源行号和本地链接、原v1.0摘要以及源码工作区未修改。历史检查范围及原稿摘要见[文档检查记录](evidence/review-summary.md)，源文件和既有测试定义见[证据索引](evidence/source-evidence.md)。该检查不执行产品测试。
