import { supportsGisObjectiveValues } from "../../decisionPlugins/evaluations/registry";
import { Fragment, useMemo, useState } from "react";
import {
  Alert,
  Avatar,
  Box,
  Button,
  Divider,
  MenuItem,
  Stack,
  TextField,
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
import { CreateIssueInfoNote } from "../components/CreateIssueInfoNote";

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
  const { allData, expressionDomainConfig, setExpressionDomainConfig } =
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

  const leafCriterionNames = useMemo(
    () => leafCriteria.map((criterion) => criterion?.name).filter(Boolean),
    [leafCriteria]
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
        leafCriteria,
      }),
    [expressionDomainConfig, leafCriteria]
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
      leafCriteria,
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
  const supportsGisAutomation = String(selectedModel?.apiModelKey || "").toLowerCase().includes("topsis")
    && supportsGisObjectiveValues(selectedModel?.evaluationStructureKey);
  const getPublishedGisValues = (criterion) => alternatives.flatMap((alternative) => {
    const source = alternative?.gisSource;
    if (source?.provider !== "cretevalley-gis" || source.publicationId !== criterion?.gisSource?.publicationId) return [];
    return (source.criterionValues || [])
      .filter((cell) => cell?.criterionId === criterion.gisSource.criterionId
        && cell.status === "available"
        && typeof cell.value === "number"
        && Number.isFinite(cell.value))
      .map((cell) => ({ value: cell.value, unit: cell.unit || "" }));
  });
  const getPartialGisValueCount = (criterion) => alternatives.reduce((count, alternative) => {
    const source = alternative?.gisSource;
    if (source?.provider !== "cretevalley-gis" || source.publicationId !== criterion?.gisSource?.publicationId) return count;
    return count + (source.criterionValues || []).filter((cell) => cell?.criterionId === criterion.gisSource.criterionId
      && cell.status === "partial_data" && typeof cell.value === "number" && Number.isFinite(cell.value)).length;
  }, 0);
  const hasGisValuesPendingIssueCreation = supportsGisAutomation && leafCriteria.some((criterion) => criterion?.gisSource
    && getPublishedGisValues(criterion).length === 0
    && getPartialGisValueCount(criterion) === 0);
  const renderGisDomainStatus = (criterion) => {
    if (!criterion?.gisSource) return null;
    const domainId = mode === "global"
      ? expressionDomainConfig?.globalDomainId
      : assignmentsByCriterion[criterion.name];
    const selectedDomain = allDomains.find((domain) => normalizeDomainId(domain?._id || domain?.id) === normalizeDomainId(domainId));
    const values = getPublishedGisValues(criterion);
    const partialCount = getPartialGisValueCount(criterion);
    if (values.length === 0) {
      return partialCount
        ? <Alert severity="info" sx={{ mt: 0.6, py: 0 }}>{partialCount} partial GIS {partialCount === 1 ? "measurement is" : "measurements are"} retained as reference; enter these cells manually.</Alert>
        : null;
    }
    if (!supportsGisAutomation) {
      return <CreateIssueInfoNote sx={{ mt: 0.6 }}>GIS values are retained as references. Automatic cells require TOPSIS with the alternative-criteria matrix.</CreateIssueInfoNote>;
    }
    const minValue = Math.min(...values.map((item) => item.value));
    const maxValue = Math.max(...values.map((item) => item.value));
    let compatibleCount = 0;
    if (selectedDomain?.typeKey === "numericContinuous") {
      for (const item of values) {
        try {
          validateExpressionDomainEvaluation({ value: item.value, expressionDomain: selectedDomain });
          compatibleCount += 1;
        } catch {
          // Out-of-domain measurements stay visible as editable references.
        }
      }
    }
    const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
    const unit = values.find((item) => item.unit)?.unit || "";
    const range = `${number.format(minValue)}–${number.format(maxValue)}${unit ? ` ${unit}` : ""}`;
    const message = selectedDomain?.typeKey === "numericContinuous"
      ? `${compatibleCount}/${values.length} available GIS values fit the selected numeric domain. The published range is ${range}. Values outside it remain editable references; choose a domain covering the physical values to automate those cells.`
      : `${values.length} GIS values are available (${range}). Choose a numeric continuous domain covering these physical values to automate compatible cells; other values remain editable references.`;
    return compatibleCount === values.length
      ? <CreateIssueInfoNote sx={{ mt: 0.6 }}>{message}</CreateIssueInfoNote>
      : <Alert severity="warning" sx={{ mt: 0.6, py: 0 }}>{message}</Alert>;
  };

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
            <Box
              sx={{
                gap: 1,
                width: { xs: "100%", sm: "fit-content" },
                maxWidth: "100%",
                p: 1,
                borderRadius: 2,
                border: `1px solid ${alpha(theme.palette.info.main, 0.18)}`,
                background: alpha(theme.palette.info.main, 0.045),
              }}
            >
              <Stack direction="row" spacing={1} alignItems="center">
                <InfoOutlinedIcon
                  sx={{
                    flexShrink: 0,
                    fontSize: 18,
                    color: alpha(theme.palette.info.main, 0.85),
                  }}
                />
                <Typography variant="caption" sx={{ fontWeight: 950 }}>
                  Selected model supports
                </Typography>
              </Stack>

              <Stack
                direction="row"
                spacing={0.6}
                useFlexGap
                flexWrap="wrap"
                justifyContent="flex-start"
                sx={{ mt: 0.45 }}
              >
                {supportedDomainLabels.map((label) => (
                  <Box
                    key={label}
                    component="span"
                    sx={{
                      px: 0.75,
                      py: 0.3,
                      borderRadius: 1.25,
                      border: `1px solid ${alpha(theme.palette.info.main, 0.22)}`,
                      background: alpha(theme.palette.info.main, 0.07),
                      color: "text.secondary",
                      fontSize: "0.72rem",
                      fontWeight: 800,
                      lineHeight: 1.35,
                    }}
                  >
                    {label}
                  </Box>
                ))}
              </Stack>
            </Box>
          ) : null}
        </Stack>

        <Divider sx={{ borderColor: alpha(theme.palette.common.white, 0.08) }} />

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

              {hasGisValuesPendingIssueCreation ? (
                <CreateIssueInfoNote>
                  GIS values are checked against the selected domain when the Issue is created. Missing or incompatible cells remain editable.
                </CreateIssueInfoNote>
              ) : null}
            </Stack>

            {mode === "global" ? (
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

                <Stack spacing={0.4}>
                  <DomainSelect
                    label="Domain"
                    value={expressionDomainConfig?.globalDomainId}
                    allDomains={allDomains}
                    onChange={updateGlobalDomainId}
                  />
                  {leafCriteria.filter((criterion) => criterion?.gisSource).map((criterion) => (
                    <Box key={criterion.id}>{renderGisDomainStatus(criterion)}</Box>
                  ))}
                </Stack>
              </Box>
            ) : (
              <Stack
                sx={{
                  display: "grid",
                  gridTemplateColumns: {
                    xs: "1fr",
                    sm: "max-content 360px",
                    md: "max-content 400px",
                  },
                  columnGap: 1.4,
                  rowGap: 0.85,
                  alignItems: "center",
                  width: "fit-content",
                  maxWidth: "100%",
                }}
              >
                {leafCriterionNames.map((criterionName) => (
                  <Fragment key={criterionName}>
                    <Typography
                      variant="body2"
                      sx={{
                        fontWeight: 950,
                        color: "text.primary",
                        minWidth: 0,
                        pr: { sm: 0.5 },
                      }}
                    >
                      {criterionName}
                    </Typography>

                    <Stack spacing={0.4}>
                      <DomainSelect
                        label="Domain"
                        value={assignmentsByCriterion[criterionName]}
                        allDomains={allDomains}
                        onChange={(domainId) => updateCriterionDomainId(criterionName, domainId)}
                      />
                      {leafCriteria.find((criterion) => criterion.name === criterionName)?.gisSource
                        ? renderGisDomainStatus(leafCriteria.find((criterion) => criterion.name === criterionName))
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
