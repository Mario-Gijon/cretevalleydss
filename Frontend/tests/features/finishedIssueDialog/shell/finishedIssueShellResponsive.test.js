import { describe, expect, it } from "vitest";
import {
  finishedIssueHeaderControlsSx,
  finishedIssueHeaderNavigationSx,
} from "../../../../src/features/finishedIssueDialog/shell/finishedIssueShell.styles.js";

describe("finished issue shell responsive styles", () => {
  it("lets the navigation shrink while keeping the action controls visible", () => {
    expect(finishedIssueHeaderNavigationSx).toMatchObject({ flex: "1 1 auto", minWidth: 0 });
    expect(finishedIssueHeaderControlsSx.flexShrink).toBe(0);
  });
});
