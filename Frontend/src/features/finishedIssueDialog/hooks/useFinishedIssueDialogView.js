import { useMemo } from "react";

import { useSnackbarAlertContext } from "../../../context/snackbarAlert/snackbarAlert.context";
import { useExperimentalLabAvailability } from "./useExperimentalLabAvailability.js";
import { useFinishedIssueData } from "./useFinishedIssueData.js";
import { useFinishedIssueEvaluationsSelection } from "./useFinishedIssueEvaluationsSelection.js";
import { useFinishedIssueNavigation } from "./useFinishedIssueNavigation.js";
import { useFinishedIssueResultsSelection } from "./useFinishedIssueResultsSelection.js";
import { useFinishedIssueRuns } from "./useFinishedIssueRuns.js";
import { useFinishedIssueResultsReload } from "./useFinishedIssueResultsReload.js";
import { buildResultsAnalysisSelectableOptions } from "../sections/resultsAnalysis/logic/buildResultsAnalysisWorkspaceData.js";
import { getVikorLabExecution } from "../sections/resultsAnalysis/logic/vikorLabExecution.js";
import { declaredLabContract } from "../../../utils/experimentalLabCapabilities.js";

export const useFinishedIssueDialogView = ({ selectedIssue, openFinishedIssueDialog }) => {
  const { showSnackbarAlert } = useSnackbarAlertContext();
  const data = useFinishedIssueData({ selectedIssue, open: openFinishedIssueDialog });
  const runs = useFinishedIssueRuns({
    issueId: data.issueId,
    payload: data.payload,
    refreshPayload: data.refreshPayload,
    showSnackbarAlert,
  });
  const lab = useExperimentalLabAvailability({ issueId: data.issueId, issue: data.payload?.issue, open: openFinishedIssueDialog });
  const vikorExecution = useMemo(() => getVikorLabExecution(data.payload), [data.payload]);
  const declaredLab = data.payload?.issue?.enableExperimentalLab === true
    ? declaredLabContract(data.payload.issue.experimentalLabCapability) : null;
  const showLab = lab.show || Boolean(vikorExecution) || declaredLab;
  const navigation = useFinishedIssueNavigation({
    payload: data.payload,
    open: openFinishedIssueDialog,
    showLab,
  });
  const evaluationsSelection = useFinishedIssueEvaluationsSelection({ payload: data.payload, selectedPhase: navigation.selectedPhase });
  const resultsExecutionOptions = useMemo(
    () => buildResultsAnalysisSelectableOptions(data.payload),
    [data.payload]
  );
  const resultsSelection = useFinishedIssueResultsSelection({
    issueId: data.issueId,
    executionOptions: resultsExecutionOptions,
  });
  const resultsReload = useFinishedIssueResultsReload({ issueId: data.issueId, refreshPayload: data.refreshPayload, showSnackbarAlert });

  return {
    selectedIssue,
    dialog: { payload: data.payload, loading: data.loading, error: data.error },
    header: {
      showRounds: navigation.basePhases.length > 1,
      selectedPhase: navigation.selectedPhase,
      basePhases: navigation.basePhases,
      changePhase: navigation.handleChangePhase,
    },
    navigation: {
      activeView: navigation.activeView,
      activeTab: navigation.activeView,
      availableTabs: navigation.availableTabs,
      selectTab: navigation.handleSelectTab,
    },
    resultsAnalysisNavigation: {
      activeView: navigation.activeResultsAnalysisView,
      showLab,
      vikorExecution,
      declaredLab,
      labStatus: lab.status,
      retryLab: lab.retry,
      setActiveView: navigation.setActiveResultsAnalysisView,
    },
    resultsAnalysis: {
      selectedPhase: navigation.selectedPhase,
      selection: resultsSelection,
      reload: resultsReload,
    },
    lab: { ...lab, refreshPayload: data.refreshPayload, showSnackbarAlert },
    evaluationsSelection: { ...evaluationsSelection, selectedPhase: navigation.selectedPhase },
    runs,
    models: {
      addDialog: runs.addDialog,
      removeScenario: runs.removeScenario,
    },
  };
};

export default useFinishedIssueDialogView;
