import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";

import { CreateIssueContext } from "../../../src/features/createIssue/context/createIssue.context.js";
import { ExpressionDomainStep } from "../../../src/features/createIssue/expressionDomains/ExpressionDomainStep.jsx";
import { renderWithProviders } from "../../setup/renderWithProviders.jsx";
import { server } from "../../mocks/server.js";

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
      return HttpResponse.json({ success: true, data: { criteria: [{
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
      gisSource: { publicationId: "publication-1", criterionId: "solar-horizontal" },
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
      gisSource: { publicationId: "publication-1", criterionId: "solar-horizontal" },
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
      data: { criteria: [{ criterionId: "solar-criterion", values: [{
        alternativeId: "area-1", status: "available", value: 0.8, unit: "kWh/m²/year", evaluationEligible: true,
      }] }] },
    })));
    renderStep({ selectedModel: topsisModel, criteria: [gisCriterion], alternatives: [gisAlternative], issueDraftId: "draft-id" });

    await waitFor(() => expect(screen.getByText(/1\/1 eligible GIS values fit the selected domain\. Published range: .*kWh\/m²\/year\./)).toBeInTheDocument());
    expect(screen.queryByText(/Published GIS values are verified again before Issue creation/)).not.toBeInTheDocument();
  });
});
