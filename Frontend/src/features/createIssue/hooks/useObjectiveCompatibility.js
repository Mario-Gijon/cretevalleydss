import { useEffect, useMemo, useState } from "react";
import { getIssueDraftObjectiveCompatibility } from "../../../services/issueDraft.service";
import { getLeafCriteria } from "../../../utils/criteria.utils";
import { decisionVerificationMatches, DECISION_INPUT_VERSION } from "../logic/createIssueDecisionInput";

export function useObjectiveCompatibility({ inputContractVersion, draftId, synchronized, draftVersion, selectedModel, criteria, alternatives }) {
  const modelId = selectedModel?._id ?? selectedModel?.id ?? null;
  const enabled = inputContractVersion === DECISION_INPUT_VERSION && getLeafCriteria(criteria).some((item) => item.gisSource);
  const key = useMemo(() => JSON.stringify([draftId, draftVersion, modelId, criteria, alternatives]),
    [draftId, draftVersion, modelId, criteria, alternatives]);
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
      setResult({ status: "ready", key, response });
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ status: "error", key });
    });
    return () => controller.abort();
  }, [enabled, draftId, synchronized, draftVersion, modelId, criteria, key, attempt]);

  const status = !enabled ? "idle" : !draftId || !synchronized ? "waiting" : result.key !== key ? "loading" : result.status;
  return {
    status,
    reports: status === "ready" ? result.response.criteria : [],
    warnings: status === "ready" ? result.response.warnings ?? [] : [],
    retry: () => { setResult({ status: "loading", key: "" }); setAttempt((value) => value + 1); },
  };
}
