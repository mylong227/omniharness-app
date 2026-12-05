# v1.3 本地协作治理补齐实施记录

日期：2026-12-05（Asia/Shanghai）。代码基线：`f180ef1`。范围仍按[本地执行方案 v1.2](scope-local-v1.2.md)：不实现云端沙箱、自动合并或正式签名。

## 1. 本轮完成内容

| 缺口 | 实现结果 | 主要入口 |
|---|---|---|
| 目录级读写权限 | 成员可按仓库配置相对目录/通配路径；写路径同时可读；参考文件读取和隔离任务最终提交均做服务端路径校验 | `CollaborationAccess.ts`、`CollaborationPathPolicy.ts`、`CollaborationReferences.ts`、`CollaborationExecution.ts` |
| 多组织生命周期 | schema 3 保存组织、项目/仓库归属和成员关系；支持创建、重命名、所有权转移和软删除；最后所有者与在途费用受保护 | `CollaborationOrganizations.ts`、`CollaborationStateValidator.ts`、`CollaborationStore.ts` |
| CI/Webhook 外部事件 | 团队入口新增签名 Webhook；校验 HMAC、交付 ID 去重、当前提交绑定、PR 状态更新；仅原交付明确授权的 check/review 来源可排队关联返修 | `CollaborationWebhooks.ts`、`CollaborationTeamGateway.ts`、`CollaborationRepairs.ts` |
| 预算完善 | 价格保留来源、币种、生效时间和能力；支持区间估算、严格能力校验、关闭严格模式后的显式风险运行，以及已结算金额差额追加流水 | `CollaborationBudget.ts`、`CollaborationPrice.ts`、`CollaborationCharge.ts` |
| 界面 | 仓库页配置签名 Webhook，成员页管理组织和目录范围，预算页展示价格版本、严格模式、调整流水和区间估算入口 | `web/src/ui/features/collaboration/` |

## 2. 新增协作操作

仍使用唯一 RPC `delivery.collaboration`，未增加方法数：

- `organization.create`、`organization.rename`、`organization.transfer`、`organization.delete`
- `budget.estimate`
- `webhook.configure`、`webhook.disable`

外部 Webhook 地址：成员服务下的 `POST /webhooks/github`。必须提供 `X-GitHub-Event`、`X-GitHub-Delivery` 与 `X-Hub-Signature-256`；Secret 仅保留在当前宿主内存，数据层只保存 SHA-256 摘要。

## 3. 关键边界

1. 目录权限是应用层执行约束，不是操作系统沙箱。任务在隔离 Git worktree 中执行，成功提交后再核对实际变更路径；越界成果不会成为可用候选。
2. 组织删除采用软删除：先拒绝运行中交付和未结算费用；删除后停用仓库入口，但保留历史、审计和已结算收据。
3. Webhook 内容只作为不可信证据。普通评论不触发返修；旧提交事件返回 stale；同一 delivery 只处理一次。
4. 严格预算下，`capability: unknown` 的价格会阻止自动模型请求。关闭严格模式后仍需在界面明确显示能力风险和可用额度。
5. 差价重结算不覆盖原始回执：每次调整追加 actor、时间、金额、差额和依据，账户余额按最终金额校验。

## 4. 定向验证

- schema 2 到 schema 3 迁移保留历史价格和成员关系。
- 目录读写范围允许授权路径，拒绝未授权读取和写入。
- 组织创建、所有权转移和软删除后权限与仓库状态一致。
- 价格版本、严格能力、区间估算、已结算差额和重复回执通过。
- 签名 Webhook 的当前提交绑定、去重、旧提交拒收和授权返修通过。
- 真实 Git 任务写入越界文件时任务失败，用户原目录不被修改。
- 原真实双仓库、自动返修、撤权停止、PR 幂等和遗失响应核对用例继续通过。
- 完整`npm run verify`通过：259个测试文件、1214项测试、真实Chrome组、前端/后端构建、冒烟及桌面57项判据。
- 真实Electron窗口/侧车/DOM冒烟通过8项；NSIS安装包构建和载荷校验通过。
- Git 2.29真实推送认证缺口已由临时`GIT_ASKPASS`修复，并完成真实GitHub草稿PR发布、同步和合并拒绝验收。

完整命令、退出码、安装包摘要和未执行真实环境验收见[v1.3验证收据](evidence/validation-local-v1.3.md)。

## 5. 仍不能由本地自动证明的事项

- 真实 GitHub 组织权限、分支保护、Webhook 投递和真实 PR 合并异常。
- 真实付费模型供应商账单、延迟回执和第三方最终费用上限。
- 跨机器 TLS 反向代理、多浏览器成员联调、真实 Chrome 人工界面验收。
- 新 Windows 安装包在干净机器上的安装、启动、升级和 SmartScreen 体验。

Windows Alpha 继续保持未签名发行限制；正式签名和自动合并仍是独立选配项。
