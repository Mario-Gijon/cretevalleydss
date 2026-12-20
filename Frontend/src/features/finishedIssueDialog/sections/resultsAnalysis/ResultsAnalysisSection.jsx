import { useFinishedIssueDialogContext } from "../../context/finishedIssueDialog.context";
import ResultsAnalysisView from "./components/ResultsAnalysisView";
import { buildResultsAnalysisWorkspaceData } from "./logic/buildResultsAnalysisWorkspaceData.js";

const ResultsAnalysisSection = () => {
  const { dialog, lab, resultsAnalysis, resultsAnalysisNavigation } = useFinishedIssueDialogContext();
  const data = buildResultsAnalysisWorkspaceData({
    payload: dialog.payload,
    selectedExecutionKeys: resultsAnalysis.selection.selectedExecutionKeys,
    selectedPhase: resultsAnalysis.selectedPhase,
  });

  return <ResultsAnalysisView data={data} selection={resultsAnalysis.selection} navigation={resultsAnalysisNavigation} reload={resultsAnalysis.reload} labData={lab?.data} />;
};

export default ResultsAnalysisSection;
