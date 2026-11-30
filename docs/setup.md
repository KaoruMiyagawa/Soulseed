[返回首页](../README.md) · [English](setup_EN.md)

# 安装、运行与构建

## 体验候选版

Windows 使用 2.10.0-rc.1 的候选安装器，可与 beta.14 并存。通过「本地模式 → 模型设置」选择自己的 OpenAI 兼容模型。模型保存与实际发送分开；本机 Ollama 可配置为 `http://127.0.0.1:11435/v1`，填写机器上已安装的模型 ID，并使用本地占位 Key。调用额度、自主探索暂停和主动联系状态在同一设置页管理。

Windows 选择「独立服务」，Android 打开连接页，两端输入同一个 Core 的可信 HTTPS 地址和账户。Android 需要可访问的 Core；当前没有默认公网服务或内置账户。生产 Core 停用模型回复。手机浏览器的独立演示见下文。

## 开发与测试

使用 Python x64、Node.js/npm。在仓库根目录执行：

```powershell
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
npm.cmd --prefix frontend ci
.\start-development.ps1
```

本地开发页面使用 `http://127.0.0.1:5174/`，后端仅监听 `127.0.0.1:8001`，使用 `backend/data/soulseed-development.db`。Ctrl+C 停止该启动器创建的进程。开发端点仅供本机使用。

```powershell
.venv\Scripts\python.exe backend/scripts/run_isolated.py tests
npm.cmd --prefix frontend test
npm.cmd --prefix frontend run dev:mobile
```

隔离测试使用临时库。手机演示默认地址为 `http://127.0.0.1:5180/mobile-preview/`，使用预置展示内容。Android 原生候选构建使用实际服务入口。

## 构建

Windows 工具链及输出见 [Windows 构建](windows-build.md)。Android 需要 JDK 21、Android SDK 36 与 Build Tools 36.0.0。用环境变量指定本机 SDK 和工具路径，避免将绝对路径或签名密钥写入仓库：

```powershell
npm.cmd --prefix frontend run sync:android
Push-Location frontend/android
.\gradlew.bat :app:assembleRelease
Pop-Location
```

Release APK 由部署者用自己的安全密钥签名。当前验收 APK 使用开发签名。保持 Windows 与 Android 候选应用标识独立，构建不会自动替换已安装版。

## 独立 Core

在 Linux amd64 的 Docker 环境，准备仓库外受保护的数据、备份和 TLS 目录，并根据 [生产环境模板](../deploy/core.production.env.example) 建立 `core.env`。客户端使用的域名及端口和证书、`SOULSEED_CORE_ORIGIN` 保持一致。默认仅绑定回环；私网访问需显式配置可控的监听地址与防火墙。

```bash
core() { docker compose --env-file /secure/core.env -f compose.core.production.yaml "$@"; }
core build core
core run --rm --no-deps core init --owner my-owner
core run --rm --no-deps core setup-accounts
core run --rm --no-deps core add-account --user my-owner
core up -d --no-build
core ps
```

账号命令交互读取口令。启动后从客户端创建数字个体。可使用已导入的 `soulseed-core:2.10.0-rc.1` 镜像代替构建。正式数据与桌面 DPAPI 资料留在各自位置。备份、恢复和转换限制见 [候选验收说明](integration-candidate.md) 与 [M4 备份机制](core-m4.md#自动备份与恢复)。
