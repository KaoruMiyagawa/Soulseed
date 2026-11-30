# Windows 构建 / Windows build

在 Windows x64 使用 PowerShell 7。准备 Python x64、Node.js、Rust MSVC stable、MSVC C++ x64、Windows SDK 和 WebView2。在已配置 MSVC 环境的终端运行：

Use PowerShell 7 on Windows x64 with x64 Python, Node.js, Rust MSVC stable, x64 MSVC C++, the Windows SDK, and WebView2. Run in an MSVC-configured terminal:

```powershell
.venv\Scripts\python.exe -m pip install -r backend/requirements.txt -r backend/requirements-desktop.txt
npm.cmd --prefix frontend ci
.\build-windows.ps1
```

脚本构建 PyInstaller Sidecar、桌面前端和 NSIS，输出至 `desktop-build/release/<版本>/`。可用 `CARGO_TARGET_DIR` 将 Rust 构建缓存置于仓库外。Tauri 从 `tauri.conf.json` 读取产品名与版本。2.10.0-rc.1 使用 `com.soulseed.desktop.candidate`，与 beta.14 的安装及应用数据隔离。

The script builds the PyInstaller Sidecar, desktop frontend, and NSIS installer under `desktop-build/release/<version>/`. Set `CARGO_TARGET_DIR` to place Rust build output outside the repository. Tauri reads the product name and version from `tauri.conf.json`. The `com.soulseed.desktop.candidate` identity separates 2.10.0-rc.1 from beta.14 installations and data.
