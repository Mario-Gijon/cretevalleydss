import { useState } from "react";
import {
  Stack,
  Alert,
  MobileStepper,
  Typography,
  Stepper,
  Step,
  StepLabel,
  StepButton,
  Button,
  IconButton,
  Tooltip,
  Box,
  Avatar,
} from "@mui/material";
import { useTheme } from "@mui/material/styles";

import ArrowBackIosIcon from "@mui/icons-material/ArrowBackIos";
import ArrowForwardIosIcon from "@mui/icons-material/ArrowForwardIos";
import DoneIcon from "@mui/icons-material/Done";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";
import ScheduleIcon from "@mui/icons-material/Schedule";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutline";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import CancelOutlinedIcon from "@mui/icons-material/CancelOutlined";
import DeleteForeverOutlinedIcon from "@mui/icons-material/DeleteForeverOutlined";
import WarningAmberOutlinedIcon from "@mui/icons-material/WarningAmberOutlined";
import RefreshIcon from "@mui/icons-material/Refresh";

import { AlternativesStep } from "../alternatives/AlternativesStep";
import { CriteriaStep } from "../criteria/CriteriaStep";
import { ExpertsStep } from "../experts/ExpertsStep";
import { ExpressionDomainStep } from "../expressionDomains/ExpressionDomainStep";
import { ModelSelectionStep } from "../modelSelection/ModelSelectionStep";
import { SummaryStep } from "../summary/SummaryStep";
import { GisPublicationReturnDialog } from "../alternatives/GisPublicationReturnDialog";

import { ColorlibConnector, ColorlibStepIcon } from "./StepperLibConnector";
import { CircularLoading } from "../../../components/LoadingProgress/CircularLoading";
import { GlassPaper } from "../../../components/StyledComponents/GlassPaper";
import { ConfirmationDialog } from "../../../components/StyledComponents/ConfirmationDialog";
import { CreateIssueProvider } from "../context/createIssue.provider";
import { useCreateIssueContext } from "../context/createIssue.context";
import {
  CREATE_ISSUE_STEPS as steps,
  getCreateIssueStepDescription,
} from "../logic/createIssueSummary";
import {
  contentSx,
  getCreateIssueFooterSx,
  getCreateIssueHeaderSx,
  getCreateIssueMobileStepperSx,
  getCreateIssueShellSx,
  getCreateIssueSoftIconSx,
  getCreateIssueStepperWrapSx,
} from "../styles/createIssue.styles";

/**
 * Contenido visual del flujo createIssue.
 *
 * @returns {JSX.Element}
 */
const CreateIssueViewContent = () => {
  const theme = useTheme();
  const [discardOpen, setDiscardOpen] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [discardError, setDiscardError] = useState("");
  const [reloadDraftConfirmOpen, setReloadDraftConfirmOpen] = useState(false);

  const {
    loading,
    activeStep,
    completed,
    headerSubtitle,
    nextStepDisabled,
    handleComplete,
    draftStatus,
    discardDraft,
    persistDraftNow,
    reloadDraft,
    goToStep,
    goNextStep,
    goPrevStep,
  } = useCreateIssueContext();

  const draftStatusTitle = {
    new: "Draft not saved yet. Click to save now.",
    saved: "Draft saved. Click to save now.",
    saving: "Saving draft. Click to synchronize now.",
    error: "Save failed. Click to retry.",
    conflict: "Draft changed elsewhere. Reload the saved version to continue.",
  }[draftStatus?.kind] || "Save draft";
  const DraftStatusIcon = draftStatus?.kind === "saved"
    ? CheckCircleOutlineIcon
    : ["error", "conflict"].includes(draftStatus?.kind)
      ? ErrorOutlineIcon
      : ScheduleIcon;
  const draftStatusColor = draftStatus?.kind === "saved" ? "success.main"
    : ["error", "conflict"].includes(draftStatus?.kind) ? "error.main" : "warning.main";

  const handleConfirmDiscard = async () => {
    setDiscarding(true);
    try {
      await discardDraft();
      setDiscardOpen(false);
    } catch (error) {
      setDiscardError(error.message);
    } finally {
      setDiscarding(false);
    }
  };

  const handleReloadSavedDraft = () => {
    setReloadDraftConfirmOpen(false);
    reloadDraft();
  };

  if (loading) {
    return <CircularLoading color="secondary" size={50} height="30vh" />;
  }

  return (
    <Stack
      sx={{ width: "100%", px: { xs: 1.2, sm: 2.2 }, mt: 1.5 }}
      justifyContent="center"
      alignItems="center"
    >
      <GlassPaper variant="elevation" elevation={0} sx={getCreateIssueShellSx(theme)}>
        <Box sx={getCreateIssueHeaderSx(theme)}>
          <Stack
            direction="row"
            spacing={1.25}
            alignItems="center"
            justifyContent="space-between"
          >
            <Stack direction="row" spacing={1.15} alignItems="center" sx={{ minWidth: 0, flex: 1 }}>
              <Avatar sx={{ ...getCreateIssueSoftIconSx(theme), width: { xs: 40, md: 44 }, height: { xs: 40, md: 44 }, flexShrink: 0 }}>
                <AutoAwesomeIcon />
              </Avatar>

              <Stack spacing={0.2} sx={{ minWidth: 0 }}>
                <Typography variant="h6">
                  Create issue
                </Typography>
                <Typography variant="caption" sx={{ color: "text.secondary", fontWeight: 900 }}>
                  {headerSubtitle}
                </Typography>
              </Stack>
            </Stack>

            {draftStatus && <Stack direction="row" alignItems="center" spacing={0.25} aria-live="polite">
              <Tooltip title={draftStatusTitle}>
                <span>
                  <IconButton
                    size="small"
                    aria-label={draftStatusTitle}
                    onClick={() => { if (draftStatus.kind !== "conflict") void persistDraftNow().catch(() => {}); }}
                    disabled={draftStatus.kind === "conflict"}
                    sx={{ color: draftStatusColor }}
                  >
                    <DraftStatusIcon fontSize="small" />
                  </IconButton>
                </span>
              </Tooltip>
              {draftStatus.kind !== "new" && <>
                <Tooltip title="Discard draft">
                  <IconButton
                    size="small"
                    aria-label="Discard draft"
                    onClick={() => { setDiscardError(""); setDiscardOpen(true); }}
                    sx={{
                      color: "text.secondary",
                      "&:hover": { color: "error.main", bgcolor: "action.hover" },
                    }}
                  >
                    <DeleteOutlineIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
              </>}
            </Stack>}
            <Typography
              sx={{
                display: { xs: "block", md: "none" },
                maxWidth: { xs: "38%", sm: "none" },
                textAlign: "right",
                fontWeight: 900,
                color: "text.secondary",
              }}
              variant="caption"
            >
              {steps[activeStep]}
            </Typography>
          </Stack>
        </Box>

        <Box sx={getCreateIssueStepperWrapSx(theme)}>
          <Stepper
            sx={{ display: { xs: "none", md: "flex" }, width: "100%" }}
            alternativeLabel
            activeStep={activeStep}
            connector={<ColorlibConnector />}
          >
            {steps.map((label, index) => (
              <Step
                key={label}
                completed={completed[index]}
                sx={{ cursor: "pointer" }}
                onClick={() => goToStep(index)}
              >
                <StepButton color="inherit" onClick={() => goToStep(index)}>
                  <StepLabel slots={{ stepIcon: ColorlibStepIcon }}>{label}</StepLabel>
                </StepButton>
              </Step>
            ))}
          </Stepper>
        </Box>

        <Box sx={contentSx}>
          <Stack sx={{ width: "100%", minHeight: 0, mt: 2 }}>
            <GisPublicationReturnDialog />
            {["conflict", "error"].includes(draftStatus?.kind) && <Alert severity="error" action={
              draftStatus.kind === "conflict"
                ? <Button color="inherit" onClick={() => {
                  setReloadDraftConfirmOpen(true);
                }}>Reload draft</Button>
                : <Button color="inherit" onClick={() => { void persistDraftNow().catch(() => {}); }}>Retry save</Button>
            }>{draftStatus.message}</Alert>}
            <ConfirmationDialog
              open={discardOpen}
              onClose={discarding ? undefined : () => setDiscardOpen(false)}
              tone="error"
              headerIcon={<DeleteForeverOutlinedIcon />}
              title="Discard this draft?"
              subtitle="The saved Issue draft and its GIS selection will be removed."
              titleId="discard-draft-title"
              descriptionId="discard-draft-description"
              actions={[
                {
                  id: "cancel-discard-draft",
                  label: "Cancel",
                  color: "secondary",
                  icon: <CancelOutlinedIcon />,
                  iconOnly: true,
                  ariaLabel: "Cancel draft discard",
                  tooltip: "Cancel",
                  disabled: discarding,
                  onClick: () => setDiscardOpen(false),
                },
                {
                  id: "confirm-discard-draft",
                  label: "Discard",
                  color: "error",
                  icon: <DeleteForeverOutlinedIcon />,
                  loading: discarding,
                  autoFocus: true,
                  onClick: handleConfirmDiscard,
                },
              ]}
              maxWidth="xs"
              fullWidth
            >
              {discardError && <Alert severity="error">{discardError}</Alert>}
            </ConfirmationDialog>
            <ConfirmationDialog
              open={reloadDraftConfirmOpen}
              onClose={() => setReloadDraftConfirmOpen(false)}
              tone="warning"
              headerIcon={<WarningAmberOutlinedIcon />}
              title="Reload saved draft?"
              subtitle="Reload the saved version and discard your unsaved changes in this tab?"
              titleId="reload-saved-draft-title"
              descriptionId="reload-saved-draft-description"
              actions={[
                {
                  id: "cancel-reload-saved-draft",
                  label: "Cancel",
                  color: "secondary",
                  icon: <CancelOutlinedIcon />,
                  iconOnly: true,
                  ariaLabel: "Cancel draft reload",
                  tooltip: "Cancel",
                  onClick: () => setReloadDraftConfirmOpen(false),
                },
                {
                  id: "confirm-reload-saved-draft",
                  label: "Reload draft",
                  color: "warning",
                  icon: <RefreshIcon />,
                  onClick: handleReloadSavedDraft,
                  autoFocus: true,
                },
              ]}
              maxWidth="xs"
              fullWidth
            />
            <Typography
              variant="body2"
              sx={{ color: "text.secondary", fontWeight: 650, mb: 1.1, maxWidth: 760 }}
            >
              {getCreateIssueStepDescription(activeStep)}
            </Typography>
            {activeStep === 0 && <ModelSelectionStep />}
            {activeStep === 1 && <AlternativesStep />}
            {activeStep === 2 && <CriteriaStep />}
            {activeStep === 3 && <ExpertsStep />}
            {activeStep === 4 && <ExpressionDomainStep />}
            {activeStep === 5 && <SummaryStep />}
          </Stack>
        </Box>

        <Box sx={{ mt: 0, pt: 0, ...getCreateIssueFooterSx() }}>
          <Stack direction="row" gap={{ xs: 1, sm: 4 }} sx={{ justifyContent: "center", alignItems: "center" }}>
            <MobileStepper
              variant="dots"
              steps={steps.length}
              position="static"
              activeStep={activeStep}
              sx={getCreateIssueMobileStepperSx(theme)}
              nextButton={
                activeStep !== steps.length - 1 ? (
                  <Button
                    color="success"
                    variant="outlined"
                    onClick={goNextStep}
                    disabled={nextStepDisabled}
                    endIcon={<ArrowForwardIosIcon />}
                  >
                    Next
                  </Button>
                ) : (
                  <Button color="success" variant="outlined" onClick={handleComplete} endIcon={<DoneIcon />}>
                    Create
                  </Button>
                )
              }
              backButton={
                <Button
                  color="info"
                  variant="outlined"
                  startIcon={<ArrowBackIosIcon />}
                  disabled={activeStep === 0}
                  onClick={goPrevStep}
                >
                  Back
                </Button>
              }
            />

            <Button
              sx={{ display: { xs: "none", md: "flex" } }}
              color="info"
              variant="outlined"
              startIcon={activeStep !== 0 && <ArrowBackIosIcon />}
              disabled={activeStep === 0}
              onClick={goPrevStep}
            >
              Back
            </Button>

            {activeStep !== steps.length - 1 ? (
              <Button
                sx={{ display: { xs: "none", md: "flex" } }}
                color="success"
                variant="outlined"
                onClick={goNextStep}
                disabled={nextStepDisabled}
                endIcon={<ArrowForwardIosIcon />}
              >
                Next
              </Button>
            ) : (
              <Button
                sx={{ display: { xs: "none", md: "flex" } }}
                color="success"
                variant="outlined"
                onClick={handleComplete}
                endIcon={<DoneIcon />}
              >
                Create
              </Button>
            )}
          </Stack>
        </Box>
      </GlassPaper>
    </Stack>
  );
};

/**
 * Entrada del feature createIssue.
 *
 * Envuelve el flujo con su provider local de contexto.
 *
 * @returns {JSX.Element}
 */
const CreateIssueView = () => {
  return (
    <CreateIssueProvider>
      <CreateIssueViewContent />
    </CreateIssueProvider>
  );
};

export default CreateIssueView;
