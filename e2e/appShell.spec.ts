import { expect } from "@playwright/test";
import { test, type MockWindow } from "./fixtures/tauri";

test("leaves native decorations and controls to the system outside the main window", async ({ page, tauri }) => {
  await page.addInitScript(() => {
    const win = window as unknown as MockWindow;
    win.isTauri = true;
    win.__NOTE_AURA_TITLEBAR__ = "windows";
    win.__NA_NATIVE_LABEL__ = "secondary";
  });
  await page.goto("/");
  await expect(page.locator(".na-app-shell")).toHaveAttribute("data-native-titlebar", "system");
  await expect(page.getByLabel("应用顶栏")).not.toHaveAttribute("data-tauri-drag-region");
  await expect(page.getByRole("group", { name: "窗口控制" })).toHaveCount(0);
  expect(await tauri.callsFor("plugin:window|is_maximized")).toHaveLength(0);
});

test("opens long recent paths without a duplicate toolbar or inactive secondary rail", async ({ page, tauri }, info) => {
  const longPath = "D:\\Notes\\" + "研究资料和会议纪要".repeat(12);
  await page.addInitScript((recent) => {
    const win = window as unknown as MockWindow;
    win.isTauri = true;
    win.__NOTE_AURA_TITLEBAR__ = "windows";
    win.__NA_RECENT_ONLY__ = recent;
  }, ["D:\\Notes\\工作笔记", longPath, "D:\\Notes\\读书笔记"]);
  const header = page.getByLabel("应用顶栏");
  await page.goto("/");
  const start = page.getByRole("region", { name: "打开笔记库" });
  await expect(start.getByText("工作笔记", { exact: true })).toBeVisible();
  await expect(page.locator(".na-secondary-sidebar")).toHaveCount(0);
  await expect(header).toHaveCount(1);
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await expect.poll(() => page.locator("html").evaluate((el) => el.classList.contains("dark"))).toBe(colorScheme === "dark");
    await page.screenshot({ path: info.outputPath(`windows-start-${colorScheme}.png`) });
  }
  await page.setViewportSize({ width: 640, height: 480 });
  await start.getByRole("button", { name: /研究资料/ }).click();
  await expect(page.getByText("README.md", { exact: true })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "笔记库视图" })).toBeVisible();
  const workspace = header.getByRole("button", { name: /切换笔记库：研究资料/ });
  const controls = header.getByRole("group", { name: "窗口控制" });
  const bounds = (await workspace.boundingBox())!;
  expect(bounds.x + bounds.width).toBeLessThan((await controls.boundingBox())!.x);
  await workspace.click();
  await expect(page.getByRole("menuitemradio", { checked: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(workspace).toBeFocused();
  expect(await tauri.callsFor("open_note_library")).toEqual([
    { cmd: "open_note_library", args: { path: longPath, enableHistory: false } },
  ]);
});

test("keeps a draft and keyboard focus when a file list collapses into a single pane", async ({ page, tauri: _tauri }, info) => {
  await page.addInitScript(() => {
    const win = window as unknown as MockWindow;
    win.isTauri = true;
    win.__NOTE_AURA_TITLEBAR__ = "windows";
  });
  await page.setViewportSize({ width: 1080, height: 720 });
  await page.goto("/");
  const list = page.getByRole("complementary", { name: "文件列表" });
  const handle = page.getByRole("separator", { name: "调整文件列表宽度" });
  const draft = list.getByRole("textbox", { name: "版本说明" });
  const file = list.getByRole("button", { name: "README.md" });
  await expect(file).toBeVisible();
  expect((await list.boundingBox())!.y).toBe(36);
  await expect(list).toHaveCSS("border-right-width", "0px");
  await expect(handle).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await handle.hover();
  await expect(handle).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await page.mouse.move(400, 18);
  await draft.fill("保留未提交的说明");
  await handle.press("Shift+ArrowRight");
  await expect(handle).toHaveAttribute("aria-valuenow", "264");
  await expect(handle).toBeFocused();
  await expect(handle).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await page.setViewportSize({ width: 720, height: 600 });
  // Two 36px rails, the 8px right inset, a 4px handle and a 420px detail.
  await expect(handle).toHaveAttribute("aria-valuenow", "216");
  await page.setViewportSize({ width: 640, height: 480 });
  await expect(handle).toHaveCount(0);
  await file.focus();
  await file.press("Enter");
  const back = page.getByRole("button", { name: "返回文件列表" });
  await expect(back).toBeFocused();
  await expect(page.getByText("new title", { exact: true })).toBeVisible();
  const path = page.getByTitle("README.md", { exact: true }).filter({ visible: true });
  const center = async (item: typeof back) => {
    const box = (await item.boundingBox())!;
    return box.y + box.height / 2;
  };
  expect(await center(back)).toBe(36 + 40 / 2);
  expect(await center(path)).toBe(await center(back));
  await page.screenshot({ path: info.outputPath("windows-compact-diff.png") });
  await page.keyboard.press("Escape");
  await expect(file).toBeFocused();
  await expect(draft).toHaveValue("保留未提交的说明");
  await page.setViewportSize({ width: 1080, height: 720 });
  await expect(handle).toHaveAttribute("aria-valuenow", "264");
  await handle.press("Enter");
  await expect(handle).toHaveAttribute("aria-valuenow", "232");
  await file.click();
  await expect(page.getByText("new title", { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath("windows-diff.png") });
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveClass(/dark/);
  expect(await draft.evaluate((element) => getComputedStyle(element).color === getComputedStyle(document.body).color)).toBe(true);
  await page.screenshot({ path: info.outputPath("windows-diff-dark.png") });
});

test("renders identical rails and content below both native titlebars", async ({ page, tauri: _tauri }, info) => {
  await page.addInitScript(() => {
    const win = window as unknown as MockWindow;
    win.isTauri = true;
    win.__NOTE_AURA_TITLEBAR__ = location.search === "?mac" ? "overlay" : "windows";
  });
  const size = page.viewportSize()!;
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    // Compare the same fixture in the same browser run, independent of local
    // fonts or antialiasing. Only the top 36px may vary by window strategy.
    const capture = async (mac: boolean) => {
      await page.goto(mac ? "/?mac" : "/");
      await expect(page.locator(".na-app-shell")).toHaveAttribute("data-native-titlebar", mac ? "overlay" : "windows");
      await expect(page.getByLabel("应用顶栏")).toHaveCount(1);
      await expect(page.getByRole("group", { name: "窗口控制" })).toHaveCount(mac ? 0 : 1);
      await expect(page.getByText("已选 2/2")).toBeVisible();
      await page.getByRole("button", { name: "README.md" }).click();
      await expect(page.getByText("new title", { exact: true })).toBeVisible();
      await page.mouse.move(300, 18);
      return page.screenshot({
        clip: { x: 0, y: 36, width: size.width, height: size.height - 36 },
        animations: "disabled",
      });
    };
    const windows = await capture(false);
    const mac = await capture(true);
    if (!windows.equals(mac)) {
      await info.attach(`windows-${colorScheme}`, { body: windows, contentType: "image/png" });
      await info.attach(`mac-${colorScheme}`, { body: mac, contentType: "image/png" });
    }
    expect(windows.equals(mac), `Both workbenches should match in ${colorScheme} mode`).toBe(true);
  }
});

test("uses one inline back button per level of compact history", async ({ page, tauri: _tauri }) => {
  await page.setViewportSize({ width: 640, height: 480 });
  await page.goto("/");
  await page.getByRole("textbox", { name: "版本说明" }).fill("保存两份笔记");
  await page.getByRole("button", { name: "保存版本" }).click();
  await expect(page.getByRole("status")).toHaveText("已保存");
  await page.getByRole("button", { name: "版本历史" }).click();
  const version = page.getByRole("button", { name: /保存两份笔记/ });
  await version.click();
  const historyBack = page.getByRole("button", { name: "返回版本历史" });
  const file = page.getByRole("button", { name: "README.md" });
  await expect(file).toBeVisible();
  await expect(historyBack).toBeFocused();
  await file.click();
  const listBack = page.getByRole("button", { name: "返回文件列表" });
  await expect(listBack).toBeFocused();
  await expect(historyBack).toHaveCount(0);
  await expect(page.getByText("new title", { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 320, height: 240 });
  await expect(page.getByText("+1", { exact: true })).toBeVisible();
  expect((await listBack.boundingBox())!.y).toBe(36 + (40 - 28) / 2);
  await page.keyboard.press("Escape");
  await expect(file).toBeFocused();
  await expect(historyBack).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(version).toBeFocused();
});

test("keeps recent edits on quick module switches and isolates each library's draft", async ({ page, tauri: _tauri }) => {
  await page.goto("/");
  const sidebar = page.getByTestId("primary-sidebar");
  const draft = page.getByRole("textbox", { name: "版本说明" });
  const switcher = page.getByRole("button", { name: /切换笔记库/ });
  await expect(draft).toBeEnabled();
  await page.getByTitle("取消选择此文件", { exact: true }).last().uncheck();
  await draft.fill("整理本周笔记");
  // A programmatic activation unmounts the editor without giving it a blur event.
  await sidebar.getByRole("button", { name: "设置", exact: true }).evaluate((button: HTMLElement) => button.click());
  await expect(page.getByRole("navigation", { name: "设置分类" })).toBeVisible();
  await sidebar.getByRole("button", { name: "笔记库", exact: true }).click();
  await expect(draft).toHaveValue("整理本周笔记");
  await expect(page.getByText("已选 1/2")).toBeVisible();
  await draft.fill("整理本周笔记和书单");
  await switcher.click();
  await page.getByRole("menuitemradio", { name: /archive/ }).click();
  await expect(switcher).toHaveAccessibleName("切换笔记库：archive");
  await expect(draft).toBeEnabled();
  await expect(draft).toHaveValue("");
  await expect(page.getByText("已选 2/2")).toBeVisible();
  await draft.fill("归档");
  await switcher.click();
  await page.getByRole("menuitemradio", { name: /notes/ }).click();
  await expect(draft).toHaveValue("整理本周笔记和书单");
  await expect(page.getByText("已选 1/2")).toBeVisible();
  await page.getByRole("button", { name: "保存版本" }).click();
  await expect(draft).toHaveValue("");
  expect((await _tauri.callsFor("commit_selected"))[0].args.message).toBe("整理本周笔记和书单");
});

for (const theme of ["light", "dark"] as const) {
  test(`keeps the shell aligned across primary views in ${theme} mode`, async ({ page, tauri: _tauri }, testInfo) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.addInitScript(() => {
      const win = window as unknown as MockWindow;
      win.isTauri = true;
      win.__NOTE_AURA_TITLEBAR__ = "windows";
    });
    await page.goto("/");
    const sidebar = page.getByTestId("primary-sidebar");
    const header = page.locator(".na-workbench-header");
    const body = page.getByTestId("workbench-content");
    await expect(page.locator(".na-app-shell")).toHaveAttribute("data-native-titlebar", "windows");
    await expect(header).toHaveAttribute("data-tauri-drag-region");
    await expect(header).toHaveCount(1);
    const controls = header.getByRole("group", { name: "窗口控制" });
    await expect(controls.getByRole("button")).toHaveCount(3);
    await expect(body).toHaveCSS("border-radius", "14px 14px 0px 0px");
    await expect(body).toHaveCSS("border-width", "0px");
    await expect(body).not.toHaveCSS("box-shadow", "none");
    for (const element of [header, sidebar]) {
      await expect(element).toHaveCSS("box-shadow", "none");
      await expect(element).toHaveCSS("border-width", "0px");
    }

    await expect(sidebar.getByRole("button", { name: /^(展开|收起)$/ })).toHaveCount(0);

    // Include the native default, a compact window and the lower bound.
    const configuredViewport = page.viewportSize()!;
    for (const viewport of [configuredViewport, { width: 1080, height: 720 }, { width: 800, height: 600 }, { width: 640, height: 480 }]) {
      await page.setViewportSize(viewport);
      for (const name of ["笔记库", "插件", "设置"]) {
        const entry = sidebar.getByRole("button", { name, exact: true });
        const outline = name === "笔记库" ? null : await entry.locator("svg").innerHTML();
        await entry.click();
        await page.mouse.move(viewport.width - 160, 18);
        await expect(entry).toHaveAttribute("aria-current", "page");
        if (outline) await expect.poll(() => entry.locator("svg").innerHTML()).not.toBe(outline);
        await expect(header).toBeVisible();
        await expect(body).toBeVisible();
        expect(await sidebar.boundingBox()).toEqual({ x: 0, y: 36, width: 36, height: viewport.height - 36 });
        expect(await header.boundingBox()).toEqual({ x: 0, y: 0, width: viewport.width, height: 36 });
        await expect(header.locator(".na-workbench-heading")).toHaveText(name);
        expect(await controls.boundingBox()).toEqual({ x: viewport.width - 138, y: 0, width: 138, height: 36 });
        const brand = header.getByRole("button", { name: "Note Aura 项目主页" });
        expect(await brand.boundingBox()).toMatchObject({ x: 4, y: 4, width: 28, height: 28 });
        const workspace = header.getByRole("button", { name: "切换笔记库：notes" });
        await expect(workspace).toBeVisible();
        const workspaceBounds = (await workspace.boundingBox())!;
        expect(workspaceBounds.x + workspaceBounds.width / 2).toBeCloseTo(viewport.width / 2, 0);
        expect(workspaceBounds.y + workspaceBounds.height / 2).toBe(18);
        expect(await body.boundingBox()).toEqual({ x: 36, y: 36, width: viewport.width - 44, height: viewport.height - 36 });
        const selectedColor = await entry.evaluate(async (el) => {
          await Promise.all(el.getAnimations().map((animation) => animation.finished));
          return getComputedStyle(el).color;
        });
        const otherEntry = sidebar.getByRole("button", { name: name === "笔记库" ? "插件" : "笔记库", exact: true });
        await expect(entry).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
        expect(await entry.evaluate((el) => getComputedStyle(el, "::before").content)).toBe("none");
        await expect(entry.locator("svg")).toHaveCSS("fill", selectedColor);
        await expect(otherEntry.locator("svg")).not.toHaveCSS("fill", selectedColor);
        expect(await entry.boundingBox()).toMatchObject({ width: 28, height: 28 });
        if (name === "笔记库") {
          const rail = body.getByRole("complementary", { name: "笔记库视图" });
          await expect(rail).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
          await expect(rail).toHaveCSS("border-width", "0px");
          await expect(rail).toHaveCSS("box-shadow", "none");
          const secondary = rail.getByRole("button", { name: "待记录", exact: true });
          await expect(secondary).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
          await expect(secondary.locator("svg")).toHaveCSS("fill", selectedColor);
          const primaryBounds = (await sidebar.getByRole("button", { name: "笔记库", exact: true }).boundingBox())!;
          const secondaryBounds = (await secondary.boundingBox())!;
          expect(secondaryBounds).toMatchObject({ x: primaryBounds.x + 36, y: primaryBounds.y, width: 28, height: 28 });
        } else {
          await expect(body.locator(".na-secondary-sidebar")).toHaveCount(0);
        }
        const settingsBounds = await sidebar.getByRole("button", { name: "设置", exact: true }).boundingBox();
        expect(settingsBounds!.y + settingsBounds!.height).toBe(viewport.height - 4);
        expect(await page.evaluate(() => ({
          horizontal: document.documentElement.scrollWidth <= window.innerWidth,
          vertical: document.documentElement.scrollHeight <= window.innerHeight,
        }))).toEqual({ horizontal: true, vertical: true });
        await page.screenshot({ path: testInfo.outputPath(`${name}-${theme}-${viewport.width}.png`) });
      }
    }
    expect(await _tauri.callsFor("native_titlebar_layout")).toEqual([]);
  });
}

test("switches workspace across views within the reduced viewport used by page zoom", async ({ page, tauri }, testInfo) => {
  await page.goto("/");
  const sidebar = page.getByTestId("primary-sidebar");
  const header = page.locator(".na-workbench-header");
  await expect(page.locator(".na-app-shell")).toHaveAttribute("data-native-titlebar", "system");
  await expect(header).not.toHaveAttribute("data-tauri-drag-region");
  await expect(header.getByRole("group", { name: "窗口控制" })).toHaveCount(0);
  // Page zoom reduces the number of CSS pixels available in the native window.
  for (const zoom of [1.25, 1.5, 2]) {
    await page.setViewportSize({ width: Math.round(800 / zoom), height: Math.round(600 / zoom) });
    for (const name of ["笔记库", "插件", "设置"]) {
      await sidebar.getByRole("button", { name, exact: true }).click();
      await expect(header.getByRole("button", { name: "切换笔记库：notes" })).toBeVisible();
      expect(await header.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
      await expect(sidebar.getByRole("button", { name: "设置", exact: true })).toBeInViewport();
    }
    const repository = header.getByRole("button", { name: "切换笔记库：notes" });
    await expect(repository).toBeInViewport();
    await repository.click();
    await expect(page.getByRole("menu")).toBeVisible();
    await repository.click();
    await page.screenshot({ path: testInfo.outputPath(`zoom-${zoom}.png`) });
  }
  await header.getByRole("button", { name: "切换笔记库：notes" }).click();
  await page.getByRole("menuitemradio", { name: /archive/ }).click();
  await expect(header.getByRole("button", { name: "切换笔记库：archive" })).toBeVisible();
  await sidebar.getByRole("button", { name: "笔记库", exact: true }).click();
  await expect(header.getByRole("button", { name: "切换笔记库：archive" })).toBeVisible();
  expect(await tauri.callsFor("open_note_library")).toEqual([
    { cmd: "open_note_library", args: { path: "/workspaces/archive", enableHistory: false } },
  ]);
});
