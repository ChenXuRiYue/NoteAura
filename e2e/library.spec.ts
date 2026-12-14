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

async function openPalace(page: Page, extraFileCount = 0) {
  const root = resolve("plugins/library/frontend/dist");
  await page.route("**/__library/**", (route) => {
    const file = resolve(root, new URL(route.request().url()).pathname.slice("/__library/".length));
    if (!file.startsWith(`${root}${sep}`)) return route.abort();
    return route.fulfill({ path: file });
  });
  await page.addInitScript((extraFiles) => {
    const target = window as unknown as MockWindow;
    target.__NA_EXTENSIONS__ = [{
      pluginId: "dev.noteaura.library", generation: 1, pluginName: "笔记记忆宫殿",
      viewId: "library.main", title: "笔记记忆宫殿", entryUrl: `${location.origin}/__library/index.html`,
    }];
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
          ...Array.from({ length: extraFiles }, (_, index) => {
            const name = `学习笔记 ${index + 1}.md`;
            return { path: `学习/${name}`, name, kind: "file", size: 24 };
          }),
        ],
        truncated: false,
      },
      "files.readText": extraFiles ? {
        path: `学习/学习笔记 ${extraFiles}.md`,
        content: "这篇笔记来自书廊的第二段。\n\n" + "学习摘录。\n\n".repeat(100),
        truncated: false,
      } : { path: "个人/草稿.md", content: "磁盘上最新的草稿正文", truncated: false },
    };
    target.__NA_EXTENSION_RESPONSE_SEQUENCES__ = {
      "files.readText": extraFiles ? [] : [
        { path: "个人/草稿.md", content: "首次读取的草稿正文", truncated: false },
      ],
    };
  }, extraFileCount);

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
  await expect(preview.getByText("首次读取的草稿正文")).toBeVisible();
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
  const directory = frame.getByRole("complementary", { name: "书目" });
  const directoryToggle = frame.getByRole("button", { name: "书目", exact: true });
  await expect(directory).toBeHidden();
  await expect(directoryToggle).toHaveAttribute("aria-expanded", "false");
  await directoryToggle.tap();
  await expect(directory).toBeVisible();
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
  await expect(frame.getByRole("group", { name: "书廊导航" })).toHaveCount(0);
  const canvas = frame.getByLabel("图书馆三维视图");
  await expect.poll(async () => colorCount(await canvasPixels(page, canvas))).toBeGreaterThan(30);
  await page.screenshot({ path: testInfo.outputPath("palace-lantern-pavilion.png") });
  const surface = (await canvas.boundingBox())!;
  const middleCover = { x: surface.width * 0.5, y: surface.height * 0.56 };
  await canvas.hover({ position: middleCover });
  await expect(canvas).toHaveCSS("cursor", "pointer");
  await canvas.click({ position: middleCover });
  const preview = frame.getByRole("region", { name: "文件预览" });
  await expect(preview.getByText("首次读取的草稿正文")).toBeVisible();
  const requests = (await tauri.callsFor("extension_call")).filter(({ args }) => args.method === "files.readText");
  expect(requests.map(({ args }) => args.payload)).toEqual([
    { root: "/workspaces/notes", path: "资料/草稿.md", maxBytes: 128 * 1024 },
  ]);
});

test("renders Markdown and previews images from the workspace", async ({ page, tauri }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("https://example.test/remote.svg", (route) => route.fulfill({
    contentType: "image/svg+xml",
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="teal"/></svg>',
  }));
  const frame = await openPalace(page);
  await page.evaluate(() => {
    const target = window as unknown as MockWindow;
    const props = target.__NA_EXTENSION_RESPONSES__!;
    const dataUrl = "data:image/svg+xml;base64," + btoa(
      '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="220"><rect width="480" height="220" fill="#284453"/></svg>',
    );
    props["files.scan"] = {
      entries: [
        { path: "阅读/指南.md", name: "指南.md", kind: "file", size: 400 },
        { path: "附件/路线 图.svg", name: "路线 图.svg", kind: "file", size: 120 },
      ],
      truncated: false,
    };
    props["files.readText"] = {
      path: "阅读/指南.md",
      content: [
        "---", "title: 内部元数据", "---", "# 阅读指南", "", "这是 **重点**。", "",
        "| 环节 | 状态 |", "| --- | --- |", "| 第一章 | 完成 |", "", "- [x] 已读", "",
        "```ts", "const page = 1;", "```", "", "![本地配图](../附件/路线%20图.svg)", "", "![[路线 图.svg|漫游图]]", "",
        "[打开图片笔记](../附件/路线%20图.svg)", "", "[项目链接](https://example.test/guide)",
        "", "![外部配图](https://example.test/remote.svg)", "", '<img src="https://example.test/raw.svg">',
        "", "[不可执行的链接](javascript:confirm%281%29)",
      ].join("\n"),
      truncated: false,
    };
    props["files.readImage"] = { status: "image", dataUrl };
    delete target.__NA_EXTENSION_RESPONSE_SEQUENCES__!["files.readText"];
  });
  await frame.getByRole("button", { name: "经典书廊", exact: true }).click();
  await frame.getByRole("button", { name: /^指南\.md/ }).click();
  const preview = frame.getByRole("region", { name: "文件预览" });
  await expect(preview.getByRole("heading", { name: "阅读指南", exact: true })).toBeVisible();
  await expect(preview.getByRole("table")).toContainText("第一章");
  await expect(preview.getByRole("checkbox")).toBeChecked();
  await expect(preview.locator("pre code")).toHaveText("const page = 1;\n");
  await expect(preview.getByText("内部元数据")).toHaveCount(0);
  await expect(preview.getByRole("link", { name: "不可执行的链接" })).toHaveCount(0);
  await expect(preview.locator('img[src^="https:"]')).toHaveCount(0);
  const remoteImage = preview.getByRole("button", { name: "加载外部图片 · 外部配图" });
  await remoteImage.click();
  await expect(preview.getByRole("img", { name: "外部配图" })).toHaveAttribute("referrerpolicy", "no-referrer");

  const inlineImage = preview.getByRole("button", { name: "放大图片：本地配图" });
  await inlineImage.click();
  const lightbox = frame.getByRole("dialog", { name: "图片大图" });
  await expect(lightbox.getByRole("img", { name: "本地配图" })).toBeVisible();
  await lightbox.getByRole("button", { name: "关闭大图" }).press("Escape");
  await expect(lightbox).toBeHidden();
  await expect(inlineImage).toBeFocused();
  await expect(preview.getByRole("img", { name: "漫游图" })).toBeVisible();

  await preview.getByRole("button", { name: "源码" }).click();
  await expect(preview.locator(".preview-source")).toContainText("# 阅读指南");
  await preview.getByRole("button", { name: "阅读" }).click();
  await preview.getByRole("link", { name: "打开图片笔记" }).click();
  await expect(preview.getByRole("img", { name: "路线 图.svg" })).toBeVisible();
  await preview.getByRole("button", { name: "返回上一份文件" }).click();
  await preview.getByRole("link", { name: "项目链接" }).click();
  await expect.poll(async () => (await tauri.callsFor("extension_call")).filter(({ args }) =>
    args.method === "shell.openUrl").map(({ args }) => args.payload)).toEqual([
    { url: "https://example.test/guide" },
  ]);
  await preview.getByRole("button", { name: "关闭预览" }).click();

  await frame.getByRole("button", { name: /^路线 图\.svg/ }).click();
  await expect(preview.getByRole("img", { name: "路线 图.svg" })).toBeVisible();
});

test("browses workspace files across the gallery with simplified controls", async ({ page, tauri }, testInfo) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const frame = await openPalace(page, 330);
  await frame.getByRole("button", { name: "经典书廊", exact: true }).click();
  const canvas = frame.getByLabel("图书馆三维视图");
  const scene = frame.getByRole("region", { name: "三维图书馆" });
  const preview = scene.getByRole("region", { name: "文件预览" });
  const closePreview = preview.getByRole("button", { name: "关闭预览" });
  const fileSearch = frame.getByRole("searchbox", { name: "查找文件" });
  const directory = frame.getByRole("complementary", { name: "书目" });
  const directoryToggle = frame.getByRole("button", { name: "书目", exact: true });
  const directoryClose = directory.getByRole("button", { name: "关闭书目" });
  await expect(frame.getByRole("heading", { name: "经典书廊" })).toBeVisible();
  await expect(directory.getByText("333 个文件")).toBeVisible();
  await expect(fileSearch).toBeVisible();
  await expect(directoryToggle).toHaveAttribute("aria-expanded", "true");
  for (const name of ["漫游", "总览", "版本", "左架", "右架", "通道", "回到入口", "转身 180°"]) {
    await expect(frame.getByRole("button", { name, exact: true })).toHaveCount(0);
  }
  await expect(scene.getByRole("group", { name: "快速视角" })).toHaveCount(0);
  await expect(scene.getByRole("group", { name: "漫游方向" })).toHaveCount(0);

  const navigation = scene.getByRole("group", { name: "书廊导航" });
  const currentBay = navigation.getByRole("status", { name: "当前书廊" });
  const nextBay = navigation.getByRole("button", { name: "下一段书廊" });
  const previousBay = navigation.getByRole("button", { name: "上一段书廊" });
  await expect(currentBay).toHaveText("1 / 2");
  await expect(previousBay).toBeDisabled();
  await expect.poll(async () => colorCount(await canvasPixels(page, canvas))).toBeGreaterThan(25);
  await page.screenshot({ path: testInfo.outputPath("library-gallery.png") });

  const normalSurface = (await canvas.boundingBox())!;
  await directoryToggle.press("Enter");
  await expect(directory).toBeHidden();
  await expect(directoryToggle).toHaveAttribute("aria-expanded", "false");
  await expect.poll(async () => (await canvas.boundingBox())!.width).toBeGreaterThan(normalSurface.width);
  const normalSurfaceWithoutDirectory = await canvas.boundingBox();
  await page.screenshot({ path: testInfo.outputPath("library-directory-collapsed.png") });
  await directoryToggle.click();
  await expect(directory).toBeVisible();
  await expect.poll(() => canvas.boundingBox()).toEqual(normalSurface);

  const surface = (await canvas.boundingBox())!;
  const floor = { x: surface.width * 0.52, y: surface.height * 0.74 };
  await canvas.hover({ position: floor });
  await expect(canvas).toHaveCSS("cursor", "crosshair");
  const beforeApproach = await canvasPixels(page, canvas);
  await canvas.click({ position: floor });
  await expect.poll(async () => changedPixels(beforeApproach, await canvasPixels(page, canvas))).toBeGreaterThan(120);
  await expect(preview).toBeHidden();

  await nextBay.click();
  await expect(currentBay).toHaveText("2 / 2");
  await expect(nextBay).toBeDisabled();
  await previousBay.click();
  await expect(currentBay).toHaveText("1 / 2");
  await canvas.press("PageDown");
  await expect(currentBay).toHaveText("2 / 2");
  await canvas.press("PageUp");
  await expect(currentBay).toHaveText("1 / 2");
  const interceptedKeys = await canvas.evaluate((element) => {
    const formerShortcuts = ["KeyQ", "KeyE", "KeyF", "KeyR", "KeyW", "Home"];
    return formerShortcuts.filter((code) => !element.dispatchEvent(
      new KeyboardEvent("keydown", { code, bubbles: true, cancelable: true }),
    ));
  });
  expect(interceptedKeys).toEqual([]);

  const beforeDrag = await canvasPixels(page, canvas);
  await page.mouse.move(surface.x + surface.width / 2, surface.y + surface.height / 2);
  await page.mouse.down();
  await page.mouse.move(surface.x + surface.width / 2 + 118, surface.y + surface.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => changedPixels(beforeDrag, await canvasPixels(page, canvas))).toBeGreaterThan(120);
  await expect(preview).toBeHidden();
  const beforeSwipe = await canvasPixels(page, canvas);
  await canvas.dispatchEvent("wheel", { deltaX: 180, deltaY: 100, ctrlKey: true, cancelable: true });
  expect(changedPixels(beforeSwipe, await canvasPixels(page, canvas))).toBeLessThan(40);
  await page.mouse.wheel(180, 100);
  await expect.poll(async () => changedPixels(beforeSwipe, await canvasPixels(page, canvas))).toBeGreaterThan(120);
  await page.mouse.wheel(-180, -100);
  await expect.poll(async () => changedPixels(beforeSwipe, await canvasPixels(page, canvas))).toBeLessThan(40);

  await fileSearch.fill("学习/学习笔记 330.md");
  const note = directory.getByRole("button", { name: /^学习笔记 330\.md/ });
  await note.click();
  await expect(preview.getByRole("heading", { name: "学习笔记 330.md" })).toBeVisible();
  await expect(preview.getByText("学习/学习笔记 330.md", { exact: true })).toBeVisible();
  await expect(closePreview).toBeFocused();
  await expect(preview.getByText("这篇笔记来自书廊的第二段。")).toBeVisible();
  const body = preview.getByLabel("文件正文");
  await body.evaluate((element) => { element.scrollTop = element.scrollHeight; });
  await expect.poll(() => body.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  await closePreview.press("Escape");
  await expect(preview).toBeHidden();
  await expect(note).toBeFocused();
  await expect(currentBay).toHaveText("2 / 2");

  const immersiveEntry = frame.getByRole("button", { name: "沉浸式全屏" });
  const immersiveExit = frame.getByRole("button", { name: "退出沉浸" });
  const sidebar = page.getByTestId("primary-sidebar");
  const header = page.locator('header[aria-label="应用顶栏"]');
  await immersiveEntry.click();
  await expect(sidebar).toBeHidden();
  await expect(header).toBeHidden();
  await expect(directory).toBeVisible();
  await expect(directoryToggle).toHaveAttribute("aria-expanded", "true");
  await expect(canvas).toBeFocused();
  await directoryClose.click();
  await expect(directory).toBeHidden();
  await expect(directoryToggle).toHaveAttribute("aria-expanded", "false");
  await directoryToggle.click();
  await expect(fileSearch).toHaveValue("学习/学习笔记 330.md");
  await directoryToggle.click();
  await expect(directory).toBeHidden();
  await expect.poll(async () => {
    const bounds = await canvas.boundingBox();
    return bounds && [bounds.x, bounds.y, bounds.width, bounds.height].map(Math.round);
  }).toEqual([0, 0, page.viewportSize()!.width, page.viewportSize()!.height]);

  // Selecting the book in the directory brought it to the center of the gallery.
  await canvas.hover();
  await expect(canvas).toHaveCSS("cursor", "pointer");
  await canvas.click();
  await expect(preview.getByRole("heading", { name: "学习笔记 330.md" })).toBeVisible();
  await expect(preview.getByText("这篇笔记来自书廊的第二段。")).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("library-immersive-preview.png") });
  await closePreview.press("Escape");
  await expect(preview).toBeHidden();
  await expect(canvas).toBeFocused();
  await expect(immersiveExit).toBeVisible();
  await canvas.press("Escape");
  await expect(sidebar).toBeVisible();
  await expect(header).toBeVisible();
  await expect(directory).toBeHidden();
  await expect(directoryToggle).toHaveAttribute("aria-expanded", "false");
  await expect(immersiveEntry).toBeFocused();
  await expect.poll(() => canvas.boundingBox()).toEqual(normalSurfaceWithoutDirectory);

  await page.setViewportSize({ width: 420, height: 720 });
  await expect(directory).toBeHidden();
  await directoryToggle.click();
  await expect(fileSearch).toHaveValue("学习/学习笔记 330.md");
  await directoryClose.click();
  await expect(directory).toBeHidden();
  await previousBay.tap();
  await expect(currentBay).toHaveText("1 / 2");
  await expect.poll(async () => colorCount(await canvasPixels(page, canvas))).toBeGreaterThan(25);
  const beforeTap = await canvasPixels(page, canvas);
  const touchSurface = (await canvas.boundingBox())!;
  await page.touchscreen.tap(touchSurface.x + touchSurface.width * 0.52, touchSurface.y + touchSurface.height * 0.72);
  await expect.poll(async () => changedPixels(beforeTap, await canvasPixels(page, canvas))).toBeGreaterThan(120);
  await expect(preview).toBeHidden();

  await directoryToggle.tap();
  await note.tap();
  await expect(directory).toBeHidden();
  await expect(preview.getByRole("heading", { name: "学习笔记 330.md" })).toBeVisible();
  await expect(closePreview).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath("library-narrow-preview.png") });
  await closePreview.tap();
  await expect(canvas).toBeFocused();
  const fileCalls = await tauri.callsFor("extension_call");
  expect(fileCalls.filter(({ args }) => String(args.method).startsWith("git."))).toHaveLength(0);
  const noteRequest = { root: "/workspaces/notes", path: "学习/学习笔记 330.md", maxBytes: 128 * 1024 };
  expect(fileCalls.filter(({ args }) => args.method === "files.readText").map(({ args }) => args.payload))
    .toEqual([noteRequest, noteRequest, noteRequest]);
  expect(errors).toEqual([]);
});
