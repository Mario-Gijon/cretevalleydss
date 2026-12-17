import { env } from "node:process";
import { expect, test } from "@playwright/test";

test.describe.configure({ timeout: 180_000 });

test.skip(env.E2E_AHP01_ISOLATED !== "true", "Requires the isolated AHP01 stack.");

const openCreate = async (page, width) => {
  if (width < 1200) {
    await page.getByRole("button", { name: "open navigation menu" }).click();
    await page.getByRole("menuitem", { name: "Create", exact: true }).click();
  } else {
    await page.getByRole("tab", { name: "Create" }).click();
  }
};

const selectComparison = async (page, first, second, value) => {
  await page.getByRole("button", { name: `${first} compared with ${second}` }).click();
  const optionName = value === "1" ? "1 — Equal importance" : value;
  await page.getByRole("button", { name: optionName, exact: true }).click();
};

const selectIssueModel = async (page) => {
  const model = page.getByRole("button", { name: /AHP01 weighted matrix/ });
  await expect(model).toBeEnabled();
  await model.click();
};

for (const viewport of [
  { width: 1920, height: 1080 }, { width: 1366, height: 768 }, { width: 390, height: 844 },
]) {
  test.describe(`AHP creator at ${viewport.width} × ${viewport.height}`, () => {
    test.use({ viewport });
    test("configures preferences, restores a draft and creates an issue", async ({ page }, testInfo) => {
      const issueName = `AHP01 synthetic ${viewport.width} ${Date.now()}`;
      const weightingRequests = [];
      const issueRequests = [];
      page.on("request", (request) => {
        if (request.method() !== "POST") return;
        const path = new URL(request.url()).pathname;
        if (path.includes("criteria-weighting/preview")) weightingRequests.push(path);
        if (path === "/api/issues") issueRequests.push(path);
      });
      await page.goto("/login");
      await expect(page.getByRole("heading", { name: "Log In" })).toBeVisible({ timeout: 30_000 });
      await page.getByLabel("Email").fill("auth.smoke@example.test");
      await page.getByLabel("Password", { exact: true }).fill("E2eAuthSmoke123");
      await page.getByRole("button", { name: "Log in" }).click();
      await page.waitForURL("**/dashboard");
      await openCreate(page, viewport.width);
      await selectIssueModel(page);
      await page.getByRole("button", { name: "Next" }).click();
      for (const name of ["Alpha", "Beta"]) {
        await page.getByPlaceholder("Alternative").fill(name);
        await page.getByRole("button", { name: "Add", exact: true }).click();
      }
      await page.getByRole("button", { name: "Next" }).click();
      for (const name of ["Quality", "Cost", "Delivery"]) {
        await page.getByPlaceholder("Criterion").fill(name);
        await page.getByRole("button", { name: "Add", exact: true }).click();
      }
      const ahp = page.getByRole("button", { name: /AHP.*Configure preferences/ });
      await expect(ahp).toBeEnabled();
      await ahp.click();
      await page.getByRole("button", { name: "Next" }).click();
      await expect(page.getByText("Complete every criterion comparison before continuing.")).toBeVisible();
      await selectComparison(page, "Quality", "Cost", "2");
      await selectComparison(page, "Quality", "Delivery", "6");
      await selectComparison(page, "Cost", "Delivery", "3");
      await expect(page.getByRole("button", { name: "Compute weights" })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Apply weights" })).toHaveCount(0);
      await page.getByText("Criteria comparisons", { exact: true }).evaluate((element, width) => {
        element.scrollIntoView({ block: "start", behavior: "instant" });
        if (width >= 1200) window.scrollBy({ top: -80, behavior: "instant" });
      }, viewport.width);
      await page.screenshot({ path: testInfo.outputPath(`ahp01-${viewport.width}.png`) });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await expect(page.getByRole("button", { name: "Draft saved. Click to save now." })).toBeVisible({ timeout: 20_000 });
      await page.reload();
      await expect(page.getByRole("button", { name: "Quality compared with Cost" })).toHaveText("2", { timeout: 20_000 });
      await page.getByRole("button", { name: "Next" }).click();
      await page.getByRole("row").filter({ hasText: "issue.expert@example.test" })
        .getByRole("button", { name: "Add expert" }).click();
      await page.getByRole("button", { name: "Next" }).click();
      await page.getByRole("combobox", { name: /^Domain\b/ }).click();
      await page.getByRole("option", { name: /^AHP01 numeric\b/ }).click();
      await page.getByRole("button", { name: "Next" }).click();
      await page.getByLabel("Issue name", { exact: true }).fill(issueName);
      await page.getByLabel("Description", { exact: true }).fill("Synthetic AHP01 validation.");
      expect(weightingRequests).toEqual([]);
      expect(issueRequests).toEqual([]);
      await page.getByRole("button", { name: "Create", exact: true }).click();
      await page.waitForURL("**/dashboard");
      await expect(page.getByRole("heading", { name: issueName, exact: true })).toBeVisible();
      expect(issueRequests).toHaveLength(1);
      expect(weightingRequests).toEqual([]);
    });
  });
}

test("AHP expert evaluations are saved, aggregated and advance the issue", async ({ browser, page }) => {
  const name = `AHP01 expert synthetic ${Date.now()}`;
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Log In" })).toBeVisible({ timeout: 30_000 });
  await page.getByLabel("Email").fill("auth.smoke@example.test");
  await page.getByLabel("Password", { exact: true }).fill("E2eAuthSmoke123");
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL("**/dashboard");
  await page.getByRole("tab", { name: "Create" }).click();
  await selectIssueModel(page);
  await page.getByRole("button", { name: "Next" }).click();
  for (const alternative of ["Alpha", "Beta"]) {
    await page.getByPlaceholder("Alternative").fill(alternative);
    await page.getByRole("button", { name: "Add", exact: true }).click();
  }
  await page.getByRole("button", { name: "Next" }).click();
  for (const criterion of ["Quality", "Cost"]) {
    await page.getByPlaceholder("Criterion").fill(criterion);
    await page.getByRole("button", { name: "Add", exact: true }).click();
  }
  await page.getByRole("button", { name: /AHP.*Configure preferences/ }).click();
  await page.getByRole("button", { name: "MCC EXPERTS CONSENSUS" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  for (const email of ["issue.expert@example.test", "issue.expert2@example.test"]) {
    await page.getByRole("row").filter({ hasText: email }).getByRole("button", { name: "Add expert" }).click();
  }
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("combobox", { name: /^Domain\b/ }).click();
  await page.getByRole("option", { name: /^AHP01 numeric\b/ }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByLabel("Issue name", { exact: true }).fill(name);
  await page.getByLabel("Description", { exact: true }).fill("Synthetic expert aggregation.");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.waitForURL("**/dashboard");

  for (const [email, password, value] of [
    ["issue.expert@example.test", "E2eIssueExpert123", "3"],
    ["issue.expert2@example.test", "E2eIssueExpert234", "1"],
  ]) {
    const context = await browser.newContext({ baseURL: env.E2E_BASE_URL || "http://localhost:5174" });
    const expert = await context.newPage();
    try {
      await expert.goto("/login");
      await expect(expert.getByRole("heading", { name: "Log In" })).toBeVisible({ timeout: 30_000 });
      await expert.getByLabel("Email").fill(email);
      await expert.getByLabel("Password", { exact: true }).fill(password);
      await expert.getByRole("button", { name: "Log in" }).click();
      await expert.waitForURL("**/dashboard");
      await expert.getByRole("button", { name: "Open options" }).click();
      await expert.getByRole("menuitem", { name: "Notifications" }).click();
      const invitation = expert.getByRole("listitem").filter({ hasText: name });
      await invitation.getByRole("button", { name: "Accept", exact: true }).click();
      await expect(invitation.getByRole("button", { name: "Invitation accepted" })).toBeVisible();
      await expert.getByRole("button", { name: "Close notifications" }).click();
      await expert.getByRole("tab", { name: "Active" }).click();
      await expert.getByRole("heading", { name, exact: true }).click();
      await expert.getByRole("button", { name: "Evaluate weights" }).click();
      await selectComparison(expert, "Quality", "Cost", value);
      await expert.keyboard.press("Escape");
      await expert.getByRole("button", { name: "Save draft" }).click();
      await expert.getByRole("button", { name: "Evaluate weights" }).click();
      await expect(expert.getByRole("button", { name: "Quality compared with Cost" })).toHaveText(value);
      await expert.getByRole("button", { name: "Submit", exact: true }).click();
      await expert.getByRole("dialog", { name: "Submit evaluations?" })
        .getByRole("button", { name: "Submit", exact: true }).click();
      await expect(expert.getByRole("heading", { name: "Criteria weighting", exact: true })).not.toBeVisible();
    } finally {
      await context.close();
    }
  }

  await page.getByRole("button", { name: "Refresh issues" }).click();
  await page.getByRole("heading", { name, exact: true }).click();
  await page.getByRole("button", { name: "Compute weights", exact: true }).click();
  const computed = page.waitForResponse((response) =>
    response.request().method() === "POST" && response.url().includes("/criteriaWeighting/compute"));
  await page.getByRole("dialog", { name: "Compute weights" })
    .getByRole("button", { name: "Compute", exact: true }).click();
  const result = await (await computed).json();
  expect(result.success).toBe(true);
  expect(result.data.currentStage).toBe("alternativeEvaluation");
  expect(result.data.result.collectiveEvaluations.aggregation.method).toBe("mcc");
  expect(Object.keys(result.data.result.collectiveEvaluations.expertWeightsByExpert)).toHaveLength(2);
  expect(Object.values(result.data.result.weightsByCriterion).reduce((sum, weight) => sum + weight, 0)).toBeCloseTo(1);
});

for (const method of ["BWM", "Preference Order"]) {
  test(`${method} calculates only on final issue creation`, async ({ page }) => {
    const name = `${method} synthetic ${Date.now()}`;
    const posts = [];
    page.on("request", (request) => {
      if (request.method() === "POST") {
        const path = new URL(request.url()).pathname;
        if (path === "/api/issues" || path.includes("criteria-weighting/preview")) posts.push(path);
      }
    });
    await page.goto("/login");
    await page.getByLabel("Email").fill("auth.smoke@example.test");
    await page.getByLabel("Password", { exact: true }).fill("E2eAuthSmoke123");
    await page.getByRole("button", { name: "Log in" }).click();
    await page.waitForURL("**/dashboard");
    await page.getByRole("tab", { name: "Create" }).click();
    await selectIssueModel(page);
    await page.getByRole("button", { name: "Next" }).click();
    for (const alternative of ["Alpha", "Beta"]) {
      await page.getByPlaceholder("Alternative").fill(alternative);
      await page.getByRole("button", { name: "Add", exact: true }).click();
    }
    await page.getByRole("button", { name: "Next" }).click();
    for (const criterion of ["Quality", "Cost"]) {
      await page.getByPlaceholder("Criterion").fill(criterion);
      await page.getByRole("button", { name: "Add", exact: true }).click();
    }
    await page.getByRole("button", { name: new RegExp(`${method}.*Configure preferences`) }).click();
    if (method === "BWM") {
      await page.getByRole("combobox", { name: "Best criterion" }).click();
      await page.getByRole("option", { name: "Quality" }).click();
      await page.getByRole("combobox", { name: "Worst criterion" }).click();
      await page.getByRole("option", { name: "Cost" }).click();
      for (const field of await page.getByRole("spinbutton").all()) await field.fill("3");
    } else {
      await page.getByRole("button", { name: "Add Quality to ranking" }).click();
      await page.getByRole("button", { name: "Add Cost to ranking" }).click();
    }
    await expect(page.getByRole("button", { name: "Apply weights" })).toHaveCount(0);
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByRole("row").filter({ hasText: "issue.expert@example.test" })
      .getByRole("button", { name: "Add expert" }).click();
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByRole("combobox", { name: /^Domain\b/ }).click();
    await page.getByRole("option", { name: /^AHP01 numeric\b/ }).click();
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByLabel("Issue name", { exact: true }).fill(name);
    await page.getByLabel("Description", { exact: true }).fill("Synthetic creator weighting validation.");
    expect(posts).toEqual([]);
    await page.getByRole("button", { name: "Create", exact: true }).click();
    await page.waitForURL("**/dashboard");
    await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
    expect(posts).toEqual(["/api/issues"]);
  });
}
