import { test, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const evidence = fileURLToPath(new URL("../../docs/OBJ.03-evidence/", import.meta.url));
const publicationId = "c7a39d4d-0f09-4e87-aac2-a67a1fd84625";
const source = (criterionId) => ({ provider: "cretevalley-gis", publicationId, criterionId });
const model = {
  _id: "0123456789abcdef01234567", name: "Synthetic numeric model", apiModelKey: "topsis",
  modelKind: "issue", isMultiCriteria: true, usesCriterionTypes: true, evaluationStructureKey: "alternativeCriteriaMatrix",
  supportedExpressionDomains: [{ typeKey: "numericContinuous", constraints: { min: 0, max: 1 } }],
  objectiveValueCapabilities: {
    version: 1, inputContractVersions: [2], representations: ["physicalNumeric"],
    evaluationStructureKeys: ["alternativeCriteriaMatrix"], supportsMixed: true,
    numericConstraints: { finite: true, sign: "modelValidation" }, missingDataPolicy: "reject",
    constantPolicy: "modelValidation", tiePolicy: "modelValidation", executionEnabled: false,
  },
};
const domain = { _id: "111111111111111111111111", name: "Continuous 0–1", typeKey: "numericContinuous", definition: { min: 0, max: 1 } };
const criteria = [
  ["area", "Area", "ha"], ["slope", "Slope", "%"], ["solar", "Solar irradiation", "kWh/m²/year"],
].map(([id, name]) => ({ id, name, type: "benefit", children: [], gisSource: source(id), gisEvaluationMode: "expert" }));
const leaf = (nodes) => nodes.flatMap((node) => node.children?.length ? leaf(node.children) : [node]);

// All API responses and writes stay in this browser test. No application database is used.
async function useSyntheticDraft(page, incomplete) {
  const alternatives = ["North site", "South site", ...(incomplete ? ["Manual site"] : [])].map((name, i) => ({
    id: `alt-${i}`, name, description: "", ...(i < 2 ? { gisSource: {
      provider: "cretevalley-gis", publicationId, geometryId: `geometry-${i}`,
      criterionValues: criteria.map((c) => ({ criterionId: c.id, name: c.name, unit: c.id === "area" ? "ha" : c.id === "slope" ? "%" : "kWh/m²/year", value: i + 1, status: "available" })),
    } } : {}),
  }));
  let draft = {
    id: "22222222-2222-4222-8222-222222222222", state: "active", version: 3, gis: {},
    wizard: {
      draftVersion: 1, activeStep: 2, selectedModel: model, alternatives, criteria,
      addedExperts: ["expert@example.test"], issueName: "Synthetic sites", issueDescription: "Isolated review",
      expressionDomainConfig: { mode: "global", globalDomainId: domain._id },
    },
  };
  const reply = (route, data) => route.fulfill({
    status: 200, contentType: "application/json",
    headers: { "access-control-allow-origin": "http://localhost:5173", "access-control-allow-credentials": "true",
      "access-control-allow-headers": "*", "access-control-allow-methods": "GET, PATCH, POST, OPTIONS" },
    body: JSON.stringify({ success: true, data }),
  });
  await page.route("http://localhost:5000/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (request.method() === "OPTIONS") return reply(route, null);
    if (path === "/api/auth/me") return reply(route, { userId: "333333333333333333333333",
      user: { name: "Review user", email: "review@example.test", role: "user" } });
    if (path === "/api/issues/models") return reply(route, { models: [model], criteriaWeightingModels: [] });
    if (path === "/api/issues/expression-domains") return reply(route, { globals: [domain], userDomains: [] });
    if (path === "/api/issues/users") return reply(route, [{ email: "expert@example.test", name: "Review expert" }]);
    if (path === "/api/issues/active") return reply(route, { issues: [], taskCenter: null, filtersMeta: null });
    if (path === "/api/issues/notifications") return reply(route, { notifications: [] });
    if (path.includes("/gis/drafts/") && path.endsWith("/objective-values")) {
      const reports = leaf(draft.wizard.criteria).map((c) => {
        const mode = c.evaluationMode;
        const isObjective = mode === "objective";
        const unit = c.id === "area" ? "ha" : c.id === "slope" ? "%" : "kWh/m²/year";
        const measurements = draft.wizard.alternatives.map((a, i) => ({
          alternativeId: a.id, referenceValue: i < 2 ? (c.id === "solar" ? 1 : i + 1) : null,
          evaluationValue: i < 2 ? (c.id === "solar" ? 1 : i + 1) : null,
          eligible: i < 2, status: i < 2 ? "available" : "missing_source",
        }));
        return {
          criterionId: c.id, requestedMode: mode, admittedMode: isObjective && incomplete ? null : mode,
          modelCompatible: true, executionReady: false, creationAllowed: false, unit,
          totalAlternatives: measurements.length, availableMeasurements: 2, eligibleMeasurements: 2,
          measurements: mode === "expert" ? measurements.map(({ alternativeId, referenceValue, status }) => ({ alternativeId, referenceValue, status })) : measurements,
          objectiveOption: { modelCompatible: true, bulkModelCompatible: true, executionReady: false, blockingIssues: [] },
          blockingIssues: isObjective ? [
            ...(incomplete ? [{ code: "OBJECTIVE_MEASUREMENT_MISSING", alternativeId: "alt-2" }] : []),
            { code: "OBJECTIVE_EXECUTION_NOT_ENABLED" },
          ] : [],
          warnings: isObjective && c.id === "solar" ? [{ code: "OBJECTIVE_CONSTANT_COLUMN" }] : [],
        };
      });
      return reply(route, { contractVersion: 2, draftVersion: draft.version, modelId: draft.wizard.selectedModel._id, criteria: reports, warnings: [] });
    }
    if (path.includes("/gis/drafts/")) {
      if (request.method() === "PATCH") {
        const patch = request.postDataJSON();
        draft = { ...draft, version: draft.version + 1, wizard: { ...draft.wizard, ...patch.wizard } };
      }
      return reply(route, draft);
    }
    return reply(route, []);
  });
}

for (const viewport of [{ width: 1920, height: 1080 }, { width: 1366, height: 768 }, { width: 390, height: 844 }]) {
  for (const incomplete of [false, true]) {
    test(`review ${viewport.width} ${incomplete ? "incomplete" : "complete"}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await useSyntheticDraft(page, incomplete);
      await page.goto("http://localhost:5173/dashboard/create?objectiveReview=1");
      await page.getByRole("button", { name: "Review objective configuration" }).click();
      await page.getByRole("button", { name: "Enable review" }).click();
      const bulk = page.getByRole("button", { name: "Objective for compatible GIS criteria" });
      await expect(bulk).toBeEnabled({ timeout: 20000 });
      await bulk.click();
      const slope = page.getByRole("group", { name: "Evaluation mode for Slope" });
      await slope.getByRole("button", { name: "Expert evaluation" }).click();
      await expect(page.getByText(incomplete ? /No measurement is available/ : "GIS measurements verified.").first())
        .toBeVisible({ timeout: 20000 });
      await mkdir(evidence, { recursive: true });
      const prefix = `${viewport.width}-${incomplete ? "incomplete" : "complete"}`;
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: `${evidence}/${prefix}-criteria.png`, fullPage: true });
      await page.getByRole("button", { name: "Next", exact: true }).click();
      await page.getByRole("button", { name: "Next", exact: true }).click();
      await expect(page.getByText("Assignment mode", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: /By criterion/ }).click();
      await expect(page.getByRole("combobox", { name: "Domain" })).toHaveCount(1);
      await expect(page.getByText(/eligible measurements/).first()).toBeVisible({ timeout: 20000 });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: `${evidence}/${prefix}-domains.png`, fullPage: true });
      await page.getByRole("button", { name: "Next", exact: true }).click();
      await expect(page.getByRole("button", { name: "Create", exact: true })).toBeDisabled();
      await page.getByRole("button", { name: /Criteria 3/ }).click();
      await expect(page.getByText(/eligible measurements/).first()).toBeVisible({ timeout: 20000 });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: `${evidence}/${prefix}-summary.png`, fullPage: true });
      await page.getByRole("button", { name: "Back", exact: true }).click();
      await expect(page.getByText("Assignment mode", { exact: true })).toBeVisible();
    });
  }
}

test("all objective criteria skip domains and restore the saved draft", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await useSyntheticDraft(page, false);
  await page.goto("http://localhost:5173/dashboard/create?objectiveReview=1");
  await page.getByRole("button", { name: "Review objective configuration" }).click();
  await page.getByRole("button", { name: "Enable review" }).click();
  const bulk = page.getByRole("button", { name: "Objective for compatible GIS criteria" });
  await expect(bulk).toBeEnabled({ timeout: 20000 });
  await bulk.click();
  await expect(page.getByText("GIS measurements verified.").first()).toBeVisible({ timeout: 20000 });
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByRole("button", { name: "Create", exact: true })).toBeDisabled();
  await page.reload();
  await expect(page.getByRole("button", { name: "Create", exact: true })).toBeDisabled({ timeout: 45000 });
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByText("Choose the experts who will participate in the decision.")).toBeVisible();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByRole("button", { name: /^Expression domain$/ }).first().click();
  await expect(page.getByText("No preference domains are required.")).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Domain" })).toHaveCount(0);
});
