import { supportsGisObjectiveValues } from "../../decisionPlugins/evaluations/registry";

const SOLAR_CRITERION_ID = /^solar-irradiation-mean-pvgis\d+-(era5|sarah3)-(horizontal|optimal)-\d{4}-\d{4}$/i;

/** Short labels for the wizard only; criterion names and IDs remain unchanged in draft data. */
export function getCreateIssueCriterionDisplayName(criterion) {
  const name = typeof criterion?.name === "string" ? criterion.name : "";
  if (criterion?.gisSource?.provider !== "cretevalley-gis") return name;

  const match = String(criterion.gisSource.criterionId || "").match(SOLAR_CRITERION_ID);
  if (!match) return name;

  const source = match[1].toUpperCase();
  const plane = match[2].toLowerCase() === "horizontal" ? "horizontal" : "óptima";
  return `Irradiación ${source} ${plane}`;
}

export function supportsGisObjectiveAutomation(selectedModel) {
  return String(selectedModel?.apiModelKey || "").toLowerCase().includes("topsis")
    && supportsGisObjectiveValues(selectedModel?.evaluationStructureKey);
}

export function getEffectiveGisEvaluationMode(criterion, selectedModel) {
  if (!supportsGisObjectiveAutomation(selectedModel)) return "expert";
  return criterion?.gisEvaluationMode === "expert" ? "expert" : "objective";
}
