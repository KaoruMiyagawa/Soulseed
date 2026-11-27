# Soulseed Mobile · M1

Android M1 使用 Capacitor 8 封装 Living Interface。数字种子、角色空间、Moments 和形变转场沿用现有 React 代码及 Soulseed 素材。Windows 端的 Tauri 工程独立运行。

Capacitor 能在 Android WebView 和 iOS WKWebView 复用这套页面，同时让系统处理启动页、键盘、安全区域与返回操作。现有 Tauri 桌面进程负责启动 Windows 本地后端。迁移该外壳到手机会涉及 Rust 移动工具链和桌面进程启动逻辑，本轮选择保留已工作的 Windows 路径。

## 构建 Android

需要 Node.js 22 或更新版本、JDK 21、Android SDK 平台 36 及 Build Tools 35.0.0 和 36.0.0。设置本机 `JAVA_HOME` 和 `ANDROID_HOME` 指向相应工具。Windows PowerShell 命令如下。

```powershell
Set-Location frontend
npm.cmd ci --no-audit
npm.cmd run sync:android
Set-Location android
.\gradlew.bat :app:assembleDebug
```

APK 生成在 `frontend/android/app/build/outputs/apk/debug/app-debug.apk`。此版本的包名为 `com.soulseed.mobile`，版本为 `1.0.0-m1`，最低 Android 7（API 24），面向 Android 16（API 36）。验收包用 Android 调试证书签名，可用 `adb install` 或在 Android 手机上从文件管理器打开安装。它尚未配置应用商店发布签名。

## 数据与服务

安装包内有离线演示及正式品牌和角色素材。会话输入、收藏和设置保存在应用 WebView 的本机存储中。聊天页面不会调用模型。经历、生活和探索记录显示为示例。这个构建产物没有捆绑数据库、账户或生产连接配置。

Vite 的原生构建使用自己的输出目录、演示存储命名空间和本机 WebView 入口，并关闭浏览器预览用的 Service Worker。浏览器原有的本机真实 Moments 入口仍使用已有鉴权路径。`MomentsService` 定义服务端记录的读取接口，客户端发布前还需接入真实身份验证、角色授权和数据服务。

云端身份、跨端同步，以及由服务端持续执行的聊天与自主活动都需要真实后端。Android M1 不依赖个人电脑开机。

## iOS

React 入口、Capacitor 配置及退回系统 WebView 的安全区域实现可供 iOS 复用。后续在 Mac 上安装同版本的 `@capacitor/ios`，构建 `dist-native` 并运行 `npx cap add ios`。iOS 工程、签名、iPhone 安全区域和键盘验收仍待在 macOS 上完成。
