import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";

import { CreateIssueContext } from "../../../src/features/createIssue/context/createIssue.context.js";
import { ExpressionDomainStep } from "../../../src/features/createIssue/expressionDomains/ExpressionDomainStep.jsx";
import { renderWithProviders } from "../../setup/renderWithProviders.jsx";
import { server } from "../../mocks/server.js";

vi.mock("../../../src/features/decisionPlugins/evaluations/registry", () => ({
  supportsGisObjectiveValues: (structureKey) => structureKey === "alternativeCriteriaMatrix",
  EVALUATION_STAGES: { CRITERIA_WEIGHTING: "criteriaWeighting", ALTERNATIVE_EVALUATION: "alternativeEvaluation" },
  getDefaultEvaluationStructureEntryForStage: (stage) => stage === "criteriaWeighting"
    ? { key: "manualCriteriaWeights" } : null,
}));

vi.mock("../../../src/features/createIssue/expressionDomains/components/CreateExpressionDomainDialog", () => ({
  CreateExpressionDomainDialog: () => null,
}));

vi.mock("../../../src/features/createIssue/expressionDomains/components/ViewExpressionsDomainDialog", () => ({
  ViewExpressionsDomainDialog: () => null,
}));

vi.mock("../../../src/features/expressionDomains", () => ({
  validateExpressionDomainEvaluation: ({ value, expressionDomain }) => {
    const min = expressionDomain?.definition?.min;
    const max = expressionDomain?.definition?.max;
    if (typeof min === "number" && value < min || typeof max === "number" && value > max) {
      throw new Error("Value is outside the expression domain.");
    }
    return value;
  },
}));

const model = {
  _id: "model-expression-guidance",
  name: "Range-guided method",
  supportedExpressionDomains: [
    { typeKey: "numericContinuous", constraints: { min: 0, max: 1 } },
  ],
};

const domain = {
  _id: "domain-0-1",
  name: "Continuous 0-1",
  typeKey: "numericContinuous",
  definition: { min: 0, max: 1 },
};

const renderStep = ({
  globalDomains = [domain],
  selectedModel: selectedModelOverride = model,
  criteria = [{ id: "criterion-1", name: "Cost", children: [] }],
  alternatives = [],
  setCriteria = vi.fn(),
  issueDraftId = null,
  issueDraftSynchronized = true,
  issueDraftVersion = 1,
  draftStatus = { kind: "saved" },
} = {}) =>
  renderWithProviders(
    <CreateIssueContext.Provider
      value={{
        allData: {
          selectedModel: selectedModelOverride,
          criteria,
          alternatives,
        },
        setCriteria,
        issueDraftId,
        issueDraftSynchronized,
        issueDraftVersion,
        draftStatus,
        expressionDomainConfig: {
          mode: "global",
          globalDomainId: domain._id,
        },
        setExpressionDomainConfig: vi.fn(),
      }}
    >
      <ExpressionDomainStep />
    </CreateIssueContext.Provider>,
    {
      issuesValue: {
        globalDomains,
        expressionDomains: [],
        setExpressionDomains: vi.fn(),
      },
    }
  );

describe("ExpressionDomainStep supported-domain guidance", () => {
  it("shows a compact per-GIS-criterion mode selector and persists the choice by stable criterion id", () => {
    const topsisModel = { ...model, apiModelKey: "topsis", evaluationStructureKey: "alternativeCriteriaMatrix" };
    const criterion = {
      id: "stable-criterion-id",
      name: "Mean elevation",
      children: [],
      gisSource: { provider: "cretevalley-gis", publicationId: "publication-1", criterionId: "elevation-mean-m" },
    };
    const setCriteria = vi.fn((update) => update([criterion]));
    renderStep({ selectedModel: topsisModel, criteria: [criterion], setCriteria });

    fireEvent.click(screen.getByRole("button", { name: "Expert evaluation" }));
    expect(setCriteria).toHaveBeenCalledTimes(1);
    expect(setCriteria.mock.calls[0][0]([criterion])[0]).toMatchObject({
      id: "stable-criterion-id",
      gisEvaluationMode: "expert",
    });
  });

  it("uses only server-verified references for a saved draft and does not apply GIS ranges to expert ratings", async () => {
    const topsisModel = { ...model, apiModelKey: "topsis", evaluationStructureKey: "alternativeCriteriaMatrix" };
    const criterion = {
      id: "stable-criterion-id",
      name: "Mean elevation",
      gisEvaluationMode: "expert",
      children: [],
      gisSource: { provider: "cretevalley-gis", publicationId: "publication-1", criterionId: "elevation-mean-m" },
    };
    const request = vi.fn();
    server.use(http.get("http://localhost:4010/auth/gis/drafts/draft-id/objective-values", () => {
      request();
      return HttpResponse.json({ success: true, data: { draftVersion: 1, criteria: [{
        criterionId: "stable-criterion-id",
        unit: "m",
        values: [{ alternativeId: "gis-alt", value: 823.5, status: "available", unit: "m", evaluationEligible: true }],
      }] } });
    }));
    renderStep({
      selectedModel: topsisModel,
      criteria: [criterion],
      issueDraftId: "draft-id",
      alternatives: [{
        id: "gis-alt",
        gisSource: { provider: "cretevalley-gis", publicationId: "publication-1", criterionValues: [
          { criterionId: "elevation-mean-m", status: "available", value: 999999, unit: "m" },
        ] },
      }],
    });

    await waitFor(() => expect(screen.getByText("GIS reference range: 823.5–823.5 m. Expert ratings are entered separately.")).toBeInTheDocument());
    expect(screen.queryByText(/999,999/)).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("does not request objective references while the draft has unsaved changes", () => {
    const request = vi.fn();
    server.use(http.get("http://localhost:4010/auth/gis/drafts/draft-id/objective-values", () => {
      request();
      return HttpResponse.json({ success: true, data: { draftVersion: 1, criteria: [] } });
    }));
    const criterion = {
      id: "stable-criterion-id",
      name: "Mean elevation",
      children: [],
      gisSource: { provider: "cretevalley-gis", publicationId: "publication-1", criterionId: "elevation-mean-m" },
    };
    renderStep({
      selectedModel: { ...model, apiModelKey: "topsis", evaluationStructureKey: "alternativeCriteriaMatrix" },
      criteria: [criterion],
      issueDraftId: "draft-id",
      issueDraftSynchronized: false,
      draftStatus: { kind: "saving" },
    });

    expect(screen.getByText("Saving draft changes before verifying GIS values…")).toBeInTheDocument();
    expect(request).not.toHaveBeenCalled();
  });

  it("hides references when the server response belongs to another draft version", async () => {
    server.use(http.get("http://localhost:4010/auth/gis/drafts/draft-id/objective-values", () => HttpResponse.json({
      success: true,
      data: {
        draftVersion: 2,
        criteria: [{
          criterionId: "stable-criterion-id",
          unit: "m",
          values: [{ alternativeId: "gis-alt", value: 823.5, status: "available", unit: "m", evaluationEligible: true }],
        }],
      },
    })));
    const criterion = {
      id: "stable-criterion-id",
      name: "Mean elevation",
      children: [],
      gisSource: { provider: "cretevalley-gis", publicationId: "publication-1", criterionId: "elevation-mean-m" },
    };
    renderStep({
      selectedModel: { ...model, apiModelKey: "topsis", evaluationStructureKey: "alternativeCriteriaMatrix" },
      criteria: [criterion],
      issueDraftId: "draft-id",
      issueDraftVersion: 1,
      alternatives: [{
        id: "gis-alt",
        gisSource: { provider: "cretevalley-gis", publicationId: "publication-1", geometryId: "geometry-1" },
      }],
    });

    expect(await screen.findByText("The draft changed in another tab. Reload it to verify the current GIS values.")).toBeInTheDocument();
    expect(screen.queryByText("GIS reference range: 823.5–823.5 m. Expert ratings are entered separately.")).not.toBeInTheDocument();
  });

  it("does not report complete objective compatibility for partial, unverified, or manual alternatives", async () => {
    server.use(http.get("http://localhost:4010/auth/gis/drafts/draft-id/objective-values", () => HttpResponse.json({
      success: true,
      data: {
        draftVersion: 1,
        criteria: [{
          criterionId: "stable-criterion-id",
          unit: "kWh/m²/year",
          values: [
            { alternativeId: "gis-ready", value: 0.8, status: "available", unit: "kWh/m²/year", evaluationEligible: true },
            { alternativeId: "gis-outside", value: 1.4, status: "available", unit: "kWh/m²/year", evaluationEligible: true },
            { alternativeId: "gis-partial", value: null, status: "partial_data", dataStatus: "partial_data", unit: "kWh/m²/year", evaluationEligible: false },
            { alternativeId: "gis-unverified", value: 0.7, status: "available", dataStatus: "coverage_unverified", unit: "kWh/m²/year", evaluationEligible: false },
          ],
        }],
      },
    })));
    const criterion = {
      id: "stable-criterion-id",
      name: "Solar irradiation",
      children: [],
      gisSource: { provider: "cretevalley-gis", publicationId: "publication-1", criterionId: "solar-horizontal" },
    };
    renderStep({
      selectedModel: { ...model, apiModelKey: "topsis", evaluationStructureKey: "alternativeCriteriaMatrix" },
      criteria: [criterion],
      issueDraftId: "draft-id",
      alternatives: [
        { id: "gis-ready", gisSource: { provider: "cretevalley-gis", publicationId: "publication-1" } },
        { id: "gis-outside", gisSource: { provider: "cretevalley-gis", publicationId: "publication-1" } },
        { id: "gis-partial", gisSource: { provider: "cretevalley-gis", publicationId: "publication-1" } },
        { id: "gis-unverified", gisSource: { provider: "cretevalley-gis", publicationId: "publication-1" } },
        { id: "gis-missing", gisSource: { provider: "cretevalley-gis", publicationId: "publication-1" } },
        { id: "manual-alt", name: "Manual alternative" },
      ],
    });

    expect(await screen.findByText(/1\/5 GIS alternatives fit the domain · 1 outside the domain · 1 partial · 1 unverified or ineligible · 1 without a GIS value · 1 manual alternative without GIS values\. Published range:/)).toBeInTheDocument();
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });

  it("retains partial-coverage guidance when all GIS values are non-numeric", async () => {
    server.use(http.get("http://localhost:4010/auth/gis/drafts/draft-id/objective-values", () => HttpResponse.json({
      success: true,
      data: {
        draftVersion: 1,
        criteria: [{
          criterionId: "stable-criterion-id",
          unit: "kWh/m²/year",
          values: [{ alternativeId: "gis-partial", value: null, status: "partial_data", dataStatus: "partial_data", evaluationEligible: false }],
        }],
      },
    })));
    const criterion = {
      id: "stable-criterion-id",
      name: "Solar irradiation",
      children: [],
      gisSource: { provider: "cretevalley-gis", publicationId: "publication-1", criterionId: "solar-horizontal" },
    };
    renderStep({
      selectedModel: { ...model, apiModelKey: "topsis", evaluationStructureKey: "alternativeCriteriaMatrix" },
      criteria: [criterion],
      issueDraftId: "draft-id",
      alternatives: [{ id: "gis-partial", gisSource: { provider: "cretevalley-gis", publicationId: "publication-1" } }],
    });

    expect(await screen.findByText(/1 partial GIS measurement is retained as reference; objective auto-evaluation is unavailable for those cells\./)).toBeInTheDocument();
  });

  it("keeps objective values hidden after a verification request fails", async () => {
    server.use(http.get("http://localhost:4010/auth/gis/drafts/draft-id/objective-values", () =>
      HttpResponse.json({ success: false }, { status: 503 })
    ));
    const criterion = {
      id: "stable-criterion-id",
      name: "Mean elevation",
      children: [],
      gisSource: { provider: "cretevalley-gis", publicationId: "publication-1", criterionId: "elevation-mean-m" },
    };
    renderStep({
      selectedModel: { ...model, apiModelKey: "topsis", evaluationStructureKey: "alternativeCriteriaMatrix" },
      criteria: [criterion],
      issueDraftId: "draft-id",
      alternatives: [{ id: "gis-alt", gisSource: { provider: "cretevalley-gis", publicationId: "publication-1" } }],
    });

    expect(await screen.findByText("GIS values could not be verified. No objective values are shown; expert ratings remain available.")).toBeInTheDocument();
    expect(screen.queryByText(/GIS reference range:/)).not.toBeInTheDocument();
  });

  it("shows supported domains without repeating the model name", () => {
    renderStep();

    expect(screen.getByText("Selected model supports", { exact: true })).toBeInTheDocument();
    expect(screen.getByText("Numeric continuous [0, 1]", { exact: true })).toBeInTheDocument();
    expect(screen.queryByText("Range-guided method", { exact: true })).not.toBeInTheDocument();
  });

  it("explains the selected model requirement when no compatible domain exists", () => {
    renderStep({ globalDomains: [] });

    expect(screen.getByText("No compatible expression domains found.", { exact: true })).toBeInTheDocument();
    expect(
      screen.getByText(
        "Range-guided method requires a Numeric continuous domain from 0 to 1. Create a compatible expression domain to continue.",
        { exact: true }
      )
    ).toBeInTheDocument();
  });

  it("does not treat browser supplied GIS measurements as verified values", () => {
    const topsisModel = {
      ...model,
      apiModelKey: "topsis",
      evaluationStructureKey: "alternativeCriteriaMatrix",
    };
    const gisCriterion = {
      id: "solar-criterion",
      name: "Solar irradiation",
      children: [],
      gisSource: { provider: "cretevalley-gis", publicationId: "publication-1", criterionId: "solar-horizontal" },
    };
    const gisAlternative = {
      id: "area-1",
      name: "Area 1",
      gisSource: {
        provider: "cretevalley-gis",
        publicationId: "publication-1",
        criterionValues: [],
      },
    };

    renderStep({ selectedModel: topsisModel, criteria: [gisCriterion], alternatives: [gisAlternative] });

    expect(screen.getByText("No numeric GIS reference is available for this criterion.", { exact: true })).toBeInTheDocument();
    expect(screen.queryByText(/0\.8/)).not.toBeInTheDocument();
  });

  it("shows numeric range and compatibility guidance from server verified GIS values", async () => {
    const topsisModel = {
      ...model,
      apiModelKey: "topsis",
      evaluationStructureKey: "alternativeCriteriaMatrix",
    };
    const gisCriterion = {
      id: "solar-criterion",
      name: "Solar irradiation",
      children: [],
      gisSource: { provider: "cretevalley-gis", publicationId: "publication-1", criterionId: "solar-horizontal" },
    };
    const gisAlternative = {
      id: "area-1",
      name: "Area 1",
      gisSource: {
        provider: "cretevalley-gis",
        publicationId: "publication-1",
        criterionValues: [{ criterionId: "solar-horizontal", status: "available", value: 0.8, unit: "kWh/m²/year" }],
      },
    };

    server.use(http.get("http://localhost:4010/auth/gis/drafts/draft-id/objective-values", () => HttpResponse.json({
      success: true,
      data: { draftVersion: 1, criteria: [{ criterionId: "solar-criterion", values: [{
        alternativeId: "area-1", status: "available", value: 0.8, unit: "kWh/m²/year", evaluationEligible: true,
      }] }] },
    })));
    renderStep({ selectedModel: topsisModel, criteria: [gisCriterion], alternatives: [gisAlternative], issueDraftId: "draft-id" });

    await waitFor(() => expect(screen.getByText(/1\/1 GIS alternatives fit the domain\. Published range: .*kWh\/m²\/year\./)).toBeInTheDocument());
    expect(screen.queryByText(/Published GIS values are verified again before Issue creation/)).not.toBeInTheDocument();
  });
});
