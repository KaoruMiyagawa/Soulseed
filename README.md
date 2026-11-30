[English](README_EN.md) | **简体中文**

# Soulseed

Soulseed 是移动端优先的跨平台数字个体平台。用户可以创建有独立人格和个人空间的数字个体，阅读可追溯的经历，并在连接同一个 Soulseed Core 后，从 Android 和 Windows 访问同一账户、角色与会话。

**当前源码候选版为 2.10.0-rc.1。** Windows 可独立运行本地模式，也能连接独立 Core。Android 候选包已在模拟器验证，使用时需要可访问的可信 HTTPS Core。项目尚未提供托管服务，也未完成手机独立运行。

| 组件 | 已有能力 |
| --- | --- |
| Android | Living Interface、数字个体创建与切换、个人空间、共享会话、Moments 和证据详情。应用运行并连接服务时可接收系统通知 |
| Windows | 本地模式保留大肥鱼的对话、手帐、计划、探索、经历及模型设置。独立服务模式使用 Core 的账户、角色与共享会话 |
| Core | 账户和独立设备授权、持久数据、角色隔离、会话同步、Moments、陪伴消息与未读状态。提供 Linux amd64 生产镜像构建、HTTPS、健康检查和备份恢复 |

### 实际界面

| Android 个人空间 | Android Moments 证据 |
| --- | --- |
| <img src="docs/screenshots/rc1-android-space.png" width="240" alt="Android 个人空间"> | <img src="docs/screenshots/rc1-android-evidence.png" width="240" alt="Android Moments 原始摘录"> |

以上为 Android 模拟器实际截图，经历和摘录是明确标注的隔离验收素材。

![Windows 候选版的本地对话界面](docs/screenshots/rc1-windows-chat.png)

### 运行与验证

- [安装、开发运行与构建](docs/setup.md)
- [Windows 安装和模型设置](docs/windows-install.md)
- [架构与数据边界](docs/architecture.md)
- [候选版验收与迁移说明](docs/integration-candidate.md)
- [更新日志](CHANGELOG.md) · [产品路线图](docs/product_vision.md)

Windows 本地真实聊天已使用 Ollama Qwen3 4B 验证，模型可在客户端设置中更换。独立 Core 的生产候选版停用模型回复。双端消息链路用隔离模型替身验收，主动联系默认关闭。Android 真机、远程部署、iOS、跨端真实模型、自主探索和应用完全关闭后的远程推送仍待完成或验收。
