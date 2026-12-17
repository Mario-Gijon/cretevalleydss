import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CreateIssueContext } from "../../../src/features/createIssue/context/createIssue.context.js";
import { ExpressionDomainStep } from "../../../src/features/createIssue/expressionDomains/ExpressionDomainStep.jsx";
import { renderWithProviders } from "../../setup/renderWithProviders.jsx";

vi.mock("../../../src/features/decisionPlugins/evaluations/registry", () => ({
  supportsGisObjectiveValues: (key) => key === "alternativeCriteriaMatrix",
}));
vi.mock("../../../src/features/createIssue/expressionDomains/components/CreateExpressionDomainDialog", () => ({
  CreateExpressionDomainDialog: () => null,
}));
vi.mock("../../../src/features/createIssue/expressionDomains/components/ViewExpressionsDomainDialog", () => ({
  ViewExpressionsDomainDialog: () => null,
}));

const domain = { _id: "domain", name: "Continuous", typeKey: "numericContinuous", definition: { min: 0, max: 1 } };
const model = {
  _id: "model", evaluationStructureKey: "alternativeCriteriaMatrix",
  supportedExpressionDomains: [{ typeKey: "numericContinuous" }],
  objectiveValueCapabilities: { executionEnabled: true, inputContractVersions: [2], evaluationStructureKeys: ["alternativeCriteriaMatrix"] },
};
const source = { provider: "cretevalley-gis", publicationId: "pub", criterionId: "area" };
const objective = { id: "area", name: "Area", evaluationMode: "objective", gisSource: source, children: [] };
const expert = { id: "slope", name: "Slope", evaluationMode: "expert", gisSource: { ...source, criterionId: "slope" }, children: [] };
const manual = { id: "manual", name: "Access", evaluationMode: "expert", children: [] };
const alternatives = ["a", "b"].map((id) => ({ id, name: `Parcel ${id.toUpperCase()}`,
  gisSource: { provider: "cretevalley-gis", publicationId: "pub", geometryId: id } }));
const report = { criterionId: "area", unit: "ha", creationAllowed: false,
  measurements: [{ alternativeId: "a", eligible: true, evaluationValue: 35 }],
  objectiveOption: { modelCompatible: true } };

function renderStep({ criteria = [objective, expert, manual], selectedModel = model,
  reports = [report], config = { mode: "global", globalDomainId: "domain" }, items = alternatives } = {}) {
  const setCriteria = vi.fn();
  const setExpressionDomainConfig = vi.fn();
  renderWithProviders(<CreateIssueContext.Provider value={{
    allData: { criteria, selectedModel, alternatives: items }, setCriteria, setExpressionDomainConfig,
    expressionDomainConfig: config, objectiveCompatibility: { status: "ready", reports },
  }}><ExpressionDomainStep /></CreateIssueContext.Provider>, { issuesValue: { globalDomains: [domain] } });
  return { setCriteria, setExpressionDomainConfig };
}

afterEach(() => vi.unstubAllEnvs());

describe("Expression domains", () => {
  it("offers modes only for GIS and keeps physical values outside preference domains", () => {
    vi.stubEnv("VITE_OBJECTIVE_DECISION_V2_ENABLED", "true");
    const { setCriteria } = renderStep();
    expect(screen.getByText("Parcel A · 35 ha")).toBeInTheDocument();
    expect(screen.getByText("Parcel B · No usable measurement")).toBeInTheDocument();
    expect(screen.getByText("Common domain")).toBeInTheDocument();
    expect(screen.queryByText(/contract|snapshot|legacy|feature flag/i)).not.toBeInTheDocument();
    const areaModes = screen.getByRole("group", { name: "Evaluation mode for Area" });
    fireEvent.click(within(areaModes).getByRole("button", { name: "Expert evaluation" }));
    expect(setCriteria.mock.calls[0][0]([objective, expert, manual])[0].evaluationMode).toBe("expert");
    expect(screen.queryByRole("group", { name: "Evaluation mode for Access" })).not.toBeInTheDocument();
  });

  it("assigns domains only to expert criteria and preserves by-criterion choices", () => {
    vi.stubEnv("VITE_OBJECTIVE_DECISION_V2_ENABLED", "true");
    const { setExpressionDomainConfig } = renderStep({ config: { mode: "byCriterion",
      domainsByCriterion: { Slope: "domain", Access: "domain" } } });
    expect(screen.getAllByRole("combobox", { name: "Domain" })).toHaveLength(2);
    expect(screen.queryByRole("combobox", { name: "Area" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Global domain/ }));
    expect(setExpressionDomainConfig).toHaveBeenCalledWith({ mode: "global", globalDomainId: "domain" });
  });

  it("keeps the selected objective mode visible when the model cannot use it", () => {
    vi.stubEnv("VITE_OBJECTIVE_DECISION_V2_ENABLED", "true");
    renderStep({ criteria: [objective], selectedModel: { ...model, objectiveValueCapabilities: null } });
    expect(screen.getByRole("button", { name: "Objective values" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Objective values" })).toBeDisabled();
    expect(screen.getByText(/This model cannot use objective values/)).toBeInTheDocument();
    expect(screen.queryByText("Common domain")).not.toBeInTheDocument();
  });

  it("retains the original domain controls for a traditional issue", () => {
    renderStep({ criteria: [manual] });
    expect(screen.queryByRole("group", { name: /Evaluation mode/ })).not.toBeInTheDocument();
    expect(screen.getByText("Common domain")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Domain" })).toBeInTheDocument();
  });

  it("shows one warning for all manual alternatives and disables objective values", () => {
    vi.stubEnv("VITE_OBJECTIVE_DECISION_V2_ENABLED", "true");
    renderStep({ criteria: [expert, manual], items: [...alternatives,
      { id: "manual-1", name: "Manual 1" }, { id: "manual-2", name: "Manual 2" }] });
    expect(screen.getByText("One or more alternatives do not come from GIS. Objective values cannot be used, so expert evaluation is required.").closest('[role="alert"]')).toHaveClass("MuiAlert-standardInfo");
    expect(screen.getByRole("button", { name: "Objective values" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Expert evaluation" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Common domain")).toBeInTheDocument();
    expect(screen.queryByText(/No usable measurement/)).not.toBeInTheDocument();
  });

  it("does not show an artificial domain when every criterion is objective", () => {
    vi.stubEnv("VITE_OBJECTIVE_DECISION_V2_ENABLED", "true");
    renderStep({ criteria: [objective], config: null, reports: [{ ...report, creationAllowed: true,
      measurements: alternatives.map((item) => ({ alternativeId: item.id, eligible: true, evaluationValue: 42 })) }] });
    expect(screen.queryByRole("combobox", { name: "Domain" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Objective values" })).toHaveAttribute("aria-pressed", "true");
  });
});
