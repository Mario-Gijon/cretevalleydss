import { useContext, useEffect, useState } from "react";
import { AuthContext } from "../../../context/auth/auth.context.js";
import { experimentalLabClient } from "../../../services/experimentalLab.service.js";

export const supportsFinishedLab = (issue) => issue?.enableExperimentalLab === true
  && issue?.experimentalLabCapability?.version === 1
  && issue?.experimentalLabCapability?.contract === "topsisNumericWeightsV1";

export function useExperimentalLabAvailability({ issueId, issue, open }) {
  const accountId = useContext(AuthContext)?.value?.id ?? null;
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState(null);
  const enabled = open && issue?.id === issueId && supportsFinishedLab(issue);
  useEffect(() => {
    if (!enabled) return undefined;
    let current = true;
    setState({ issueId, accountId, revision, status: "loading" });
    experimentalLabClient.read(issueId).then((response) => {
      if (!current) return;
      if (!response?.success) {
        setState({ issueId, accountId, revision, status: "error", message: response?.message });
        return;
      }
      const data = response.data;
      setState({ issueId, accountId, revision, status: "ready", data,
        show: data?.showLab === true && ["ready", "partial"].includes(data.status) });
    }).catch(() => { if (current) setState({ issueId, accountId, revision, status: "error" }); });
    return () => { current = false; };
  }, [enabled, issueId, accountId, revision]);
  const current = enabled && state?.issueId === issueId && state?.accountId === accountId && state?.revision === revision ? state : null;
  return { ...current, show: current?.show === true, retry: () => setRevision((n) => n + 1) };
}
