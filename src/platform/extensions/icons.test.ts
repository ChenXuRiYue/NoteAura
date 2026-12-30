import { describe, expect, it } from "vitest";

import { resolveExtensionIcon } from "./icons";

describe("extension navigation icons", () => {
  it.each([
    ["attachment-manager", "paperclip", "attachment"],
    ["library", "door-open", "palace"],
    ["site-publisher", "send", "send"],
  ])("keeps %s recognizable across manifest generations", (plugin, alias, name) => {
    const id = `dev.noteaura.${plugin}`;
    expect(resolveExtensionIcon(null, id)).toBe(name);
    expect(resolveExtensionIcon("unknown:legacy", id)).toBe(name);
    expect(resolveExtensionIcon(`lucide:${alias}`, id)).toBe(name);
    expect(resolveExtensionIcon(`phosphor:${alias}`, id)).toBe(name);
  });

  it("honors explicit icons and keeps publication and attachment migration distinct", () => {
    expect(resolveExtensionIcon("phosphor:cloud-arrow-up", "dev.noteaura.site-publisher")).toBe("upload");
    expect(resolveExtensionIcon("lucide:send")).not.toBe(resolveExtensionIcon("phosphor:cloud-arrow-up"));
  });

  it("gives unrecognized names a two-state fallback", () => {
    for (const value of [undefined, "", "file:book", "lucide:constructor", "phosphor:__proto__"]) {
      expect(resolveExtensionIcon(value, "toString")).toBe("package");
    }
  });
});
