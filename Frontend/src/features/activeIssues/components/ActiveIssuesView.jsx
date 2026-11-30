import { useEffect, useRef, useState } from "react";
import { Box, Button, useMediaQuery } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { useNavigate, useSearchParams } from "react-router-dom";

import { useIssuesDataContext } from "../../../context/issues/issues.context";
import { useSnackbarAlertContext } from "../../../context/snackbarAlert/snackbarAlert.context";
import IssueListSkeleton from "../../../components/LoadingProgress/IssueListSkeleton";
import AssignmentOutlinedIcon from "@mui/icons-material/AssignmentOutlined";
import AddCircleOutlineIcon from "@mui/icons-material/AddCircleOutline";
import EmptyState from "../../../components/StyledComponents/EmptyState";
import { useActiveIssueDrawer } from "../hooks/useActiveIssueDrawer";
import { useActiveIssuesListing } from "../hooks/useActiveIssuesListing";
import { useActiveIssueActions } from "../hooks/useActiveIssueActions";
import { useActiveIssuesScreenSync } from "../hooks/useActiveIssuesScreenSync";
import { useActiveIssueConfirm } from "../hooks/useActiveIssueConfirm";
import ActiveIssuesDesktopView from "./ActiveIssuesDesktopView";
import ActiveIssuesMobileView from "./ActiveIssuesMobileView";
import ActiveIssuesOverlays from "./ActiveIssuesOverlays";
import { IssueExpertsProvider } from "../../issueExperts/provider";

/**
 * Vista principal del feature de issues activos.
 *
 * Orquesta hooks de estado y delega el render
 * en layouts y overlays del propio feature.
 *
 * @returns {JSX.Element}
 */
const ActiveIssuesView = () => {
  const theme = useTheme();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const returnIssueId = searchParams.get("gis_return_issue");
  const returnIssueTab = Number(searchParams.get("gis_return_tab"));
  const openedReturnIssueRef = useRef(null);
  const isMobile = useMediaQuery(theme.breakpoints.down("md"));
  const isLgUp = useMediaQuery(theme.breakpoints.up("lg"));

  const { showSnackbarAlert } = useSnackbarAlertContext();
  const issuesCtx = useIssuesDataContext();

  const {
    issueCreated,
    setIssueCreated,
    initialExperts,
    loading,
    setLoading,
    activeIssues,
    fetchActiveIssues,
    fetchFinishedIssues,
  } = issuesCtx;

  const {
    taskCenter,
    refreshing,
    refresh,
    handleRefresh,
  } = useActiveIssuesScreenSync({
    taskCenterFromContext: issuesCtx.taskCenter,
    filtersMetaFromContext: issuesCtx.filtersMeta,
    issueCreated,
    setIssueCreated,
    showSnackbarAlert,
    fetchActiveIssues,
    fetchFinishedIssues,
  });

  const {
    query,
    searchBy,
    sortBy,
    taskType,
    filteredIssues,
    paginatedIssues,
    page,
    pageCount,
    tasksCount,
    overview,
    setQuery,
    setSearchBy,
    setSortBy,
    setTaskType,
    setPage,
  } = useActiveIssuesListing({
    activeIssues,
    taskCenter,
  });

  const [isRatingAlternatives, setIsRatingAlternatives] = useState(false);
  const [isRatingWeights, setIsRatingWeights] = useState(false);

  const {
    selectedIssue,
    drawerOpen,
    drawerTab,
    setDrawerTab,
    setDrawerOpen,
    openDetails,
    openDetailsById,
    closeDrawer,
    minimizeDrawerOnly,
  } = useActiveIssueDrawer({
    activeIssues,
    loading,
  });

  useEffect(() => {
    if (loading || !returnIssueId || openedReturnIssueRef.current === returnIssueId) return;

    const issueExists = activeIssues?.some((issue) => String(issue.id) === returnIssueId);
    if (issueExists) {
      openedReturnIssueRef.current = returnIssueId;
      openDetailsById(returnIssueId, Number.isInteger(returnIssueTab) ? returnIssueTab : 0);
    }

    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete("gis_return_issue");
    nextParams.delete("gis_return_tab");
    setSearchParams(nextParams, { replace: true });
  }, [activeIssues, loading, openDetailsById, returnIssueId, returnIssueTab, searchParams, setSearchParams]);

  const {
    busy,
    setBusy,
    handleRemoveIssue,
    handleLeaveIssue,
    handleResolveIssue,
    handleComputeWeights,
  } = useActiveIssueActions({
    selectedIssue,
    showSnackbarAlert,
    refresh,
    closeDrawer,
    setLoading,
  });

  const {
    confirm,
    openConfirm,
    closeConfirm,
    runConfirm,
  } = useActiveIssueConfirm();

  if (loading) {
    return <IssueListSkeleton />;
  }

  if (!activeIssues || activeIssues.length === 0) {
    return (
      <EmptyState
        icon={<AssignmentOutlinedIcon sx={{ fontSize: 42 }} />}
        title="You don't have any active decision issues yet."
        description="Create a new issue to start defining alternatives, criteria and participants."
        action={
          <Button
            variant="contained"
            color="secondary"
            startIcon={<AddCircleOutlineIcon />}
            onClick={() => navigate("/dashboard/create")}
          >
            Create issue
          </Button>
        }
        sx={{ minHeight: { xs: "34vh", sm: "46vh", md: "54vh", lg: "60vh" }, mt: { xs: 2, sm: 3 } }}
      />
    );
  }

  return (
    <>
      <Box p={{xs: 1, sm:0}}>
        {isLgUp ? (
          <ActiveIssuesDesktopView
            filteredIssues={paginatedIssues}
            noMatchingIssues={filteredIssues.length === 0}
            totalIssues={activeIssues.length}
            overview={overview}
            refreshing={refreshing}
            handleRefresh={handleRefresh}
            query={query}
            setQuery={setQuery}
            searchBy={searchBy}
            setSearchBy={setSearchBy}
            sortBy={sortBy}
            setSortBy={setSortBy}
            taskCenter={taskCenter}
            tasksCount={tasksCount}
            taskType={taskType}
            setTaskType={setTaskType}
            openDetails={openDetails}
            openDetailsById={openDetailsById}
            page={page}
            pageCount={pageCount}
            setPage={setPage}
          />
        ) : (
          <ActiveIssuesMobileView
            isMobile={isMobile}
            filteredIssues={paginatedIssues}
            noMatchingIssues={filteredIssues.length === 0}
            overview={overview}
            refreshing={refreshing}
            handleRefresh={handleRefresh}
            query={query}
            setQuery={setQuery}
            searchBy={searchBy}
            setSearchBy={setSearchBy}
            sortBy={sortBy}
            setSortBy={setSortBy}
            taskCenter={taskCenter}
            tasksCount={tasksCount}
            taskType={taskType}
            setTaskType={setTaskType}
            openDetails={openDetails}
            openDetailsById={openDetailsById}
            page={page}
            pageCount={pageCount}
            setPage={setPage}
          />
        )}

      </Box>


      <IssueExpertsProvider
        selectedIssue={selectedIssue}
        initialExperts={initialExperts}
        showSnackbarAlert={showSnackbarAlert}
        refresh={refresh}
        setBusy={setBusy}
      >
        <ActiveIssuesOverlays
          busy={busy}
          drawerOpen={drawerOpen}
          closeDrawer={closeDrawer}
          minimizeDrawerOnly={minimizeDrawerOnly}
          selectedIssue={selectedIssue}
          isMobile={isMobile}
          drawerTab={drawerTab}
          setDrawerTab={setDrawerTab}
          openConfirm={openConfirm}
          handleLeaveIssue={handleLeaveIssue}
          handleComputeWeights={handleComputeWeights}
          handleResolveIssue={handleResolveIssue}
          handleRemoveIssue={handleRemoveIssue}
          setIsRatingAlternatives={setIsRatingAlternatives}
          setIsRatingWeights={setIsRatingWeights}
          setDrawerOpen={setDrawerOpen}
          isRatingAlternatives={isRatingAlternatives}
          isRatingWeights={isRatingWeights}
          confirm={confirm}
          closeConfirm={closeConfirm}
          runConfirm={runConfirm}
        />
      </IssueExpertsProvider>
    </>
  );
};

export default ActiveIssuesView;
