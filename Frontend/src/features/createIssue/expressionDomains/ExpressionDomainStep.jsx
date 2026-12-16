import { getEffectiveGisEvaluationMode, supportsGisObjectiveAutomation } from "../logic/createIssueDisplayLabels";
import { Fragment, useEffect, useMemo, useState } from "react";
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
  Tooltip,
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
  formatSupportedExpressionDomainRequirement,
} from "../../../utils/expressionDomains";
import { validateExpressionDomainEvaluation } from "../../expressionDomains";
import { getCreateIssueCriterionDisplayName } from "../logic/createIssueDisplayLabels";
import { CreateIssueInfoNote } from "../components/CreateIssueInfoNote";
import { getIssueDraftObjectiveValues } from "../../../services/issueDraft.service";
import { DECISION_INPUT_VERSION, getDecisionDomainLeaves } from "../logic/createIssueDecisionInput";
import { ObjectiveCriterionStatus, ObjectiveVerificationNotice } from "../objectiveValues/ObjectiveCriterionStatus";

const normalizeDomainId = (value) => String(value || "").trim();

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
  const {
    allData, expressionDomainConfig, setExpressionDomainConfig, setCriteria,
    issueDraftId, issueDraftSynchronized = true, issueDraftVersion = null, draftStatus,
    inputContractVersion, objectiveCompatibility,
  } =
    useCreateIssueContext();
  const { selectedModel, criteria, alternatives = [] } = allData;

  const { expressionDomains, setExpressionDomains, globalDomains } =
    useIssuesDataContext();
  const { showSnackbarAlert } = useSnackbarAlertContext();

  const [openCreateDomainExpressionDialog, setOpenCreateDomainExpressionDialog] =
    useState(false);
  const [openViewDomainExpressions, setOpenViewDomainExpressions] = useState(false);
  const [editingDomain, setEditingDomain] = useState(null);

  const leafCriteria = useMemo(() => getLeafCriteria(criteria), [criteria]);
  const decisionInput = inputContractVersion === DECISION_INPUT_VERSION;
  const domainLeaves = useMemo(() => getDecisionDomainLeaves(criteria, inputContractVersion), [criteria, inputContractVersion]);
  const gisLeafCriteria = useMemo(
    () => leafCriteria.filter((criterion) => criterion?.gisSource?.provider === "cretevalley-gis"),
    [leafCriteria]
  );

  const gisReferenceKey = useMemo(() => JSON.stringify({
    alternatives: alternatives.filter((item) => item?.gisSource?.provider === "cretevalley-gis")
      .map((item) => ({ id: item.id, publicationId: item.gisSource.publicationId,
        publicationIds: item.gisSource.publicationIds, geometryId: item.gisSource.geometryId }))
      .sort((a, b) => String(a.id).localeCompare(String(b.id))),
    criteria: gisLeafCriteria.map((item) => ({ id: item.id, criterionId: item.gisSource?.criterionId,
      publicationId: item.gisSource?.publicationId, publicationIds: item.gisSource?.publicationIds,
      cellSources: item.gisSource?.cellSources }))
      .sort((a, b) => String(a.id).localeCompare(String(b.id))),
  }), [alternatives, gisLeafCriteria]);
  const objectiveRequestKey = `${issueDraftVersion ?? "unknown"}:${gisReferenceKey}`;

  const [verifiedGisReferences, setVerifiedGisReferences] = useState({ status: "idle", key: "", criteria: [] });
  useEffect(() => {
    if (decisionInput) return undefined;
    if (!issueDraftId || !gisLeafCriteria.length) {
      setVerifiedGisReferences({ status: "idle", key: objectiveRequestKey, criteria: [] });
      return undefined;
    }
    if (!issueDraftSynchronized) {
      setVerifiedGisReferences({ status: "waiting", key: objectiveRequestKey, criteria: [] });
      return undefined;
    }
    const controller = new AbortController();
    setVerifiedGisReferences({ status: "loading", key: objectiveRequestKey, criteria: [] });
    void getIssueDraftObjectiveValues(issueDraftId, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      if (Number(result?.draftVersion) !== Number(issueDraftVersion)) {
        setVerifiedGisReferences({ status: "stale", key: objectiveRequestKey, criteria: [] });
        return;
      }
      setVerifiedGisReferences({ status: "ready", key: objectiveRequestKey, criteria: result?.criteria ?? [] });
    }).catch(() => {
      if (!controller.signal.aborted) setVerifiedGisReferences({ status: "error", key: objectiveRequestKey, criteria: [] });
    });
    return () => controller.abort();
  }, [decisionInput, issueDraftId, issueDraftSynchronized, issueDraftVersion, objectiveRequestKey, gisLeafCriteria.length]);

  const verifiedValuesByCriterion = useMemo(() => new Map(
    verifiedGisReferences.criteria.map((item) => [item.criterionId, item])
  ), [verifiedGisReferences.criteria]);

  const leafCriterionNames = useMemo(
    () => domainLeaves.map((criterion) => criterion?.name).filter(Boolean),
    [domainLeaves]
  );

  const { allDomains, defaultDomainId } = useMemo(
    () => resolveExpressionDomainOptions(selectedModel, globalDomains, expressionDomains),
    [selectedModel, globalDomains, expressionDomains]
  );

  const supportedDomainLabels = useMemo(
    () =>
      formatSupportedExpressionDomainLabels(
        selectedModel?.supportedExpressionDomains
      ),
    [selectedModel]
  );

  const requiresHomogeneousExpressionDomains =
    selectedModel?.requiresHomogeneousExpressionDomains === true;
  const mode = requiresHomogeneousExpressionDomains
    ? "global"
    : expressionDomainConfig?.mode === "byCriterion"
      ? "byCriterion"
      : "global";

  const assignmentsByCriterion = useMemo(
    () =>
      getExpressionDomainAssignmentsByCriterion({
        expressionDomainConfig,
        leafCriteria: domainLeaves,
      }),
    [expressionDomainConfig, domainLeaves]
  );

  const handleOpenEditDomain = (domain = null) => {
    setEditingDomain(domain || null);
    setOpenCreateDomainExpressionDialog(true);
  };

  const handleDelete = async (id) => {
    const result = await removeExpressionDomain(id);

    if (result && result.success) {
      setExpressionDomains((previous) =>
        previous.filter(
          (domain) => String(domain?._id || domain?.id) !== String(id)
        )
      );
      showSnackbarAlert(result?.message || "Domain deleted", "success");
    } else {
      showSnackbarAlert(result?.message || "Error deleting domain", "error");
    }
  };

  const handleModeChange = (nextMode) => {
    if (!nextMode) return;
    if (requiresHomogeneousExpressionDomains && nextMode !== "global") return;

    if (nextMode === "global") {
      const currentGlobal = normalizeDomainId(expressionDomainConfig?.globalDomainId);
      const fallback = currentGlobal || normalizeDomainId(defaultDomainId);

      setExpressionDomainConfig({
        mode: "global",
        globalDomainId: fallback,
      });
      return;
    }

    const currentAssignments = getExpressionDomainAssignmentsByCriterion({
      expressionDomainConfig,
      leafCriteria: domainLeaves,
    });
    const fallback = normalizeDomainId(defaultDomainId);

    const domainsByCriterion = leafCriterionNames.reduce((accumulator, criterionName) => {
      accumulator[criterionName] =
        normalizeDomainId(currentAssignments[criterionName]) || fallback;
      return accumulator;
    }, {});

    setExpressionDomainConfig({
      mode: "byCriterion",
      domainsByCriterion,
    });
  };

  const updateGlobalDomainId = (globalDomainId) => {
    setExpressionDomainConfig({
      mode: "global",
      globalDomainId,
    });
  };

  const updateCriterionDomainId = (criterionName, domainId) => {
    setExpressionDomainConfig((previous) => ({
      mode: "byCriterion",
      domainsByCriterion: {
        ...((previous?.domainsByCriterion && typeof previous.domainsByCriterion === "object")
          ? previous.domainsByCriterion
          : {}),
        [criterionName]: domainId,
      },
    }));
  };

  const hasCompatibleDomains = allDomains.length > 0;
  const supportsGisAutomation = !decisionInput && supportsGisObjectiveAutomation(selectedModel);
  const getEffectiveEvaluationMode = (criterion) => getEffectiveGisEvaluationMode(criterion, selectedModel);
  const getPublishedGisValues = (criterion) => {
    if (!issueDraftId || !issueDraftSynchronized || verifiedGisReferences.key !== objectiveRequestKey
      || verifiedGisReferences.status !== "ready") return [];
    return verifiedValuesByCriterion.get(criterion?.id)?.values ?? [];
  };
  const getNumericGisValues = (criterion) => getPublishedGisValues(criterion)
    .filter((item) => typeof item.value === "number" && Number.isFinite(item.value));
  const getPartialGisValueCount = (criterion) => getPublishedGisValues(criterion)
    .filter((item) => item.status === "partial_data" || item.dataStatus === "partial_data").length;
  const gisEvaluationModes = decisionInput ? [] : gisLeafCriteria.map(getEffectiveEvaluationMode);
  const hasMixedGisEvaluationModes = gisEvaluationModes.includes("expert") && gisEvaluationModes.includes("objective");
  const updateGisEvaluationMode = (criterion, nextMode) => {
    if (!criterion?.id || !["objective", "expert"].includes(nextMode)) return;
    setCriteria?.((previous) => {
      const update = (nodes) => (nodes ?? []).map((item) => item.id === criterion.id
        ? { ...item, gisEvaluationMode: nextMode }
        : { ...item, ...(Array.isArray(item.children) ? { children: update(item.children) } : {}) });
      return update(previous);
    });
  };
  const renderGisEvaluationSelector = (criterion) => {
    const effectiveMode = getEffectiveEvaluationMode(criterion);
    return (
      <Stack direction="row" spacing={0.55} alignItems="center" sx={{ minWidth: 0 }}>
        <Typography variant="caption" sx={{ color: "text.secondary", whiteSpace: "nowrap" }}>Evaluate as</Typography>
        <ToggleButtonGroup
          exclusive
          size="small"
          color="info"
          value={effectiveMode}
          aria-label={`Evaluation mode for ${criterion.name}`}
          onChange={(_, value) => value && updateGisEvaluationMode(criterion, value)}
          sx={{
            minWidth: 0,
            "& .MuiToggleButton-root": { px: 0.8, py: 0.35, minHeight: 30, fontSize: "0.7rem", lineHeight: 1.2, textTransform: "none", whiteSpace: "nowrap" },
          }}
        >
          <ToggleButton value="objective" disabled={!supportsGisAutomation}>Objective values</ToggleButton>
          <ToggleButton value="expert">Expert evaluation</ToggleButton>
        </ToggleButtonGroup>
        {!supportsGisAutomation ? (
          <Tooltip title="Automatic Objective values require TOPSIS with the alternative-criteria matrix.">
            <InfoOutlinedIcon fontSize="small" sx={{ color: "text.secondary", fontSize: 16, cursor: "help" }} />
          </Tooltip>
        ) : null}
      </Stack>
    );
  };
  const formatGisRange = (values) => {
    if (!values.length) return "";
    const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
    const minValue = Math.min(...values.map((item) => item.value));
    const maxValue = Math.max(...values.map((item) => item.value));
    const unit = values.find((item) => item.unit)?.unit || "";
    return `${number.format(minValue)}–${number.format(maxValue)}${unit ? ` ${unit}` : ""}`;
  };
  const renderGisDomainStatus = (criterion) => {
    if (!criterion?.gisSource) return null;
    const domainId = mode === "global"
      ? expressionDomainConfig?.globalDomainId
      : assignmentsByCriterion[criterion.name];
    const selectedDomain = allDomains.find((domain) => normalizeDomainId(domain?._id || domain?.id) === normalizeDomainId(domainId));
    const values = getNumericGisValues(criterion);
    const partialCount = getPartialGisValueCount(criterion);
    if (values.length === 0) {
      if (issueDraftId && (!issueDraftSynchronized || verifiedGisReferences.key !== objectiveRequestKey
        || ["waiting", "loading", "error", "stale"].includes(verifiedGisReferences.status))) return null;
      return partialCount
        ? <CreateIssueInfoNote sx={{ mt: 0.45 }}>{partialCount} partial GIS {partialCount === 1 ? "measurement is" : "measurements are"} retained as reference; objective auto-evaluation is unavailable for those cells.</CreateIssueInfoNote>
        : <CreateIssueInfoNote sx={{ mt: 0.45 }}>No numeric GIS reference is available for this criterion.</CreateIssueInfoNote>;
    }
    const range = formatGisRange(values);
    if (getEffectiveEvaluationMode(criterion) === "expert") {
      return <CreateIssueInfoNote sx={{ mt: 0.45 }}>GIS reference range: {range}. Expert ratings are entered separately.</CreateIssueInfoNote>;
    }
    const gisAlternatives = alternatives.filter((item) => item?.gisSource?.provider === "cretevalley-gis");
    const manualAlternativeCount = alternatives.length - gisAlternatives.length;
    const valuesByAlternative = new Map(getPublishedGisValues(criterion).map((item) => [item.alternativeId, item]));
    const counts = { compatible: 0, outsideDomain: 0, partial: 0, unverified: 0, unavailable: 0, missing: 0 };
    for (const alternative of gisAlternatives) {
      const cell = valuesByAlternative.get(alternative.id);
      const cellStatus = cell?.status;
      const dataStatus = cell?.dataStatus;
      if (cellStatus === "partial_data" || dataStatus === "partial_data") {
        counts.partial += 1;
      } else if (!cell || cellStatus === "missing_source") {
        counts.missing += 1;
      } else if (cellStatus === "coverage_unverified" || dataStatus === "coverage_unverified"
        || cell?.comparability?.state === "unverified" || cell?.evaluationEligible === false) {
        counts.unverified += 1;
      } else if (cellStatus !== "available" || typeof cell.value !== "number" || !Number.isFinite(cell.value)) {
        counts.unavailable += 1;
      } else if (cell.evaluationEligible !== true) {
        counts.unverified += 1;
      } else if (selectedDomain?.typeKey !== "numericContinuous") {
        counts.unavailable += 1;
      } else {
        try {
          validateExpressionDomainEvaluation({ value: cell.value, expressionDomain: selectedDomain });
          counts.compatible += 1;
        } catch {
          counts.outsideDomain += 1;
        }
      }
    }
    const details = [
      counts.outsideDomain && `${counts.outsideDomain} outside the domain`,
      counts.partial && `${counts.partial} partial`,
      counts.unverified && `${counts.unverified} unverified or ineligible`,
      counts.unavailable && `${counts.unavailable} unavailable`,
      counts.missing && `${counts.missing} without a GIS value`,
      manualAlternativeCount && `${manualAlternativeCount} manual alternative${manualAlternativeCount === 1 ? "" : "s"} without GIS values`,
    ].filter(Boolean);
    const message = selectedDomain?.typeKey === "numericContinuous"
      ? `${counts.compatible}/${gisAlternatives.length} GIS alternatives fit the domain${details.length ? ` · ${details.join(" · ")}` : ""}. Published range: ${range}.`
      : `${values.filter((item) => item.evaluationEligible === true).length}/${gisAlternatives.length} GIS alternatives have eligible values; a numeric continuous domain is needed for automatic evaluation${details.length ? ` · ${details.join(" · ")}` : ""}. Published range: ${range}.`;
    const hasLimitations = counts.outsideDomain > 0 || counts.partial > 0 || counts.unverified > 0
      || counts.unavailable > 0 || counts.missing > 0 || counts.compatible < gisAlternatives.length;
    return hasLimitations
      ? <Alert severity="warning" sx={{ mt: 0.6, py: 0 }}>{message} Non-compatible cells remain separate from the published GIS values.</Alert>
      : <CreateIssueInfoNote sx={{ mt: 0.6 }}>{message}</CreateIssueInfoNote>;
  };

  if (decisionInput) {
    const reports = new Map((objectiveCompatibility?.reports ?? []).map((report) => [report.criterionId, report]));
    return (
      <>
        <Stack spacing={1.75} sx={createIssueStepContainerSx}>
          <Stack direction="row" spacing={1.1} alignItems="center">
            <Avatar sx={getCreateIssueExpressionHeaderIconSx(theme)}><TuneIcon /></Avatar>
            <Stack spacing={0.15}>
              <Typography variant="h6">Expression domains</Typography>
              <Typography variant="caption" color="text.secondary">
                Assign preference scales to expert criteria.
              </Typography>
            </Stack>
          </Stack>
          <ObjectiveVerificationNotice verification={objectiveCompatibility} />
          {gisLeafCriteria.length > 0 && <Stack spacing={0.8}>
            <Typography variant="subtitle2">GIS measurements</Typography>
            {gisLeafCriteria.map((criterion) => (
              <Stack key={criterion.id} spacing={0.35} sx={{ minWidth: 0 }}>
                <Typography variant="body2" title={criterion.name} fontWeight={850}>
                  {getCreateIssueCriterionDisplayName(criterion)}
                </Typography>
                <ObjectiveCriterionStatus report={reports.get(criterion.id)} alternatives={alternatives} mode={criterion.evaluationMode} />
              </Stack>
            ))}
          </Stack>}
          {domainLeaves.length > 0 ? <>
            <Divider />
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
              <Button variant="outlined" startIcon={<AddIcon />} onClick={() => handleOpenEditDomain()} color="info">
                Create expression domain
              </Button>
              <Button variant="outlined" startIcon={<Inventory2OutlinedIcon />} onClick={() => setOpenViewDomainExpressions(true)}
                color="info" disabled={!globalDomains?.length && !expressionDomains?.length}>
                Manage domains
              </Button>
            </Stack>
            {supportedDomainLabels.length > 0 && <CreateIssueInfoNote>Supported domains: {supportedDomainLabels.join(" · ")}</CreateIssueInfoNote>}
            {!hasCompatibleDomains ? (
              <Alert severity="warning">No compatible expression domains found. Create a compatible domain or select another model.</Alert>
            ) : <>
              <Typography variant="body2" fontWeight={900}>Assignment mode</Typography>
              {requiresHomogeneousExpressionDomains && <CreateIssueInfoNote>
                This model requires one common domain for all expert criteria.
              </CreateIssueInfoNote>}
              <Stack direction={{ xs: "column", sm: "row" }} spacing={0.8}>
                <AssignmentModeCard selected={mode === "global"} title="Global domain"
                  description="Use the same domain for every expert criterion" onClick={() => handleModeChange("global")} />
                <AssignmentModeCard selected={mode === "byCriterion"} title="By criterion"
                  description={requiresHomogeneousExpressionDomains ? "Unavailable for this model" : "Choose a domain for each expert criterion"}
                  disabled={requiresHomogeneousExpressionDomains} onClick={() => handleModeChange("byCriterion")} />
              </Stack>
              {mode === "global" ? <Stack direction={{ xs: "column", sm: "row" }} spacing={1} alignItems={{ sm: "center" }}>
                <Typography variant="body2" fontWeight={900}>Common domain</Typography>
                <DomainSelect label="Domain" value={expressionDomainConfig?.globalDomainId} allDomains={allDomains} onChange={updateGlobalDomainId} />
              </Stack> : domainLeaves.map((criterion) => (
                <Stack key={criterion.id} direction={{ xs: "column", sm: "row" }} spacing={1} alignItems={{ sm: "center" }}>
                  <Typography variant="body2" title={criterion.name} fontWeight={900} sx={{ minWidth: { sm: 160 } }}>
                    {getCreateIssueCriterionDisplayName(criterion)}
                  </Typography>
                  <DomainSelect label="Domain" value={assignmentsByCriterion[criterion.name]} allDomains={allDomains}
                    onChange={(id) => updateCriterionDomainId(criterion.name, id)} />
                </Stack>
              ))}
            </>}
          </> : <CreateIssueInfoNote>No preference domains are required.</CreateIssueInfoNote>}
        </Stack>
        <CreateExpressionDomainDialog open={openCreateDomainExpressionDialog} editingDomain={editingDomain}
          onClose={() => setOpenCreateDomainExpressionDialog(false)} />
        <ViewExpressionsDomainDialog open={openViewDomainExpressions} onClose={() => setOpenViewDomainExpressions(false)}
          handleOpenEdit={handleOpenEditDomain} handleDelete={handleDelete} />
      </>
    );
  }

  return (
    <>
      <Stack spacing={1.75} sx={createIssueStepContainerSx}>
        <Stack spacing={1.35}>
          <Stack direction="row" spacing={1.1} alignItems="center" sx={{ minWidth: 0 }}>
            <Avatar sx={getCreateIssueExpressionHeaderIconSx(theme)}>
              <TuneIcon />
            </Avatar>

            <Stack spacing={0.15} sx={{ minWidth: 0 }}>
              <Typography variant="h6">
                Expression domains
              </Typography>
              <Typography variant="caption" sx={{ color: "text.secondary", fontWeight: 850 }}>
                Choose one common scale or assign a scale to each leaf criterion.
              </Typography>
            </Stack>
          </Stack>

          <Stack
            direction={{ xs: "column", sm: "row" }}
            spacing={1}
            alignItems={{ xs: "stretch", sm: "center" }}
          >
            <Button
              variant="outlined"
              startIcon={<AddIcon />}
              onClick={() => handleOpenEditDomain()}
              color="info"
              sx={getCreateIssueExpressionActionBtnSx(theme)}
            >
              Create expression domain
            </Button>

            <Button
              variant="outlined"
              startIcon={<Inventory2OutlinedIcon />}
              onClick={() => setOpenViewDomainExpressions(true)}
              color="info"
              disabled={
                (!Array.isArray(globalDomains) || globalDomains.length === 0) &&
                (!Array.isArray(expressionDomains) || expressionDomains.length === 0)
              }
              sx={getCreateIssueExpressionActionBtnSx(theme)}
            >
              Manage domains
            </Button>
          </Stack>

          {supportedDomainLabels.length > 0 ? (
            <CreateIssueInfoNote>
              Supported domains: {supportedDomainLabels.join(" · ")}
            </CreateIssueInfoNote>
          ) : null}
        </Stack>

        <Divider sx={{ borderColor: alpha(theme.palette.common.white, 0.08) }} />

        {issueDraftId && !issueDraftSynchronized ? (
          ["error", "conflict"].includes(draftStatus?.kind)
            ? <Alert severity="warning" sx={{ py: 0 }}>Save the draft before using current GIS values.</Alert>
            : <CreateIssueInfoNote>Saving draft changes before verifying GIS values…</CreateIssueInfoNote>
        ) : null}
        {issueDraftId && verifiedGisReferences.key === objectiveRequestKey && verifiedGisReferences.status === "loading" ? (
          <Typography variant="caption" color="text.secondary">Verifying published GIS values…</Typography>
        ) : null}
        {issueDraftId && verifiedGisReferences.key === objectiveRequestKey && verifiedGisReferences.status === "error" ? (
          <Alert severity="warning" sx={{ py: 0 }}>GIS values could not be verified. No objective values are shown; expert ratings remain available.</Alert>
        ) : null}
        {issueDraftId && verifiedGisReferences.key === objectiveRequestKey && verifiedGisReferences.status === "stale" ? (
          <Alert severity="warning" sx={{ py: 0 }}>The draft changed in another tab. Reload it to verify the current GIS values.</Alert>
        ) : null}

        {!hasCompatibleDomains ? (
          <Alert severity="warning">
            <Typography component="div" variant="body2" sx={{ fontWeight: 900 }}>
              No compatible expression domains found.
            </Typography>
            <Typography component="div" variant="body2">
              {formatSupportedExpressionDomainRequirement({
                modelName: selectedModel?.displayName || selectedModel?.name,
                supportedExpressionDomains: selectedModel?.supportedExpressionDomains,
              }) ||
                "Create a compatible expression domain or adjust the model selection."}
            </Typography>
          </Alert>
        ) : (
          <Stack spacing={1.45}>
            <Stack spacing={0.75}>
              <Typography variant="body2" sx={{ fontWeight: 950 }}>
                Assignment mode
              </Typography>

              {requiresHomogeneousExpressionDomains ? (
                <CreateIssueInfoNote>
                  This model requires the same expression domain for every leaf criterion.
                </CreateIssueInfoNote>
              ) : null}

              <Stack direction={{ xs: "column", sm: "row" }} spacing={0.8}>
                <AssignmentModeCard
                  selected={mode === "global"}
                  title="Global domain"
                  description="Use the same domain for every leaf criterion"
                  onClick={() => handleModeChange("global")}
                />

                <AssignmentModeCard
                  selected={mode === "byCriterion"}
                  title="By criterion"
                  description={requiresHomogeneousExpressionDomains
                    ? "Unavailable: this model requires one common domain"
                    : "Choose a domain for each leaf criterion"}
                  disabled={requiresHomogeneousExpressionDomains}
                  onClick={() => handleModeChange("byCriterion")}
                />
              </Stack>

              {mode === "global" && hasMixedGisEvaluationModes ? (
                <CreateIssueInfoNote>
                  {requiresHomogeneousExpressionDomains
                    ? "This model requires one domain for every criterion, including objective and expert evaluation."
                    : "One domain applies to both modes. Choose By criterion to use a physical scale for Objective values and a separate expert scale."}
                </CreateIssueInfoNote>
              ) : null}
            </Stack>

            {mode === "global" ? (
              <Fragment>
                <Box
                  sx={{
                    display: "grid",
                    gridTemplateColumns: {
                      xs: "1fr",
                      sm: "max-content 360px",
                      md: "max-content 400px",
                    },
                    columnGap: 1.4,
                    alignItems: "center",
                    width: "fit-content",
                    maxWidth: "100%",
                    p: 1,
                    borderRadius: 2,
                    border: `1px solid ${alpha(theme.palette.common.white, 0.08)}`,
                    background: alpha(theme.palette.common.white, 0.012),
                  }}
                >
                  <Typography variant="body2" sx={{ fontWeight: 950 }}>
                    Common domain
                  </Typography>

                  <DomainSelect
                    label="Domain"
                    value={expressionDomainConfig?.globalDomainId}
                    allDomains={allDomains}
                    onChange={updateGlobalDomainId}
                  />
                </Box>
                {gisLeafCriteria.map((criterion) => (
                  <Stack key={criterion.id} direction={{ xs: "column", sm: "row" }} spacing={1} alignItems={{ sm: "center" }} sx={{ py: 0.25 }}>
                    <Typography variant="body2" title={criterion.name} sx={{ minWidth: { sm: 160 }, fontWeight: 800 }}>{getCreateIssueCriterionDisplayName(criterion)}</Typography>
                    <Stack spacing={0.25} sx={{ minWidth: 0 }}>
                      {renderGisEvaluationSelector(criterion)}
                      {renderGisDomainStatus(criterion)}
                    </Stack>
                  </Stack>
                ))}
              </Fragment>
            ) : (
              <Stack
                sx={{
                  display: "grid",
                  gridTemplateColumns: {
                    xs: "1fr",
                    sm: "minmax(230px, 1fr) minmax(300px, 400px)",
                  },
                  columnGap: 1.4,
                  rowGap: 0.85,
                  alignItems: "center",
                  width: "100%",
                  maxWidth: "100%",
                }}
              >
                {leafCriteria.map((criterion) => (
                  <Fragment key={criterion.id || criterion.name}>
                    {criterion?.gisSource ? (
                      <Stack spacing={0.45} sx={{ minWidth: 0 }}>
                        <Typography variant="body2" title={criterion.name} sx={{ fontWeight: 950, color: "text.primary", minWidth: 0, pr: { sm: 0.5 } }}>
                          {getCreateIssueCriterionDisplayName(criterion)}
                        </Typography>
                        {renderGisEvaluationSelector(criterion)}
                      </Stack>
                    ) : (
                      <Typography variant="body2" sx={{ fontWeight: 950, color: "text.primary", minWidth: 0, pr: { sm: 0.5 } }}>
                        {criterion.name}
                      </Typography>
                    )}

                    <Stack spacing={0.4} sx={{ minWidth: 0 }}>
                      <DomainSelect
                        label="Domain"
                        value={assignmentsByCriterion[criterion.name]}
                        allDomains={allDomains}
                        onChange={(domainId) => updateCriterionDomainId(criterion.name, domainId)}
                      />
                      {criterion?.gisSource
                        ? renderGisDomainStatus(criterion)
                        : null}
                    </Stack>
                  </Fragment>
                ))}
              </Stack>
            )}
          </Stack>
        )}
      </Stack>

      <CreateExpressionDomainDialog
        open={openCreateDomainExpressionDialog}
        editingDomain={editingDomain}
        onClose={() => setOpenCreateDomainExpressionDialog(false)}
      />

      <ViewExpressionsDomainDialog
        open={openViewDomainExpressions}
        onClose={() => setOpenViewDomainExpressions(false)}
        handleOpenEdit={handleOpenEditDomain}
        handleDelete={handleDelete}
      />
    </>
  );
};

export default ExpressionDomainStep;
