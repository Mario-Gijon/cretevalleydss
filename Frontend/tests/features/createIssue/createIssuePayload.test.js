import { describe, expect, it, vi } from "vitest";

vi.mock("../../../src/features/decisionPlugins/evaluations/registry", () => ({
  EVALUATION_STAGES: { CRITERIA_WEIGHTING: "criteriaWeighting", ALTERNATIVE_EVALUATION: "alternativeEvaluation" },
  getDefaultEvaluationStructureEntryForStage: (stage) => stage === "criteriaWeighting"
    ? { key: "manualCriteriaWeights" } : null,
}));

vi.mock("../../../src/features/decisionPlugins/modelParameters", () => ({
  normalizeParameterValue: (_parameter, value) => value,
}));

import { buildCreateIssueRequestPayload } from "../../../src/features/createIssue/logic/createIssuePayload.js";
import { buildCreateIssueEqualManualWeights } from "../../../src/features/createIssue/logic/createIssueCriteriaWeighting.js";
import {
  createIssueAlternativesFixture,
  createIssueCriteriaTreeFixture,
  createIssueExpertWeightsFixture,
  createIssueExpertsFixture,
  createIssueGlobalExpressionDomainConfigFixture,
  createIssueManualCriteriaWeightingConfigFixture,
  createIssueParamValuesFixture,
  basicCreateIssueModelFixture,
  complexCreateIssueModelFixture,
  consensusNoSimulationModelFixture,
  criteriaWeightModelFixture,
  globalContinuousDomainFixture,
} from "../../mocks/fixtures/createIssue.fixtures.js";

const buildPayloadInput = (overrides = {}) => {
  const {
    allData: allDataOverrides,
    selectedModel: selectedModelOverride,
    ...restOverrides
  } = overrides;
  const selectedModel =
    Object.prototype.hasOwnProperty.call(overrides, "selectedModel")
      ? selectedModelOverride
      : complexCreateIssueModelFixture;

  return {
    allData: {
      issueName: "Budget planning",
      issueDescription: "Detailed issue summary",
      selectedModel,
      isConsensus: selectedModel?.supportsConsensus === true,
      alternatives: createIssueAlternativesFixture.map(({ name, description }) => ({
        name,
        description,
      })),
      criteria: createIssueCriteriaTreeFixture,
      addedExperts: createIssueExpertsFixture,
      expertWeights: createIssueExpertWeightsFixture,
      closureDate: new Date("2026-07-10T00:00:00.000Z"),
      expressionDomainConfig: createIssueGlobalExpressionDomainConfigFixture,
      criteriaWeightingConfig: {
        ...createIssueManualCriteriaWeightingConfigFixture,
        level: "leaf",
      },
      paramValues: createIssueParamValuesFixture,
      consensusMaxPhases: 4,
      consensusThreshold: 0.8,
      simulateConsensus: true,
      ...allDataOverrides,
    },
    selectedModel,
    modelSupportsConsensusSimulation:
      selectedModel?.supportsConsensusSimulation === true,
    simulateConsensus: true,
    consensusMaxPhases: 4,
    consensusThreshold: 0.8,
    criteria: createIssueCriteriaTreeFixture,
    globalDomains: [globalContinuousDomainFixture],
    expressionDomains: [],
    expressionDomainConfig: createIssueGlobalExpressionDomainConfigFixture,
    criteriaWeightingConfig: createIssueManualCriteriaWeightingConfigFixture,
    expertWeights: createIssueExpertWeightsFixture,
    paramValues: createIssueParamValuesFixture,
    ...restOverrides,
  };
};

describe("createIssuePayload", () => {
  const sixLeafCriteria = Array.from({ length: 6 }, (_, index) => ({
    id: `criterion-${index + 1}`,
    name: `Criterion ${index + 1}`,
    children: [],
  }));
  const sixCriteriaTree = [
    {
      id: "criterion-root",
      name: "Impact",
      children: sixLeafCriteria,
    },
  ];

  it("only sends EDAS Lab opt-in for the registered model", () => {
    const model = { ...complexCreateIssueModelFixture, apiModelKey: "edas",
      experimentalLabCapability: { version: 1, contract: "edasNumericWeightsV1" } };
    const build = selectedModel => buildCreateIssueRequestPayload(buildPayloadInput({
      selectedModel, allData: { enableExperimentalLab: true },
    }));
    expect(build(model).payload.enableExperimentalLab).toBe(true);
    expect(build({ ...model, apiModelKey: "other" }).payload.enableExperimentalLab).toBe(false);
  });

  it("builds the expected payload for a valid create-issue request", () => {
    const result = buildCreateIssueRequestPayload(buildPayloadInput());

    expect(result.ok).toBe(true);
    expect(result.payload).toEqual({
      issueName: "Budget planning",
      issueDescription: "Detailed issue summary",
      enableExperimentalLab: false,
      selectedModel: complexCreateIssueModelFixture,
      selectedModelId: "model-complex",
      isConsensus: true,
      alternatives: createIssueAlternativesFixture.map(({ name, description }) => ({
        name,
        description,
      })),
      criteria: createIssueCriteriaTreeFixture,
      addedExperts: [
        { email: "expert1@example.com", weight: 0.55 },
        { email: "expert2@example.com", weight: 0.45 },
      ],
      closureDate: new Date("2026-07-10T00:00:00.000Z"),
      expressionDomainConfig: createIssueGlobalExpressionDomainConfigFixture,
      criteriaWeightingConfig: {
        ...createIssueManualCriteriaWeightingConfigFixture,
        level: "leaf",
      },
      paramValues: {
        threshold: 0.6,
        criterionScores: {
          "criterion-cost": 2,
          "criterion-speed": 3,
        },
      },
      consensusMaxPhases: 4,
      consensusThreshold: 0.8,
      simulateConsensus: true,
      criteriaWeightingParameters: {
        source: "manual",
      },
    });
  });

  it("retains every immutable GIS source reference for an appended alternative", () => {
    const publicationIds = [
      "a0000000-0000-0000-0000-000000000001",
      "b0000000-0000-0000-0000-000000000002",
    ];
    const result = buildCreateIssueRequestPayload(buildPayloadInput({
      allData: {
        alternatives: [{
          id: "gis-alternative",
          name: "Parcel",
          description: "",
          gisSource: {
            provider: "cretevalley-gis",
            publicationId: publicationIds[0],
            publicationIds,
            geometryId: "c0000000-0000-0000-0000-000000000003",
          },
        }],
      },
    }));

    expect(result.ok).toBe(true);
    expect(result.payload.alternatives[0].gisSource).toEqual({
      provider: "cretevalley-gis",
      publicationId: publicationIds[0],
      publicationIds,
      geometryId: "c0000000-0000-0000-0000-000000000003",
    });
  });

  it("preserves per-GIS-criterion evaluation mode in the create Issue payload", () => {
    const gisCriteria = [{
      id: "gis-slope-stable-id",
      name: "Mean slope",
      type: "benefit",
      gisEvaluationMode: "expert",
      gisSource: {
        provider: "cretevalley-gis",
        publicationId: "a0000000-0000-0000-0000-000000000001",
        criterionId: "slope-mean-percent",
      },
      children: [],
    }, {
      id: "manual-stable-id",
      name: "Community readiness",
      type: "benefit",
      children: [],
    }];
    const result = buildCreateIssueRequestPayload(buildPayloadInput({
      selectedModel: basicCreateIssueModelFixture,
      criteria: gisCriteria,
      allData: { criteria: gisCriteria, selectedModel: basicCreateIssueModelFixture },
    }));

    expect(result.ok).toBe(true);
    expect(result.payload.criteria).toEqual(gisCriteria);
    expect(result.payload.criteria[0].gisEvaluationMode).toBe("expert");
    expect(result.payload.criteria[1]).not.toHaveProperty("gisEvaluationMode");
  });

  it("submits expert-only choices to the established models and preserves objective choices in mixed issues", () => {
    const gis = { provider: "cretevalley-gis", publicationId: "publication", criterionId: "area" };
    const physical = { id: "area", name: "Area", type: "benefit", children: [], gisSource: gis, evaluationMode: "expert" };
    const manual = { id: "access", name: "Access", type: "benefit", children: [], evaluationMode: "expert" };
    const build = (criteria) => buildCreateIssueRequestPayload(buildPayloadInput({
      selectedModel: basicCreateIssueModelFixture, criteria,
      allData: { inputContractVersion: 2, criteria, selectedModel: basicCreateIssueModelFixture },
    }));
    const expertOnly = build([physical, manual]);
    expect(expertOnly.ok).toBe(true);
    expect(expertOnly.payload).not.toHaveProperty("inputContractVersion");
    expect(expertOnly.payload.criteria[0]).toMatchObject({ gisSource: gis, gisEvaluationMode: "expert" });
    expect(expertOnly.payload.criteria[0]).not.toHaveProperty("evaluationMode");
    const mixed = build([{ ...physical, evaluationMode: "objective" }, manual]);
    expect(mixed.ok).toBe(true);
    expect(mixed.payload.inputContractVersion).toBe(2);
    expect(mixed.payload.criteria[0].evaluationMode).toBe("objective");
    expect(mixed.payload.expressionDomainConfig).toEqual(createIssueGlobalExpressionDomainConfigFixture);
  });

  it("keeps supplied numberGlobal drafts raw and allows an optional omitted value", () => {
    const selectedModel = {
      ...basicCreateIssueModelFixture,
      parameters: [
        {
          key: "requiredAlpha",
          label: "Required alpha",
          parameterStructureKey: "numberGlobal",
          valueType: "number",
          required: true,
          restrictions: { min: null, max: null, allowed: null },
        },
        {
          key: "optionalIterations",
          label: "Optional iterations",
          parameterStructureKey: "numberGlobal",
          valueType: "integer",
          required: false,
          restrictions: { min: null, max: null, allowed: null },
        },
      ],
    };
    const result = buildCreateIssueRequestPayload(
      buildPayloadInput({
        selectedModel,
        paramValues: { requiredAlpha: "-0.125" },
        allData: {
          selectedModel,
          paramValues: { requiredAlpha: "-0.125" },
        },
      })
    );

    expect(result.ok).toBe(true);
    expect(result.payload.paramValues).toEqual({ requiredAlpha: "-0.125" });
  });

  it("rejects requests without a selected model", () => {
    expect(
      buildCreateIssueRequestPayload(
        buildPayloadInput({
          selectedModel: null,
          allData: { selectedModel: null },
        })
      )
    ).toEqual({
      ok: false,
      errorMessage: "You must select a model before creating the issue.",
    });
  });

  it("rejects requests without alternatives, criteria, or experts", () => {
    expect(
      buildCreateIssueRequestPayload(
        buildPayloadInput({
          allData: { alternatives: [] },
        })
      )
    ).toEqual({
      ok: false,
      errorMessage: "You must add at least one alternative before creating the issue.",
    });

    expect(
      buildCreateIssueRequestPayload(
        buildPayloadInput({
          criteria: [],
          allData: { criteria: [] },
        })
      )
    ).toEqual({
      ok: false,
      errorMessage: "You must define at least one criterion before creating the issue.",
    });

    expect(
      buildCreateIssueRequestPayload(
        buildPayloadInput({
          allData: { addedExperts: [] },
        })
      )
    ).toEqual({
      ok: false,
      errorMessage: "You must select at least one expert before creating the issue.",
    });
  });

  it("rejects invalid expression-domain configuration", () => {
    expect(
      buildCreateIssueRequestPayload(
        buildPayloadInput({
          expressionDomainConfig: { mode: "global", globalDomainId: "missing-domain" },
        })
      )
    ).toEqual({
      ok: false,
      errorMessage:
        "You must assign a compatible expression domain to every leaf criterion before creating the issue.",
    });
  });

  it("rejects invalid criteria-weighting configuration for creator manual mode", () => {
    expect(
      buildCreateIssueRequestPayload(
        buildPayloadInput({
          selectedModel: criteriaWeightModelFixture,
          allData: {
            selectedModel: criteriaWeightModelFixture,
          },
          criteriaWeightingConfig: {
            ...createIssueManualCriteriaWeightingConfigFixture,
            payload: {
              weightsByCriterion: {
                "criterion-cost": 0.2,
                "criterion-speed": 0.2,
              },
            },
          },
        })
      )
    ).toEqual({
      ok: false,
      errorMessage: "Manual weights must sum to 1.",
    });
  });

  it("rejects invalid expert weights", () => {
    expect(
      buildCreateIssueRequestPayload(
        buildPayloadInput({
          expertWeights: {
            "expert1@example.com": -0.5,
            "expert2@example.com": 1.5,
          },
        })
      )
    ).toEqual({
      ok: false,
      errorMessage: "Expert weights must be between 0 and 1.",
    });
  });

  it("rejects invalid consensus settings when the model requires consensus", () => {
    expect(
      buildCreateIssueRequestPayload(
        buildPayloadInput({
          consensusThreshold: 2,
        })
      )
    ).toEqual({
      ok: false,
      errorMessage: "Consensus threshold must be a finite number between 0 and 1.",
    });
  });

  it("keeps simulateConsensus disabled when the model does not support simulation", () => {
    const result = buildCreateIssueRequestPayload(
      buildPayloadInput({
        selectedModel: consensusNoSimulationModelFixture,
        allData: {
          selectedModel: consensusNoSimulationModelFixture,
        },
        criteriaWeightingConfig: null,
      })
    );

    expect(result.ok).toBe(true);
    expect(result.payload.simulateConsensus).toBe(false);
  });

  it("rejects multi-criteria payloads for single-criterion models", () => {
    expect(
      buildCreateIssueRequestPayload(
        buildPayloadInput({
          selectedModel: {
            ...basicCreateIssueModelFixture,
            _id: "model-single-only",
            isMultiCriteria: false,
          },
          allData: {
            selectedModel: {
              ...basicCreateIssueModelFixture,
              _id: "model-single-only",
              isMultiCriteria: false,
            },
          },
          criteriaWeightingConfig: null,
          expertWeights: null,
        })
      )
    ).toEqual({
      ok: false,
      errorMessage: "This model does not support multiple criteria.",
    });
  });

  it("accepts a payload with six equally weighted manual criteria", () => {
    const weightsByCriterion = buildCreateIssueEqualManualWeights(sixLeafCriteria);

    const result = buildCreateIssueRequestPayload(
      buildPayloadInput({
        selectedModel: criteriaWeightModelFixture,
        allData: {
          selectedModel: criteriaWeightModelFixture,
          criteria: sixCriteriaTree,
          expertWeights: null,
          criteriaWeightingConfig: {
            ...createIssueManualCriteriaWeightingConfigFixture,
            payload: {
              weightsByCriterion,
            },
          },
        },
        criteria: sixCriteriaTree,
        criteriaWeightingConfig: {
          ...createIssueManualCriteriaWeightingConfigFixture,
          payload: {
            weightsByCriterion,
          },
        },
        expertWeights: null,
      })
    );

    expect(result.ok).toBe(true);
    expect(result.payload.criteriaWeightingConfig.payload.weightsByCriterion).toEqual(
      weightsByCriterion
    );
  });

  it("omits Create Issue UI metadata from the final weighting request", () => {
    const criteriaWeightingConfig = {
      ...createIssueManualCriteriaWeightingConfigFixture,
      initializationIdentity:
        '["bwm-model","bestWorstCriteria",["criterion-cost","criterion-speed"]]',
      transientWarning: "UI-only metadata",
    };

    const result = buildCreateIssueRequestPayload(
      buildPayloadInput({
        allData: { criteriaWeightingConfig },
        criteriaWeightingConfig,
      })
    );

    expect(result.ok).toBe(true);
    expect(result.payload.criteriaWeightingConfig).toEqual(
      {
        ...createIssueManualCriteriaWeightingConfigFixture,
        level: "leaf",
      }
    );
    expect(
      result.payload.criteriaWeightingConfig.payload
    ).toEqual(createIssueManualCriteriaWeightingConfigFixture.payload);
    expect(result.payload.criteriaWeightingConfig).not.toHaveProperty(
      "initializationIdentity"
    );
    expect(result.payload.criteriaWeightingConfig).not.toHaveProperty(
      "transientWarning"
    );
    expect(criteriaWeightingConfig).toHaveProperty(
      "initializationIdentity"
    );
  });

  it("includes an explicit parent weighting level without changing other fields", () => {
    const criteriaWeightingConfig = {
      ...createIssueManualCriteriaWeightingConfigFixture,
      mode: "expertManual",
      source: "experts",
      level: "parent",
    };
    const result = buildCreateIssueRequestPayload(
      buildPayloadInput({
        allData: { criteriaWeightingConfig },
        criteriaWeightingConfig,
      })
    );

    expect(result.ok).toBe(true);
    expect(result.payload.criteriaWeightingConfig).toEqual(criteriaWeightingConfig);
  });
});
