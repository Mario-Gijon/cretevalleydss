import { useContext } from "react";
import { Alert } from "@mui/material";
import { FinishedIssueDialogContext } from "../../context/finishedIssueDialog.context";
import { getVikorLabExecution } from "../resultsAnalysis/logic/vikorLabExecution.js";
import VikorLabSection from "../resultsAnalysis/components/VikorLabSection.jsx";

// The declared contract selects this adapter. The editor keeps the existing
// versioned VIKOR preview and save endpoints.
export default function VikorDeclaredLab() {
  const dialog = useContext(FinishedIssueDialogContext);
  const execution = getVikorLabExecution(dialog?.dialog?.payload);
  return execution ? <VikorLabSection execution={execution} />
    : <Alert severity="info">The official strategy experiment is unavailable.</Alert>;
}
