import { resolve, sep } from "node:path";
import { expect, type Locator, type Page } from "@playwright/test";

import { test, type MockWindow } from "./fixtures/tauri";

test.use({ hasTouch: true, launchOptions: { args: ["--enable-unsafe-swiftshader"] } });

async function canvasPixels(page: Page, canvas: Locator) {
  const screenshot = await canvas.screenshot();
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const sample = document.createElement("canvas");
    sample.width = 32;
    sample.height = 24;
    const ctx = sample.getContext("2d")!;
    ctx.drawImage(image, 0, 0, 32, 24);
    return Array.from(ctx.getImageData(0, 0, 32, 24).data);
  }, screenshot.toString("base64"));
}

function colorCount(pixels: number[]) {
  const colors = new Set<string>();
  for (let i = 0; i < pixels.length; i += 4) {
    colors.add(`${pixels[i] >> 4},${pixels[i + 1] >> 4},${pixels[i + 2] >> 4}`);
  }
  return colors.size;
}

function changedPixels(before: number[], after: number[]) {
  return after.filter((value, index) => Math.abs(before[index] - value) > 16).length;
}

async function openPalace(page: Page) {
  const root = resolve("plugins/library/frontend/dist");
  await page.route("**/__library/**", (route) => {
    const file = resolve(root, new URL(route.request().url()).pathname.slice("/__library/".length));
    if (!file.startsWith(`${root}${sep}`)) return route.abort();
    return route.fulfill({ path: file });
  });
  await page.addInitScript(() => {
    const target = window as unknown as MockWindow;
    target.__NA_EXTENSIONS__ = [{
      pluginId: "dev.noteaura.library", generation: 1, pluginName: "笔记记忆宫殿",
      viewId: "library.main", title: "笔记记忆宫殿", entryUrl: `${location.origin}/__library/index.html`,
    }];
    const entries = Array.from({ length: 330 }, (_, index) => ({
      id: `version-${index}`,
      message: index === 0 ? "第一份笔记\n\n记下图书馆的第一条版本记录" : `整理学习笔记 ${index}`,
      time: new Date(Date.UTC(2025, 0, index + 1, 12, 24)).toISOString(),
    })).reverse();
    target.__NA_EXTENSION_RESPONSES__ = {
      "workspace.info": { active_repo: "/workspaces/notes" },
      "files.scan": {
        entries: [
          { path: "README.md", name: "README.md", kind: "file", size: 12 },
          { path: "个人", name: "个人", kind: "directory", size: 0 },
          { path: "个人/草稿.md", name: "草稿.md", kind: "file", size: 20 },
          { path: "资料/草稿.md", name: "草稿.md", kind: "file", size: 22 },
          { path: ".隐藏/配置.md", name: "配置.md", kind: "file", size: 6 },
          { path: "链接.md", name: "链接.md", kind: "symbolicLink", size: 0 },
        ],
        truncated: false,
      },
      "files.readText": { path: "个人/草稿.md", content: "磁盘上最新的草稿正文", truncated: false },
      "git.versionFiles": ["待读清单.txt", "阅读/笔记.md"],
      "git.versionFile": {
        status: "text", content: "# 阅读笔记\n\n当时保存的正文。\n\n" + "阅读摘录。\n".repeat(100),
        removed: false, truncated: false,
      },
    };
    target.__NA_EXTENSION_RESPONSE_SEQUENCES__ = {
      "git.history": [
        { head: "version-329", entries: entries.slice(0, 160), nextOffset: 160 },
        { head: "version-329", entries: entries.slice(160), nextOffset: null },
      ],
      "git.versionFile": [
        target.__NA_EXTENSION_RESPONSES__["git.versionFile"],
        { status: "text", content: "待读清单的上一版正文", removed: true, truncated: false },
      ],
      "files.readText": [
        { path: "个人/草稿.md", content: "还没有版本记录的草稿正文", truncated: false },
      ],
    };
  });

  await page.goto("/");
  await page.getByTestId("primary-sidebar").getByRole("button", { name: "笔记记忆宫殿", exact: true }).click();
  return page.frameLocator("iframe");
}

test("chooses and changes palace maps with the same file collection", async ({ page, tauri }, testInfo) => {
  const frame = await openPalace(page);
  const picker = frame.getByRole("main", { name: "笔记记忆宫殿" });
  const moon = picker.getByRole("button", { name: "月穹中庭", exact: true });
  const classic = picker.getByRole("button", { name: "经典书廊", exact: true });
  const daylight = picker.getByRole("button", { name: "日光阅览室", exact: true });
  const canvas = frame.getByLabel("图书馆三维视图");
  const changeMap = frame.getByRole("button", { name: "选择地图", exact: true });
  const draft = frame.getByRole("button", { name: /^草稿\.md 个人$/ });
  const preview = frame.getByRole("region", { name: "文件预览" });

  await expect(daylight).toBeVisible();
  await expect(moon).toBeVisible();
  await expect(canvas).toHaveCount(0);
  expect((await tauri.callsFor("extension_call")).filter(({ args }) => args.method === "files.scan")).toHaveLength(0);
  await page.screenshot({ path: testInfo.outputPath("palace-map-picker.png") });
  await classic.press("Enter");
  await expect(frame.getByRole("heading", { name: "经典书廊" })).toBeFocused();
  await expect(draft).toBeVisible();
  await expect.poll(async () => colorCount(await canvasPixels(page, canvas))).toBeGreaterThan(25);
  const classicView = await canvasPixels(page, canvas);
  await changeMap.press("Enter");
  await expect(classic).toBeFocused();
  await daylight.click();
  await expect(frame.getByRole("heading", { name: "日光阅览室" })).toBeFocused();
  await expect.poll(async () => colorCount(await canvasPixels(page, canvas))).toBeGreaterThan(25);
  expect(changedPixels(classicView, await canvasPixels(page, canvas))).toBeGreaterThan(450);
  await draft.click();
  await expect(preview.getByText("还没有版本记录的草稿正文")).toBeVisible();
  await preview.getByRole("button", { name: "关闭预览" }).click();

  await changeMap.click();
  await moon.click();
  await expect(frame.getByRole("heading", { name: "月穹中庭" })).toBeFocused();
  await expect.poll(async () => colorCount(await canvasPixels(page, canvas))).toBeGreaterThan(25);
  const enterImmersive = frame.getByRole("button", { name: "沉浸式全屏" });
  const sidebar = page.getByTestId("primary-sidebar");
  await enterImmersive.click();
  await expect(sidebar).toBeHidden();
  await expect.poll(async () => colorCount(await canvasPixels(page, canvas))).toBeGreaterThan(25);
  await page.screenshot({ path: testInfo.outputPath("palace-moon-atrium.png") });
  await canvas.press("Escape");
  await expect(sidebar).toBeVisible();
  await draft.click();
  await expect(preview.getByText("磁盘上最新的草稿正文")).toBeVisible();
  await preview.getByRole("button", { name: "关闭预览" }).click();

  await page.setViewportSize({ width: 420, height: 720 });
  await changeMap.click();
  await expect(moon).toBeFocused();
  await expect(picker.locator(".map-grid")).toHaveCSS("grid-template-columns", /^\d+(\.\d+)?px$/);
  await expect(sidebar).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("palace-map-picker-narrow.png") });
  await classic.tap();
  await expect(frame.getByRole("heading", { name: "经典书廊" })).toBeVisible();
});

test("previews the pavilion and opens a real file from its display stand", async ({ page, tauri }, testInfo) => {
  const frame = await openPalace(page);
  const lantern = frame.getByRole("button", { name: "浮灯水榭", exact: true });
  await lantern.hover();
  await expect(frame.locator(".map-feature h2")).toHaveText("浮灯水榭");
  await expect(frame.locator("canvas")).toHaveCount(0);
  expect((await tauri.callsFor("extension_call")).filter(({ args }) => args.method === "files.scan")).toHaveLength(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await frame.getByRole("button", { name: "进入空间" }).click();
  await expect(frame.getByRole("heading", { name: "浮灯水榭" })).toBeFocused();
  await expect(frame.getByText("3 个文件")).toBeVisible();
  const canvas = frame.getByLabel("图书馆三维视图");
  await expect.poll(async () => colorCount(await canvasPixels(page, canvas))).toBeGreaterThan(30);
  await page.screenshot({ path: testInfo.outputPath("palace-lantern-pavilion.png") });
  const surface = (await canvas.boundingBox())!;
  const middleCover = { x: surface.width * 0.5, y: surface.height * 0.56 };
  await canvas.hover({ position: middleCover });
  await expect(canvas).toHaveCSS("cursor", "pointer");
  await canvas.click({ position: middleCover });
  const preview = frame.getByRole("region", { name: "文件预览" });
  await expect(preview.getByText("还没有版本记录的草稿正文")).toBeVisible();
  const requests = (await tauri.callsFor("extension_call")).filter(({ args }) => args.method === "files.readText");
  expect(requests.map(({ args }) => args.payload)).toEqual([
    { root: "/workspaces/notes", path: "资料/草稿.md", maxBytes: 128 * 1024 },
  ]);
});

test("browses current files and saved versions in one continuous gallery", async ({ page, tauri }, testInfo) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const frame = await openPalace(page);
  await frame.getByRole("button", { name: "经典书廊", exact: true }).click();
  const canvas = frame.getByLabel("图书馆三维视图");
  const scene = frame.getByRole("region", { name: "三维图书馆" });
  const preview = scene.getByRole("region", { name: "文件预览" });
  const closePreview = preview.getByRole("button", { name: "关闭预览" });
  const mode = frame.getByRole("group", { name: "书架内容" });
  await expect(frame.getByRole("heading", { name: "经典书廊" })).toBeVisible();
  await expect(mode.getByRole("button", { name: "文件", pressed: true })).toBeVisible();
  await expect(frame.getByText("3 个文件")).toBeVisible();
  await expect(frame.getByRole("button", { name: /^草稿\.md/ })).toHaveCount(2);
  const fileSearch = frame.getByRole("searchbox", { name: "查找文件" });
  await fileSearch.fill("个人/草稿");
  const draft = frame.getByRole("button", { name: /^草稿\.md 个人$/ });
  await draft.click();
  await expect(preview.getByText("个人/草稿.md")).toBeVisible();
  await expect(preview.getByText("还没有版本记录的草稿正文")).toBeVisible();
  await closePreview.click();
  const immersiveEntry = frame.getByRole("button", { name: "沉浸式全屏" });
  const immersiveExit = frame.getByRole("button", { name: "退出沉浸" });
  const sidebar = page.getByTestId("primary-sidebar");
  const header = page.locator('header[aria-label="应用顶栏"]');
  const directory = frame.getByRole("complementary", { name: "书目" });
  const normalSurface = await canvas.boundingBox();
  await immersiveEntry.click();
  await expect(sidebar).toBeHidden();
  await expect(header).toBeHidden();
  await expect(directory).toBeHidden();
  await expect(immersiveEntry).toBeHidden();
  await expect(immersiveExit).toBeVisible();
  await expect(canvas).toBeFocused();
  await expect.poll(async () => {
    const bounds = await canvas.boundingBox();
    return bounds && [bounds.x, bounds.y, bounds.width, bounds.height].map(Math.round);
  }).toEqual([0, 0, page.viewportSize()!.width, page.viewportSize()!.height]);
  await canvas.click();
  await expect(preview.getByText("磁盘上最新的草稿正文")).toBeVisible();
  const fileCalls = await tauri.callsFor("extension_call");
  expect(fileCalls.filter(({ args }) => String(args.method).startsWith("git."))).toHaveLength(0);
  expect(fileCalls.filter(({ args }) => args.method === "files.readText").map(({ args }) => args.payload)).toEqual([
    { root: "/workspaces/notes", path: "个人/草稿.md", maxBytes: 128 * 1024 },
    { root: "/workspaces/notes", path: "个人/草稿.md", maxBytes: 128 * 1024 },
  ]);
  await page.screenshot({ path: testInfo.outputPath("library-file-preview.png") });
  await closePreview.press("Escape");
  await expect(preview).toBeHidden();
  await expect(sidebar).toBeHidden();
  await expect(canvas).toBeFocused();
  await expect.poll(async () => colorCount(await canvasPixels(page, canvas))).toBeGreaterThan(25);
  await page.screenshot({ path: testInfo.outputPath("library-immersive.png") });
  await canvas.press("Escape");
  await expect(sidebar).toBeVisible();
  await expect(header).toBeVisible();
  await expect(directory).toBeVisible();
  await expect(immersiveEntry).toBeFocused();
  await expect.poll(() => canvas.boundingBox()).toEqual(normalSurface);
  await canvas.click();
  await expect(preview.getByText("磁盘上最新的草稿正文")).toBeVisible();
  await mode.getByRole("button", { name: "版本", exact: true }).click();
  await expect(preview).toBeHidden();
  await expect(frame.getByText(/330 个版本/)).toBeVisible();
  await expect.poll(async () => colorCount(await canvasPixels(page, canvas))).toBeGreaterThan(28);
  await canvas.screenshot({ path: testInfo.outputPath("library-gallery.png") });
  expect((await tauri.callsFor("extension_call")).filter(({ args }) => args.method === "git.history")
    .map(({ args }) => args.payload)).toEqual([
    { head: null, offset: 0, limit: 512 },
    { head: "version-329", offset: 160, limit: 512 },
  ]);
  await expect(frame.getByRole("combobox", { name: "书架范围", exact: true })).toHaveCount(0);

  const navigation = scene.getByRole("group", { name: "书廊导航" });
  const quickViews = scene.getByRole("group", { name: "快速视角" });
  const leftShelf = quickViews.getByRole("button", { name: "左架", exact: true });
  const rightShelf = quickViews.getByRole("button", { name: "右架", exact: true });
  const aisle = quickViews.getByRole("button", { name: "通道", exact: true });
  const currentBay = navigation.getByRole("status", { name: "当前书廊" });
  const nextBay = navigation.getByRole("button", { name: "下一段书廊" });
  const previousBay = navigation.getByRole("button", { name: "上一段书廊" });
  await expect(currentBay).toHaveText("1 / 2");
  await expect(previousBay).toBeDisabled();
  const entrance = await canvasPixels(page, canvas);
  const surface = (await canvas.boundingBox())!;
  const floor = { x: surface.width * 0.52, y: surface.height * 0.74 };
  await canvas.hover({ position: floor });
  await expect(canvas).toHaveCSS("cursor", "crosshair");
  await canvas.screenshot({ path: testInfo.outputPath("library-floor-target.png") });
  await canvas.click({ position: floor });
  await expect.poll(async () => changedPixels(entrance, await canvasPixels(page, canvas))).toBeGreaterThan(120);
  await expect(preview).toBeHidden();

  await frame.getByRole("button", { name: "回到入口", exact: true }).click();
  await expect(currentBay).toHaveText("1 / 2");
  await nextBay.click();
  await expect(currentBay).toHaveText("2 / 2");
  await expect(nextBay).toBeDisabled();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await previousBay.click();
  await expect(currentBay).toHaveText("1 / 2");
  const forward = await canvasPixels(page, canvas);
  await navigation.getByRole("button", { name: "转身 180°" }).click();
  await expect.poll(async () => changedPixels(forward, await canvasPixels(page, canvas))).toBeGreaterThan(120);

  await leftShelf.click();
  await expect(leftShelf).toHaveAttribute("aria-pressed", "true");
  await expect(canvas).toBeFocused();
  const firstShelf = await canvasPixels(page, canvas);
  await canvas.press("q");
  await expect.poll(async () => changedPixels(firstShelf, await canvasPixels(page, canvas))).toBeGreaterThan(120);
  await expect(leftShelf).toHaveAttribute("aria-pressed", "true");
  await canvas.press("PageDown");
  await expect(currentBay).toHaveText("2 / 2");
  await expect(leftShelf).toHaveAttribute("aria-pressed", "true");
  await canvas.press("e");
  await expect(rightShelf).toHaveAttribute("aria-pressed", "true");
  await canvas.press("f");
  await expect(aisle).toHaveAttribute("aria-pressed", "true");
  await canvas.press("Home");
  await expect(currentBay).toHaveText("1 / 2");

  await frame.getByRole("button", { name: "回到入口", exact: true }).click();
  const beforeDrag = await canvasPixels(page, canvas);
  await page.mouse.move(surface.x + surface.width / 2, surface.y + surface.height / 2);
  await page.mouse.down();
  await page.mouse.move(surface.x + surface.width / 2 + 118, surface.y + surface.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => changedPixels(beforeDrag, await canvasPixels(page, canvas))).toBeGreaterThan(120);
  await expect(preview).toBeHidden();
  await page.emulateMedia({ reducedMotion: "no-preference" });

  await canvas.press("Home");
  const beforeSwipe = await canvasPixels(page, canvas);
  await canvas.dispatchEvent("wheel", { deltaX: 180, deltaY: 100, ctrlKey: true, cancelable: true });
  expect(changedPixels(beforeSwipe, await canvasPixels(page, canvas))).toBe(0);
  await page.mouse.wheel(180, 0);
  await expect.poll(async () => changedPixels(beforeSwipe, await canvasPixels(page, canvas))).toBeGreaterThan(120);
  await expect(aisle).toHaveAttribute("aria-pressed", "false");
  await page.mouse.wheel(-180, 0);
  await expect.poll(async () => changedPixels(beforeSwipe, await canvasPixels(page, canvas))).toBeLessThan(40);

  await page.mouse.wheel(0, 100);
  await expect.poll(async () => changedPixels(beforeSwipe, await canvasPixels(page, canvas))).toBeGreaterThan(120);
  const pitchedView = await canvasPixels(page, canvas);
  await page.mouse.wheel(100, -100);
  await expect.poll(async () => changedPixels(pitchedView, await canvasPixels(page, canvas))).toBeGreaterThan(120);
  await page.mouse.wheel(-100, 0);
  await expect.poll(async () => changedPixels(beforeSwipe, await canvasPixels(page, canvas))).toBeLessThan(40);

  const search = frame.getByRole("searchbox", { name: "查找版本" });
  const chooseFile = preview.getByRole("combobox", { name: "切换预览文件" });
  await search.fill("整理学习笔记 329");
  await frame.getByRole("button", { name: /整理学习笔记 329/ }).click();
  await expect(preview).toContainText("6 号书架");
  await expect(closePreview).toBeFocused();
  await expect(chooseFile).toHaveValue("阅读/笔记.md");
  await expect(preview.getByText(/当时保存的正文/)).toBeVisible();
  const body = preview.getByLabel("文件正文");
  await body.evaluate((element) => { element.scrollTop = element.scrollHeight; });
  await expect.poll(() => body.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  await chooseFile.selectOption("待读清单.txt");
  await expect(preview.getByText("待读清单的上一版正文")).toBeVisible();
  await expect(preview.getByText("文件已移除，以下是上一版内容")).toBeVisible();
  expect((await tauri.callsFor("extension_call")).filter(({ args }) => args.method === "git.versionFile")
    .map(({ args }) => args.payload)).toEqual([
    { versionId: "version-329", path: "阅读/笔记.md" },
    { versionId: "version-329", path: "待读清单.txt" },
  ]);
  await closePreview.click();
  await expect(preview).toBeHidden();
  await canvas.click();
  await expect(preview.getByRole("heading", { name: "整理学习笔记 329" })).toBeVisible();
  await expect(preview.getByText(/当时保存的正文/)).toBeVisible();

  await search.fill("第一份笔记");
  await frame.getByRole("button", { name: /第一份笔记/ }).click();
  await expect(preview).toContainText("1 号书架");
  await expect(preview.getByText("记下图书馆的第一条版本记录")).toBeVisible();
  await expect(preview.locator("time")).toHaveText(/^\d{4}\/\d\d\/\d\d \d\d:\d\d$/);

  // The selected book is now at the center of the projection. Picking it again
  // uses the WebGL scene rather than the DOM directory.
  await closePreview.click();
  await expect(preview).toBeHidden();
  await canvas.click();
  await expect(preview.getByRole("heading", { name: "第一份笔记" })).toBeVisible();
  await expect(preview.getByText(/当时保存的正文/)).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("library-desktop-preview.png") });
  await closePreview.press("Escape");
  await expect(preview).toBeHidden();
  await expect(canvas).toBeFocused();

  await search.fill("整理学习笔记 41");
  await frame.getByRole("button", { name: /整理学习笔记 41/ }).click();
  await closePreview.click();
  await canvas.screenshot({ path: testInfo.outputPath("library-shelf.png") });
  await search.fill("第一份笔记");

  await frame.getByRole("button", { name: "漫游", exact: true }).click();
  await frame.getByRole("button", { name: "回到入口", exact: true }).click();
  await canvas.focus();
  await expect(canvas).toBeFocused();
  const before = await canvasPixels(page, canvas);
  await page.keyboard.down("w");
  try {
    await expect.poll(async () => changedPixels(before, await canvasPixels(page, canvas))).toBeGreaterThan(120);
  } finally {
    await page.keyboard.up("w");
  }
  await page.screenshot({ path: testInfo.outputPath("library-desktop.png") });

  await page.setViewportSize({ width: 420, height: 720 });
  await expect.poll(async () => colorCount(await canvasPixels(page, canvas))).toBeGreaterThan(25);
  const directoryToggle = frame.getByRole("button", { name: "书目", exact: true });
  await directoryToggle.click();
  await frame.getByRole("button", { name: "关闭书目" }).click();
  await expect(frame.getByRole("complementary", { name: "书目" })).toBeHidden();
  await frame.getByRole("button", { name: "回到入口", exact: true }).click();
  const beforeTap = await canvasPixels(page, canvas);
  const touchSurface = (await canvas.boundingBox())!;
  await page.touchscreen.tap(touchSurface.x + touchSurface.width * 0.52, touchSurface.y + touchSurface.height * 0.72);
  await expect.poll(async () => changedPixels(beforeTap, await canvasPixels(page, canvas))).toBeGreaterThan(120);
  await expect(preview).toBeHidden();
  await rightShelf.tap();
  await expect(rightShelf).toHaveAttribute("aria-pressed", "true");
  await page.screenshot({ path: testInfo.outputPath("library-navigation-narrow.png") });
  await directoryToggle.click();
  await expect(search).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("library-narrow.png") });
  await frame.getByRole("button", { name: /第一份笔记/ }).click();
  await expect(frame.getByRole("complementary", { name: "书目" })).toBeHidden();
  await expect(preview.getByText(/当时保存的正文/)).toBeVisible();
  await expect(closePreview).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath("library-narrow-preview.png") });
  await closePreview.click();
  await expect(canvas).toBeFocused();
  await mode.getByRole("button", { name: "文件", exact: true }).click();
  await expect(mode.getByRole("button", { name: "文件", pressed: true })).toBeVisible();
  await expect.poll(async () => colorCount(await canvasPixels(page, canvas))).toBeGreaterThan(25);
  await directoryToggle.click();
  await expect(fileSearch).toBeVisible();
  await expect(fileSearch).toHaveValue("");
  await expect(frame.getByText("3 个文件")).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("library-files-narrow.png") });
  await immersiveEntry.click();
  await expect(sidebar).toBeHidden();
  await expect(directory).toBeHidden();
  await expect(immersiveExit).toBeInViewport();
  await expect.poll(async () => colorCount(await canvasPixels(page, canvas))).toBeGreaterThan(25);
  await canvas.hover();
  const beforeImmersivePitch = await canvasPixels(page, canvas);
  await page.mouse.wheel(0, -85);
  await expect.poll(async () => changedPixels(beforeImmersivePitch, await canvasPixels(page, canvas))).toBeGreaterThan(120);
  const beforeImmersiveTurn = await canvasPixels(page, canvas);
  await canvas.press("r");
  await expect.poll(async () => changedPixels(beforeImmersiveTurn, await canvasPixels(page, canvas))).toBeGreaterThan(120);
  await page.screenshot({ path: testInfo.outputPath("library-immersive-narrow.png") });
  await immersiveExit.click();
  await expect(sidebar).toBeVisible();
  await expect(directory).toBeVisible();
  expect(errors).toEqual([]);
});
