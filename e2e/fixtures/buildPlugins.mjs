import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { resolveNpmInvocation } from "../../scripts/npm_cli.mjs";

export default function buildPlugins() {
  const npm = resolveNpmInvocation(["run", "build", "--workspaces", "--if-present"]);
  execFileSync(npm.command, npm.args, {
    cwd: fileURLToPath(new URL("../../", import.meta.url)),
    stdio: "inherit",
  });
}
