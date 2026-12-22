import { ownsScenario } from "../../../scenarios/privateScenarioAccess.js";
import { serializePersistedExecutionAnalysis } from "../../../resultsAnalysis/index.js";

export const serializeResultsAnalysis = ({ analyses, scenarios, userId }) => {
  const currentScenarioIds = new Set((scenarios || []).filter((scenario) => ownsScenario(scenario, userId)).map((scenario) => String(scenario._id)));
  const executions = (analyses || [])
    .filter((entry) => (entry.executionKey === "base" && entry.executionType === "base" && !entry.scenario) || (entry.executionType === "scenario" && entry.privacyVersion === 1 && String(entry.scenarioOwner) === String(userId) && entry.executionKey === String(entry.scenario) && currentScenarioIds.has(String(entry.scenario))))
    .map(serializePersistedExecutionAnalysis)
    .sort((left, right) => {
      if (left.executionKey === "base") return -1;
      if (right.executionKey === "base") return 1;
      return left.executionKey.localeCompare(right.executionKey);
    });
  return { executions };
};
