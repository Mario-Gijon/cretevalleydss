import { useId, useMemo, useState } from "react";
import {
  Button,
  TextField,
  List,
  Collapse,
  Stack,
  Divider,
  DialogContent,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Typography,
  Checkbox,
  FormControlLabel,
  Dialog,
  DialogTitle,
  DialogActions,
} from "@mui/material";
import { TransitionGroup } from "react-transition-group";
import AddIcon from "@mui/icons-material/Add";
import CancelOutlinedIcon from "@mui/icons-material/CancelOutlined";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import AccountTreeOutlinedIcon from "@mui/icons-material/AccountTreeOutlined";
import { useTheme } from "@mui/material/styles";

import {
  countLeafCriteria,
  getLeafCriteria,
  removeCriteriaItemRecursively,
  validateCriterion,
} from "../../../utils/criteria.utils";
import { CriteriaItem } from "./components/CriteriaItem";
import { useSnackbarAlertContext } from "../../../context/snackbarAlert/snackbarAlert.context";
import { GlassDialog } from "../../../components/StyledComponents/GlassDialog";
import { ConfirmationDialog } from "../../../components/StyledComponents/ConfirmationDialog";
import EmptyState from "../../../components/StyledComponents/EmptyState";
import { useCreateIssueContext } from "../context/createIssue.context";
import {
  createIssueStepContainerSx,
  getCreateIssueSoftTopAuroraDialogPaperSx,
  getCreateIssueRowDividerSx,
  getCreateIssueStepEmptyStateSx,
  getCreateIssueStepScrollableSx,
} from "../styles/createIssueStep.styles";
import {
  isFuzzyCriteriaWeightModel,
  modelUsesCriteriaWeights,
  resolveFuzzyCriteriaWeightValueCount,
} from "../logic/createIssueCriteriaWeighting";
import { buildCreateIssueCriterionId } from "../logic/createIssueCriterionIds";
import {
  CRITERIA_WEIGHTING_MODES,
  normalizeMode,
} from "../logic/createIssueCriteriaWeightingModes";
import { resolveAssignedDomainIds } from "../logic/createIssueAssignedDomains";
import { useIssuesDataContext } from "../../../context/issues/issues.context";
import { CriteriaWeightingPanel } from "./components/CriteriaWeightingPanel";
import { CreateIssueInfoNote } from "../components/CreateIssueInfoNote";
import { DECISION_INPUT_VERSION, setDecisionModes } from "../logic/createIssueDecisionInput";
import { ObjectiveVerificationNotice } from "../objectiveValues/ObjectiveCriterionStatus";

const WEIGHT_SUM_TOLERANCE = 0.01;
const EMPTY_WEIGHTS_BY_CRITERION = Object.freeze({});
const isGisCriterion = (item) => item?.gisSource?.provider === "cretevalley-gis"
  && Boolean(item.gisSource.publicationId && item.gisSource.criterionId);

const collectGisCriterionKeys = (items, result = new Set()) => {
  for (const item of items || []) {
    if (isGisCriterion(item)) result.add(`${item.gisSource.publicationId}:${item.gisSource.criterionId}`);
    collectGisCriterionKeys(item?.children, result);
  }
  return result;
};

const applyTypeToBranch = (criterion, type) => ({
  ...criterion,
  type,
  children: Array.isArray(criterion?.children)
    ? criterion.children.map((child) => applyTypeToBranch(child, type))
    : [],
});

const updateCriterionWithInheritance = ({
  items,
  editingCriterion,
  nextName,
  nextDescription,
  nextType,
  showCriterionTypes,
  isRootCriterion,
}) => {
  const visit = (nodes) =>
    nodes.map((node) => {
      if (node?.id === editingCriterion?.id) {
        if (showCriterionTypes && isRootCriterion) {
          const typedBranch = applyTypeToBranch(node, nextType);
          return {
            ...typedBranch,
            name: nextName,
            description: nextDescription,
          };
        }

        return {
          ...node,
          name: nextName,
          description: nextDescription,
        };
      }

      const children = Array.isArray(node?.children) ? node.children : [];
      if (children.length > 0) {
        return {
          ...node,
          children: visit(children),
        };
      }

      return node;
    });

  return visit(Array.isArray(items) ? items : []);
};

export const CriteriaStep = () => {
  const theme = useTheme();
  const { showSnackbarAlert } = useSnackbarAlertContext();
  const { globalDomains, expressionDomains } = useIssuesDataContext();
  const {
    criteria,
    setCriteria,
    selectedModel,
    criteriaWeightingConfig,
    setCriteriaWeightingConfig,
    setDefaultModelParams,
    expressionDomainConfig,
    alternatives,
    inputContractVersion,
    objectiveReviewEnabled,
    enableObjectiveReview,
    restoreLegacyObjectiveReview,
    canRestoreLegacyObjectiveReview,
    objectiveCompatibility = { reports: [], status: "idle" },
  } = useCreateIssueContext();
  const decisionInput = inputContractVersion === DECISION_INPUT_VERSION;
  const [reviewAction, setReviewAction] = useState(null);

  const isMultiCriteria = selectedModel?.isMultiCriteria;
  const showCriterionTypes = selectedModel?.usesCriterionTypes === true;
  const showCriteriaWeighting = modelUsesCriteriaWeights(selectedModel);
  const isFuzzyModel = isFuzzyCriteriaWeightModel(selectedModel);

  const [inputValue, setInputValue] = useState("");
  const [inputDescription, setInputDescription] = useState("");
  const [inputError, setInputError] = useState("");
  const criterionTypeLabelId = useId();
  const criterionTypeSelectId = useId();

  const [openDialog, setOpenDialog] = useState(false);
  const [selectedParent, setSelectedParent] = useState(null);

  const [childInputValue, setChildInputValue] = useState("");
  const [childInputDescription, setChildInputDescription] = useState("");
  const [childInputError, setChildInputError] = useState(false);

  const [openItems, setOpenItems] = useState({});
  const [selectedType, setSelectedType] = useState("benefit");

  const [editingCriterion, setEditingCriterion] = useState(null);
  const [editCriterionValue, setEditCriterionValue] = useState("");
  const [editCriterionType, setEditCriterionType] = useState("benefit");
  const [editCriterionDescription, setEditCriterionDescription] = useState("");
  const [editBlur, setEditBlur] = useState(true);
  const [editCriterionError, setEditCriterionError] = useState("");
  const [openRemoveCriterionDialog, setOpenRemoveCriterionDialog] = useState(false);
  const [criterionToRemove, setCriterionToRemove] = useState(null);

  const reversed = useMemo(() => criteria.slice().reverse(), [criteria]);
  const leafCount = useMemo(() => countLeafCriteria(criteria), [criteria]);
  const leafCriteria = useMemo(() => getLeafCriteria(criteria), [criteria]);
  const gisLeaves = leafCriteria.filter(isGisCriterion);
  const changeModes = (modes) => setCriteria((previous) => setDecisionModes(previous, modes));
  const bulkObjectiveIds = objectiveCompatibility.reports
    .filter((report) => report.objectiveOption?.bulkModelCompatible && gisLeaves.some((leaf) => leaf.id === report.criterionId))
    .map((report) => report.criterionId);
  const gisCriterionCandidates = useMemo(() => {
    const candidates = new Map();
    for (const alternative of alternatives || []) {
      const source = alternative?.gisSource;
      if (source?.provider !== "cretevalley-gis") continue;
      for (const value of source.criterionValues || []) {
        if (!value?.criterionId) continue;
        const key = `${source.publicationId}:${value.criterionId}`;
        const candidate = candidates.get(key) || {
          key,
          publicationId: source.publicationId,
          criterionId: value.criterionId,
          name: value.name || value.criterionId,
          description: value.description || "",
          unit: value.unit || "",
          definitionAvailable: value.definitionAvailable !== false,
          available: 0,
          partial: 0,
          alternativeCount: alternatives.length,
        };
        if (value.status === "available" && typeof value.value === "number" && Number.isFinite(value.value)) {
          candidate.available += 1;
        } else if (value.status === "partial_data" && typeof value.value === "number" && Number.isFinite(value.value)) {
          candidate.partial += 1;
        }
        candidates.set(key, candidate);
      }
    }
    return [...candidates.values()];
  }, [alternatives]);
  const selectedGisCriterionKeys = useMemo(() => collectGisCriterionKeys(criteria), [criteria]);
  const leafCriterionItems = useMemo(
    () =>
      leafCriteria
        .map((criterion) => ({
          id:
            typeof criterion?.id === "string"
              ? criterion.id.trim()
              : "",
          name: criterion?.name,
        }))
        .filter((criterion) => criterion.id && criterion.name),
    [leafCriteria]
  );
  const isSingleCriterion = leafCriterionItems.length === 1;

  const assignedDomainIds = useMemo(
    () =>
      resolveAssignedDomainIds({
        expressionDomainConfig,
        leafCriteria,
      }),
    [expressionDomainConfig, leafCriteria]
  );
  const assignedDomains = useMemo(() => {
    const domainById = new Map(
      [
        ...(Array.isArray(globalDomains) ? globalDomains : []),
        ...(Array.isArray(expressionDomains) ? expressionDomains : []),
      ]
        .map((domain) => [String(domain?.id || domain?._id || "").trim(), domain])
        .filter(([id]) => id.length > 0)
    );

    return assignedDomainIds
      .map((domainId) => domainById.get(domainId))
      .filter(Boolean);
  }, [assignedDomainIds, expressionDomains, globalDomains]);
  const fuzzyValueCount = isFuzzyModel
    ? resolveFuzzyCriteriaWeightValueCount(assignedDomains)
    : null;

  const mode = normalizeMode(criteriaWeightingConfig?.mode);
  const weightsByCriterion =
    criteriaWeightingConfig?.payload?.weightsByCriterion ||
    EMPTY_WEIGHTS_BY_CRITERION;

  let creatorWeightMode = null;
  if (
    showCriteriaWeighting &&
    mode === CRITERIA_WEIGHTING_MODES.CREATOR_MANUAL
  ) {
    creatorWeightMode = "manual";
  } else if (
    showCriteriaWeighting &&
    isFuzzyModel &&
    mode === CRITERIA_WEIGHTING_MODES.CREATOR_FUZZY
  ) {
    creatorWeightMode = "fuzzy";
  }

  const manualWeightStatus = useMemo(() => {
    if (creatorWeightMode !== "manual") return null;

    const values = leafCriterionItems.map((criterion) =>
      Number(weightsByCriterion?.[criterion.id])
    );

    const allNumeric = values.every((value) => Number.isFinite(value));
    if (!allNumeric) {
      return {
        valid: false,
        total: null,
        label: "Weights sum: incomplete · must be 1",
      };
    }

    const total = values.reduce((sum, value) => sum + value, 0);
    const valid = Math.abs(total - 1) <= WEIGHT_SUM_TOLERANCE;

    return {
      valid,
      total,
      label: valid
        ? `Weights sum: ${total.toFixed(4)}`
        : `Weights sum: ${total.toFixed(4)} · must be 1`,
    };
  }, [creatorWeightMode, leafCriterionItems, weightsByCriterion]);


  const updateWeightsConfigFromUser = (nextConfig) => {
    if (typeof setDefaultModelParams === "function") {
      setDefaultModelParams(false);
    }
    setCriteriaWeightingConfig?.(nextConfig);
  };

  const handleManualWeightChange = (criterionId, value) => {
    updateWeightsConfigFromUser({
      ...(criteriaWeightingConfig || {}),
      payload: {
        ...(criteriaWeightingConfig?.payload || {}),
        weightsByCriterion: {
          ...(criteriaWeightingConfig?.payload?.weightsByCriterion || {}),
          [criterionId]: value === "" ? "" : value,
        },
      },
    });
  };


  const handleFuzzyWeightChange = (criterionId, nextVector) => {
    updateWeightsConfigFromUser({
      ...(criteriaWeightingConfig || {}),
      payload: {
        ...(criteriaWeightingConfig?.payload || {}),
        weightsByCriterion: {
          ...(criteriaWeightingConfig?.payload?.weightsByCriterion || {}),
          [criterionId]: nextVector,
        },
      },
    });
  };

  const handleEditCriterion = (item) => {
    if (isGisCriterion(item)) return;
    setEditingCriterion(item);
    setEditCriterionValue(item.name);
    setEditCriterionDescription(item.description || "");
    setEditCriterionType(item.type || "benefit");
  };

  const handleSaveCriterionEdit = () => {
    if (!editingCriterion || isGisCriterion(editingCriterion)) return;
    const error = validateCriterion(editCriterionValue, criteria, editingCriterion);
    if (error) {
      setEditCriterionError(error);
      return;
    }

    const trimmedName = editCriterionValue.trim();
    const isRootCriterion = (criteria || []).some(
      (criterion) => criterion?.id === editingCriterion?.id
    );

    setCriteria((previous) =>
      updateCriterionWithInheritance({
        items: previous,
        editingCriterion,
        nextName: trimmedName,
        nextDescription: editCriterionDescription,
        nextType: editCriterionType || "benefit",
        showCriterionTypes,
        isRootCriterion,
      })
    );

    setEditingCriterion(null);
    setEditCriterionError("");
    setEditBlur(true);
  };

  const handleGisCriterionTypeChange = (item, type) => {
    if (!isGisCriterion(item) || !["benefit", "cost"].includes(type)) return;
    setCriteria((previous) => previous.map((criterion) => (
      criterion.id === item.id ? applyTypeToBranch(criterion, type) : criterion
    )));
  };

  const handleCancelCriterionEdit = () => {
    setEditingCriterion(null);
    setEditCriterionValue("");
    setEditCriterionDescription("");
    setEditCriterionType("benefit");
    setEditCriterionError("");
    setEditBlur(true);
  };

  const handleAddCriteria = () => {
    if (!inputValue.trim()) return;

    if (!isMultiCriteria) {
      const leaves = countLeafCriteria(criteria);
      if (leaves >= 1) {
        showSnackbarAlert("This model only allows one leaf criterion", "warning");
        return;
      }
    }

    const error = validateCriterion(inputValue, criteria);
    if (error) {
      setInputError(error);
      return;
    }

    setCriteria((previous) => [
      ...previous,
      {
        id: buildCreateIssueCriterionId(),
        name: inputValue.trim(),
        description: inputDescription,
        type: showCriterionTypes ? selectedType : "benefit",
        children: [],
      },
    ]);
    setInputValue("");
    setInputDescription("");
    setInputError(false);
  };

  const handleToggleGisCriterion = (candidate, checked) => {
    if (!checked) {
      setCriteria((previous) => previous.flatMap((node) => {
        if (node.gisSource?.publicationId === candidate.publicationId
          && node.gisSource?.criterionId === candidate.criterionId) return [];
        const removeFromChildren = (children) => children.flatMap((child) => {
          if (child.gisSource?.publicationId === candidate.publicationId
            && child.gisSource?.criterionId === candidate.criterionId) return [];
          return [{ ...child, children: removeFromChildren(child.children || []) }];
        });
        return [{ ...node, children: removeFromChildren(node.children || []) }];
      }));
      return;
    }
    if (!isMultiCriteria && countLeafCriteria(criteria) >= 1) {
      showSnackbarAlert("This model only allows one leaf criterion", "warning");
      return;
    }
    const error = validateCriterion(candidate.name, criteria);
    if (error) {
      showSnackbarAlert(error, "warning");
      return;
    }
    setCriteria((previous) => [...previous, {
      id: buildCreateIssueCriterionId(),
      name: candidate.name,
      description: candidate.description,
      type: selectedType || "benefit",
      children: [],
      ...(decisionInput ? { evaluationMode: "expert" } : { gisEvaluationMode: "objective" }),
      gisSource: {
        provider: "cretevalley-gis",
        publicationId: candidate.publicationId,
        criterionId: candidate.criterionId,
      },
    }]);
  };

  const handleAskRemoveCriteria = (item) => {
    setCriterionToRemove(item);
    setOpenRemoveCriterionDialog(true);
  };

  const handleCancelRemoveCriteria = () => {
    setOpenRemoveCriterionDialog(false);
    setCriterionToRemove(null);
  };

  const handleConfirmRemoveCriteria = () => {
    if (!criterionToRemove) return;

    setCriteria((previous) => removeCriteriaItemRecursively(previous, criterionToRemove));
    handleCancelRemoveCriteria();
  };

  const handleToggle = (itemId) => {
    setOpenItems((previous) => ({ ...previous, [itemId]: !previous[itemId] }));
  };

  const handleAddChild = () => {
    if (!childInputValue.trim()) return;

    if (!isMultiCriteria) {
      const tempCriteria = JSON.parse(JSON.stringify(criteria));

      const addChildSim = (items) =>
        items.map((item) => {
          if (item.id === selectedParent.id) {
            return {
              ...item,
              children: [
                ...item.children,
                {
                  id: buildCreateIssueCriterionId(),
                  name: childInputValue.trim(),
                  description: childInputDescription,
                  type: selectedParent?.type || "benefit",
                  children: [],
                },
              ],
            };
          }

          if (item.children?.length) {
            return { ...item, children: addChildSim(item.children) };
          }

          return item;
        });

      const simulated = addChildSim(tempCriteria);
      const leavesAfter = countLeafCriteria(simulated);
      if (leavesAfter > 1) {
        showSnackbarAlert("This model only allows one leaf criterion", "warning");
        return;
      }
    }

    const error = validateCriterion(childInputValue, criteria);
    if (error) {
      setChildInputError(error);
      return;
    }

    const addChild = (items) =>
      items.map((item) => {
        if (item.id === selectedParent.id) {
          return {
            ...item,
            children: [
              ...item.children,
              {
                id: buildCreateIssueCriterionId(),
                name: childInputValue.trim(),
                description: childInputDescription,
                type: selectedParent?.type || "benefit",
                children: [],
              },
            ],
          };
        }

        if (item.children?.length) {
          return { ...item, children: addChild(item.children) };
        }

        return item;
      });

    setCriteria((previous) => addChild(previous));
    setChildInputValue("");
    setChildInputDescription("");
    setChildInputError(false);
    setOpenDialog(false);
  };

  return (
    <Stack spacing={1.5} sx={createIssueStepContainerSx}>
      <Stack spacing={0.25}>
        <Typography variant="h6">
          Criteria
        </Typography>
        <Typography variant="caption" sx={{ color: "text.secondary", fontWeight: 900 }}>
          {leafCount} leaf criteria • You can nest with child criteria
        </Typography>
      </Stack>

      {objectiveReviewEnabled && (
        <Stack spacing={0.6}>
          <Button size="small" variant="outlined" sx={{ alignSelf: "flex-start" }}
            onClick={() => setReviewAction(decisionInput ? "restore" : "enable")}
            disabled={decisionInput && !canRestoreLegacyObjectiveReview}>
            {decisionInput ? "Restore legacy configuration" : "Review objective configuration"}
          </Button>
          {decisionInput && <CreateIssueInfoNote>Local review of decision input version 2. Issue creation is disabled.</CreateIssueInfoNote>}
        </Stack>
      )}
      <Dialog open={Boolean(reviewAction)} onClose={() => setReviewAction(null)} maxWidth="xs" fullWidth>
        <DialogTitle>{reviewAction === "restore" ? "Restore legacy configuration?" : "Review objective configuration?"}</DialogTitle>
        <DialogContent>
          <Typography variant="body2">
            {reviewAction === "restore"
              ? "This restores the original criteria and domain assignments. Changes to criteria and domains made during review will be replaced."
              : "The current criteria and domains will be saved for restoration. The draft will use version 2 during local review. Final issue creation remains disabled."}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setReviewAction(null)}>Cancel</Button>
          <Button onClick={() => {
            if (reviewAction === "restore") restoreLegacyObjectiveReview();
            else enableObjectiveReview();
            setReviewAction(null);
          }}>{reviewAction === "restore" ? "Restore" : "Enable review"}</Button>
        </DialogActions>
      </Dialog>

      {gisCriterionCandidates.length > 0 ? (
        <Stack spacing={0.5}>
          <Typography variant="subtitle2">{decisionInput ? "GIS criteria" : "GIS objective criteria"}</Typography>
          <Typography variant="caption" color="text.secondary">
            Select published measurements to include them in the existing criterion tree. You can still add manual criteria.
          </Typography>
          {gisCriterionCandidates.map((candidate) => {
            const checked = selectedGisCriterionKeys.has(candidate.key);
            const missingCount = Math.max(0, candidate.alternativeCount - candidate.available - candidate.partial);
            return (
              <FormControlLabel
                key={candidate.key}
                control={<Checkbox size="small" checked={checked} onChange={(event) => handleToggleGisCriterion(candidate, event.target.checked)} />}
                label={(
                  <Stack spacing={0}>
                    <Typography variant="body2">{candidate.name}{candidate.unit ? ` (${candidate.unit})` : ""}</Typography>
                    <Typography variant="caption" color="text.secondary">
                      {candidate.available}/{candidate.alternativeCount} complete
                      {candidate.partial ? ` · ${candidate.partial} partial; reference only` : ""}
                      {missingCount ? ` · ${missingCount} unavailable${decisionInput ? "" : "; manual entry"}` : ""}
                      {!candidate.definitionAvailable ? " · definition unavailable in publication" : ""}
                    </Typography>
                  </Stack>
                )}
                sx={{ alignItems: "flex-start", mx: 0, py: 0.25 }}
              />
            );
          })}
          {decisionInput ? (
            <Stack spacing={0.6}>
              <Stack direction="row" spacing={0.6} flexWrap="wrap">
                <Button size="small" variant="outlined"
                  disabled={!bulkObjectiveIds.length}
                  onClick={() => changeModes(new Map(bulkObjectiveIds.map((id) => [id, "objective"])))}>
                  Objective for compatible GIS criteria
                </Button>
                <Button size="small" variant="outlined" disabled={!gisLeaves.length}
                  onClick={() => changeModes(new Map(gisLeaves.map((leaf) => [leaf.id, "expert"])))}>
                  Expert for GIS criteria
                </Button>
              </Stack>
              <ObjectiveVerificationNotice verification={objectiveCompatibility} />
            </Stack>
          ) : <CreateIssueInfoNote>
            GIS values are verified by the DSS. Automatic entry is currently limited to TOPSIS with a compatible numeric continuous domain.
          </CreateIssueInfoNote>}
        </Stack>
      ) : null}

      {showCriteriaWeighting ? (
        <CriteriaWeightingPanel
          selectedModel={selectedModel}
          criteria={criteria}
          criteriaWeightingConfig={criteriaWeightingConfig}
          setCriteriaWeightingConfig={setCriteriaWeightingConfig}
          setDefaultModelParams={setDefaultModelParams}
          expressionDomainConfig={expressionDomainConfig}
        />
      ) : null}

      <Stack spacing={0.75}>
        <Stack direction={{ xs: "column", sm: "row" }} spacing={1.25} alignItems="stretch">
          <TextField
          variant="outlined"
          placeholder="Criterion"
          autoComplete="off"
          size="small"
          value={inputValue}
          onChange={(event) => {
            setInputValue(event.target.value);
            setInputError(false);
          }}
          onKeyDown={(event) => event.key === "Enter" && handleAddCriteria()}
          error={Boolean(inputError)}
          helperText={inputError}
          color="secondary"
          inputProps={{ maxLength: 60 }}
            fullWidth
            sx={{ flex: 1 }}
          />

          {showCriterionTypes ? (
            <FormControl variant="outlined" size="small" color="secondary" fullWidth sx={{ minWidth: { sm: 140, md: 140 }, flex: { sm: "0 0 140px" } }}>
              <InputLabel id={criterionTypeLabelId} color="secondary">Type</InputLabel>
              <Select
                id={criterionTypeSelectId}
                labelId={criterionTypeLabelId}
                value={selectedType}
                onChange={(event) => setSelectedType(event.target.value)}
                label="Type" color="secondary" fullWidth
              >
                <MenuItem value="benefit">Benefit</MenuItem>
                <MenuItem value="cost">Cost</MenuItem>
              </Select>
            </FormControl>
          ) : null}

          <Button
            startIcon={<AddIcon />} color="info" variant="outlined"
            onClick={handleAddCriteria} disabled={!inputValue.trim()}
            sx={{ width: { xs: "100%", sm: "auto" }, alignSelf: { sm: "flex-start" } }}
          >Add</Button>
        </Stack>

        <TextField
          variant="outlined"
          placeholder="Optional description"
          size="small"
          multiline
          minRows={2}
          maxRows={5}
          value={inputDescription}
          onChange={(event) => setInputDescription(event.target.value)}
          color="secondary"
          inputProps={{ maxLength: 500 }}
          helperText={`${inputDescription.length} / 500`}
          fullWidth
        />
      </Stack>

      {criteria.length === 0 ? (
        <EmptyState icon={<AccountTreeOutlinedIcon fontSize="large" />} title="No criteria yet" description="Add at least one leaf criterion to continue." sx={getCreateIssueStepEmptyStateSx(theme)} />
      ) : (
        <List
          disablePadding
          sx={{
            ...getCreateIssueStepScrollableSx(theme, "52vh"),
            overflow: "hidden",
            overflowY: "auto",
            minHeight: 0,
          }}
        >
          <TransitionGroup>
            {reversed.map((item, index) => (
              <Collapse key={item.id}>
                <CriteriaItem
                  item={item}
                  editingCriterion={editingCriterion}
                  editCriterionValue={editCriterionValue}
                  setEditCriterionValue={setEditCriterionValue}
                  editCriterionDescription={editCriterionDescription}
                  setEditCriterionDescription={setEditCriterionDescription}
                  editBlur={editBlur}
                  handleSaveCriterionEdit={handleSaveCriterionEdit}
                  handleCancelCriterionEdit={handleCancelCriterionEdit}
                  editCriterionError={editCriterionError}
                  editCriterionType={editCriterionType}
                  setEditCriterionType={setEditCriterionType}
                  setEditBlur={setEditBlur}
                  handleEditCriterion={handleEditCriterion}
                  handleToggle={handleToggle}
                  openItems={openItems}
                  setSelectedParent={setSelectedParent}
                  handleRemoveCriteria={handleAskRemoveCriteria}
                  setOpenDialog={setOpenDialog}
                  showCriterionTypes={showCriterionTypes}
                  creatorWeightMode={creatorWeightMode}
                  isSingleCriterion={isSingleCriterion}
                  fuzzyValueCount={fuzzyValueCount}
                  weightsByCriterion={weightsByCriterion}
                  onManualWeightChange={handleManualWeightChange}
                  onFuzzyVectorChange={handleFuzzyWeightChange}
                  onGisTypeChange={handleGisCriterionTypeChange}
                  decisionInput={decisionInput ? {
                    verification: objectiveCompatibility, alternatives,
                    onModeChange: (id, value) => changeModes(new Map([[id, value]])),
                  } : null}
                />
                {index !== reversed.length - 1 ? (
                  <Divider sx={getCreateIssueRowDividerSx(theme)} />
                ) : null}
              </Collapse>
            ))}
          </TransitionGroup>
        </List>
      )}

      {manualWeightStatus ? (
        <Typography
          variant="caption"
          sx={{ color: manualWeightStatus.valid ? "text.secondary" : "error.main", fontWeight: 800 }}
        >
          {manualWeightStatus.label}
        </Typography>
      ) : null}

      <GlassDialog
        open={openDialog}
        onClose={() => setOpenDialog(false)}
        maxWidth="xs"
        fullWidth
        PaperProps={{ sx: getCreateIssueSoftTopAuroraDialogPaperSx(theme) }}
      >
        <DialogContent sx={{ pt: 2, pb: 1.6 }}>
          <Stack spacing={2}>
            <Stack spacing={2.5}>
              <Stack spacing={0.5}>
                <Typography variant="h6" component="h2">
                  Add child criterion
                </Typography>
                {selectedParent?.name ? (
                  <Typography variant="caption" sx={{ color: "text.secondary" }}>
                    Parent: {selectedParent.name}
                  </Typography>
                ) : null}
              </Stack>

              {isGisCriterion(selectedParent) && !(selectedParent.children || []).length ? (
                <CreateIssueInfoNote>
                  This GIS criterion will become a group. Its published value stays in the draft but will no longer be evaluated as a leaf.
                </CreateIssueInfoNote>
              ) : null}

              <TextField
                color="secondary"
                variant="outlined"
                size="small"
                label="Child name"
                value={childInputValue}
                onChange={(event) => {
                  setChildInputValue(event.target.value);
                  setChildInputError(false);
                }}
                onKeyDown={(event) => event.key === "Enter" && handleAddChild()}
                fullWidth
                autoFocus
                error={Boolean(childInputError)}
                helperText={childInputError}
                inputProps={{ maxLength: 60 }}
              />
              <TextField
                color="secondary"
                variant="outlined"
                size="small"
                label="Optional description"
                value={childInputDescription}
                onChange={(event) => setChildInputDescription(event.target.value)}
                multiline
                minRows={2}
                maxRows={5}
                fullWidth
                inputProps={{ maxLength: 500 }}
                helperText={`${childInputDescription.length} / 500`}
              />
            </Stack>

            <Stack direction="row" justifyContent="flex-end" spacing={0.4}>
              <Button variant="text" color="warning" startIcon={<CancelOutlinedIcon />} onClick={() => setOpenDialog(false)}>
                Cancel
              </Button>
              <Button
                variant="text"
                color="info"
                onClick={handleAddChild}
                disabled={!childInputValue.trim()}
                startIcon={<AddIcon />}
              >
                Add
              </Button>
            </Stack>
          </Stack>
        </DialogContent>
      </GlassDialog>

      <ConfirmationDialog
        open={openRemoveCriterionDialog}
        onClose={handleCancelRemoveCriteria}
        tone="error"
        headerIcon={<DeleteOutlineIcon />}
        title="Delete criterion?"
        subtitle={
          criterionToRemove?.name
            ? `Are you sure you want to delete "${criterionToRemove.name}"?`
            : "Are you sure you want to delete this criterion?"
        }
        actions={[
          {
            id: "cancel-delete-criterion",
            label: "Cancel",
            color: "secondary",
            icon: <CancelOutlinedIcon />,
            iconOnly: true,
            ariaLabel: "Cancel criterion deletion",
            tooltip: "Cancel",
            onClick: handleCancelRemoveCriteria,
          },
          {
            id: "confirm-delete-criterion",
            label: "Delete criterion",
            color: "error",
            icon: <DeleteOutlineIcon />,
            onClick: handleConfirmRemoveCriteria,
            autoFocus: true,
          },
        ]}
        maxWidth="xs"
        fullWidth
      />
    </Stack>
  );
};

export default CriteriaStep;
