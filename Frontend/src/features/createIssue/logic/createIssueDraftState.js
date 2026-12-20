import { isPlainObject } from "../../../utils/common/objects";
import dayjs from "dayjs";

export const CREATE_ISSUE_DRAFT_VERSION = 1;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const EMPTY_EXPRESSION_DOMAIN_CONFIG = {
  mode: "global",
  globalDomainId: "",
};

// Older drafts may contain a preview. Only the original preferences are restored.
const restoreCriteriaWeightingPreferences = (config) => {
  if (!isPlainObject(config)) return null;
  const preferences = { ...config };
  delete preferences.creatorWeightingApplication;
  return preferences;
};

const hasStableModelIdentity = (model) =>
  isPlainObject(model) &&
  [model._id, model.id, model.apiModelKey].some(
    (value) => typeof value === "string" && value.trim() !== ""
  );

const removeStoredCreateIssueData = (storageKey) => {
  try {
    localStorage.removeItem(storageKey);
  } catch {
    // Storage can be unavailable or read-only; the draft is already unusable.
  }
};

const normalizeCurrentCreateIssueDraft = (draft) => {
  if (
    !isPlainObject(draft) ||
    draft.draftVersion !== CREATE_ISSUE_DRAFT_VERSION ||
    (draft.selectedModel !== null &&
      draft.selectedModel !== undefined &&
      !hasStableModelIdentity(draft.selectedModel))
  ) {
    return null;
  }

  return {
    draftVersion: CREATE_ISSUE_DRAFT_VERSION,
    ...(Object.hasOwn(draft, "inputContractVersion") ? { inputContractVersion: draft.inputContractVersion } : {}),
    ...(Object.hasOwn(draft, "legacyObjectiveReview") ? { legacyObjectiveReview: draft.legacyObjectiveReview } : {}),
    ...(Object.hasOwn(draft, "objectiveDomainMemory") ? { objectiveDomainMemory: draft.objectiveDomainMemory } : {}),
    ...(UUID_RE.test(draft.gisDraftContextId || "") && { gisDraftContextId: draft.gisDraftContextId }),
    activeStep:
      Number.isInteger(draft.activeStep) && draft.activeStep >= 0
        ? draft.activeStep
        : 0,
    completed: isPlainObject(draft.completed) ? draft.completed : {},
    selectedModel: draft.selectedModel || null,
    showConsensusModels: draft.showConsensusModels === true,
    isConsensus: draft.isConsensus === true,
    alternatives: Array.isArray(draft.alternatives) ? draft.alternatives : [],
    criteria: Array.isArray(draft.criteria) ? draft.criteria : [],
    addedExperts: Array.isArray(draft.addedExperts)
      ? draft.addedExperts.filter((expert) => typeof expert === "string")
      : [],
    expertWeights: isPlainObject(draft.expertWeights)
      ? draft.expertWeights
      : null,
    expertWeightsCustomized: draft.expertWeightsCustomized === true,
    issueName: typeof draft.issueName === "string" ? draft.issueName : "",
    issueDescription:
      typeof draft.issueDescription === "string" ? draft.issueDescription : "",
    expressionDomainConfig: draft.inputContractVersion === 2 && draft.expressionDomainConfig === null ? null : isPlainObject(draft.expressionDomainConfig)
      ? draft.expressionDomainConfig
      : { ...EMPTY_EXPRESSION_DOMAIN_CONFIG },
    paramValues: isPlainObject(draft.paramValues) ? draft.paramValues : {},
    criteriaWeightingConfig: restoreCriteriaWeightingPreferences(
      draft.criteriaWeightingConfig
    ),
    closureDate:
      typeof draft.closureDate === "string" || draft.closureDate === null
        ? draft.closureDate
        : null,
    ...(Object.hasOwn(draft, "consensusMaxPhases")
      ? { consensusMaxPhases: draft.consensusMaxPhases }
      : {}),
    ...(Object.hasOwn(draft, "consensusThreshold")
      ? { consensusThreshold: draft.consensusThreshold }
      : {}),
    simulateConsensus: draft.simulateConsensus === true,
    enableExperimentalLab: draft.enableExperimentalLab === true,
  };
};

export const normalizeStoredConsensusThreshold = (value) => {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed === "") return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }

  return null;
};

export const normalizeStoredConsensusMaxPhases = (value) => {
  if (value === null) {
    return null;
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.trunc(value);
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed === "") return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? Math.trunc(parsed) : null;
  }

  return null;
};

export const readStoredCreateIssueData = (storageKey) => {
  if (typeof window === "undefined") return {};

  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return {};

    const parsed = JSON.parse(raw);
    const normalized = normalizeCurrentCreateIssueDraft(parsed);

    if (!normalized) {
      removeStoredCreateIssueData(storageKey);
    }

    return normalized || {};
  } catch {
    removeStoredCreateIssueData(storageKey);
    return {};
  }
};

export const persistStoredCreateIssueData = (storageKey, data) => {
  if (typeof window === "undefined") return;

  try {
    localStorage.setItem(
      storageKey,
      JSON.stringify({
        ...data,
        draftVersion: CREATE_ISSUE_DRAFT_VERSION,
      })
    );
  } catch {
    // A storage failure should not prevent the Create Issue flow from working.
  }
};

export const clearStoredCreateIssueData = (storageKey) => {
  if (typeof window === "undefined") return;

  removeStoredCreateIssueData(storageKey);
};

export const readStoredCreateIssueActiveStep = (storageKey, fallback = 0) => {
  if (typeof window === "undefined" || !storageKey) return fallback;

  try {
    const stored = localStorage.getItem(storageKey);
    if (stored === null) return fallback;
    const step = Number(stored);
    return Number.isInteger(step) && step >= 0 && step < 6 ? step : fallback;
  } catch {
    return fallback;
  }
};

export const createCreateIssueActiveStepStorageKey = (accountId, draftId) =>
  `createIssueActiveStep:${accountId}:${draftId || "new"}`;

export const persistStoredCreateIssueActiveStep = (storageKey, activeStep) => {
  if (typeof window === "undefined" || !storageKey || !Number.isInteger(activeStep) || activeStep < 0 || activeStep >= 6) return;

  try {
    localStorage.setItem(storageKey, String(activeStep));
  } catch {
    // The local step is a convenience; the server draft remains authoritative for Issue data.
  }
};

export const clearStoredCreateIssueActiveStep = (storageKey) => {
  if (typeof window === "undefined" || !storageKey) return;

  removeStoredCreateIssueData(storageKey);
};

export const resolveInitialConsensusMaxPhases = (storedData) => {
  if (Object.hasOwn(storedData, "consensusMaxPhases") && storedData.consensusMaxPhases === null) {
    return null;
  }

  const storedConsensusMaxPhases = normalizeStoredConsensusMaxPhases(
    storedData.consensusMaxPhases
  );

  return storedConsensusMaxPhases === null || storedConsensusMaxPhases > 0
    ? storedConsensusMaxPhases ?? 3
    : 3;
};

export const resolveInitialConsensusThreshold = (storedData) => {
  const storedConsensusThreshold = normalizeStoredConsensusThreshold(
    storedData.consensusThreshold
  );

  return storedConsensusThreshold !== null ? storedConsensusThreshold : 0.7;
};

export const resolveInitialClosureDate = (storedData) => {
  const storedClosureDate = storedData?.closureDate;
  if (!storedClosureDate) {
    return null;
  }

  const closureDate = dayjs(storedClosureDate);

  return closureDate.isValid() ? closureDate : null;
};

export const resolveInitialExpressionDomainConfig = (storedData) =>
  storedData.inputContractVersion === 2 && storedData.expressionDomainConfig === null ? null :
    isPlainObject(storedData.expressionDomainConfig)
    ? storedData.expressionDomainConfig
    : {
      mode: "global",
      globalDomainId: "",
    };

export const resolveInitialCriteriaWeightingConfig = ({
  storedData,
  fallbackConfig,
}) =>
  isPlainObject(storedData.criteriaWeightingConfig)
    ? restoreCriteriaWeightingPreferences(storedData.criteriaWeightingConfig)
    : fallbackConfig;

export const buildStoredCreateIssueData = ({
  inputContractVersion,
  legacyObjectiveReview,
  objectiveDomainMemory,
  activeStep,
  completed,
  selectedModel,
  showConsensusModels,
  effectiveIsConsensus,
  alternatives,
  criteria,
  addedExperts,
  expertWeights,
  expertWeightsCustomized,
  issueName,
  issueDescription,
  expressionDomainConfig,
  paramValues,
  criteriaWeightingConfig,
  closureDate,
  consensusMaxPhases,
  consensusThreshold,
  simulateConsensus,
  enableExperimentalLab,
  gisDraftContextId,
}) => ({
  draftVersion: CREATE_ISSUE_DRAFT_VERSION,
  ...(inputContractVersion !== undefined ? {
    inputContractVersion, legacyObjectiveReview: legacyObjectiveReview ?? null, objectiveDomainMemory: objectiveDomainMemory ?? null,
  } : {}),
  gisDraftContextId: UUID_RE.test(gisDraftContextId || "") ? gisDraftContextId : null,
  activeStep,
  completed,
  selectedModel,
  showConsensusModels,
  isConsensus: effectiveIsConsensus,
  alternatives,
  criteria,
  addedExperts,
  ...(expertWeights ? { expertWeights } : {}),
  ...(expertWeightsCustomized === true ? { expertWeightsCustomized: true } : {}),
  issueName,
  issueDescription,
  expressionDomainConfig,
  paramValues,
  criteriaWeightingConfig: restoreCriteriaWeightingPreferences(criteriaWeightingConfig),
  closureDate: closureDate ? closureDate.toJSON() : null,
  ...(effectiveIsConsensus && {
    consensusMaxPhases,
    consensusThreshold,
  }),
  simulateConsensus,
  enableExperimentalLab: enableExperimentalLab === true,
});
