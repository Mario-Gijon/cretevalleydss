import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

const mockUseCreateIssueContext = vi.hoisted(() => vi.fn());
const mockUseIssuesDataContext = vi.hoisted(() => vi.fn());
const mockUseSnackbarAlertContext = vi.hoisted(() => vi.fn());

vi.mock("../../../src/features/createIssue/context/createIssue.context", async (importOriginal) => {
  const actual = await importOriginal();

  return {
    ...actual,
    useCreateIssueContext: mockUseCreateIssueContext,
  };
});

vi.mock("../../../src/context/issues/issues.context", async (importOriginal) => {
  const actual = await importOriginal();

  return {
    ...actual,
    useIssuesDataContext: mockUseIssuesDataContext,
  };
});

vi.mock(
  "../../../src/context/snackbarAlert/snackbarAlert.context",
  async (importOriginal) => {
    const actual = await importOriginal();

    return {
      ...actual,
      useSnackbarAlertContext: mockUseSnackbarAlertContext,
    };
  }
);

import { CriteriaStep } from "../../../src/features/createIssue/criteria/CriteriaStep.jsx";
import {
  buildCreateIssueEqualManualWeights,
  validateCreateIssueManualCriteriaWeighting,
} from "../../../src/features/createIssue/logic/createIssueCriteriaWeighting.js";
import { criteriaWeightModelFixture } from "../../mocks/fixtures/createIssue.fixtures.js";
import { renderWithProviders } from "../../setup/renderWithProviders.jsx";

const renderControlledCriteriaStep = ({
  criteria,
  criteriaWeightingModels,
  initialCriteriaWeightingConfig,
  selectedModel = criteriaWeightModelFixture,
  alternatives = [],
}) => {
  let currentConfig = initialCriteriaWeightingConfig;
  const setDefaultModelParams = vi.fn();

  const ControlledCriteriaStep = () => {
    const [currentCriteria, setCurrentCriteria] = useState(criteria);
    const [criteriaWeightingConfig, setCriteriaWeightingConfig] = useState(
      initialCriteriaWeightingConfig
    );
    currentConfig = criteriaWeightingConfig;

    mockUseCreateIssueContext.mockReturnValue({
      criteria: currentCriteria,
      setCriteria: setCurrentCriteria,
      selectedModel,
      criteriaWeightingConfig,
      setCriteriaWeightingConfig,
      setDefaultModelParams,
      expressionDomainConfig: { mode: "global", globalDomainId: "" },
      alternatives,
    });

    return <CriteriaStep />;
  };

  mockUseSnackbarAlertContext.mockReturnValue({ showSnackbarAlert: vi.fn() });
  mockUseIssuesDataContext.mockReturnValue({
    globalDomains: [],
    expressionDomains: [],
    criteriaWeightingModels,
  });

  return {
    ...renderWithProviders(<ControlledCriteriaStep />),
    getConfig: () => currentConfig,
    getCriteria: () => mockUseCreateIssueContext.mock.results.at(-1)?.value?.criteria,
    setDefaultModelParams,
  };
};

describe("CriteriaStep criterion type accessibility", () => {
  it("exposes the default Benefit criterion type as a labeled combobox", () => {
    renderControlledCriteriaStep({
      criteria: [],
      criteriaWeightingModels: [],
      initialCriteriaWeightingConfig: null,
      selectedModel: {
        ...criteriaWeightModelFixture,
        isMultiCriteria: true,
        usesCriteriaWeights: false,
        usesCriterionTypes: true,
      },
    });

    const criterionType = screen.getByRole("combobox", { name: "Type" });

    expect(criterionType).toHaveTextContent("Benefit");
  });

  it("keeps GIS criterion text read-only while allowing its hierarchical type to change", async () => {
    const criterion = {
      id: "criterion-gis",
      name: "Solar irradiation",
      description: "Annual horizontal irradiation",
      type: "benefit",
      children: [],
      gisSource: { provider: "cretevalley-gis", publicationId: "pub-1", criterionId: "solar-era5" },
    };
    const controlled = renderControlledCriteriaStep({
      criteria: [criterion],
      criteriaWeightingModels: [],
      initialCriteriaWeightingConfig: null,
      selectedModel: { ...criteriaWeightModelFixture, isMultiCriteria: true, usesCriterionTypes: true },
    });

    expect(screen.getByText("Solar irradiation")).toBeInTheDocument();
    expect(screen.getByText("Annual horizontal irradiation")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "edit" })).not.toBeInTheDocument();

    await userEvent.click(screen.getAllByRole("combobox").at(-1));
    await userEvent.click(screen.getByRole("option", { name: "Cost" }));

    expect(controlled.getCriteria()[0]).toMatchObject({
      name: "Solar irradiation",
      description: "Annual horizontal irradiation",
      type: "cost",
      gisSource: criterion.gisSource,
    });
  });

  it("warns before turning a GIS leaf into a group and retains its publication reference", async () => {
    const criterion = {
      id: "criterion-gis",
      name: "Solar irradiation",
      type: "benefit",
      children: [],
      gisSource: { provider: "cretevalley-gis", publicationId: "pub-1", criterionId: "solar-era5" },
    };
    const controlled = renderControlledCriteriaStep({
      criteria: [criterion],
      criteriaWeightingModels: [],
      initialCriteriaWeightingConfig: null,
      selectedModel: { ...criteriaWeightModelFixture, isMultiCriteria: true },
    });

    await userEvent.click(screen.getByRole("button", { name: "add child" }));
    expect(screen.getByText(/published value stays in the draft but will no longer be evaluated as a leaf/i)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Child name"), "Additional indicator");
    await userEvent.click(screen.getByRole("button", { name: "Add" }));

    expect(controlled.getCriteria()[0]).toMatchObject({
      gisSource: criterion.gisSource,
      children: [expect.objectContaining({ name: "Additional indicator" })],
    });
  });
});

describe("CriteriaStep manual equal weights", () => {
  it("maps Manual MCC experts consensus to its canonical expert weighting config", async () => {
    const criteria = [
      {
        id: "criterion-root",
        name: "Impact",
        children: [
          { id: "criterion-cost", name: "Cost", children: [] },
          { id: "criterion-speed", name: "Speed", children: [] },
        ],
      },
    ];

    const controlled = renderControlledCriteriaStep({
      criteria,
      criteriaWeightingModels: [
        {
          _id: "manual-criteria-weighting-model",
          apiModelKey: "manual_criteria_weights",
          modelKind: "criteriaWeighting",
          supportsExpertCriteriaWeighting: true,
        },
      ],
      initialCriteriaWeightingConfig: {
        mode: "creatorManual",
        source: "creator",
        method: "manual",
        structureKey: "manualCriteriaWeights",
        level: "leaf",
        payload: { weightsByCriterion: {} },
      },
    });

    expect(screen.getAllByRole("button", { name: /^Manual/ })).toHaveLength(1);
    expect(screen.queryByText("Manual by experts")).not.toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", { name: "MCC EXPERTS CONSENSUS" })
    );

    expect(controlled.setDefaultModelParams).toHaveBeenCalledWith(false);
    expect(controlled.getConfig()).toEqual({
      mode: "expertManual",
      source: "experts",
      method: "manual",
      structureKey: "manualCriteriaWeights",
      criteriaWeightingModelKey: "manual_criteria_weights",
      level: "leaf",
      payload: {},
    });
  });

  it("stores internal equal weights for six criteria without rounding them to 0.167", async () => {
    const criteria = Array.from({ length: 6 }, (_, index) => ({
      id: `criterion-${index + 1}`,
      name: `Criterion ${index + 1}`,
      children: [],
    }));

    const controlled = renderControlledCriteriaStep({
      criteria,
      criteriaWeightingModels: [],
      initialCriteriaWeightingConfig: {
        mode: "creatorManual",
        source: "creator",
        method: "manual",
        structureKey: "manualCriteriaWeights",
        level: "leaf",
        payload: { weightsByCriterion: {} },
      },
    });

    expect(screen.getByRole("button", { name: "Equal weights" })).toBeInTheDocument();
    expect(
      screen.queryByText(
        "Assign each criterion a weight between 0 and 1. Submitted weights must sum to 1."
      )
    ).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Equal weights" }));

    expect(controlled.setDefaultModelParams).toHaveBeenCalledWith(false);

    const weightsByCriterion =
      controlled.getConfig().payload.weightsByCriterion;
    expect(weightsByCriterion).toEqual(
      buildCreateIssueEqualManualWeights(criteria)
    );
    expect(
      validateCreateIssueManualCriteriaWeighting({
        criteriaWeightingConfig: {
          mode: "creatorManual",
          payload: { weightsByCriterion },
        },
        leafCriteria: criteria,
      })
    ).toBeNull();
  });
});
