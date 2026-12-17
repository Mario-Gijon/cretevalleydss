import { useEffect, useMemo, useRef, useState } from "react";
import { getIssueDraftObjectiveCompatibility } from "../../../services/issueDraft.service";
import { getLeafCriteria } from "../../../utils/criteria.utils";
import { hasManualAlternatives } from "../logic/createIssueAlternativeIds";
import { decisionVerificationMatches, DECISION_INPUT_VERSION, hasObjectiveCriteria } from "../logic/createIssueDecisionInput";

export function useObjectiveCompatibility({ inputContractVersion, draftId, synchronized, draftVersion, selectedModel, criteria, alternatives }) {
  const modelId = selectedModel?._id ?? selectedModel?.id ?? null;
  const enabled = inputContractVersion === DECISION_INPUT_VERSION && hasObjectiveCriteria(criteria)
    && Boolean(alternatives?.length) && !hasManualAlternatives(alternatives);
  const key = useMemo(() => JSON.stringify([draftId, draftVersion, modelId, selectedModel?.evaluationStructureKey,
    selectedModel?.objectiveValueCapabilities, criteria, alternatives]),
  [draftId, draftVersion, modelId, selectedModel?.evaluationStructureKey, selectedModel?.objectiveValueCapabilities, criteria, alternatives]);
  const measurementKeys = useMemo(() => {
    const sources = (alternatives ?? []).map(({ id, gisSource }) => [id, gisSource]);
    return new Map(getLeafCriteria(criteria).map((criterion) => [criterion.id, JSON.stringify([
      modelId, selectedModel?.evaluationStructureKey, selectedModel?.objectiveValueCapabilities,
      criterion.name, criterion.type, criterion.gisSource, sources,
    ])]));
  }, [criteria, alternatives, modelId, selectedModel?.evaluationStructureKey, selectedModel?.objectiveValueCapabilities]);
  const verifiedMeasurements = useRef(new Map());
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({ status: "idle", key: "" });

  useEffect(() => {
    if (!enabled || !draftId || !synchronized) return undefined;
    const controller = new AbortController();
    setResult({ status: "loading", key });
    void getIssueDraftObjectiveCompatibility(draftId, controller.signal).then((response) => {
      if (controller.signal.aborted) return;
      if (!decisionVerificationMatches(response, { version: draftVersion, modelId, criteria })) {
        setResult({ status: "stale", key });
        return;
      }
      for (const report of response.criteria) {
        if (report.requestedMode === "objective") {
          verifiedMeasurements.current.set(report.criterionId, {
            key: measurementKeys.get(report.criterionId), report,
          });
        }
      }
      setResult({ status: "ready", key, response });
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ status: "error", key });
    });
    return () => controller.abort();
  }, [enabled, draftId, synchronized, draftVersion, modelId, criteria, key, measurementKeys, attempt]);

  const status = !enabled ? "idle" : !draftId || !synchronized ? "waiting" : result.key !== key ? "loading" : result.status;
  // Keep verified measurements visible while another mode is saved and checked.
  // Only reuse a report when its criterion, GIS sources and model are unchanged.
  const reports = status === "ready" ? result.response.criteria : enabled
    ? getLeafCriteria(criteria).filter((criterion) => criterion.evaluationMode === "objective").flatMap((criterion) => {
      const cached = verifiedMeasurements.current.get(criterion.id);
      return cached && cached.key === measurementKeys.get(criterion.id) ? [cached.report] : [];
    }) : [];
  return {
    status,
    reports,
    warnings: status === "ready" ? result.response.warnings ?? [] : [],
    retry: () => { setResult({ status: "loading", key: "" }); setAttempt((value) => value + 1); },
  };
}
