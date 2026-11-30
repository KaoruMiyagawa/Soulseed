**English** | [简体中文](README.md)

# Soulseed

Soulseed is a mobile-first, cross-platform platform for digital individuals. Create an individual with its own personality and space, read experiences with traceable sources, and access the same account, individuals, and conversations from Android and Windows when connected to the same Soulseed Core.

**The current source candidate is 2.10.0-rc.1.** Windows runs in local mode or connects to an independent Core. The Android candidate has been verified on an emulator and requires a reachable Core with trusted HTTPS. Hosted service and standalone phone operation are pending.

| Component | Available capabilities |
| --- | --- |
| Android | Living Interface, individual creation and selection, personal spaces, shared conversations, Moments, and source excerpts. System notifications are available while the app can run and connect to Core |
| Windows | Local mode retains Big Fish’s chat, journal, plans, exploration, Moments, and model settings. Service mode uses Core accounts, individuals, and shared conversations |
| Core | Accounts, per-device authorization, persistent data, individual isolation, conversation sync, Moments, and shared companionship inbox and read state. Supports a Linux amd64 production image, HTTPS, health checks, and backup/restore |

### Actual interface

| Android personal space | Android Moments evidence |
| --- | --- |
| <img src="docs/screenshots/rc1-android-space.png" width="240" alt="Android personal space"> | <img src="docs/screenshots/rc1-android-evidence.png" width="240" alt="Android Moments source excerpt"> |

These screenshots come from the Android emulator. The experience and excerpt shown are labeled acceptance fixtures.

![Windows candidate in local chat mode](docs/screenshots/rc1-windows-chat.png)

### Run and verify

- [Install, develop, and build](docs/setup_EN.md)
- [Windows installation and model settings](docs/windows-install.md)
- [Architecture and data boundaries](docs/architecture.md#english)
- [Candidate verification and migration](docs/integration-candidate.md)
- [Changelog](CHANGELOG.md) · [Product roadmap](docs/product_vision.md#english)

Windows local chat has been verified using a real Ollama Qwen3 4B model. Users can select another model in client settings. The production Core candidate disables model replies. Cross-device messaging was verified with an isolated model substitute. Proactive contact defaults to off. Android physical-device testing, remote deployment, iOS, real cross-device model replies, autonomous exploration, and push while the app is fully closed remain pending or unverified.
