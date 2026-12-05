# v1.3 验证收据

日期：2026-12-05（Asia/Shanghai）。执行环境：Windows 10.0.19045、Node `24.22.1`、npm `11.19.1`。代码基线：`f180ef1`，v1.3功能分支工作树。

## 1. 完整原生检查

命令：

```powershell
npm run verify
```

退出码：`0`。整链包含：

- `kernel:check`：367 个源文件、51 处内核导入、vendored tarball integrity、原生内核实载和对接面一致。
- `docs:check`：27 个 Markdown 文件链接与代码实测计数一致。
- 五份严格类型检查：后端、Web、Desktop、脚本与测试。
- `check:exports`：通过。
- `web:test`：259 个测试文件、1214 项测试全部通过；fast、真实 Git delivery 和真实 Chrome 三组均执行。
- `build` / `build:web`：后端与 Vite 生产构建通过。
- `smoke`：启动令牌、healthz、readyz、工作台 HTML、RPC、原生内核等通过。
- `desktop:build` / `desktop:test`：桌面构建通过，57 项纯逻辑判据全绿。

最终真实推送验收还补充了 Git 2.29 兼容用例：临时 `GIT_ASKPASS` 从环境读取令牌，令牌不进 argv、不写入帮助脚本，并由真实 GitHub 草稿 PR 链路验证。

构建日志有既存提示：Windows 目标目录存在占用时采用逐文件覆盖回退；Vite 使用已弃用的 `advancedChunks` 选项。两项均未导致失败，本轮不为无关提示扩大改动范围。

## 2. 桌面真实运行冒烟

命令：

```powershell
npm --prefix desktop run smoke -- --workspace <repo-root>
```

结果：`smoke PASS (8 checks)`。覆盖真实 Electron 窗口、侧车启动、UI origin、DOM 挂载、桥接和退出清理。结果文件：`C:\Users\longlong\AppData\Roaming\OmniHarness\smoke-result.json`。

## 3. Windows 安装包

命令：

```powershell
npm run desktop:dist
```

退出码：`0`。

- 安装包：`desktop/release/OmniHarness Setup 0.6.0-alpha.5.exe`
- 大小：186.8 MB
- SHA-256：`d7a2ebff2bbfeb7c1615ad6e2a01953deb1c02f56b4f405940e1a9156f8e72ca`
- 载荷：594.8 MB / 32,968 文件；包含Git 2.29真实推送修复，构建时间 `2026-12-05T06:09:07.311Z`，构建身份 `4538ddfe`。
- 语言：`en-US`、`zh-CN`；渠道：`latest`。

签名核验为报告模式：应用主程序、内核原生 CLI 和 NSIS 安装包 `NotSigned`；侧车 Node 运行时有效且带时间戳。Windows Alpha 的未签名限制保持不变，SmartScreen 提示按发布说明处理，不要求关闭系统安全保护。

完整`verify`通过后，最终又收紧了两项“不得乐观变绿”的行为：单个成功Webhook不直接宣布整组检查/评审通过，以及仓库停用/远端变更时停用Webhook。最终版本重新执行了五份类型检查、16项相关定向测试、后端/Web构建、后端冒烟、桌面真实运行冒烟和安装包重建；均退出0。

## 4. 本轮定向回归

- schema 2 → schema 3 迁移保留成员、价格和账本字段。
- 目录读写授权、真实 Git 越界写入拒绝和源目录保护通过。
- 多组织创建、所有权转移、软删除和最后所有者保护通过。
- 价格版本、生效来源、区间估算、严格能力和已结算差额追加流水通过。
- 签名 Webhook、当前提交校验、delivery 去重、旧提交拒收和授权返修通过。
- 原双仓库、自动返修、撤权停止、PR 幂等、正文保护和遗失响应核对通过。

## 5. 未执行的真实外部验收

- 真实 GitHub 组织权限、分支保护、Webhook 投递和真实 PR 创建/合并异常。
- 真实付费模型供应商账单、延迟回执和第三方最终费用上限。
- 跨机器 TLS 反向代理、多成员浏览器联调与人工视觉验收。
- 在干净 Windows 机器上实际执行安装、启动、升级和卸载；本轮完成安装包构建、载荷校验与真实桌面运行冒烟。

这些项目不能用受控适配器、自动化浏览器或分项通过替代；真实账号与部署环境具备后可继续按原测试设计验收。
