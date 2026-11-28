# Soulseed M3 · 混合部署与跨端会话

Windows 开发客户端保留 beta.14 本地路径，并提供独立服务入口。Android 保留 Living Interface 的离线演示，在「设置 → 连接 Soulseed Core」登录服务。服务模式下，两端使用同一账号、角色及会话标识，历史以服务端记录为准。本地数据仍由各自的本地模式管理。

## 本机或私网部署

沿用 [M2 部署说明](core-m2.md) 的 Docker、专用 SQLite 卷、独立备份及受信任 TLS 证书。Compose 默认只发布宿主机回环端口。部署到受控私网时，改为具体私网接口，并设置实际的 HTTPS 域名和证书。服务器运行在具备持续电源和网络的独立宿主机上时，客户端无需依赖个人电脑开机。

本轮模型默认关闭。设置 `SOULSEED_CORE_ISOLATED_MOCK=true` 会启动明确标记的隔离模型替身，用于验证对话。替身只通过进程内 MockTransport 响应，沿用 ChatService、记忆、回复 Worker、尝试状态及严格预算记录。它没有外部模型网络路径。请在新建隔离卷上使用此选项。自主探索关闭。

```bash
cp deploy/core.env.example /srv/soulseed/core.env
# 配置仅私网或回环可达的 HTTPS 地址和证书。
docker compose --env-file /srv/soulseed/core.env -f compose.core.yaml build
docker compose --env-file /srv/soulseed/core.env -f compose.core.yaml run --rm core init --owner core-owner
docker compose --env-file /srv/soulseed/core.env -f compose.core.yaml run --rm core setup-accounts
docker compose --env-file /srv/soulseed/core.env -f compose.core.yaml run --rm \
  -v /srv/soulseed/persona.md:/persona.md:ro core add-account \
  --user core-owner --role shared-role --name '我的数字个体' --persona-file /persona.md
docker compose --env-file /srv/soulseed/core.env -f compose.core.yaml up -d --no-build
```

账号由运维在宿主机创建。命令交互读取密码，需至少 12 字符。服务器保存 scrypt 盐及哈希。每次登录签发独立设备会话，最长七天，并可在同账号的「设备」中撤销。客户端运行期间保留授权，退出应用进程后需重新登录。

现有 M2 SQLite 如果确实要继续使用，停机备份后可运行 `setup-accounts` 并为数据库中已有所有者及角色显式建立账号资料。本轮验收使用独立新卷，日常数据及 M2 验收卷未迁移。备份恢复时仍保留生命数据，并清除旧设备会话。

## 客户端

Windows 开发客户端由 `tauri.m3.conf.json` 构建，使用单独的数据目录标识 `com.soulseed.desktop.m3`。将 `Soulseed-M3.exe` 和项目同包的已验证 Windows Sidecar 目录一起解压，双击启动。切换「本地模式」或「独立服务」。开发客户端采用现有 Windows WebView2，正常使用系统信任的证书。回环验收可通过 `SOULSEED_M3_QA_CA` 为该开发进程指定独立测试 CA，仅用于 `https://127.0.0.1:19443` 的 API，继续验证证书链和主机名。

Android 标准调试 APK 的包名为 `com.soulseed.mobile.m3`。将安装包传入 Android，从文件管理器打开即可。设备需能通过私网访问 Core，并信任证书。验收构建另有 `.m3qa` 包名与短期测试 CA，服务端私钥和账号密码不会进入安装包。

消息由服务端分配顺序。同一发送标识的重复请求会得到原保存记录，冲突内容会被拒绝。现有队列处理断线后的重新同步，双端可在同一会话继续；完成状态和回复来自服务端。

## 验收范围

M3 使用本机隔离 Linux 容器和现有 Windows、Android 客户端代码。跨端消息、模型替身及数据库访问隔离属于本轮验收。远程云主机、真实模型、注册及账号找回、生产移动签名仍待部署。
