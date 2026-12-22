import { existsSync } from "node:fs";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";

// Optional per-checkout Windows toolchain. Keep the user's NVM and Rust
// defaults unchanged, including when Tauri starts nested npm scripts.
if (process.platform === "win32") {
  const local = fileURLToPath(new URL("../.tools.local/", import.meta.url));
  const paths = [];
  if (existsSync(join(local, "node", "node.exe"))) {
    paths.push(join(local, "node"));
  }
  if (existsSync(join(local, "cargo", "bin", "rustup.exe"))) {
    process.env.CARGO_HOME = join(local, "cargo");
    process.env.RUSTUP_HOME = join(local, "rustup");
    paths.push(join(process.env.CARGO_HOME, "bin"));
  }
  if (paths.length) process.env.PATH = [...paths, process.env.PATH].join(delimiter);
}

await import("@tauri-apps/cli/tauri.js");
