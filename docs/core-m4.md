# Soulseed Core M4 · 独立部署

M4 复用 M3 的角色归属、账号、设备授权、会话读取与 Moments 证据接口。生产镜像默认使用单实例 SQLite，启用账号鉴权和 HTTPS。生产模式停用模型和生活后台调度。已有会话可读取，暂时无法发送需要模型回复的消息。Windows 本地模式独立保留。

## 零额外预算的部署候选

以下条款于 2026-11-28 核对。实际区域容量、账号权限和私网连通性仍需在授权后验证。

| 方案 | 运行与存储 | HTTPS 和费用边界 |
| --- | --- | --- |
| OCI Always Free | 主区域有容量时，可选 A1 Flex **1 OCPU、2 GB**。当前免费配额相当于最多 2 OCPU、12 GB，启动盘和块存储合计 200 GB。低负载达到七天条件时可能被回收。 | Core 自行提供 TLS。优先使用已经获授权的免费私网和系统信任的证书。保持 Free-only，排除 PAYG、试用额度资源和收费附加项。新账号需要卡片身份验证，可能有临时预授权。 [免费资源](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) · [注册与费用](https://docs.oracle.com/en-us/iaas/Content/GSG/Tasks/signingup_topic-Sign_Up_for_Free_Oracle_Cloud_Promotion.htm) |
| Render Free | 15 分钟无流量后休眠，750 实例小时每月。免费 Web Service 无持久盘，免费 PostgreSQL 30 天后过期。 | 提供托管 TLS。实例小时用完会停服，带宽等额度有各自的超额规则。现有 SQLite 不能直接落地。 [免费规则](https://render.com/docs/free) · [TLS](https://render.com/docs/tls) |
| Koyeb Free | 512 MB RAM、0.1 vCPU、2 GB 临时盘，1 小时无流量后缩容至零。免费实例不可挂持久卷。 | 提供托管 HTTPS。持久卷需要其他实例类型。 [免费实例](https://www.koyeb.com/docs/reference/instances) · [卷](https://www.koyeb.com/docs/reference/volumes) |
| Railway Free | 每月 1 美元使用额度，0.5 GB 持久卷，无出站流量 5 至 10 分钟后休眠。 | 支持托管域名。额度用完停服到下个周期，保留卷且无需绑卡。单按 100 MB 常驻内存计费已约为每月 1 美元，未计 CPU、磁盘和带宽。 [免费计划](https://docs.railway.com/pricing/free-plan) |
| Google Cloud Free Tier | 指定美国区域的 e2-micro、30 GB-month 标准持久盘。 | 自行配置 HTTPS。长期 Free Tier 使用结算账户，超额按标准费率计费。 [免费层条款](https://docs.cloud.google.com/free/docs/free-cloud-features) |
| Northflank Sandbox | 定价页称无休眠，有免费额度和服务、任务、数据库数量上限。 | 定价页和计费文档对卡片要求表述冲突，未核实免费额度可覆盖本项目所需的 SQLite 持久卷及耗尽行为。 [定价](https://northflank.com/pricing) · [计费文档](https://northflank.com/docs/v1/application/billing/pricing-on-northflank) |

首选有容量的 **OCI Always Free A1 Flex**，前提是能用已有或获授权的 Free-only 租户，并明确私网和证书路径。Free-only 资源按实际账户状态和配额创建。主区域没有空闲容量时暂停部署。小流量实例仍有被收回的可能，服务可用性要按实测确认。已有的异地 Linux 主机若能在个人电脑关机时继续工作，也可运行同一套 Compose。

## 部署条件与步骤

- Linux 主机、Docker Engine 和 Compose v2。建议 **1 vCPU、2 GB RAM、20 GB 可用磁盘**作为部署起点。OCI 启动盘最低值按服务商规则处理。每个数据库只启动一个 Core 进程。ARM 主机在主机上构建原生镜像，当前本机验收镜像是 `linux/amd64`。
- 配置 HTTPS 客户端地址、DNS、证书全链和私钥。Windows 和 Android 均使用系统信任库。私网入口可采用经过授权的 Tailscale Personal 和 MagicDNS，把 Core 绑定到服务器的 tailnet IP，限已批准设备访问，使用 `tailscale cert` 取得系统受信任的证书。证书域名会进入公开的证书透明度日志，需要事先知情确认。用定时任务续签，安全更新证书文件后重启 Core 并检查健康状态。 [Tailscale 免费方案](https://tailscale.com/docs/account/manage-plans/free-plans-discounts) · [HTTPS 与证书](https://tailscale.com/docs/how-to/set-up-https-certificates)
- 默认仅发布 `127.0.0.1:8443`。受控私网部署时，将发布地址设为实际私网 IP，使用相同的端口和域名作为 `SOULSEED_CORE_ORIGIN`。云防火墙和主机入站规则应只允许获准路径。TLS 在 Core 终止，私钥只读挂载。无需开启 Funnel 或放行公网应用端口。
- `/data` 和 `/backups` 使用分别挂载的持久目录。数据库和备份都包含敏感数据，宿主存储应加密并限制权限。机器级故障需要有独立故障域的加密副本，授权前不会将备份传给外部服务。

在 Linux 宿主机的仓库根目录运行。替换占位配置并放入受保护的证书文件、私钥和自行维护的人格文件。

```bash
sudo install -d -m 0700 -o 10001 -g 10001 /srv/soulseed-core/{data,backups,tls}
sudo install -m 0600 deploy/core.production.env.example /srv/soulseed-core/core.env
# 通过安全渠道放入 TLS 文件，确保 UID 10001 可读取。编辑 core.env。
core() { sudo docker compose -p soulseed-core --env-file /srv/soulseed-core/core.env -f compose.core.production.yaml "$@"; }
core build core
core run --rm --no-deps core init --owner my-account
core run --rm --no-deps core setup-accounts
core run --rm --no-deps -v /srv/soulseed-core/persona.md:/persona.md:ro core add-account \
  --user my-account --role my-companion --name '我的数字个体' --persona-file /persona.md
core up -d --no-build
core ps
core logs --tail 20 backup
```

`add-account` 交互读取口令，拒绝已知开发账号标识。每台设备签发独立令牌，默认七天过期，可在设备会话页撤销。服务启动拒绝开发模式、桌面凭据和非生产卷。生产镜像没有 M3 独立 Core 的替身模块，模型默认关闭。开发或日常数据库不能直接作为 M4 生产卷启动。

## 自动备份与恢复

自动备份容器隔离网络，以只读方式打开 `/data`。它使用 SQLite 在线一致性快照，启动时在没有近期备份的情况下立即保存，之后每天一次。通过完整性和外键检查后才发布快照并保留最新七份。手工快照不会被轮转。备份健康检查要求过去 26 小时内有成功快照。持续检查 `core ps`、`core logs backup` 和备份盘剩余空间。

恢复到全新目录。在更换服务数据目录之前，以独立隔离实例核对库内数据并重新登录。现有运行目录和备份保持原样。恢复会清除旧设备会话和 M2 授权。

```bash
sudo install -d -m 0700 -o 10001 -g 10001 /srv/soulseed-core/recovered
sudo docker run --rm --network none \
  -v /srv/soulseed-core/recovered:/data \
  -v /srv/soulseed-core/backups:/backups:ro \
  soulseed-core:m4-production restore /backups/CORE_SNAPSHOT.sqlite3
```

## 客户端连接

Windows 使用 `frontend/src-tauri/tauri.m4.conf.json` 构建独立连接配置，系统 TLS 信任，独立应用标识。Android 使用标准原生构建，Release 配置禁止明文并使用系统信任库。两端的连接表单均由用户填写 HTTPS 地址和服务端账号，安装文件没有服务器密码、设备令牌或 TLS 私钥。连接后进入「角色资料」或「经历」，并可在「设备」里管理授权。

启用真实模型、使用公网、把源码或数据上传到第三方，以及新增外部账号均不属于本机验收。远程验收须另获授权，使用新的隔离数据，由手机真机验证登录、Moments、设备撤销和个人电脑关机后的访问。

## 后续验收

- 在 Linux ARM64 宿主原生构建生产镜像，核对依赖、HTTPS、备份与恢复。当前交付镜像仅验证了 amd64。
- 等待获授权的零预算主机和私网接入后再进行远程部署、Android 真机连接和个人电脑关机验收。
