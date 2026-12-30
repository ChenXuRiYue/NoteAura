import { test, expect } from "@playwright/test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

import type { NavigationIconName } from "../src/shared/icons/navigation";
import { iconLabels } from "./fixtures/iconLabels";

// Use Vite's JSX transform. Playwright normally turns TSX into component-test
// descriptors, which are not renderable by React on the server.
async function renderPairs(names: NavigationIconName[]) {
  const vite = await createServer({
    configFile: false,
    server: { middlewareMode: true, watch: null, hmr: false },
    optimizeDeps: { noDiscovery: true },
    esbuild: { jsx: "automatic" },
  });
  try {
    const { NavigationIcon } = await vite.ssrLoadModule("/src/shared/icons/navigation.tsx");
    return names.map((name) => [false, true].map((active) =>
      renderToStaticMarkup(createElement(NavigationIcon, { name, active }))));
  } finally {
    await vite.close();
  }
}

test("sidebar glyphs are visibly distinct at native size even in the same color", async ({ page }) => {
  const names = Object.keys(iconLabels) as NavigationIconName[];
  const pairs = await renderPairs(names);
  // Compare the two alpha masks, without the extra contrast from the theme.
  const metrics = await page.evaluate(async (icons) => {
    async function rasterize(svg: string) {
      const image = new Image();
      const root = svg.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ');
      image.src = "data:image/svg+xml," + encodeURIComponent(root);
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 18;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(image, 0, 0);
      const pixels = ctx.getImageData(0, 0, 18, 18).data;
      return Array.from({ length: 18 * 18 }, (_, i) => pixels[i * 4 + 3] / 255);
    }
    const sum = (values: number[]) => values.reduce((s, n) => s + n, 0);
    return Promise.all(icons.map(async (pair) => {
      const [outline, solid] = await Promise.all(pair.map(rasterize));
      const difference = sum(outline.map((value, i) => Math.abs(value - solid[i])));
      return { outline: sum(outline), solid: sum(solid), difference };
    }));
  }, pairs);

  for (const [i, { outline, solid, difference }] of metrics.entries()) {
    expect(outline, names[i]).toBeGreaterThan(0);
    expect(solid, names[i]).toBeGreaterThan(outline * 1.1);
    expect(difference, names[i]).toBeGreaterThan(18 * 18 * 0.08);
  }
});
