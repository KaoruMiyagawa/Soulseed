# Soulseed Core · M2 独立部署

服务端工作树从 beta.14 的 `b1496d5` 出发。Android 接入工作树以已经独立提交的 M1 为基础。M2 使用同一套生命核心、SQLite 数据表、角色归属校验、Moments 查询和证据结构。

## 运行与鉴权边界

| 路径 | beta.14 Windows | M2 独立服务 |
| --- | --- | --- |
| 启动与退出 | 桌面进程启动 Sidecar，提供桌面进程凭据 | Linux 服务单独启动，沿用核心生命周期和实例锁 |
| 配置与凭据 | Windows 路径与 DPAPI | 独立卷和部署环境，TLS 私钥只读挂载。当前模型调用禁用 |
| 用户身份 | 回环、桌面 Token、本地角色身份 | 运维在服务新卷中指定所有者并签发独立读取凭据。每次读取检查有效期与角色归属 |
| 客户端接口 | beta.14 原有接口 | HTTPS 健康检查、已授权会话、角色资料、Moments 与原始证据 |

独立服务复用既有的聊天、人格、记忆、生活与探索核心。M2 验收入口只挂载读取接口。后台模型、聊天提交与探索控制将在拥有相应安全策略的后续版本启用。生活调度缺省暂停，可以用环境变量单独启用既有的确定性活动调度。每个 SQLite 卷只运行一个服务实例。

## 安装

需要 Linux 上的 Docker Engine 和 Compose v2，或 Windows 上可运行 Linux 容器的环境。镜像基于 Python 3.12，依赖列表在 [requirements-core.txt](../backend/requirements-core.txt)。需要一个专用持久化卷和独立备份位置，以及与接入地址一致、受客户端信任的 HTTPS 证书。容器以 UID/GID 10001 运行，TLS 证书链和私钥通过只读目录挂载。仅向该 UID 授予读取私钥的权限。

从仓库根目录复制 `deploy/core.env.example` 生成本机部署配置，填入服务域名和 TLS 目录。Compose 默认仅发布宿主机回环端口 8443。受控私网部署需显式指定该私网接口地址，并通过私网访问策略限制设备。Android 的 WebView 来源是 `https://localhost`，服务端对它仅允许带 Authorization 的读取；客户端请求 TLS 地址与服务端的 `SOULSEED_CORE_ORIGIN` 必须一致。

```bash
cp deploy/core.env.example /srv/soulseed/core.env
# 编辑 /srv/soulseed/core.env，再运行以下命令
docker compose -p soulseed-core --env-file /srv/soulseed/core.env -f compose.core.yaml build
docker compose -p soulseed-core --env-file /srv/soulseed/core.env -f compose.core.yaml run --rm core init --owner my-core-owner
docker compose -p soulseed-core --env-file /srv/soulseed/core.env -f compose.core.yaml up -d --no-build
docker compose -p soulseed-core --env-file /srv/soulseed/core.env -f compose.core.yaml ps
```

也可以先用 `docker load -i soulseed-core-m2-linux-amd64.tar.gz` 导入验收镜像，再执行初始化与启动命令。初始化只在目标中创建 `soulseed-core.sqlite3`，已存在的文件会拒绝覆盖。运行时核验 M2 标记和现有核心 schema 版本。

## Android 连接

在服务宿主机为设备签发读取凭据。凭据有效期可设为 1–168 小时。发行命令只在当次输出原文，服务数据库保存散列。

```bash
docker compose -p soulseed-core --env-file /srv/soulseed/core.env -f compose.core.yaml exec -T core \
  python -m app.core_server grant --owner my-core-owner --label Android --hours 24
```

打开接入版 Android 客户端的「设置 → 连接 Soulseed Core」，填 HTTPS 地址和刚签发的读取凭据。授权后可以查看个人空间、经历和原文摘录。手机内的凭据只存于运行内存，强制退出后需重新填写。应用的离线演示仍可独立使用。验收使用 Android 仅调试构建信任的独立测试 CA，服务端私钥和用户凭据均留在服务端验收环境。

撤销单个设备时在同一宿主机运行下面的命令，将值换成签发时返回的授权 ID。

```bash
docker compose -p soulseed-core --env-file /srv/soulseed/core.env -f compose.core.yaml exec -T core \
  python -m app.core_server revoke --grant DEVICE_GRANT_ID
```

## 备份与恢复

服务运行时可通过 SQLite 的一致性快照命令进行备份。命令拒绝覆盖同名快照。把快照从容器复制到受保护的异地备份位置。将 TLS 文件通过部署环境分别管理。

```bash
docker compose -p soulseed-core --env-file /srv/soulseed/core.env -f compose.core.yaml exec -T core \
  python -m app.core_server backup /backups/core-2026-11-27.sqlite3
docker volume create soulseed-core-recovered
docker run --rm --network none \
  -v soulseed-core-recovered:/data -v soulseed-core_core-backups:/backups:ro \
  soulseed-core:m2 restore /backups/core-2026-11-27.sqlite3
```

恢复到独立的空卷会校验核心标记、版本、完整性和外键，并清除快照里的旧设备授权。核对恢复卷后，可用新卷启动复核实例，再重新签发设备凭据。服务重启使用原卷时，会保留当期仍有效的授权。

## 本轮部署边界

验收使用 Windows 本机 WSL2 的 Linux Docker 容器、独立命名卷、回环 HTTPS 和 Android 模拟器。服务器运行与 Windows 桌面应用进程无关。远程独立主机、真实账号注册、商店签名、多端写入与云端运行中的生命活动仍待部署和验收。
