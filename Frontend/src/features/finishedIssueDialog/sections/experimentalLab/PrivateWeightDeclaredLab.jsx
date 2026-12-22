import { useContext, useEffect, useMemo, useState } from "react";
import { Alert, Button, LinearProgress } from "@mui/material";
import { AuthContext } from "../../../../context/auth/auth.context";
import { FinishedIssueDialogContext } from "../../context/finishedIssueDialog.context";
import { privateWeightClients } from "../../../../services/experimentalLab.service.js";
import { hasDeclaredPrivateWeights } from "../../../../utils/experimentalLabCapabilities.js";
import { LabEditor } from "./ExperimentalLabSection.jsx";
import { privateWeightsTransport, readEdasEditorContract } from "./edasWeightsTransport.js";

export default function PrivateWeightDeclaredLab({ model }) {
  const dialog = useContext(FinishedIssueDialogContext);
  const accountId = useContext(AuthContext)?.value?.id;
  const payload = dialog?.dialog?.payload;
  const issue = payload?.issue;
  const declared = { apiModelKey: payload?.models?.base?.technical?.apiModelKey,
    experimentalLabCapability: issue?.experimentalLabCapability };
  const enabled = Boolean(accountId && issue?.enableExperimentalLab === true && declared.apiModelKey === model
    && hasDeclaredPrivateWeights(declared) && payload?.lifecycle?.active === false
    && payload.lifecycle.currentStage === "finished" && issue.id);
  const scope = enabled ? JSON.stringify([accountId, issue.id, model]) : null;
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState(null);
  const transport = useMemo(() => privateWeightsTransport(model), [model]);
  useEffect(() => {
    if (!scope) return undefined;
    const controller = new AbortController();
    let active = true;
    privateWeightClients[model].read(issue.id, controller.signal).then(response => {
      if (active) setState({ scope, revision, data: response?.success ? response.data : null });
    }).catch(() => { if (active) setState({ scope, revision, data: null }); });
    return () => { active = false; controller.abort(); };
  }, [scope, revision, issue?.id, model]);
  const current = state?.scope === scope && state?.revision === revision ? state : null;
  const contract = useMemo(() => current?.data ? readEdasEditorContract(current.data, payload, model) : null,
    [current, payload, model]);
  const retry = () => setRevision(n => n + 1);
  if (!enabled) return <Alert severity="info">Experimental Lab is unavailable.</Alert>;
  if (!current) return <LinearProgress aria-label="Loading weights" />;
  if (!contract) return <Alert severity="warning" action={<Button onClick={retry}>Retry</Button>}>Verified weights are unavailable.</Alert>;
  return <LabEditor key={JSON.stringify([scope, contract.token.snapshotHash])} issue={issue}
    suppliedContract={contract} transport={transport} onReload={retry}
    refreshPayload={dialog?.lab?.refreshPayload} showSnackbarAlert={dialog?.lab?.showSnackbarAlert} />;
}
