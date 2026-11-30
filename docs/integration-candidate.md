# Soulseed 2.10.0-rc.1 · 双端集成候选

候选源码版本为 `2.10.0-rc.1`。Desktop、Mobile 与 Core 共用 `backend/app/release.json` 中的版本和 API 契约 1。Windows NSIS 使用 `com.soulseed.desktop.candidate`，Android 使用 `com.soulseed.mobile.candidate`，候选应用可单独安装体验。

## 提交继承

beta.14 `b1496d5` 是共同基线。M1 `d633369`、Android M2 `ccc019e` 与 Core M2 `af16f0e` 已在 M3 基线 `36ce4bc` 汇合。之后依次为 M3 `30ef58f`、M4 `25c1de4`、M5 `6621aec`、M6 `f192be9`。完整 rc.1 源码从 M6 快进纳入 main。A1 配对实验和原工作区暂缓改动在独立的本机备份中保留。

## 构建与连接

Windows 使用 `build-windows.ps1` 从当前源码构建 Sidecar、前端和 NSIS。移动端执行 `npm run sync:android`，随后在 `frontend/android` 运行 `:app:assembleRelease` 并签名。Core 使用 `docker build --target production`，部署配置见 `compose.core.production.yaml`。Android 当前候选包采用本机开发签名，商店发行签名另行准备。

Windows 提供本地和独立服务两种模式。Mobile 从 HTTPS 服务登录，查看或创建数字个体，再进入个人空间、聊天、成长、Moments 和陪伴设置。两个客户端填写同一 Core 地址和同一账户。模型服务尚未配置时，保存的历史可以读取，新回复处于停用状态。Core 模型、探索和主动联系默认停用，主动联系可由部署者和每个角色分别启用。

手机候选包采用真实服务专用入口。原 Living Interface 演示继续通过 `npm run dev:mobile` 或 `build:mobile` 独立预览。候选产物排除了预置故事和演示人物数据。Core 生产镜像排除隔离模型模块，Windows Sidecar 从当前源码生成，测试账号、数据库、测试 CA 和私钥不参与正式候选构建。验收用 QA 配置另置于仓库之外。

## 日常数据迁移方案

本轮只在外部备份副本上验证转换。迁移工具为 `backend/scripts/prepare_core_copy.py`，输入专门命名的备份，输出一个全新的 Core 文件。现有目标会被拒绝覆盖。工具保留既有会话、消息、记忆、生活、探索与证据，变更服务端账号归属，清空桌面模型密文和本地授权，初始化独立 Core 账号结构。大肥鱼人格来自原正式人格文件，后台开关保持部署缺省设置。

```powershell
python backend/scripts/prepare_core_copy.py D:/ProtectedBackup/daily-backup.sqlite3 D:/ProtectedBackup/core-copy.sqlite3 --owner my-core-owner
```

正式迁移前，需要先关闭正式应用并核对最新一致性备份、版本和恢复能力。将新 Core 文件放在专用持久卷中，单独创建该所有者的账户，复核内容和授权后，再让客户端连接。DPAPI 模型配置继续由原 Windows 用户的本地模式管理，服务器需重新配置模型。异地上传、启用真实模型、替换日常运行库与正式安装升级均待用户确认。

本轮副本校验覆盖会话、消息、长期记忆及来源、生活事件与兴趣、探索与原始证据，逐行一致，外键和完整性检查通过。副本放在构建产物之外的受保护目录，不随镜像或安装包交付。含多个历史角色的副本会被工具拒绝，需要单独审查归属。

## 待办与体验边界

Windows 本地模式已验证 Ollama Qwen3 4B 的真实聊天。远程部署、ARM64 镜像实机验证、跨端真实模型、自主探索、Android 真机以及应用完全关闭后的远程推送继续待办。本机 QA 对话使用标注的隔离模型替身，通知采用既有安全规则从隔离对话生成续聊。生产环境只显示真实存在的经历，空记录保持空状态。当前备份目录需使用受保护存储，离机备份另待部署授权。
## 本轮整体验收记录

2026-11-28，在本机 Windows + Linux Docker + Android 16 模拟器完成分段整体验收。Windows 和 Android QA 使用与候选包相同的业务资源，只增加回环 HTTPS 验收 CA 及独立应用标识。两端登录同一账户，分别创建林愿、星澄，Windows 发起会话后 Android 续聊，反向消息也在 Windows 出现。服务重启后会话、角色、Moments 和设备授权仍可读取。Android 系统通知仅投递一次，点击进入来源角色和会话，Windows 未读数从 1 变为 0。跨账户资料、经历和会话访问被拒绝，撤销设备后返回 401。

该链路使用 `httpx.MockTransport` 的隔离聊天回复，共两次替身请求，没有外部模型请求。Moments 摘录为明确标记的隔离验收素材，只用于检查展示与引用定位；主动通知依据已保存的隔离对话，未引用这条测试探索。生产镜像不包含替身模块，新账户没有预置角色或故事，模型回复停用。不能把这些结果描述为真实模型或自主探索验收。

正式候选 Windows 安装器在独立目录安装成功，退出重开通过。本地模式和独立服务入口均可见，使用独立应用数据目录。标准 Android Release 候选包在模拟器安装、启动通过，无 debuggable 标志，不含 QA CA。生产 Core 镜像的 HTTPS 登录、401 拒绝及重启后授权保留通过。正式包连接真实服务时依赖系统信任的 HTTPS 证书，QA 私有 CA 不随正式候选包交付。未进行 Android 真机或远程连接验收。

桌面按钮样式已扩展到独立服务模式，手机首次登录复用既有浅色界面，避免深色种子首页背景覆盖连接表单。原有 Living Interface、个人空间与 Moments 形变动画不变。

后端针对账户、创建、聊天、Moments、证据及主动联系的回归共 82 项通过；前端 13 项通过，Desktop 与 Native TypeScript/Vite 构建通过，Rust/MSVC、Gradle 和生产 Docker 构建通过。Starlette 有一项弃用提醒，Gradle 保留既有 flatDir 提醒。备份转换、凭据清除、外键与完整性检查、再次快照恢复及业务数据逐行比较通过，未连接到网络服务。

候选包使用开发签名，Windows 尚未做代码签名。跨端聊天共享 Core 中的数据，但收藏仍是按服务、账户和角色隔离的客户端本地保存。客户端完全退出后需要重新登录，后台通知受 Android 生命周期约束，未提供应用完全关闭后的远程推送。2026-11-30，2.10.0-rc.1 候选源码已纳入 main。

候选交付归档排除 QA 安装包、隔离数据库、迁移副本、TLS 文件、口令及签名密钥。原始构建日志和私有副本留在本机独立目录，不应整体打包上网。
