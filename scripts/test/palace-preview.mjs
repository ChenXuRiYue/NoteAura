// Run after npm run preview:ui. Exercise the offline study independently of
// the shipping library plugin and the developer's active browser profile.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { chromium, expect } from "@playwright/test";

const url = pathToFileURL("test-reports/ui-preview/palace.html").href;
const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
  headless: true, args: ["--enable-unsafe-swiftshader"],
});

async function exercise(flat) {
  const viewport = flat ? { width: 390, height: 760 } : { width: 1280, height: 720 };
  const page = await browser.newPage({ viewport, reducedMotion: "reduce", locale: "zh-CN" });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    if (!/^(file|data|blob):/.test(request.url())) errors.push(request.url());
  });
  page.setDefaultTimeout(8000);
  if (flat) await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type.startsWith("webgl") ? null : original.call(this, type, ...args);
    };
    Object.defineProperty(window, "localStorage", { get() { throw new Error("Storage disabled"); } });
  });
  const canvas = page.getByLabel("水榭庭院");
  const button = (name) => page.getByRole("button", { name, exact: typeof name === "string" });
  const click = (name) => button(name).click();
  const place = (name) => click(flat ? new RegExp(name + ".*放置") : name + "，放置记忆");
  const assertHidden = () => expect(page.locator("main")).not.toContainText(/沿河散步|4 公里|铅笔|四座桥/);
  await page.goto(url);
  await expect(button("从纸鹤开始")).toBeVisible();
  if (flat) {
    await expect(canvas).toBeHidden();
    await place("纸鹤");
    await expect(page.getByText(/存储不可用/)).toBeVisible();
  } else {
    await expect(canvas).toBeVisible();
    // Click the actual crane, below the projected label.
    await canvas.click({ position: { x: 259, y: 527 } });
  }
  await click(/沿河散步/);
  await click("放在纸鹤旁");
  await click("合上试一遍");
  await assertHidden();
  const blank = !flat && await canvas.screenshot();
  await page.getByLabel("回想关键词").fill("临时想法");
  await click("看物件");
  await expect(page.getByText("铅笔", { exact: true }).first()).toBeVisible();
  await expect(page.locator("main")).not.toContainText(/沿河散步|4 公里|四座桥/);
  if (!flat) assert.ok(!(await canvas.screenshot()).equals(blank), "The prop must appear on the canvas");
  await click("看联想");
  await expect(page.getByText(/四座桥/)).toBeVisible();
  await expect(page.locator("main")).not.toContainText(/沿河散步|4 公里/);
  await click("核对原文");
  await expect(page.getByText(/临时想法/)).toBeVisible();
  await page.getByText(/查看原文/).click();
  await expect(page.locator("mark")).toContainText("4 公里");
  await click("没想起来");
  await click("修改纸鹤的联想");
  const custom = "纸鹤把书架画成了四座桥。";
  const editor = page.getByLabel("想象一个能提醒你的画面");
  await editor.fill(custom);
  await click("书");
  await click("相机");
  await click(/老桥 → 早市/);
  await click(/全程约 4 公里/);
  await expect(editor).toHaveValue(custom);
  await click("保存修改");
  await click("回到庭院");
  await assertHidden();
  if (!flat) {
    assert.ok(!JSON.stringify(await page.evaluate(() => ({ ...localStorage }))).includes("临时想法"));
    await page.reload();
    await expect(page.getByText("已放置 1 / 3")).toBeVisible();
    await assertHidden();
  }
  await place("银杏");
  await click(/玻璃温室/);
  await click("放在银杏下");
  await click("继续去宫灯放置");
  await click(/收集箱/);
  await click("放在宫灯下");
  await click("回到庭院");
  await click("沿路回想");
  await expect(page.getByLabel("回想关键词")).toHaveValue("");
  await assertHidden();
  if (!flat) assert.ok((await canvas.screenshot()).equals(blank), "No prop should be visible on return");
  for (const [i, name] of ["纸鹤", "银杏", "宫灯"].entries()) {
    await expect(page.getByRole("heading", { name: new RegExp("看到" + name) })).toBeVisible();
    if (i > 0) await click("看物件");
    if (i === 2) await click("看联想");
    await click("核对原文");
    if (i === 0) await expect(page.getByText(custom)).toBeVisible();
    await click("想起了");
  }
  for (const label of ["独立想起", "看过物件", "看过联想"]) await expect(page.getByText(label)).toBeVisible();
  await click("重走需要练习的 2 处");
  await expect(page.getByRole("heading", { name: /看到银杏/ })).toBeVisible();
  await click("核对原文");
  await click("修改联想");
  await click("换一篇");
  await click(/十二月书单/);
  await click("替换这里的记忆");
  await click("返回");
  await click("替换这里的记忆");
  await click("确认替换");
  await click("合上试一遍");
  await click("核对原文");
  await expect(page.getByText(/查看原文/)).toContainText("十二月书单");
  await click("移走记忆");
  await click("确认移走");
  await expect(page.getByText("已放置 2 / 3")).toBeVisible();
  assert.deepEqual(errors, []);
  await page.close();
  console.log(flat ? "PASS · compact, no WebGL or storage" : "PASS · 3D, reload, prop visibility and private input");
}

try {
  await exercise(false);
  await exercise(true);
} finally {
  await browser.close();
}
