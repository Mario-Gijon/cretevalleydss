import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { parseDraftPatch } from "../modules/issueDrafts/input.js";

describe("Experimental Lab draft selection", () => {
  it.each([true, false])("accepts and retains %s in the wizard and submission", (enabled) => {
    const parsed = parseDraftPatch({ version: 1, operationId: randomUUID(),
      wizard: { enableExperimentalLab: enabled }, submission: { enableExperimentalLab: enabled } });
    expect(parsed.fields.wizard.enableExperimentalLab).toBe(enabled);
    expect(parsed.fields.submission.enableExperimentalLab).toBe(enabled);
  });

  it.each(["wizard", "submission"])("rejects a non-boolean %s selection", (field) => {
    expect(() => parseDraftPatch({ version: 1, operationId: randomUUID(),
      [field]: { enableExperimentalLab: "true" } })).toThrow("Invalid Experimental Lab selection.");
  });
});
