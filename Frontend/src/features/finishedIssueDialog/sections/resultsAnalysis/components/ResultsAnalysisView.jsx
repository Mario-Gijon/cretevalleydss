import { Alert, Box, Button, LinearProgress, Stack } from "@mui/material";

import { RESULTS_ANALYSIS_VIEWS, isResultsAnalysisView } from "../logic/resultsAnalysisNavigation";
import VisualizationsPanel from "./VisualizationsPanel";
import InterpretationPanel from "./InterpretationPanel";
import ResultsAnalysisNavigation from "./ResultsAnalysisNavigation";
import ExecutionSelectionToolbar from "./ExecutionSelectionToolbar";
import ExperimentalLabSection from "../../experimentalLab/ExperimentalLabSection.jsx";
import VikorLabSection from "./VikorLabSection.jsx";
import { resolveDeclaredLabSection } from "../../experimentalLab/declaredLabSections.jsx";
import ExecutionAnalysisContainer from "./ExecutionAnalysisContainer.jsx";
import FinalRankingPanel from "./FinalRankingPanel.jsx";
import { withComparableVisualizationScales } from "../logic/withComparableVisualizationScales.js";
import { compareRelationshipDetailScale } from "../logic/compareRelationshipDetailScale.js";

const ResultsAnalysisView = ({ data, selection, navigation, reload, labData }) => {
  const activeView = isResultsAnalysisView(navigation.activeView)
    && (navigation.activeView !== RESULTS_ANALYSIS_VIEWS.EXPERIMENTAL_LAB || navigation.showLab)
    ? navigation.activeView
    : RESULTS_ANALYSIS_VIEWS.VISUALIZATIONS;
  const executions = withComparableVisualizationScales(data.selected);
  const DeclaredLabSection = resolveDeclaredLabSection(navigation.declaredLab);
  const relationshipDetailScale = activeView === RESULTS_ANALYSIS_VIEWS.VISUALIZATIONS
    ? compareRelationshipDetailScale(executions) : null;

  return (
    <Stack spacing={2}>
      <ResultsAnalysisNavigation activeView={activeView} onChange={navigation.setActiveView} showLab={navigation.showLab} />
      {navigation.labStatus === "loading" && <LinearProgress aria-label="Checking Experimental Lab availability" />}
      {navigation.labStatus === "error" && <Alert severity="warning" action={<Button onClick={navigation.retryLab}>Retry</Button>}>
        Experimental Lab availability could not be checked.
      </Alert>}
      <Box role="tabpanel" id={`analysis-panel-${activeView}`} aria-labelledby={`analysis-tab-${activeView}`} sx={{ minWidth: 0 }}>
      {activeView === RESULTS_ANALYSIS_VIEWS.EXPERIMENTAL_LAB
        ? DeclaredLabSection ? <DeclaredLabSection /> : navigation.vikorExecution ? <VikorLabSection execution={navigation.vikorExecution} /> : <ExperimentalLabSection /> : <>
      <ExecutionSelectionToolbar data={data} selectedExecutionKeys={selection.selectedExecutionKeys} onToggleExecution={selection.toggleExecution} onRemoveExecution={selection.removeExecution} onSelectBase={() => selection.setSelection(["base"])} reload={reload} />
      <ExecutionAnalysisContainer key={activeView} executions={executions}>
        {(execution) => <Stack spacing={2} sx={{ minWidth: 0 }}>
          {execution.doesNotDiscriminate && <Alert severity="info">{execution.displayLabel} does not distinguish the alternatives. All alternatives share the same rank.</Alert>}
          {activeView === RESULTS_ANALYSIS_VIEWS.VISUALIZATIONS ? <>
            <VisualizationsPanel visualizations={data.executionVisualizations?.[execution.key] ?? data.visualizations} executions={[execution]} labData={labData} relationshipDetailScale={relationshipDetailScale} />
            {executions.length > 1 && execution.available && <FinalRankingPanel ranking={execution.ranking} />}
            {execution.available === false && <Alert severity="info">{execution.unavailableReason}</Alert>}
          </> : <InterpretationPanel executions={[execution]} />}
        </Stack>}
      </ExecutionAnalysisContainer>
      </>}
      </Box>
    </Stack>
  );
};

export default ResultsAnalysisView;
