# Soulseed 移动体验

## 电脑本机的真实经历（M1）

在项目根目录构建移动界面，然后显式选择要读取的现有数据库。以下命令使用项目开发库。脚本会在默认浏览器打开一次性授权页面，随后移除地址中的授权片段。

```powershell
npm.cmd --prefix frontend run build:mobile
.\.venv\Scripts\python.exe backend/scripts/preview_moments.py --database backend/data/soulseed-development.db
```

如要查看已安装桌面版的记录，改用 `"$env:LOCALAPPDATA\com.soulseed.desktop\data\soulseed-desktop.db"`。预览服务只绑定 `127.0.0.1:4181`，只读打开 SQLite，授权在一小时后过期。关闭预览服务后可重新运行命令授权。真实经历和收藏与下方的局域网演示分开，真实模式时只会读取当前已授权角色。收藏仅存当前浏览器。

真实记录只包含有证据的已完成自主探索，以及带原始用户确认和同会话依据的有效共同经历。共同经历缺少独立发生时间时显示确认时间。真实模式下的空列表会显示「还没有留下可以回顾的经历。」。

## 局域网演示

在 `D:\Projects\soulseed\frontend` 中运行以下命令。手机与电脑连接同一个 Wi-Fi 后，在手机浏览器打开终端显示的对应 Wi-Fi 地址，路径为 `/mobile-preview/`。

```powershell
npm run build:mobile
npm run preview:mobile -- --host 0.0.0.0
```

电脑本机打开 [http://127.0.0.1:4180/mobile-preview/](http://127.0.0.1:4180/mobile-preview/)。点数字种子可进入数字个体列表，再点大肥鱼卡片进入她的空间。空间中的「今天留下的痕迹」和底栏「经历」都能打开示例故事。Vite 从独立的 `dist-mobile` 目录提供静态文件。会话、计划、探索操作和故事收藏只保存在当前地址下的浏览器存储，在设置里可以重置。日常开发可在电脑上使用 `npm run dev:mobile`，地址为 `http://127.0.0.1:5180/mobile-preview/`。

在未来的 HTTPS 静态站点，将 `dist-mobile` 挂载在 `/mobile-preview/`。该路径包含 manifest、主屏幕图标以及仅对移动预览生效的离线缓存。浏览器首次成功缓存后，可以离线重新打开；同 Wi-Fi 的 HTTP 地址用于普通浏览器预览。

## 验证

保持构建预览运行，在另一个 PowerShell 中执行这组验证命令。

```powershell
npm test
npx tsc --noEmit
npx tsc --project mobile-preview/tsconfig.json
npm run build
$env:MOBILE_CHROMIUM_CHANNEL = 'chrome'
node e2e/mobile-preview.mjs
```

以本机安装的 Chrome 运行 Playwright，截图保存在仓库根目录的 `.soulseed-draft-experiments/living-moments/screenshots`。有 Playwright 自带 Chromium 时可省略 `MOBILE_CHROMIUM_CHANNEL`。如需运行原有桌面 Web 页面冒烟测试，在 `127.0.0.1:4174` 启动 `npm run preview -- --port 4174`，并设置 `MOBILE_DESKTOP_URL=http://127.0.0.1:4174/`。脚本拦截桌面页面的 API 请求。

安装 Playwright WebKit 后，将 `MOBILE_PREVIEW_BROWSER` 设为 `webkit`，即可复跑移动交互和尺寸检查。

## 素材

品牌标志、图标、大肥鱼立绘与鲸海小屋使用项目中的正式素材。随构建打包的演示照片来自 Pexels。 [云景](https://www.pexels.com/photo/beautiful-blue-sky-with-fluffy-white-clouds-35845570/) · [温室](https://www.pexels.com/photo/a-view-of-a-greenhouse-with-flowers-and-plants-18067014/) · [星空](https://www.pexels.com/photo/milky-way-over-mountains-at-night-3213577/) · [海面](https://images.pexels.com/photos/189349/pexels-photo-189349.jpeg) · [贝壳](https://www.pexels.com/photo/shell-on-seashore-1459538/)
