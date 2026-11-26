import { mkdir } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { chromium, webkit, devices } from "playwright";
import { expect } from "@playwright/test";

const engine = process.env.MOBILE_PREVIEW_BROWSER || "chromium";
const base = process.env.MOBILE_PREVIEW_URL || "http://127.0.0.1:4180/mobile-preview/";
const desktopUrl = process.env.MOBILE_DESKTOP_URL;
const output = process.env.MOBILE_PREVIEW_SCREENSHOTS || fileURLToPath(
  new URL("../../.soulseed-draft-experiments/living-moments/screenshots/", import.meta.url),
);
const browser = engine === "webkit" ? await webkit.launch({ executablePath: process.env.MOBILE_WEBKIT_EXECUTABLE }) : await chromium.launch(
  process.env.MOBILE_CHROMIUM_CHANNEL ? { channel: process.env.MOBILE_CHROMIUM_CHANNEL } : {},
);
const profile = engine === "webkit" ? devices["iPhone 13"] : devices["Pixel 7"];
const mobile = { ...profile, deviceScaleFactor: 1, viewport: { width: 390, height: 844 } };
const storeKey = "soulseed.mobile-preview.v1";

await mkdir(output, { recursive: true });

function verifyRequests(context) {
  const errors = [];
  const origin = new URL(base).origin;
  context.on("request", (request) => {
    const url = new URL(request.url());
    if (url.origin !== origin || !url.pathname.startsWith("/mobile-preview/")) errors.push(request.url());
  });
  context.on("page", (page) => page.on("pageerror", (error) => errors.push(error.message)));
  return () => assert.deepEqual(errors, [], "The preview uses only its own static assets and has no runtime errors");
}

async function shot(page, name) {
  if (engine !== "chromium") return;
  await page.evaluate(async () => {
    await Promise.allSettled(document.getAnimations().filter((animation) =>
      Number.isFinite(animation.effect?.getComputedTiming().endTime)).map((animation) => animation.finished));
    await Promise.allSettled(Array.from(document.images, (image) => image.decode()));
  });
  await page.screenshot({ path: path.join(output, name + ".png"), animations: "disabled" });
}

const title = (page, name) => expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
const button = (page, name) => page.getByRole("button", { name, exact: typeof name === "string" });
const link = (page, name) => page.getByRole("link", { name, exact: true });
const close = (page) => button(page, "关闭弹层").click();
const back = (page) => button(page, "返回").click();

async function fits(page, width) {
  assert.equal(await page.evaluate(() => document.documentElement.clientWidth), width);
  assert.equal(await page.evaluate(() => document.body.scrollWidth), width);
  const screen = page.locator(".mp-screen");
  assert.ok(await screen.evaluate((node) => node.scrollWidth <= node.clientWidth + 1), "screen fits viewport");
  const dock = page.locator(".mp-dock");
  if (await dock.count()) {
    const box = await dock.boundingBox();
    assert.ok(box && box.y + box.height <= page.viewportSize().height + 1, "dock stays at bottom");
  }
}

async function runJourney() {
  const context = await browser.newContext(mobile);
  const checkRequests = verifyRequests(context);
  const page = await context.newPage();
  await page.goto(base);
  await title(page, /一颗种子/);
  await shot(page, "01-home");
  await link(page, "进入 Soulseed").click();
  await title(page, "数字个体");
  await shot(page, "02-library");
  await button(page, /Lumen/).click();
  await expect(page.getByRole("dialog")).toContainText("概念档案");
  await close(page);
  await button(page, "搜索数字个体").click();
  await page.getByRole("searchbox").fill("找不到");
  await expect(page.getByText("没有匹配的数字个体")).toBeVisible();
  await button(page, "关闭搜索").click();
  await button(page, /大肥鱼/).click();
  await title(page, "大肥鱼");
  await shot(page, "03-space");
  await button(page, "角色资料").click();
  await expect(page.getByRole("dialog", { name: "大肥鱼" })).toBeVisible();
  await shot(page, "10-profile");
  await close(page);

  await link(page, "对话").click();
  await expect(page.getByText("本地演示 · 无模型回复")).toBeVisible();
  const message = page.getByRole("textbox", { name: "消息" });
  const originalHeight = (await message.boundingBox()).height;
  await message.tap();
  await expect(message).toBeFocused();
  await message.fill("今天也想听听海风。\n等到天晴，一起从海窗看看。");
  assert.ok((await message.boundingBox()).height > originalHeight, "composer grows with multiple lines");
  await page.evaluate(() => {
    Object.defineProperty(visualViewport, "height", { configurable: true, value: innerHeight - 300 });
    visualViewport.dispatchEvent(new Event("resize"));
  });
  await expect.poll(async () => (await button(page, "发送消息").boundingBox()).y).toBeLessThan(500);
  await page.evaluate(() => {
    Reflect.deleteProperty(visualViewport, "height");
    visualViewport.dispatchEvent(new Event("resize"));
  });
  await page.setViewportSize({ width: 390, height: 520 });
  await expect.poll(async () => (await button(page, "发送消息").boundingBox()).y).toBeLessThan(470);
  await expect(message).toBeFocused();
  await page.setViewportSize(mobile.viewport);
  await button(page, "发送消息").tap();
  await expect(page.getByRole("log")).toContainText("今天也想听听海风。");
  await expect(page.getByRole("log")).toContainText("本地已保存");
  assert.equal(await page.locator(".mp-message-individual").count(), 2);
  await message.blur();
  await shot(page, "04-chat");
  await button(page, "打开会话列表").click();
  await expect(page.getByRole("dialog", { name: "会话列表" })).toBeVisible();
  await shot(page, "07-conversations");
  await button(page, /第一颗星/).click();
  await expect(page.getByRole("log")).toContainText("在海窗边等第一颗星");
  await button(page, "打开会话列表").click();
  await button(page, "新建本地会话").click();
  await expect(page.getByText("新的对话")).toBeVisible();
  await message.fill("本地刷新测试");
  await button(page, "发送消息").click();
  await page.reload();
  await expect(page.getByRole("log")).toContainText("本地刷新测试");
  await button(page, "返回角色空间").click();
  await title(page, "大肥鱼");

  await link(page, "生活").click();
  await title(page, "生活");
  await shot(page, "05-life");
  const firstStory = button(page, /在海边捡到一枚贝壳/);
  await firstStory.focus();
  await firstStory.press("Enter");
  await expect(page.getByRole("dialog")).toContainText("示例记录");
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(firstStory).toBeFocused();
  await button(page, "手帐").click();
  await expect(button(page, "手帐")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("开始分享还没想清楚的事")).toHaveCount(0);
  await button(page, "计划").click();
  await button(page, "开始").first().click();
  await button(page, "标记完成").click();
  await expect(page.getByText("已完成", { exact: true })).toBeVisible();
  await shot(page, "11-plans");
  await page.reload();
  await button(page, "计划").click();
  await expect(page.getByText("已完成", { exact: true })).toBeVisible();

  await link(page, "成长").click();
  await title(page, "成长");
  await shot(page, "12-growth");
  await link(page, "探索").click();
  await title(page, "探索");
  await shot(page, "06-explore");
  await button(page, /熟悉的事物与归属感/).click();
  await expect(page.getByRole("dialog")).toContainText("示例研究");
  await shot(page, "08-research");
  await button(page, "查看来源与证据").click();
  await expect(page.getByRole("dialog", { name: "来源与证据" })).toBeVisible();
  await shot(page, "13-evidence");
  await button(page, "返回研究详情").click();
  await close(page);
  await button(page, /探索状态/).click();
  await button(page, /暂停自主探索/).click();
  await expect(button(page, "重试示例任务")).toBeDisabled();
  await button(page, /恢复自主探索/).click();
  await button(page, "重试示例任务").click();
  await expect(page.getByText("正在载入示例研究…")).toBeVisible();
  await expect(page.getByText(/示例任务已完成/)).toBeVisible();
  await expect(page.getByRole("progressbar")).toHaveAttribute("value", "3");
  await close(page);
  await link(page, "空间").click();
  await title(page, "大肥鱼");

  await page.goto(base);
  await button(page, "打开平台设置").click();
  await title(page, "设置");
  await shot(page, "09-settings");
  await page.getByRole("switch").click();
  await expect(page.getByRole("switch")).toHaveAttribute("aria-checked", "true");
  await button(page, /关于移动体验/).click();
  await expect(page.getByRole("dialog")).toContainText("当前浏览器");
  await close(page);
  await back(page);
  await title(page, /一颗种子/);
  await link(page, "进入 Soulseed").click();
  await link(page, "创建").click();
  await title(page, "创建数字个体");
  await expect(page.getByText("即将推出")).toBeVisible();
  await shot(page, "14-create");

  if (engine === "chromium") {
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    const cdp = await context.newCDPSession(page);
    const { installabilityErrors } = await cdp.send("Page.getInstallabilityErrors");
    assert.deepEqual(installabilityErrors.filter(({ errorId }) => errorId !== "in-incognito"), [],
      "Chromium recognizes the preview PWA in a disposable browser context");
    await cdp.detach();
    await context.setOffline(true);
    await page.reload();
    await title(page, "创建数字个体");
    await link(page, "浏览数字个体").click();
    await title(page, "数字个体");
    await expect.poll(() => page.locator(".mp-feature-card img").evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
    await context.setOffline(false);
  }

  await page.evaluate((key) => localStorage.setItem(key, "{invalid-json"), storeKey);
  await page.goto(base + "#/settings");
  await page.reload();
  await expect(page.getByText(/已恢复示例数据/)).toBeVisible();
  checkRequests();
  await context.close();
  console.log(`${engine} · 完整交互、刷新与错误恢复通过`);
}

async function runEdgeGesture() {
  if (engine !== "chromium") return;
  const context = await browser.newContext(mobile);
  const page = await context.newPage();
  await page.goto(base);
  await link(page, "进入 Soulseed").click();
  await button(page, /大肥鱼/).click();
  await title(page, "大肥鱼");
  const input = await context.newCDPSession(page);
  await input.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 7, y: 330 }] });
  for (const x of [31, 65, 97, 131]) {
    await input.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: 332 }] });
  }
  await input.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await title(page, "数字个体");
  await context.close();
  console.log("chromium · 触屏边缘返回手势通过");
}

async function runSizes() {
  for (const [width, height] of [[320, 568], [375, 667], [390, 844], [430, 932], [768, 1024], [1440, 940]]) {
    const context = await browser.newContext(width < 650 ? { ...profile, deviceScaleFactor: 1, viewport: { width, height } }
      : { viewport: { width, height }, hasTouch: width === 768 });
    const checkRequests = verifyRequests(context);
    const page = await context.newPage();
    await page.goto(base);
    await title(page, /一颗种子/);
    await fits(page, width);
    if (width !== 390) await shot(page, `viewport-${width}`);
    await button(page, "触碰数字种子，进入 Soulseed").click();
    await fits(page, width);
    await page.locator(".mp-screen").evaluate((node) => { node.scrollTop = 108; });
    const individual = button(page, "进入大肥鱼的个人空间");
    const libraryOffset = await page.locator(".mp-screen").evaluate((node) => node.scrollTop);
    await individual.evaluate((node) => { node.click(); node.click(); });
    await title(page, "大肥鱼");
    await fits(page, width);
    const origin = button(page, /海窗边的午后/);
    await origin.scrollIntoViewIfNeeded();
    const worldOffset = await page.locator(".mp-screen").evaluate((node) => node.scrollTop);
    await origin.click();
    const story = page.getByRole("dialog", { name: "海窗边的午后" });
    await expect(story).toBeVisible();
    await expect(story).toContainText("非真实记录");
    const bounds = await story.boundingBox();
    assert.equal(bounds.width, width);
    await button(page, "下一段").click();
    await expect(page.getByRole("dialog", { name: "傍晚的潮线" })).toBeVisible();
    await page.goBack();
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(origin).toBeFocused();
    assert.equal(await page.locator(".mp-screen").evaluate((node) => node.scrollTop), worldOffset, "world scroll is restored");
    await page.goBack();
    await title(page, "数字个体");
    await expect(individual).toBeFocused();
    assert.equal(await page.locator(".mp-screen").evaluate((node) => node.scrollTop), libraryOffset, "library scroll is restored");
    await individual.click();
    await title(page, "大肥鱼");
    await link(page, "生活").click();
    await fits(page, width);
    const dockBefore = await page.locator(".mp-dock").boundingBox();
    await page.locator(".mp-screen").evaluate((node) => { node.scrollTop = node.scrollHeight; });
    assert.deepEqual(await page.locator(".mp-dock").boundingBox(), dockBefore);
    if (width <= 375) assert.ok(await page.locator(".mp-screen").evaluate((node) => node.scrollTop > 0));
    await link(page, "对话").click();
    await fits(page, width);
    const message = page.getByRole("textbox", { name: "消息" });
    await message.fill("窄屏布局测试");
    await button(page, "发送消息").click();
    await expect(page.getByRole("log")).toContainText("窄屏布局测试");
    await button(page, "返回角色空间").click();
    await title(page, "大肥鱼");
    checkRequests();
    await context.close();
    console.log(`${engine} · ${width}×${height} 展开、切换、反向返回、滚动、焦点与聊天通过`);
  }
}

async function runMoments() {
  const context = await browser.newContext(mobile);
  const checkRequests = verifyRequests(context);
  const page = await context.newPage();
  await page.goto(base);
  await link(page, "进入 Soulseed").click();
  await expect(page.locator(".lm-seed-reveal")).toBeAttached();
  await expect(page.locator(".lm-seed-reveal")).toHaveCount(0);
  await button(page, "进入大肥鱼的个人空间").click();
  await expect(page.locator('.lm-morph-layer[data-direction="open"]')).toBeAttached();
  await expect(page.locator(".lm-morph-layer")).toHaveCount(0);
  await link(page, "经历").click();
  await title(page, /生活的痕迹/);
  await shot(page, "15-moments");
  const first = button(page, /海窗边的午后/);
  await first.tap();
  const story = page.getByRole("dialog", { name: "海窗边的午后" });
  await expect(story.locator('.lm-morph-layer[data-direction="open"]')).toBeAttached();
  await expect(story).toContainText("预置的演示故事", { useInnerText: false });
  await shot(page, "16-moment-story");
  await button(page, "收藏这个瞬间").click();
  await expect(button(page, "已收藏")).toHaveAttribute("aria-pressed", "true");
  await button(page, "下一段").click();
  await expect(page.getByRole("dialog", { name: "傍晚的潮线" })).toBeVisible();
  await shot(page, "17-moment-next");
  await button(page, "收起故事并返回原卡片").evaluate((node) => { node.click(); node.click(); });
  await expect(page.locator('.lm-morph-layer[data-direction="return"]')).toBeAttached();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(first).toBeFocused();
  await page.reload();
  await button(page, "只看收藏").click();
  await expect(page.locator("[data-moment-card]")).toHaveCount(1);
  await expect(first).toContainText("已收藏");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await first.click();
  await expect(story).toBeVisible();
  await expect(page.locator(".lm-morph-layer")).toHaveCount(0);
  await button(page, "已收藏").click();
  await expect(button(page, "收藏这个瞬间")).toHaveAttribute("aria-pressed", "false");
  await button(page, "收起故事并返回原卡片").click();
  await expect(story).toBeHidden();
  await expect(page.getByText("还没有收藏的瞬间")).toBeVisible();
  await page.goto(base);
  await link(page, "进入 Soulseed").click();
  await button(page, "进入大肥鱼的个人空间").click();
  await title(page, "大肥鱼");
  await expect(page.locator(".lm-morph-layer")).toHaveCount(0);
  checkRequests();
  await context.close();
  console.log(`${engine} · 数字种子、双向形变、收藏、刷新与减少动态效果通过`);
}

async function desktopSmoke() {
  if (!desktopUrl || engine !== "chromium") return;
  const context = await browser.newContext({ viewport: { width: 1440, height: 940 } });
  const origin = new URL(desktopUrl).origin;
  await context.route("**/*", async (route) => {
    if (new URL(route.request().url()).origin === origin) await route.continue();
    else if (route.request().url().endsWith("/auth/session")) await route.fulfill({
      json: { user_id: "preview-smoke", character_id: "big-fish" },
      headers: { "access-control-allow-origin": origin, "access-control-allow-credentials": "true" },
    });
    else await route.fulfill({ status: 503, body: "Isolated desktop smoke check" });
  });
  const page = await context.newPage();
  await page.goto(desktopUrl);
  await expect(page.locator(".room-stage")).toBeVisible();
  await expect(page.locator(".mp-app")).toHaveCount(0);
  await shot(page, "desktop-existing-1440");
  await context.close();
  console.log("chromium · 原有桌面 Web 前端 1440×940 渲染通过，API 请求在测试内拦截");
}

try {
  await runJourney();
  await runMoments();
  await runEdgeGesture();
  await runSizes();
  await desktopSmoke();
} finally {
  await browser.close();
}
