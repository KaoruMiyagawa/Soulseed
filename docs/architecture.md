# Soulseed 架构 / Architecture

[English](#english) · [返回 README](../README.md)

Windows 本地模式通过 Tauri 和限权 IPC 访问回环 Sidecar。它使用各安装标识自己的 SQLite 文件，原有人格、记忆、聊天及模型预算在本机运行。模型凭据使用 Windows DPAPI 保存。候选与 beta.14 的安装和数据目录分开。

Android 以 Capacitor 封装 React 界面，Windows 独立服务模式共享相同的账户、角色、会话和 Moments API。Core 是该模式的数据权威，校验账户与角色归属，设备授权可撤销。启用主动联系后，Core 维护共享未读状态，Android 通过系统权限显示运行期间的通知。

| 目录 | 职责 |
| --- | --- |
| `backend/app/` | FastAPI、领域服务、持久化、角色隔离和统一版本契约 `release.json` |
| `frontend/src/` | Windows 界面和双端复用的角色、聊天、证据、账户组件 |
| `frontend/src-tauri/` | Windows 宿主、Sidecar、TLS 连接能力和打包配置 |
| `frontend/android/` | Android 原生壳、应用标识、图标、系统生命周期及权限 |
| `frontend/mobile-preview/` | 已确认的 Living Interface、Moments，分别提供独立演示与实际服务入口 |
| `deploy/`、`compose.core.production.yaml` | 独立 Core 生产配置、持久目录、HTTPS 和备份 |

Moments 按角色从已完成且有证据的探索，以及经确认的共同经历读取。普通对话不会自动成为经历。经历详情展示保存的摘录和时间。证据引用可供人工核查，结论仍需结合原文判断。

生产 Core 停用模型回复和自主探索，主动联系默认关闭。测试替身在开发环境才可启用。Windows 本地模式的真实模型及预算由本地设置控制。本地数据与 Core 数据不会自动互相迁移。正式迁移前需在备份副本验证。

## English

[Back to README](../README_EN.md)

Windows local mode reaches a loopback Sidecar through scoped Tauri IPC. Each application identity has its own SQLite file. Personality, memory, chat, and model budgets run locally. Credentials use Windows DPAPI. The candidate and beta.14 have separate installation and data directories.

Android packages the React UI with Capacitor. Windows service mode and Android share Core’s account, individual, conversation, and Moments APIs. Core owns the service-mode data, enforces account and individual ownership, and supports revocable device sessions. When proactive contact is enabled, Core owns shared unread state and Android can show system notifications while the app runs.

| Path | Responsibility |
| --- | --- |
| `backend/app/` | FastAPI, domain services, persistence, individual isolation, and the release contract in `release.json` |
| `frontend/src/` | Windows UI and shared individual, chat, evidence, and account components |
| `frontend/src-tauri/` | Windows host, Sidecar, TLS connection capabilities, and packaging |
| `frontend/android/` | Android shell, application identity, icons, lifecycle and permissions |
| `frontend/mobile-preview/` | Approved Living Interface and Moments, with separate demo and service entries |
| `deploy/`, `compose.core.production.yaml` | Core production settings, persistent directories, HTTPS, and backup |

Moments reads completed, evidenced explorations and confirmed shared experiences for the selected individual. Ordinary chat does not become an experience automatically. Details show stored excerpts and timestamps. Readers can check a reference against the original evidence before relying on a conclusion.

Production Core has model replies and autonomous exploration disabled, with proactive contact off by default. The substitute is available only for development verification. Windows local mode uses local model and budget settings. Local and Core data do not migrate automatically. Verify a backup copy before migrating real data.
