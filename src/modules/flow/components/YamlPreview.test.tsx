import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { YamlPreview } from "./YamlPreview";

const clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, "clipboard");

afterEach(() => {
  if (clipboardDescriptor) {
    Object.defineProperty(navigator, "clipboard", clipboardDescriptor);
  } else {
    Reflect.deleteProperty(navigator, "clipboard");
  }
});

describe("YamlPreview", () => {
  it("copies the original YAML without formatting it", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    const yaml = "name: 检查仓库\non:\n  workflow_dispatch:\n";
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    render(<YamlPreview yaml={yaml} />);
    await user.click(screen.getByRole("button", { name: "复制 YAML" }));

    expect(writeText).toHaveBeenCalledWith(yaml);
    expect(screen.getByRole("button", { name: "已复制 YAML" })).toBeVisible();
  });
});
