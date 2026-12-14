import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { CreateIssueContext } from "../../../src/features/createIssue/context/createIssue.context.js";
import { ExpressionDomainStep } from "../../../src/features/createIssue/expressionDomains/ExpressionDomainStep.jsx";
import { renderWithProviders } from "../../setup/renderWithProviders.jsx";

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
} = {}) =>
  renderWithProviders(
    <CreateIssueContext.Provider
      value={{
        allData: {
          selectedModel: selectedModelOverride,
          criteria,
          alternatives,
        },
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

  it("groups GIS domain checks into one accurate notice before Issue creation", () => {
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

    expect(screen.getAllByText(
      "GIS values are checked against the selected domain when the Issue is created. Missing or incompatible cells remain editable.",
      { exact: true }
    )).toHaveLength(1);
    expect(screen.queryByText(/No finite GIS values are available/)).not.toBeInTheDocument();
  });

  it("keeps numeric range and compatibility guidance for available GIS values", () => {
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

    renderStep({ selectedModel: topsisModel, criteria: [gisCriterion], alternatives: [gisAlternative] });

    expect(screen.getByText(/1\/1 available GIS values fit the selected numeric domain\. The published range is .*kWh\/m²\/year\./)).toBeInTheDocument();
    expect(screen.queryByText(/GIS values are checked against the selected domain when the Issue is created/)).not.toBeInTheDocument();
  });
});
