import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";

const model = {
  _id: "0123456789abcdef01234567", name: "Numeric model", apiModelKey: "topsis",
  modelKind: "issue", isMultiCriteria: true, evaluationStructureKey: "alternativeCriteriaMatrix",
  supportedExpressionDomains: [{ typeKey: "numericContinuous" }],
  objectiveValueCapabilities: { executionEnabled: true, supportsMixed: true, inputContractVersions: [2],
    evaluationStructureKeys: ["alternativeCriteriaMatrix"] },
};
const domain = { _id: "111111111111111111111111", name: "Continuous", typeKey: "numericContinuous", definition: { min: 0, max: 1 } };
const otherDomain = { ...domain, _id: "111111111111111111111112", name: "Other continuous" };
const gisSource = (id) => ({ provider: "cretevalley-gis", publicationId: "publication", criterionId: id });
const criteria = [
  { id: "area", name: "Area", evaluationMode: "objective", gisSource: gisSource("area"), children: [] },
  { id: "slope", name: "Slope", evaluationMode: "objective", gisSource: gisSource("slope"), children: [] },
  { id: "cost", name: "Cost", evaluationMode: "expert", children: [] },
];

async function openDraft(page, manual = false) {
  const alternatives = ["A", "B"].map((id) => ({ id, name: `Parcel ${id}`, description: "",
    gisSource: { ...gisSource(id), geometryId: id } }));
  if (manual) alternatives.push({ id: "manual", name: "Manual site", description: "" });
  let draft = { id: "22222222-2222-4222-8222-222222222222", version: 3, state: "active", gis: {}, wizard: {
    draftVersion: 1, inputContractVersion: 2, activeStep: 4, selectedModel: model, alternatives, criteria,
    addedExperts: ["expert@example.test"], issueName: "Isolated review", issueDescription: "Synthetic data",
    expressionDomainConfig: { mode: "byCriterion", domainsByCriterion: { Cost: domain._id } },
    objectiveDomainMemory: { mode: "byCriterion", domainsByCriterion: { Area: otherDomain._id, Slope: domain._id, Cost: domain._id } },
  } };
  const state = { checks: 0, writes: 0, heldWrites: 0, hold: null, release: null };
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const reply = (data) => route.fulfill({ status: 200, contentType: "application/json", headers: {
      "access-control-allow-origin": request.headers().origin || "http://localhost:5173",
      "access-control-allow-credentials": "true", "access-control-allow-headers": "*",
      "access-control-allow-methods": "GET, PATCH, POST, OPTIONS",
    }, body: JSON.stringify({ success: true, data }) });
    if (request.method() === "OPTIONS") return reply(null);
    if (path === "/api/auth/me") return reply({ userId: "333333333333333333333333",
      user: { name: "Review user", email: "review@example.test", role: "user" } });
    if (path === "/api/auth/gis/me") return reply({ userId: "333333333333333333333333" });
    if (path === "/api/issues/models") return reply({ models: [model], criteriaWeightingModels: [] });
    if (path === "/api/issues/expression-domains") return reply({ globals: [domain, otherDomain], userDomains: [] });
    if (path === "/api/issues/active") return reply({ issues: [], taskCenter: null, filtersMeta: null });
    if (path === "/api/issues/notifications") return reply({ notifications: [] });
    if (path.endsWith("/objective-values")) {
      state.checks += 1;
      return reply({ contractVersion: 2, modelId: model._id, draftVersion: draft.version, warnings: [],
        criteria: draft.wizard.criteria.map((criterion) => ({ criterionId: criterion.id, requestedMode: criterion.evaluationMode,
          objectiveOption: { modelCompatible: true }, creationAllowed: true, unit: criterion.id === "area" ? "ha" : "%",
          measurements: draft.wizard.alternatives.map((alternative, index) => ({ alternativeId: alternative.id,
            eligible: true, evaluationValue: criterion.id === "area" ? 35 + index : 12 + index })) })) });
    }
    if (path.includes("/gis/drafts/")) {
      if (request.method() === "PATCH") {
        state.writes += 1;
        if (state.hold) {
          state.heldWrites += 1;
          await state.hold;
        }
        const patch = request.postDataJSON();
        draft = { ...draft, version: draft.version + 1, wizard: { ...draft.wizard, ...patch.wizard } };
      }
      return reply(draft);
    }
    return reply([]);
  });
  await page.goto("/dashboard/create");
  await expect(page.getByRole("heading", { name: "Expression domains" })).toBeVisible({ timeout: 30_000 });
  return state;
}

async function evidence(page, name) {
  if (!env.SIMPLIFY_EVIDENCE_DIR) return;
  await mkdir(env.SIMPLIFY_EVIDENCE_DIR, { recursive: true });
  await page.screenshot({ path: join(env.SIMPLIFY_EVIDENCE_DIR, `${name}.jpg`), fullPage: true, quality: 85 });
}

test("manual alternatives require expert evaluation and restore domains", async ({ page }) => {
  const state = await openDraft(page, true);
  await expect(page.getByText("One or more alternatives do not come from GIS. Objective values cannot be used, so expert evaluation is required.")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Objective values" })).toHaveCount(2);
  for (const button of await page.getByRole("button", { name: "Objective values" }).all()) await expect(button).toBeDisabled();
  await expect(page.getByRole("combobox", { name: "Domain" })).toHaveCount(3);
  await expect(page.getByRole("combobox", { name: "Domain" }).first()).toContainText("Other continuous");
  await expect.poll(() => state.writes).toBeGreaterThan(0);
  expect(state.checks).toBe(0);
  await evidence(page, "manual-desktop");
  await page.getByRole("button", { name: "Alternatives", exact: true }).click();
  await page.getByRole("listitem").filter({ hasText: "Manual site" }).getByRole("button", { name: "delete" }).click();
  await page.getByRole("button", { name: "Delete alternative" }).click();
  for (let step = 0; step < 3; step += 1) await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByText(/One or more alternatives do not come from GIS/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Objective values" }).first()).toBeEnabled();
  await expect(page.getByRole("button", { name: "Expert evaluation" }).first()).toHaveAttribute("aria-pressed", "true");
  expect(state.checks).toBe(0);
});

test("mode changes are immediate and retain other verified measurements while saving", async ({ page }) => {
  const state = await openDraft(page);
  await expect(page.getByText("Parcel A · 35 ha")).toBeVisible();
  const slope = page.getByRole("group", { name: "Evaluation mode for Slope" });
  state.hold = new Promise((resolve) => { state.release = resolve; });
  await slope.getByRole("button", { name: "Expert evaluation" }).click();
  await expect(slope.getByRole("button", { name: "Expert evaluation" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Parcel A · 35 ha")).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Domain" })).toHaveCount(2);
  await expect.poll(() => state.heldWrites).toBeGreaterThan(0);
  await expect(page.getByText("Parcel A · 35 ha")).toBeVisible();
  await evidence(page, "mixed-desktop");
  state.release();
  state.hold = null;
  await slope.getByRole("button", { name: "Objective values" }).click();
  await expect(slope.getByRole("button", { name: "Objective values" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Parcel A · 35 ha")).toBeVisible();
});

test("the manual warning and expert domains fit a mobile viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = await openDraft(page, true);
  await expect(page.getByText(/One or more alternatives do not come from GIS/)).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Domain" })).toHaveCount(3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(state.checks).toBe(0);
  await evidence(page, "manual-mobile");
});
