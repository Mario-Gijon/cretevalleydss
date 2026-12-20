import { useEffect, useState } from "react";
import { experimentalLabClient } from "../../../services/experimentalLab.service.js";

export const supportsFinishedLab = (issue) => issue?.enableExperimentalLab === true
  && issue?.experimentalLabCapability?.version === 1
  && issue?.experimentalLabCapability?.contract === "topsisNumericWeightsV1";

export function useExperimentalLabAvailability({ issueId, issue, open }) {
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState(null);
  const enabled = open && issue?.id === issueId && supportsFinishedLab(issue);
  useEffect(() => {
    if (!enabled) return undefined;
    let current = true;
    setState({ issueId, revision, status: "loading" });
    experimentalLabClient.read(issueId).then((response) => {
      if (!current) return;
      if (!response?.success) {
        setState({ issueId, revision, status: "error", message: response?.message });
        return;
      }
      const data = response.data;
      setState({ issueId, revision, status: "ready", data,
        show: data?.showLab === true && ["ready", "partial"].includes(data.status) });
    }).catch(() => { if (current) setState({ issueId, revision, status: "error" }); });
    return () => { current = false; };
  }, [enabled, issueId, revision]);
  const current = enabled && state?.issueId === issueId && state?.revision === revision ? state : null;
  return { ...current, show: current?.show === true, retry: () => setRevision((n) => n + 1) };
}
