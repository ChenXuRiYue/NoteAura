import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium, expect, type Page, type Worker } from "@playwright/test";
import { test as base, type MockWindow } from "./tauri";

interface ChromeZoomApi {
  tabs: {
    query: (query: object) => Promise<{ id: number; url: string }[]>;
    setZoom: (id: number, zoom: number) => Promise<void>;
    getZoom: (id: number) => Promise<number>;
  };
}

export interface NativeWindowState {
  width: number;
  height: number;
  fullscreen: boolean;
}

interface TitlebarHarness {
  zoom: (factor: number) => Promise<void>;
  window: (state: NativeWindowState) => Promise<void>;
  nativeResize: (fullscreen: boolean) => Promise<void>;
  buttons: (visible: boolean) => Promise<void>;
  check: (label: string) => Promise<void>;
  screenshot: (label: string) => Promise<void>;
}

// chrome.tabs.setZoom changes real browser page zoom (including DPR and layout).
// Resizing the Playwright viewport alone cannot exercise that behavior.
export const test = base.extend<{ titlebar: TitlebarHarness }>({
  context: async ({ baseURL, viewport, deviceScaleFactor, channel }, use, testInfo) => {
    const extension = testInfo.outputPath("page-zoom-extension");
    await mkdir(extension, { recursive: true });
    await writeFile(join(extension, "manifest.json"), JSON.stringify({
      manifest_version: 3, name: "NoteAura titlebar regression", version: "1.0",
      permissions: ["tabs"], background: { service_worker: "worker.js" },
    }));
    await writeFile(join(extension, "worker.js"), "chrome.runtime.onInstalled.addListener(() => {});");
    const context = await chromium.launchPersistentContext("", {
      channel: channel ?? "chromium", headless: true, baseURL, viewport, deviceScaleFactor,
      args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
    });
    try { await use(context); }
    finally { await context.close(); }
  },
  titlebar: async ({ page, context, tauri: _tauri, deviceScaleFactor }, use, testInfo) => {
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    const scale = deviceScaleFactor ?? 1;
    let state: NativeWindowState = { width: 800, height: 600, fullscreen: false };
    let zoom = 1;
    let buttonsVisible = true;
    const samples: unknown[] = [];
    const errors: string[] = [];
    page.on("pageerror", (error) => { errors.push(error.message); });
    await page.addInitScript(({ width, scale }) => {
      const target = window as unknown as MockWindow;
      target.isTauri = true;
      target.__NOTE_AURA_TITLEBAR__ = "overlay";
      target.__NA_NATIVE_WIDTH__ = width;
      target.__NA_NATIVE_SCALE__ = scale;
    }, { width: state.width, scale });
    await page.setViewportSize({ width: state.width, height: state.height });
    await page.goto("/");
    await expect(page.locator(".na-app-shell")).toHaveAttribute("data-native-titlebar", "overlay");
    await expect(page.locator(".na-workbench-header")).toHaveAttribute("data-tauri-drag-region");
    // Independent of --na-page-zoom: native buttons must not follow an erroneous
    // app measurement. Their fixed logical geometry matches the macOS config.
    await page.evaluate(() => {
      const controls = document.createElement("div");
      controls.dataset.testNativeControls = "";
      controls.style.cssText = "position:fixed;left:8px;top:11px;display:flex;gap:6px;z-index:2147483647;transform-origin:top left";
      for (const color of ["#ff5f57", "#febc2e", "#28c840"]) {
        const button = document.createElement("span");
        button.style.cssText = `width:14px;height:14px;border-radius:50%;background:${color}`;
        controls.append(button);
      }
      document.body.append(controls);
    });
    const placeButtons = async () => {
      await page.locator("[data-test-native-controls]").evaluate((element, factor) => {
        const style = (element as HTMLElement).style;
        style.left = `${8 / factor}px`;
        style.top = `${11 / factor}px`;
        style.transform = `scale(${1 / factor})`;
      }, zoom);
    };
    const harness: TitlebarHarness = {
      zoom: async (factor) => {
        zoom = await setBrowserZoom(worker, page, factor);
        await placeButtons();
        await expect.poll(() => page.evaluate(() => window.innerWidth))
          .toBeCloseTo(Math.round(state.width / zoom), 0);
        await expect.poll(() => page.evaluate(() => window.devicePixelRatio)).toBeCloseTo(scale * zoom, 2);
      },
      window: async (next) => {
        state = next;
        await page.evaluate((next) => {
          const target = window as unknown as MockWindow;
          target.__NA_NATIVE_WIDTH__ = next.width;
          target.__NA_NATIVE_FULLSCREEN__ = next.fullscreen;
        }, next);
        await page.setViewportSize({ width: next.width, height: next.height });
        await harness.nativeResize(next.fullscreen);
      },
      nativeResize: async (fullscreen) => {
        state = { ...state, fullscreen };
        buttonsVisible = !fullscreen;
        await page.locator("[data-test-native-controls]").evaluate((element, visible) => {
          (element as HTMLElement).style.visibility = visible ? "visible" : "hidden";
        }, buttonsVisible);
        await page.evaluate(({ fullscreen, width, height, scale }) => {
          const target = window as unknown as MockWindow;
          target.__NA_NATIVE_FULLSCREEN__ = fullscreen;
          target.__NA_NATIVE_CONTROLS_VISIBLE__ = !fullscreen;
          // Native completion can arrive after DOM resize, or without one when
          // an already-maximized window enters fullscreen.
          target.__NA_EMIT_NATIVE_EVENT__("tauri://resize", { width: width * scale, height: height * scale });
        }, { ...state, scale });
        await expect(page.locator("html")).toHaveAttribute("data-native-fullscreen", String(fullscreen));
      },
      buttons: async (visible) => {
        buttonsVisible = visible;
        // Only the native state changes. No DOM resize/focus event is sent.
        await page.evaluate((visible) => {
          (window as unknown as MockWindow).__NA_NATIVE_CONTROLS_VISIBLE__ = visible;
        }, visible);
        await page.locator("[data-test-native-controls]").evaluate((element, visible) => {
          (element as HTMLElement).style.visibility = visible ? "visible" : "hidden";
        }, visible);
      },
      check: async (label) => {
        const expectedX = state.fullscreen && !buttonsVisible ? 6 : 72;
        await expect.poll(async () => {
          const sample = await measure(page, zoom);
          return {
            headerHeight: Math.round(sample.header.height), brandX: Math.round(sample.brand.x),
            sidebarWidth: Math.round(sample.sidebar.width),
          };
        }, { message: label }).toEqual({ headerHeight: 36, brandX: expectedX, sidebarWidth: 36 });
        const sample = await measure(page, zoom);
        samples.push({ label, state, zoom, buttonsVisible, ...sample });
        const close = (actual: number, expected: number) => expect(actual, label).toBeCloseTo(expected, 0);
        close(sample.header.y, 0);
        close(sample.header.x, 0);
        close(sample.header.width, state.width);
        for (const [key, value] of Object.entries({ x: 36, y: 36, width: state.width - 44, height: state.height - 36 })) {
          close(sample.body[key as keyof typeof sample.body], value);
        }
        close(sample.sidebar.x, 0);
        close(sample.surfaceRadius, 14);
        close(sample.sidebar.y, 36);
        close(sample.sidebar.height, state.height - 36);
        close(sample.brand.height, 28);
        close(sample.icon.width, 16);
        close(sample.fontSize, 12);
        const headerCenter = sample.header.y + sample.header.height / 2;
        close(sample.brand.y + sample.brand.height / 2, headerCenter);
        // Browser subpixel rounding may differ by <0.5 logical px at 80%.
        for (const [key, value] of Object.entries({ x: 8, y: 11, width: 54, height: 14 })) {
          expect(sample.controls[key as keyof typeof sample.controls], label).toBeCloseTo(value, 0);
        }
        // Both limits matter: no overlap, and no new oversized leading gap.
        if (buttonsVisible) {
          expect(sample.brand.x - sample.controls.x - sample.controls.width, label).toBeGreaterThanOrEqual(6);
          expect(sample.brand.x - sample.controls.x - sample.controls.width, label).toBeLessThanOrEqual(12);
        } else {
          close(sample.brand.x, 6);
        }
        close(sample.workspace.x + sample.workspace.width / 2, state.width / 2);
        close(sample.workspace.y + sample.workspace.height / 2, headerCenter);
        close(sample.primaryButton.width, sample.workspace.height);
        if (sample.secondary && sample.secondaryButton) {
          close(sample.secondary.x, sample.body.x);
          close(sample.secondary.width, sample.header.height);
          close(sample.secondaryButton.y, sample.primaryButton.y);
          close(sample.secondaryButton.height, sample.primaryButton.height);
        }
        expect(sample.workspace.x, label).toBeGreaterThan(sample.brand.x + sample.brand.width);
        expect(sample.scrolls, label).toBe(false);
        expect(sample.hitBrand, label).toBe(true);
        const header = page.locator(".na-workbench-header");
        await expect(header).toHaveCount(1);
        await header.getByRole("button", { name: "Note Aura 项目主页" }).click();
        await expect(page.getByTestId("primary-sidebar").getByRole("button", { name: "设置", exact: true })).toBeInViewport();
        expect(errors, label).toEqual([]);
      },
      screenshot: async (label) => {
        const path = testInfo.outputPath(`${label}.png`);
        await page.screenshot({ path });
        await testInfo.attach(label, { path, contentType: "image/png" });
      },
    };
    try { await use(harness); }
    finally {
      if (!page.isClosed()) samples.push({ label: "final state", state, zoom, ...await measure(page, zoom) });
      await testInfo.attach("titlebar geometry", {
        body: JSON.stringify({ samples, errors }, null, 2), contentType: "application/json",
      });
    }
  },
});

export async function setBrowserZoom(worker: Worker, page: Page, factor: number) {
  return worker.evaluate(async ({ url, factor }) => {
    const { chrome } = globalThis as unknown as { chrome: ChromeZoomApi };
    const tab = (await chrome.tabs.query({})).find((candidate) => candidate.url === url);
    if (!tab) throw new Error(`Zoom target tab not found: ${url}`);
    await chrome.tabs.setZoom(tab.id, factor);
    return chrome.tabs.getZoom(tab.id);
  }, { url: page.url(), factor });
}

async function measure(page: Page, zoom: number) {
  return page.evaluate((zoom) => {
    const required = (selector: string) => {
      const element = document.querySelector<HTMLElement>(selector);
      if (!element) throw new Error(`Missing titlebar element: ${selector}`);
      return element;
    };
    const rect = (element: Element) => {
      const bounds = element.getBoundingClientRect();
      const round = (value: number) => Math.round(value * zoom * 10) / 10;
      return { x: round(bounds.x), y: round(bounds.y), width: round(bounds.width), height: round(bounds.height) };
    };
    const header = required(".na-workbench-header");
    const brand = required(".na-workbench-header .na-app-brand");
    const secondary = document.querySelector(".na-secondary-sidebar");
    const bounds = brand.getBoundingClientRect();
    return {
      header: rect(header), brand: rect(brand), icon: rect(required(".na-workbench-header .na-app-brand img")),
      body: rect(required(".na-workbench-body")), sidebar: rect(required(".na-app-sidebar")),
      surfaceRadius: parseFloat(getComputedStyle(required(".na-workbench-body")).borderTopLeftRadius) * zoom,
      primaryButton: rect(required('.na-app-sidebar nav button[aria-label="笔记库"]')),
      secondary: secondary && rect(secondary),
      secondaryButton: secondary && rect(required(".na-secondary-sidebar nav button")),
      controls: rect(required("[data-test-native-controls]")),
      workspace: rect(required(".na-app-workspace button")),
      fontSize: parseFloat(getComputedStyle(required(".na-app-workspace .na-body-strong")).fontSize)
        * parseFloat(getComputedStyle(header).zoom) * zoom,
      hitBrand: brand.contains(document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)),
      scrolls: header.scrollWidth > header.clientWidth || document.documentElement.scrollWidth > innerWidth,
    };
  }, zoom);
}
