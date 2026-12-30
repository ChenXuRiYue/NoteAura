// Build the interactive preview into one offline file. No Vite dev server,
// native bridge, user profile, or repository is needed to open the result.
import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { build } from "vite";

// The palace has textures and lazy Markdown code. Inline them too so its
// preview works inside an isolated blob frame and in a standalone file.
async function bundle(input, options = {}) {
  const result = await build({
    ...options,
    build: {
      write: false, cssCodeSplit: false, assetsInlineLimit: Number.MAX_SAFE_INTEGER,
      rollupOptions: { input, output: { inlineDynamicImports: true } },
    },
  });
  const js = result.output.find((item) => item.type === "chunk" && item.isEntry).code;
  const css = result.output.find((item) => item.fileName.endsWith(".css")).source;
  return page(js, css);
}

const palace = await bundle("e2e/palace/main.tsx", { configFile: "plugins/library/frontend/vite.config.ts" });
const plugins = [];
for (const directory of ["attachment-manager", "site-publisher", "library"]) {
  const root = resolve("plugins", directory, "frontend/dist");
  try {
    const manifest = JSON.parse(await readFile(resolve("plugins", directory, "manifest.json"), "utf8"));
    const { id, name, icon, description, publisher, version, permissions, contributes, backend } = manifest;
    const plugin = {
      id, name, icon, description, publisher, version, permissions,
      storeNamespaces: manifest.storeNamespaces ?? [],
      views: contributes.views.map(({ id, title }) => ({ id, title })),
      flowNodes: (contributes.flowNodes ?? []).map(({ uses, name, type }) => ({ uses, name, nodeType: type })),
      backendRuntime: backend?.runtime ?? null, nativeCode: Boolean(backend),
      installed: true, installedVersion: version, available: false, sourceLabel: "网页模拟",
    };
    let document = palace;
    if (directory !== "library") {
      const html = await readFile(resolve(root, "index.html"), "utf8");
      const asset = async (pattern) => {
        const path = html.match(pattern)?.[1];
        if (!path) throw new Error(`Unexpected asset layout in ${directory}/frontend/dist/index.html`);
        return readFile(resolve(root, path), "utf8");
      };
      const js = await asset(/src="(\.\/assets\/[\w.-]+\.js)"/);
      const css = await asset(/href="(\.\/assets\/[\w.-]+\.css)"/);
      document = page(js, css);
    }
    plugins.push({ plugin, document });
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    console.warn(`Skipping unbuilt plugin ${directory}. Run npm run build --workspaces --if-present to include it.`);
  }
}

const html = await bundle("e2e/preview.tsx", {
  define: { __PREVIEW_PLUGINS__: JSON.stringify(plugins) },
});
const dir = resolve("test-reports/ui-preview");
const entry = resolve(dir, "index.html");
await mkdir(dir, { recursive: true });
await writeFile(resolve(dir, "palace.html"), palace);
await writeFile(entry, html);
console.log(`Offline preview saved to ${entry}`);

if (process.argv.includes("--serve")) {
  const host = "127.0.0.1";
  const port = 4174;
  createServer(async (request, response) => {
    // Only the generated document is served. Never resolve request URLs as paths.
    if (!["GET", "HEAD"].includes(request.method) || request.url.split("?")[0] !== "/") {
      response.writeHead(404).end();
      return;
    }
    try {
      // Pick up another preview:ui build without forcing a server restart.
      const current = await readFile(entry);
      response.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Content-Length": current.byteLength,
      });
      response.end(request.method === "HEAD" ? undefined : current);
    } catch {
      response.writeHead(503).end();
    }
  }).listen(port, host, () => console.log(`Preview ready at http://${host}:${port}/`));
}

function page(js, css) {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; frame-src blob:; font-src data:">
<link rel="icon" href="data:,"><title>Note Aura · 网页模拟</title>
<style>${css}</style></head><body><div id="root"></div>
<output id="preview-hint" hidden style="position:fixed;bottom:18px;left:50%;transform:translateX(-50%);z-index:100;background:var(--foreground);color:var(--background);font-size:13px;padding:8px 14px;border-radius:6px"></output>
<script type="module">${js.replace(/<\/script/gi, "<\\/script")}</script></body></html>`;
}
