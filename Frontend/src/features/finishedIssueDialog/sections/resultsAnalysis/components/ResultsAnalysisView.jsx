import { Alert, Box, Button, LinearProgress, Stack } from "@mui/material";

import { RESULTS_ANALYSIS_VIEWS, isResultsAnalysisView } from "../logic/resultsAnalysisNavigation";
import VisualizationsPanel from "./VisualizationsPanel";
import InterpretationPanel from "./InterpretationPanel";
import ResultsAnalysisNavigation from "./ResultsAnalysisNavigation";
import ExecutionSelectionToolbar from "./ExecutionSelectionToolbar";
import ExperimentalLabSection from "../../experimentalLab/ExperimentalLabSection.jsx";

const ResultsAnalysisView = ({ data, selection, navigation, reload, labData }) => {
  const activeView = isResultsAnalysisView(navigation.activeView)
    && (navigation.activeView !== RESULTS_ANALYSIS_VIEWS.EXPERIMENTAL_LAB || navigation.showLab)
    ? navigation.activeView
    : RESULTS_ANALYSIS_VIEWS.VISUALIZATIONS;

  return (
    <Stack spacing={2}>
      <ResultsAnalysisNavigation activeView={activeView} onChange={navigation.setActiveView} showLab={navigation.showLab} />
      {navigation.labStatus === "loading" && <LinearProgress aria-label="Checking Experimental Lab availability" />}
      {navigation.labStatus === "error" && <Alert severity="warning" action={<Button onClick={navigation.retryLab}>Retry</Button>}>
        Experimental Lab availability could not be checked.
      </Alert>}
      <Box role="tabpanel" id={`analysis-panel-${activeView}`} aria-labelledby={`analysis-tab-${activeView}`} sx={{ minWidth: 0 }}>
      {activeView === RESULTS_ANALYSIS_VIEWS.EXPERIMENTAL_LAB ? <ExperimentalLabSection /> : <>
      <ExecutionSelectionToolbar data={data} selectedExecutionKeys={selection.selectedExecutionKeys} onToggleExecution={selection.toggleExecution} onRemoveExecution={selection.removeExecution} onSelectBase={() => selection.setSelection(["base"])} reload={reload} />
      {data.selected.filter((execution) => execution.doesNotDiscriminate).map((execution) => (
        <Alert key={execution.key} severity="info">{execution.displayLabel} does not distinguish the alternatives. All alternatives share the same rank.</Alert>
      ))}
      {activeView === RESULTS_ANALYSIS_VIEWS.VISUALIZATIONS ? <VisualizationsPanel visualizations={data.visualizations} executions={data.selected} labData={labData} /> : null}
      {activeView === RESULTS_ANALYSIS_VIEWS.INTERPRETATION ? <InterpretationPanel executions={data.selected} /> : null}
      </>}
      </Box>
    </Stack>
  );
};

export default ResultsAnalysisView;
