import WaspasLambdaSensitivity from "../components/WaspasLambdaSensitivity.jsx";
import EdasWeightSensitivity from "../components/EdasWeightSensitivity.jsx";
import SharedModelWeightSensitivity from "../components/SharedModelWeightSensitivity.jsx";
import NumericWeightSensitivity from "../components/NumericWeightSensitivity.jsx";
import VikorSensitivityPanel from "../components/VikorSensitivityPanel.jsx";
import PrometheeViPathSensitivity from "../components/PrometheeViPathSensitivity.jsx";
import BordaCriterionPoints from "../components/BordaCriterionPoints.jsx";
import { withWaspasProfileDirections } from "./waspasProfileDirections.js";
import DeclaredAffineSensitivity from "../components/DeclaredAffineSensitivity.jsx";
import { DeclaredWeightSensitivity } from "./declaredWeightAdapters.jsx";

const declaredPanels = {
  affineStrategySensitivityV1: () => ({ Component: DeclaredAffineSensitivity }),
  criterionWeightSensitivityV1: () => ({ Component: DeclaredWeightSensitivity }),
  affineBalanceSensitivityV1: () => ({ Component: WaspasLambdaSensitivity }),
  rangeWeightSensitivityV1: execution => ({ Component: execution.modelApiKey === "waspas" ? SharedModelWeightSensitivity : NumericWeightSensitivity, props: { model: execution.modelApiKey } }),
};

// Persisted analyses without capabilities retain their established panels.
const legacyPanels = [
  { model: "vikor", Component: VikorSensitivityPanel, all: true },
  { model: "waspas", Component: WaspasLambdaSensitivity },
  { model: "waspas", Component: SharedModelWeightSensitivity, props: { model: "waspas" } },
  { model: "promethee_vi", Component: PrometheeViPathSensitivity, all: true },
  { model: "marcos", Component: NumericWeightSensitivity, props: { model: "marcos" } },
  { model: "aras", Component: NumericWeightSensitivity, props: { model: "aras" } },
  { model: "edas", Component: EdasWeightSensitivity },
];

export function analysisPanelsFor(executions, stage) {
  if (stage !== "alternativeEvaluation") return [];
  const declared = [], legacy = [];
  for (const execution of executions) {
    const facts = (execution.stageAnalyses?.[stage] ?? execution.alternativeEvaluationAnalysis)?.analysis?.facts;
    if (Array.isArray(facts?.analysisCapabilities)) {
      for (const capability of new Set(facts.analysisCapabilities)) {
        const make = Object.hasOwn(declaredPanels, capability) ? declaredPanels[capability] : null;
        if (capability === "rangeWeightSensitivityV1" && execution.key !== "base") continue;
        if (typeof make === "function") declared.push({ key: `${execution.key}:${capability}`, execution, ...make(execution) });
      }
    }
  }
  for (const panel of legacyPanels) for (const execution of executions) {
    const facts = (execution.stageAnalyses?.[stage] ?? execution.alternativeEvaluationAnalysis)?.analysis?.facts;
    if (Array.isArray(facts?.analysisCapabilities) || execution.modelApiKey !== panel.model || (!panel.all && execution.key !== "base")) continue;
    legacy.push({ key: `${execution.key}:${panel.model}:${panel.Component.name}`, execution, Component: panel.Component, props: panel.props });
  }
  return [...declared, ...legacy];
}

export const adaptLegacyVisualization = (descriptor, execution) => descriptor?.descriptorVersion === 1
  ? descriptor : withWaspasProfileDirections(descriptor, execution);

export function legacyVisualizationRenderer(descriptor) {
  return descriptor?.descriptorVersion !== 1 && descriptor?.key === "borda-criterion-points"
    && Number.isFinite(descriptor.totalMax) && Array.isArray(descriptor.data?.rows)
    && Array.isArray(descriptor.data?.columns) && Array.isArray(descriptor.data?.values) ? BordaCriterionPoints : null;
}
