# Soulseed Windows 候选版 / Windows candidate

2.10.0-rc.1 使用独立的 Soulseed Candidate 安装入口，可与 beta.14 并存。先校验安装包 SHA-256，再运行 x64 NSIS 安装器。启动后，选择「本地模式」体验本机对话，或选择「独立服务」连接你的 Core。

2.10.0-rc.1 installs as Soulseed Candidate alongside beta.14. Check the installer SHA-256, run the x64 NSIS installer, then select Local mode for local chat or Independent service to connect to your Core.

在本地模式的「模型设置」输入 OpenAI Chat Completions 兼容的 API 基础地址、模型 ID 和 Key。候选库拥有独立额度与 Windows 加密配置；既有 beta.14 数据不会自动导入。使用收费服务前请检查其费用和额度。

In Local mode, enter an OpenAI Chat Completions-compatible API base, model ID and key in Model settings. The candidate has its own request budget and Windows-encrypted configuration. Existing beta.14 data is not imported automatically. Check costs and limits before using a paid service.

参阅 [运行指南](setup.md) / [Run guide](setup_EN.md).
