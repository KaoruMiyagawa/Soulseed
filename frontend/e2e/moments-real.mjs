import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { expect } from "@playwright/test";
import { chromium, devices, webkit } from "playwright";

const origin = "http://127.0.0.1:4181";
const key = process.env.MOMENTS_QA_KEY;
const expected = process.env.MOMENTS_QA_RECORD;
const output = process.env.MOMENTS_QA_SCREENSHOTS;
const evidenceCases = process.env.MOMENTS_QA_EVIDENCE_CASES === "1";
if (!key || !["exploration", "shared", "empty"].includes(expected)) {
  throw new Error("Set the local preview's one-time QA grant and expected record type.");
}
const engine = process.env.MOBILE_PREVIEW_BROWSER || "chromium";
const browser = engine === "webkit"
  ? await webkit.launch({ executablePath: process.env.MOBILE_WEBKIT_EXECUTABLE })
  : await chromium.launch({ channel: process.env.MOBILE_CHROMIUM_CHANNEL });
const profile = engine === "webkit" ? devices["iPhone 13"] : devices["Pixel 7"];
const viewport = evidenceCases ? { width: 320, height: 568 }
  : engine === "webkit" ? { width: 375, height: 667 } : { width: 390, height: 844 };

try {
  const context = await browser.newContext({ ...profile, deviceScaleFactor: 1, viewport });
  const apiPath = "/api/characters/big_fish/moments";
  const pageUrl = origin + apiPath;
  let externalHeaders;
  if (evidenceCases) {
    await context.route("https://example.invalid/**", async (route) => {
      externalHeaders = await route.request().allHeaders();
      await route.fulfill({ contentType: "text/html", body: "<title>Isolated evidence destination</title>" });
    });
    await context.route(pageUrl, async (route) => {
      const response = await route.fetch();
      if (!response.ok()) return route.fulfill({ response });
      const feed = await response.json();
      const record = feed.moments.find((item) => item.type === "exploration");
      assert.ok(record);
      // Faults are injected only into this authenticated test response.
      record.title = "测试记录 · 证据对应关系";
      record.claims = [
        { text: "这项发现共有两条证据，引用顺序与来源列表不同。", source_ids: ["b", "a"] },
        { text: "测试缺失证据。", source_ids: ["missing"] },
        { text: "测试不安全链接。", source_ids: ["invalid"] },
        { text: "测试未保存摘录。", source_ids: ["empty"] },
        { text: "测试没有任何引用。", source_ids: [] },
      ];
      record.sources = [
        { id: "a", title: "网页 A", url: "https://example.invalid/a", excerpt: "独立的摘录 A", time: record.time },
        { id: "b", title: "网页 B", url: "https://example.invalid/b", excerpt: "独立的摘录 B", time: record.time },
        { id: "invalid", title: "无效链接", url: "javascript:void(0)", excerpt: "仍保存的旧摘录", time: record.time },
        { id: "empty", title: "无摘录状态", url: "https://example.invalid/empty", excerpt: "", time: null },
      ];
      return route.fulfill({ response, json: { ...feed, moments: [record] } });
    });
  }
  const page = await context.newPage();
  const issues = [];
  page.on("pageerror", () => issues.push("runtime error"));
  page.on("request", (request) => {
    if (new URL(request.url()).origin !== origin) issues.push("cross-origin request");
  });
  const denied = await context.request.get(pageUrl);
  assert.equal(denied.status(), 401);
  // Keep the credential out of failure diagnostics, screenshot metadata and test reports.
  const access = new URLSearchParams({ access: key });
  const entry = origin + "/mobile-preview/#" + access;
  const apiResponse = page.waitForResponse((response) => response.url() === pageUrl && response.ok());
  await page.goto(entry).catch(() => { throw new Error("Local real preview could not be opened."); });
  await expect(page.getByText("真实记录 · 仅本机")).toBeVisible();
  const feed = await (await apiResponse).json();
  assert.equal(new URL(page.url()).hash, "#/space/big-fish/moments");

  async function screenshot(name) {
    if (!output) return;
    await mkdir(output, { recursive: true });
    await page.screenshot({ path: path.join(output, name + ".png"), animations: "disabled" });
  }

  // Opaque blocks are applied in the rendering pass, before any image is saved.
  const redact = () => page.addStyleTag({ content: `
    .lm-private, .lm-private *, .lm-morph-title { color: transparent !important; -webkit-text-fill-color: transparent !important;
      text-shadow: none !important; text-decoration: none !important; background: #a6b8ce !important; border-radius: 4px; }
  ` });
  assert.equal(await page.evaluate(async () => "serviceWorker" in navigator && !!(await navigator.serviceWorker.getRegistration())), false);
  await expect(page.getByText("海窗边的午后")).toHaveCount(0);
  if (expected === "empty") {
    await expect(page.getByText("还没有留下可以回顾的经历。")).toBeVisible();
    await expect(page.locator("[data-moment-card]")).toHaveCount(0);
    await screenshot("real-empty");
  } else {
    const card = page.locator("[data-moment-card]").first();
    await expect(card).toBeVisible();
    await expect(card.locator("img")).toHaveCount(0);
    await expect(card.locator("[data-morph-art]")).toHaveClass(new RegExp("lm-record-" + expected));
    await redact();
    await screenshot("real-list-redacted");
    await card.tap();
    await expect(page.locator("dialog[open] .lm-morph-layer")).toBeAttached();
    await expect(page.locator(".lm-morph-layer")).toHaveCount(0);
    const story = page.locator(".lm-dialog");
    await expect(story).toBeVisible();
    await expect(story.getByText(expected === "shared" ? "确认时间" : "完成时间", { exact: true })).toBeVisible();
    await expect(story.locator("time").first()).toHaveAttribute("datetime", /T/);
    if (expected === "exploration") {
      const detail = page.getByRole("dialog", { name: "证据详情" });
      const storyScroll = story.locator(".lm-dialog-scroll");
      const firstClaim = story.getByRole("region", { name: "有来源的发现" }).locator("li").first();
      const trigger = firstClaim.getByRole("button").first();
      await trigger.scrollIntoViewIfNeeded();
      const top = await storyScroll.evaluate((node) => node.scrollTop);
      await screenshot("real-citations-redacted");
      await trigger.tap();
      await expect(detail).toBeVisible();
      const record = feed.moments.find((item) => item.type === "exploration");
      const source = record.sources.find((item) => item.id === record.claims[0].source_ids[0]);
      const excerpt = detail.getByRole("region", { name: "原始摘录" }).locator("blockquote");
      await expect(excerpt).toBeInViewport();
      assert.ok(await excerpt.evaluate((node, value) => node.textContent === value, source.excerpt), "Exact archived excerpt is displayed");
      const external = detail.getByRole("link", { name: "打开来源网页" });
      await expect(external).toHaveAttribute("target", "_blank");
      await expect(external).toHaveAttribute("rel", "noopener noreferrer");
      await expect(external).toHaveAttribute("referrerpolicy", "no-referrer");
      assert.ok(await external.evaluate((node, value) => node.href === new URL(value).href, source.url));
      await screenshot("real-evidence-redacted");
      await page.goBack();
      await expect(detail).toBeHidden();
      await expect(trigger).toBeFocused();
      assert.equal(await storyScroll.evaluate((node) => node.scrollTop), top);
      await screenshot("real-story-return-redacted");
      await page.goForward();
      await expect(detail).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(detail).toBeHidden();
      await expect(trigger).toBeFocused();

      if (evidenceCases) {
        const dismiss = () => detail.getByRole("button", { name: "关闭证据并返回故事" }).click();
        const box = () => page.locator("[aria-label='原始摘录'] blockquote");
        await expect(trigger).toHaveText("来源 2");
        await firstClaim.getByRole("button", { name: "发现 1 的来源 1" }).click();
        await expect(box()).toHaveText("独立的摘录 A");
        const popup = context.waitForEvent("page");
        await external.click();
        const sourcePage = await popup;
        await sourcePage.waitForLoadState();
        assert.equal(await sourcePage.evaluate(() => window.opener), null);
        assert.ok(externalHeaders && !externalHeaders.referer && !externalHeaders.cookie);
        await sourcePage.close();
        await dismiss();
        await story.getByRole("button", { name: /缺失证据/ }).click();
        await expect(detail.getByRole("status")).toHaveText(/缺失或不可用/);
        await expect(external).toHaveCount(0);
        await dismiss();
        await story.getByRole("button", { name: "发现 3 的来源 3" }).click();
        await expect(detail.getByRole("status")).toHaveText(/链接无效/);
        await expect(box()).toHaveText("仍保存的旧摘录");
        await expect(external).toHaveCount(0);
        await dismiss();
        await story.getByRole("button", { name: "发现 4 的来源 4" }).click();
        await expect(detail.getByRole("status")).toHaveText(/未保存原始摘录/);
        await dismiss();
        await expect(story.getByText("这项发现没有关联证据。")).toBeVisible();
      }
      const sourceList = story.locator(".lm-record-sources");
      await sourceList.locator("summary").click();
      const listTrigger = sourceList.locator(".lm-evidence-entry").first();
      await listTrigger.click();
      await expect(detail).toBeVisible();
      await detail.getByRole("button", { name: "关闭证据并返回故事" }).click();
      await expect(detail).toBeHidden();
      await expect(listTrigger).toBeFocused();
    } else {
      await expect(story.getByText("用户已明确确认完成")).toBeVisible();
      await story.getByText("原始确认与会话引用").click();
      await expect(story.locator(".lm-record-sources blockquote")).not.toBeEmpty();
    }
    await screenshot("real-details-redacted");
    await story.locator(".lm-record-sources").scrollIntoViewIfNeeded();
    await screenshot("real-sources-redacted");
    await story.getByRole("button", { name: "收藏这个瞬间" }).click();
    await page.goBack();
    await expect(story).toBeHidden();
    await expect(card).toBeFocused();
    await page.reload();
    await page.getByRole("button", { name: "只看收藏" }).click();
    await expect(page.locator("[data-moment-card]")).toHaveCount(1);
    await card.click();
    await expect(story.getByRole("button", { name: "已收藏" })).toBeVisible();
    await story.getByRole("button", { name: "已收藏" }).click();
    await story.getByRole("button", { name: "收起故事并返回原卡片" }).click();
    await expect(story).toBeHidden();
    await expect(page.getByText("还没有收藏的瞬间")).toBeVisible();
    assert.equal(await page.evaluate(() => {
      const keys = Object.keys(localStorage).filter((item) => item.startsWith("soulseed.moments.bookmarks."));
      return keys.length === 1 && localStorage.getItem(keys[0]) === "[]";
    }), true);
  }
  assert.deepEqual(issues, []);
  console.log(`${engine} · ${expected} · authorized live API and UI verified`);
} finally {
  await browser.close();
}
