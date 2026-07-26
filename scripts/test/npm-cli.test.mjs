import assert from "node:assert/strict";
import test from "node:test";

import { resolveNpmInvocation } from "../npm_cli.mjs";

test("runs npm CLI through Node instead of npm.cmd on Windows", () => {
  assert.deepEqual(
    resolveNpmInvocation(["--prefix", "D:\\a\\NoteAura\\plugin", "run", "build"], {
      execPath: "C:\\nodejs\\node.exe",
      npmExecPath: "C:\\nodejs\\node_modules\\npm\\bin\\npm-cli.js",
      platform: "win32",
    }),
    {
      command: "C:\\nodejs\\node.exe",
      args: [
        "C:\\nodejs\\node_modules\\npm\\bin\\npm-cli.js",
        "--prefix",
        "D:\\a\\NoteAura\\plugin",
        "run",
        "build",
      ],
    },
  );
});

test("does not fall back to direct cmd script execution on Windows", () => {
  assert.throws(
    () => resolveNpmInvocation(["run", "build"], {
      execPath: "C:\\nodejs\\node.exe",
      npmExecPath: "",
      platform: "win32",
    }),
    /run this command through an npm script/,
  );
});
