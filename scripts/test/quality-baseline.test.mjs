import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import {
  DEFAULT_POLICY,
  buildSnapshot,
  countEffectiveCodeLines,
  createBaseline,
  evaluateSnapshot,
  isDedicatedTest,
} from "../quality/quality-lib.mjs";

const policy = DEFAULT_POLICY;

test("quality baseline rejects new and growing oversized files", () => {
  const baseline = createBaseline(snapshot({
    lines: 1000,
    files: 10,
    oversizedFiles: { "src/legacy.ts": 600 },
  }), policy, "2026-07-22T00:00:00.000Z");
  const current = snapshot({
    lines: 1200,
    files: 12,
    oversizedFiles: { "src/legacy.ts": 601, "src/new.ts": 700 },
  });

  const evaluation = evaluateSnapshot(current, baseline);
  assert.equal(evaluation.status, "FAIL");
  assert.deepEqual(evaluation.violations.map((item) => item.code), [
    "oversized-file-grew",
    "new-oversized-file",
  ]);
});

test("quality baseline reports total growth without gating it", () => {
  const baseline = createBaseline(snapshot({
    lines: 1000,
    files: 10,
  }), policy, "2026-07-22T00:00:00.000Z");
  const current = snapshot({
    lines: 101000,
    files: 1010,
  });

  const evaluation = evaluateSnapshot(current, baseline);
  assert.equal(evaluation.status, "PASS");
  assert.deepEqual(evaluation.changes, { lines: 100000, files: 1000 });
  assert.deepEqual(evaluation.violations, []);
});

test("quality baseline still rejects exception-marker growth", () => {
  const baseline = createBaseline(snapshot({
    lines: 1000,
    files: 10,
    exceptionMarkers: { "src/legacy.ts": { todo: 1 } },
  }), policy, "2026-07-22T00:00:00.000Z");
  const current = snapshot({
    lines: 101000,
    files: 1010,
    exceptionMarkers: { "src/legacy.ts": { todo: 2 } },
  });

  const evaluation = evaluateSnapshot(current, baseline);
  assert.equal(evaluation.status, "FAIL");
  assert.deepEqual(evaluation.violations.map((item) => item.code), ["exception-marker-growth"]);
});

test("quality baseline records debt reduction without forcing a baseline update", () => {
  const baseline = createBaseline(snapshot({
    lines: 1000,
    files: 10,
    oversizedFiles: { "src/legacy.ts": 600 },
    exceptionMarkers: { "src/legacy.ts": { todo: 2 } },
  }), policy, "2026-07-22T00:00:00.000Z");
  const current = snapshot({
    lines: 900,
    files: 10,
    oversizedFiles: { "src/legacy.ts": 550 },
    exceptionMarkers: { "src/legacy.ts": { todo: 1 } },
  });

  const evaluation = evaluateSnapshot(current, baseline);
  assert.equal(evaluation.status, "PASS");
  assert.ok(evaluation.improvements.some((item) => item.message.includes("shrank by 50")));
  assert.ok(evaluation.improvements.some((item) => item.message.includes("decreased by 1")));
});

test("quality baseline recognizes extracted Rust test modules", () => {
  assert.equal(isDedicatedTest("src/application/plugins/host/tests.rs"), true);
  assert.equal(isDedicatedTest("src/application/plugins/host/runtime.rs"), false);
});

test("effective code lines ignore comments and preserve comment markers inside strings", () => {
  const source = [
    "// module purpose",
    "",
    "const endpoint = \"https://example.com/api\"; // runtime value",
    "/*",
    " * Longer design explanation.",
    " */",
    "const marker = '/* text, not a comment */';",
  ].join("\n");

  assert.equal(countEffectiveCodeLines(source, ".ts"), 2);
});

test("effective code lines respect CSS and Rust comment syntax", () => {
  const css = [
    "/* theme notes */",
    ".hero {",
    "  background: url(https://example.com/hero.png);",
    "}",
  ].join("\n");
  const rust = [
    "/* outer explanation",
    "   /* nested explanation */",
    "*/",
    "let fixture = r#\"",
    "// raw string content",
    "\"#;",
    "// trailing explanation",
  ].join("\n");

  assert.equal(countEffectiveCodeLines(css, ".css"), 3);
  assert.equal(countEffectiveCodeLines(rust, ".rs"), 3);
});

test("file gate allows explanatory lines but keeps effective code below 500", (context) => {
  const root = mkdtempSync(path.join(tmpdir(), "noteaura-quality-"));
  const filePath = path.join(root, "sample.ts");
  context.after(() => rmSync(root, { recursive: true, force: true }));
  const comments = Array.from({ length: 20 }, (_, index) => `// explanation ${index}`);
  const code = (count) => Array.from({ length: count }, (_, index) => `const value${index} = ${index};`);

  writeFileSync(filePath, [...comments, ...code(499), ""].join("\n"));
  const accepted = buildSnapshot(root, policy);
  assert.ok(accepted.totals.lines > policy.maxFileLines);
  assert.equal(accepted.totals.codeLines, 499);
  assert.deepEqual(accepted.oversizedFiles, {});

  writeFileSync(filePath, [...comments, ...code(500), ""].join("\n"));
  const rejected = buildSnapshot(root, policy);
  assert.deepEqual(rejected.oversizedFiles, { "sample.ts": 500 });
});

function snapshot({ lines, files, oversizedFiles = {}, exceptionMarkers = {} }) {
  return {
    totals: { files, lines, testFiles: 0, testLines: 0 },
    zones: { sample: { files, lines, testFiles: 0, testLines: 0 } },
    oversizedFiles,
    exceptionMarkers,
    largestFiles: Object.entries(oversizedFiles).map(([path, fileLines]) => ({
      path,
      lines: fileLines,
      test: false,
      zone: "sample",
    })),
  };
}
