import { describe, expect, it } from "vitest";

import { gitViews } from "./registry";

describe("Git view registry", () => {
  it("limits the note library to changes and version history", () => {
    expect(gitViews.map(({ id, name }) => [id, name])).toEqual([
      ["changes", "待记录"],
      ["history", "版本历史"],
    ]);
  });
});
