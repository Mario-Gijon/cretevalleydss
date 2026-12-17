import { useMemo, useState } from "react";
import {
  Alert,
  Avatar,
  Box,
  Button,
  Divider,
  MenuItem,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";

import AddIcon from "@mui/icons-material/Add";
import TuneIcon from "@mui/icons-material/Tune";
import Inventory2OutlinedIcon from "@mui/icons-material/Inventory2Outlined";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";

import { useSnackbarAlertContext } from "../../../context/snackbarAlert/snackbarAlert.context";
import { CreateExpressionDomainDialog } from "./components/CreateExpressionDomainDialog";
import { ViewExpressionsDomainDialog } from "./components/ViewExpressionsDomainDialog";
import { useIssuesDataContext } from "../../../context/issues/issues.context";
import { removeExpressionDomain } from "../../../services/issue.service";
import { useCreateIssueContext } from "../context/createIssue.context";
import {
  createIssueStepContainerSx,
  getCreateIssueExpressionActionBtnSx,
  getCreateIssueExpressionHeaderIconSx,
} from "../styles/createIssueStep.styles";
import {
  getExpressionDomainAssignmentsByCriterion,
  resolveExpressionDomainOptions,
} from "../../../utils/domainAssignments.utils";
import { getLeafCriteria } from "../../../utils/criteria.utils";
import {
  formatExpressionDomainDisplayLabel,
  formatSupportedExpressionDomainLabels,
} from "../../../utils/expressionDomains";
import { getCreateIssueCriterionDisplayName } from "../logic/createIssueDisplayLabels";
import { hasManualAlternatives } from "../logic/createIssueAlternativeIds";
import { CreateIssueInfoNote } from "../components/CreateIssueInfoNote";
import { getDecisionDomainLeaves, DECISION_INPUT_VERSION, isObjectiveExecutionEnabled, setDecisionModes, supportsObjectiveValues } from "../logic/createIssueDecisionInput";
import { ObjectiveCriterionStatus } from "../objectiveValues/ObjectiveCriterionStatus";

const normalizeDomainId = (value) => String(value || "").trim();
const criterionRowSx = {
  display: "grid",
  gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "240px minmax(0, 1fr)" },
  gap: { xs: 0.5, sm: 1 },
  alignItems: "center",
};

const AssignmentModeCard = ({ selected, title, description, onClick, disabled = false }) => {
  const theme = useTheme();

  return (
    <Box
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled || undefined}
      onClick={disabled ? undefined : onClick}
      onKeyDown={(event) => {
        if (disabled) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onClick?.();
        }
      }}
      sx={{
        flex: 1,
        minWidth: 0,
        p: 1.15,
        borderRadius: 2,
        border: "1px solid",
        borderColor: selected
          ? alpha(theme.palette.info.main, 0.75)
          : alpha(theme.palette.common.white, 0.12),
        background: selected
          ? `linear-gradient(135deg, ${alpha(theme.palette.info.main, 0.13)}, ${alpha(
            theme.palette.info.main,
            0.035
          )})`
          : alpha(theme.palette.common.white, 0.018),
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.58 : 1,
        pointerEvents: disabled ? "none" : "auto",
        transition: "border-color 140ms ease, background 140ms ease",
        "&:hover": disabled ? undefined : {
          borderColor: selected
            ? alpha(theme.palette.info.main, 0.9)
            : alpha(theme.palette.info.main, 0.38),
          background: selected
            ? `linear-gradient(135deg, ${alpha(theme.palette.info.main, 0.16)}, ${alpha(
              theme.palette.info.main,
              0.05
            )})`
            : alpha(theme.palette.info.main, 0.04),
        },
      }}
    >
      <Stack spacing={0.25}>
        <Typography variant="subtitle2">
          {title}
        </Typography>
        <Typography variant="caption" sx={{ color: "text.secondary", fontWeight: 750 }}>
          {description}
        </Typography>
      </Stack>
    </Box>
  );
};

const DomainSelect = ({ label, value, allDomains, onChange, sx = {} }) => (
  <TextField
    select
    size="small"
    color="info"
    label={label}
    value={normalizeDomainId(value)}
    onChange={(event) => onChange(event.target.value)}
    sx={{
      width: { xs: "100%", sm: 360, md: 400 },
      ...sx,
    }}
  >
    {allDomains.map((domain) => {
      const domainId = normalizeDomainId(domain?._id || domain?.id);

      return (
        <MenuItem key={domainId} value={domainId}>
          {formatExpressionDomainDisplayLabel(domain)}
        </MenuItem>
      );
    })}
  </TextField>
);

export const ExpressionDomainStep = () => {
  const theme = useTheme();
  const { allData, expressionDomainConfig, setExpressionDomainConfig, setCriteria, objectiveCompatibility } = useCreateIssueContext();
  const { selectedModel, criteria, alternatives = [] } = allData;
  const { expressionDomains, setExpressionDomains, globalDomains } = useIssuesDataContext();
  const { showSnackbarAlert } = useSnackbarAlertContext();
  const [createOpen, setCreateOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const [editingDomain, setEditingDomain] = useState(null);

  const leaves = useMemo(() => getLeafCriteria(criteria), [criteria]);
  const gisLeaves = leaves.filter((item) => item.gisSource?.provider === "cretevalley-gis");
  const domainLeaves = useMemo(() => getDecisionDomainLeaves(criteria, DECISION_INPUT_VERSION), [criteria]);
  const manualAlternatives = hasManualAlternatives(alternatives);
  const reports = new Map((objectiveCompatibility?.reports ?? []).map((report) => [report.criterionId, report]));
  const objectiveSupported = isObjectiveExecutionEnabled() && supportsObjectiveValues(selectedModel);
  const { allDomains, defaultDomainId } = useMemo(
    () => resolveExpressionDomainOptions(selectedModel, globalDomains, expressionDomains),
    [selectedModel, globalDomains, expressionDomains]
  );
  const supportedDomainLabels = formatSupportedExpressionDomainLabels(selectedModel?.supportedExpressionDomains);
  const homogeneous = selectedModel?.requiresHomogeneousExpressionDomains === true;
  const mode = homogeneous ? "global" : expressionDomainConfig?.mode === "byCriterion" ? "byCriterion" : "global";
  const assignments = getExpressionDomainAssignmentsByCriterion({ expressionDomainConfig, leafCriteria: domainLeaves });

  const openEdit = (domain = null) => {
    setEditingDomain(domain);
    setCreateOpen(true);
  };
  const handleDelete = async (id) => {
    const result = await removeExpressionDomain(id);
    if (result?.success) {
      setExpressionDomains((previous) => previous.filter((domain) => String(domain?._id || domain?.id) !== String(id)));
      showSnackbarAlert(result?.message || "Domain deleted", "success");
    } else {
      showSnackbarAlert(result?.message || "Error deleting domain", "error");
    }
  };
  const changeAssignment = (nextMode) => {
    if (nextMode === "global") {
      setExpressionDomainConfig({ mode: "global", globalDomainId: normalizeDomainId(expressionDomainConfig?.globalDomainId || defaultDomainId) });
      return;
    }
    if (homogeneous) return;
    setExpressionDomainConfig({
      mode: "byCriterion",
      domainsByCriterion: Object.fromEntries(domainLeaves.map((leaf) => [
        leaf.name, normalizeDomainId(assignments[leaf.name] || defaultDomainId),
      ])),
    });
  };
  const changeMode = (criterion, value) => {
    if (!value) return;
    setCriteria((previous) => setDecisionModes(previous, new Map([[criterion.id, value]])));
  };

  return <>
    <Stack spacing={1.75} sx={createIssueStepContainerSx}>
      <Stack direction="row" spacing={1.1} alignItems="center">
        <Avatar sx={getCreateIssueExpressionHeaderIconSx(theme)}><TuneIcon /></Avatar>
        <Stack spacing={0.15}>
          <Typography variant="h6">Expression domains</Typography>
          <Typography variant="caption" color="text.secondary">
            Choose how GIS criteria are evaluated and assign domains to expert criteria.
          </Typography>
        </Stack>
      </Stack>

      {manualAlternatives && <Stack direction="row" spacing={0.75} alignItems="flex-start" role="note" sx={{ color: "text.secondary" }}>
        <InfoOutlinedIcon sx={{ fontSize: 16, flexShrink: 0 }} />
        <Typography variant="caption">One or more alternatives do not come from GIS. Objective values cannot be used, so expert evaluation is required.</Typography>
      </Stack>}

      {gisLeaves.length > 0 && <Stack spacing={1}>
        {gisLeaves.map((criterion) => {
          const report = reports.get(criterion.id);
          const mixed = leaves.some((leaf) => leaf.id !== criterion.id && leaf.evaluationMode !== "objective");
          const mixedSupported = selectedModel?.objectiveValueCapabilities?.supportsMixed !== false;
          const objectiveAvailable = !manualAlternatives && objectiveSupported && (!mixed || mixedSupported)
            && (objectiveCompatibility?.status !== "ready" || report?.objectiveOption?.modelCompatible !== false);
          return <Stack key={criterion.id} spacing={0.55}>
            <Box sx={criterionRowSx}>
              <Typography variant="body2" fontWeight={850} sx={{ overflowWrap: "anywhere" }}>
                {getCreateIssueCriterionDisplayName(criterion)}
              </Typography>
              <ToggleButtonGroup exclusive size="small" color="info" value={criterion.evaluationMode}
                aria-label={`Evaluation mode for ${criterion.name}`}
                onChange={(_, value) => changeMode(criterion, value)}
                sx={{ alignSelf: "flex-start", flexWrap: "wrap", "& .MuiToggleButton-root": { textTransform: "none" } }}>
                <ToggleButton value="expert">Expert evaluation</ToggleButton>
                <ToggleButton value="objective" disabled={!objectiveAvailable}>Objective values</ToggleButton>
              </ToggleButtonGroup>
            </Box>
            {criterion.evaluationMode === "objective" && !manualAlternatives && <>
              {!objectiveAvailable && <Typography variant="caption" color="warning.main">
                This model cannot use objective values. Choose expert evaluation or a compatible model.
              </Typography>}
              <ObjectiveCriterionStatus report={report} alternatives={alternatives} mode="objective" />
            </>}
            {criterion.evaluationMode === "objective" && !manualAlternatives && ["error", "stale"].includes(objectiveCompatibility?.status) &&
              <Alert severity="warning" action={<Button color="inherit" onClick={objectiveCompatibility.retry}>Retry</Button>}>
                GIS measurements could not be checked.
              </Alert>}
          </Stack>;
        })}
      </Stack>}

      {domainLeaves.length > 0 && <>
        {gisLeaves.length > 0 && <Divider />}
        <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
          <Button variant="outlined" startIcon={<AddIcon />} onClick={() => openEdit()} color="info"
            sx={getCreateIssueExpressionActionBtnSx(theme)}>Create expression domain</Button>
          <Button variant="outlined" startIcon={<Inventory2OutlinedIcon />} onClick={() => setManageOpen(true)}
            color="info" disabled={!globalDomains?.length && !expressionDomains?.length}
            sx={getCreateIssueExpressionActionBtnSx(theme)}>Manage domains</Button>
        </Stack>
        {supportedDomainLabels.length > 0 && <CreateIssueInfoNote>Supported domains: {supportedDomainLabels.join(" · ")}</CreateIssueInfoNote>}
        {!allDomains.length ? <Alert severity="warning">No compatible expression domains found. Create a domain or select another model.</Alert> : <>
          <Typography variant="body2" fontWeight={950}>Assignment mode</Typography>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={0.8}>
            <AssignmentModeCard selected={mode === "global"} title="Global domain"
              description="Use the same domain for every expert criterion" onClick={() => changeAssignment("global")} />
            <AssignmentModeCard selected={mode === "byCriterion"} title="By criterion"
              description={homogeneous ? "Unavailable for this model" : "Choose a domain for each expert criterion"}
              disabled={homogeneous} onClick={() => changeAssignment("byCriterion")} />
          </Stack>
          {mode === "global" ? <Stack direction={{ xs: "column", sm: "row" }} spacing={1} alignItems={{ sm: "center" }}>
            <Typography variant="body2" fontWeight={950}>Common domain</Typography>
            <DomainSelect label="Domain" value={expressionDomainConfig?.globalDomainId} allDomains={allDomains}
              onChange={(globalDomainId) => setExpressionDomainConfig({ mode: "global", globalDomainId })} />
          </Stack> : <Stack spacing={0.85}>
            {domainLeaves.map((criterion) => <Box key={criterion.id} sx={criterionRowSx}>
              <Typography variant="body2" fontWeight={950} sx={{ overflowWrap: "anywhere" }}>
                {getCreateIssueCriterionDisplayName(criterion)}
              </Typography>
              <DomainSelect label="Domain" value={assignments[criterion.name]} allDomains={allDomains}
                onChange={(id) => setExpressionDomainConfig((previous) => ({
                  mode: "byCriterion", domainsByCriterion: { ...previous?.domainsByCriterion, [criterion.name]: id },
                }))} />
            </Box>)}
          </Stack>}
        </>}
      </>}
    </Stack>
    <CreateExpressionDomainDialog open={createOpen} editingDomain={editingDomain} onClose={() => setCreateOpen(false)} />
    <ViewExpressionsDomainDialog open={manageOpen} onClose={() => setManageOpen(false)}
      handleOpenEdit={openEdit} handleDelete={handleDelete} />
  </>;
};

export default ExpressionDomainStep;
