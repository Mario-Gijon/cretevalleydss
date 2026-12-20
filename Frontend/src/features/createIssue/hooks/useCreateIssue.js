import { useExperimentalLabSelection } from "./useExperimentalLabSelection";
import { validateCreatorCriteriaWeighting } from "../logic/validateCreatorCriteriaWeighting";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";

import { createIssue, createIssueFromSavedDraft } from "../../../services/issue.service";
import {
  buildCreateIssueParameterDefaults,
  getCreateIssueModelParameters,
} from "../../modelParameters/draft";
import { useIssueDraftAutosave } from "./useIssueDraftAutosave";
import { getLeafCriteria } from "../../../utils/criteria.utils";
import {
  buildInitialExpressionDomainConfig,
} from "../../../utils/domainAssignments.utils";
import { useIssuesDataContext } from "../../../context/issues/issues.context";
import { useSnackbarAlertContext } from "../../../context/snackbarAlert/snackbarAlert.context";
import {
  validateIssueDescription,
  validateIssueName,
} from "../logic/createIssueFieldValidation";
import {
  buildStoredCreateIssueData,
  clearStoredCreateIssueData,
  clearStoredCreateIssueActiveStep,
  persistStoredCreateIssueData,
  persistStoredCreateIssueActiveStep,
  readStoredCreateIssueActiveStep,
  readStoredCreateIssueData,
  resolveInitialConsensusMaxPhases,
  resolveInitialConsensusThreshold,
  resolveInitialClosureDate,
  resolveInitialCriteriaWeightingConfig,
  resolveInitialExpressionDomainConfig,
} from "../logic/createIssueDraftState";
import {
  isCreateIssueCriteriaWeightingConfigOnDefault,
  isCreateIssueDeepEqual,
  buildDefaultCriteriaWeightingConfig,
  resolveAssignedFuzzyValueCount,
} from "../logic/createIssueCriteriaWeighting";
import {
  modelUsesExpertWeights,
  syncExpertWeightsForSelection,
  validateExpertWeights,
} from "../logic/createIssueExpertWeights";
import { buildCreateIssueRequestPayload } from "../logic/createIssuePayload";
import {
  buildCreateIssueAllData,
  buildCreateIssueHeaderSubtitle,
} from "../logic/createIssueSummary";
import { ensureCriteriaTreeIds } from "../logic/createIssueCriterionIds";
import { hasManualAlternatives, normalizeCreateIssueAlternatives } from "../logic/createIssueAlternativeIds";
import {
  adaptLegacyDecisionCriteria, DECISION_INPUT_VERSION, forceExpertEvaluation, getDecisionDomainLeaves, hasObjectiveCriteria,
  isObjectiveExecutionEnabled, normalizeDecisionCriteria, supportsObjectiveValues,
} from "../logic/createIssueDecisionInput";
import { useObjectiveCompatibility } from "./useObjectiveCompatibility";

const createDraftContextId = () => {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (character) => {
    const value = Math.floor(Math.random() * 16);
    return (character === "x" ? value : (value & 0x3) | 0x8).toString(16);
  });
};

dayjs.extend(utc);

const criteriaTreeHasMissingIds = (items) => {
  if (!Array.isArray(items)) {
    return false;
  }

  return items.some((criterion) => {
    const criterionId = String(criterion?.id || "").trim();
    if (!criterionId) {
      return true;
    }

    return criteriaTreeHasMissingIds(criterion?.children);
  });
};

const getCreateIssueModelIdentity = (model) =>
  model?._id || model?.id || model?.apiModelKey || null;

/**
 * Gestiona el estado y reglas del flujo createIssue.
 *
 * Mantiene fuera del componente de presentación toda la lógica de
 * persistencia local, validaciones, efectos derivados y creación final.
 *
 * @returns {Object}
 */
export const useCreateIssue = (storageKey, draft = null, reloadDraft = null, stepStorageKey = null) => {
  const { loading, setLoading, setIssueCreated, models, globalDomains, expressionDomains, criteriaWeightingModels } =
    useIssuesDataContext();
  const { showSnackbarAlert } = useSnackbarAlertContext();
  const navigate = useNavigate();

  const storedData = useMemo(
    () => draft ? draft.wizard : storageKey ? readStoredCreateIssueData(storageKey) : {},
    [draft, storageKey]
  );

  const [gisDraftContextId] = useState(() => draft?.id || storedData.gisDraftContextId || createDraftContextId());
  const inputContractVersion = DECISION_INPUT_VERSION;
  const legacyObjectiveReview = storedData.legacyObjectiveReview ?? null;
  const [objectiveDomainMemory, setObjectiveDomainMemory] = useState(
    storedData.objectiveDomainMemory ?? storedData.expressionDomainConfig ?? null
  );
  const [activeStep, setActiveStep] = useState(() =>
    readStoredCreateIssueActiveStep(stepStorageKey, storedData.activeStep || 0)
  );
  const [completed] = useState(storedData.completed || {});
  const [selectedModel, setSelectedModel] = useState(storedData.selectedModel || null);
  const [showConsensusModels, setShowConsensusModels] = useState(
    storedData.showConsensusModels === true
  );
  const [alternatives, setAlternatives] = useState(() =>
    normalizeCreateIssueAlternatives(storedData.alternatives)
  );
  const manualAlternatives = hasManualAlternatives(alternatives);
  const [criteriaState, setCriteriaState] = useState(() => {
    const recovered = adaptLegacyDecisionCriteria(ensureCriteriaTreeIds(storedData.criteria || []), storedData.selectedModel);
    return manualAlternatives ? forceExpertEvaluation(recovered) : recovered;
  });
  const criteria = useMemo(() => manualAlternatives ? forceExpertEvaluation(criteriaState) : criteriaState,
    [criteriaState, manualAlternatives]);
  useEffect(() => {
    if (manualAlternatives) setCriteriaState(forceExpertEvaluation);
  }, [manualAlternatives]);
  const setCriteria = useCallback((update) => {
    setCriteriaState((previous) => {
      const next = typeof update === "function" ? update(previous) : update;
      const normalized = inputContractVersion === DECISION_INPUT_VERSION ? normalizeDecisionCriteria(next) : next;
      return manualAlternatives ? forceExpertEvaluation(normalized) : normalized;
    });
  }, [inputContractVersion, manualAlternatives]);
  const [addedExperts, setAddedExperts] = useState(storedData.addedExperts || []);
  const [expertWeights, setExpertWeights] = useState(
    modelUsesExpertWeights(storedData.selectedModel) && storedData.expertWeights
      ? storedData.expertWeights
      : null
  );
  const [expertWeightsCustomized, setExpertWeightsCustomized] = useState(
    storedData.expertWeightsCustomized === true
  );
  const [issueName, setIssueName] = useState(storedData.issueName || "");
  const [issueDescription, setIssueDescription] = useState(
    storedData.issueDescription || ""
  );
  const [issueNameError, setIssueNameError] = useState("");
  const [issueDescriptionError, setIssueDescriptionError] = useState(false);
  const [closureDate, setClosureDate] = useState(() =>
    resolveInitialClosureDate(storedData)
  );
  const [closureDateError, setClosureDateError] = useState(false);
  const [consensusMaxPhases, setConsensusMaxPhases] = useState(
    resolveInitialConsensusMaxPhases(storedData)
  );
  const [consensusThreshold, setConsensusThreshold] = useState(
    resolveInitialConsensusThreshold(storedData)
  );
  const [simulateConsensus, setSimulateConsensus] = useState(
    storedData.simulateConsensus === true
  );
  const [enableExperimentalLab, setEnableExperimentalLab] = useExperimentalLabSelection(selectedModel, storedData.enableExperimentalLab);
  const [paramValues, setParamValues] = useState(storedData.paramValues || {});
  const [defaultModelParams, setDefaultModelParams] = useState(true);
  const [expressionDomainConfig, setExpressionDomainConfig] = useState(
    resolveInitialExpressionDomainConfig(storedData)
  );
  const [criteriaWeightingConfig, setCriteriaWeightingConfig] = useState(
    resolveInitialCriteriaWeightingConfig({
      storedData,
      fallbackConfig: buildDefaultCriteriaWeightingConfig(
        storedData.selectedModel || null
      ),
    })
  );
  const previousSelectedModelIdentityRef = useRef(
    getCreateIssueModelIdentity(storedData.selectedModel)
  );
  const effectiveIsConsensus = selectedModel?.supportsConsensus === true;
  const modelSupportsConsensusSimulation =
    selectedModel?.supportsConsensusSimulation === true;

  const localSnapshot = useMemo(() => buildStoredCreateIssueData({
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
  }), [ inputContractVersion, legacyObjectiveReview, objectiveDomainMemory, activeStep, completed, selectedModel, showConsensusModels, effectiveIsConsensus, alternatives,
    criteria, addedExperts, expertWeights, expertWeightsCustomized, issueName, issueDescription,
    expressionDomainConfig, paramValues, criteriaWeightingConfig, closureDate, consensusMaxPhases,
    consensusThreshold, simulateConsensus, enableExperimentalLab, gisDraftContextId]);

  useEffect(() => {
    persistStoredCreateIssueActiveStep(stepStorageKey, activeStep);
  }, [activeStep, stepStorageKey]);

  const wizardSnapshot = useMemo(() => {
    return Object.fromEntries(
      Object.entries(localSnapshot).filter(([key]) => key !== "gisDraftContextId"),
    );
  }, [localSnapshot]);
  const draftSync = useIssueDraftAutosave(draft, wizardSnapshot);
  const objectiveCompatibility = useObjectiveCompatibility({
    inputContractVersion, draftId: draftSync.id, synchronized: draftSync.isSynchronized,
    draftVersion: draftSync.version, selectedModel, criteria, alternatives,
  });
  const canCreateDecisionInput = !hasObjectiveCriteria(criteria) || (!manualAlternatives && isObjectiveExecutionEnabled()
    && supportsObjectiveValues(selectedModel) && objectiveCompatibility.status === "ready"
    && objectiveCompatibility.reports.every((report) => report.requestedMode !== "objective" || report.creationAllowed === true));
  const flushDraftSync = draftSync.flush;
  const persistDraftNow = useCallback((overrides = {}) => {
    if (draft) {
      return flushDraftSync({ ...wizardSnapshot, ...overrides });
    }
    if (storageKey) persistStoredCreateIssueData(storageKey, { ...localSnapshot, ...overrides });
    return Promise.resolve(null);
  }, [draft, flushDraftSync, localSnapshot, storageKey, wizardSnapshot]);

  useEffect(() => {
    if (!draft) void persistDraftNow();
  }, [draft, persistDraftNow]);

  const submitting = useRef(false);
  const discardDraft = async () => {
    await draftSync.discard();
    clearStoredCreateIssueActiveStep(stepStorageKey);
    reloadDraft?.();
  };

  useEffect(() => {
    if (!effectiveIsConsensus || !modelSupportsConsensusSimulation) {
      setSimulateConsensus(false);
    }
  }, [effectiveIsConsensus, modelSupportsConsensusSimulation]);

  useEffect(() => {
    const identity = getCreateIssueModelIdentity(selectedModel);
    if (!identity || !Array.isArray(models)) return;
    const currentModel = models.find((model) => getCreateIssueModelIdentity(model) === identity);
    if (currentModel && !isCreateIssueDeepEqual(currentModel, selectedModel)) {
      setSelectedModel(currentModel);
    }
  }, [models, selectedModel]);

  useEffect(() => {
    setCriteria((previous) => ensureCriteriaTreeIds(previous));
  }, [setCriteria]);

  useEffect(() => {
    if (!criteriaTreeHasMissingIds(criteria)) {
      return;
    }

    setCriteria((previous) => ensureCriteriaTreeIds(previous));
  }, [criteria, setCriteria]);

  useEffect(() => {
    const selectedModelIdentity = getCreateIssueModelIdentity(selectedModel);
    const previousSelectedModelIdentity = previousSelectedModelIdentityRef.current;

    if (selectedModelIdentity === previousSelectedModelIdentity) {
      return;
    }

    previousSelectedModelIdentityRef.current = selectedModelIdentity;

    if (selectedModel) {
      const leafCriteria = getLeafCriteria(criteria);
      try {
        setParamValues(
          buildCreateIssueParameterDefaults({
            selectedModel,
          })
        );
      } catch {
        showSnackbarAlert("No se pudieron mostrar los parámetros del modelo.", "error");
        return;
      }
      setDefaultModelParams(true);
      setCriteriaWeightingConfig(
        buildDefaultCriteriaWeightingConfig(selectedModel, leafCriteria)
      );
      if (modelUsesExpertWeights(selectedModel)) {
        setExpertWeights(syncExpertWeightsForSelection({
          expertEmails: addedExperts,
          previousExpertWeights: null,
          preserveCustomWeights: false,
        }));
        setExpertWeightsCustomized(false);
      } else {
        setExpertWeights(null);
        setExpertWeightsCustomized(false);
      }
      return;
    }
    setParamValues({});
    setCriteriaWeightingConfig(buildDefaultCriteriaWeightingConfig(selectedModel, []));
    setExpertWeights(null);
    setExpertWeightsCustomized(false);

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedModel]);

  useEffect(() => {
    if (!modelUsesExpertWeights(selectedModel)) {
      return;
    }

    setExpertWeights((previous) =>
      syncExpertWeightsForSelection({
        expertEmails: addedExperts,
        previousExpertWeights: previous,
        preserveCustomWeights: expertWeightsCustomized,
      })
    );
  }, [addedExperts, expertWeightsCustomized, selectedModel]);

  useEffect(() => {
    if (inputContractVersion !== DECISION_INPUT_VERSION || !expressionDomainConfig) return;
    setObjectiveDomainMemory((previous) => {
      const next = expressionDomainConfig.mode === "byCriterion" && previous?.mode === "byCriterion"
        ? { ...expressionDomainConfig, domainsByCriterion: {
          ...previous.domainsByCriterion, ...expressionDomainConfig.domainsByCriterion,
        } } : expressionDomainConfig;
      return isCreateIssueDeepEqual(previous, next) ? previous : next;
    });
  }, [inputContractVersion, expressionDomainConfig]);

  useEffect(() => {
    const leafCriteria = getDecisionDomainLeaves(criteria, inputContractVersion);
    if (inputContractVersion === DECISION_INPUT_VERSION && !leafCriteria.length) {
      if (!getLeafCriteria(criteria).length) return;
      setExpressionDomainConfig(null);
      return;
    }
    setExpressionDomainConfig((previous) => {
      const currentConfig = previous?.mode === "byCriterion" && objectiveDomainMemory?.mode === "byCriterion"
        ? { ...previous, domainsByCriterion: {
          ...objectiveDomainMemory.domainsByCriterion, ...previous.domainsByCriterion,
        } } : previous ?? objectiveDomainMemory;
      const next = buildInitialExpressionDomainConfig({
        selectedModel,
        leafCriteria,
        currentConfig,
        globalDomains,
        expressionDomains,
      });
      return isCreateIssueDeepEqual(previous, next) ? previous : next;
    });
  }, [criteria, expressionDomains, globalDomains, selectedModel, inputContractVersion, objectiveDomainMemory]);

  useEffect(() => {
    if (!selectedModel) {
      if (defaultModelParams !== true) setDefaultModelParams(true);
      return;
    }

    const leafCriteria = getLeafCriteria(criteria);
    const fuzzyValueCount = resolveAssignedFuzzyValueCount({
      expressionDomainConfig,
      leafCriteria,
      globalDomains,
      expressionDomains,
    });
    let defaults = {};
    try {
      defaults = buildCreateIssueParameterDefaults({
        selectedModel,
      });
    } catch {
      return;
    }

    const parameterKeys = getCreateIssueModelParameters(selectedModel)
      .map((parameter) => parameter?.key)
      .filter(Boolean);

    const areParamsOnDefault = parameterKeys.every((key) =>
      isCreateIssueDeepEqual(paramValues?.[key], defaults?.[key])
    );
    const isCriteriaWeightingOnDefault =
      isCreateIssueCriteriaWeightingConfigOnDefault({
        selectedModel,
        criteriaWeightingConfig,
        leafCriteria,
        fuzzyValueCount,
      });
    const isOnDefault = areParamsOnDefault && isCriteriaWeightingOnDefault;

    if (isOnDefault !== defaultModelParams) {
      setDefaultModelParams(isOnDefault);
    }
  }, [
    criteria,
    criteriaWeightingConfig,
    defaultModelParams,
    expressionDomainConfig,
    expressionDomains,
    globalDomains,
    paramValues,
    selectedModel,
  ]);

  /**
   * Valida y actualiza el nombre del issue.
   *
   * @param {string} newIssueName Nuevo nombre.
   * @returns {void}
   */
  const handleValidateIssueName = (newIssueName) => {
    validateIssueName(newIssueName, setIssueNameError);
    setIssueName(newIssueName);
  };

  /**
   * Valida y actualiza la descripción del issue.
   *
   * @param {string} newIssueDescription Nueva descripción.
   * @returns {void}
   */
  const handleValidateIssueDescription = (newIssueDescription) => {
    validateIssueDescription(newIssueDescription, setIssueDescriptionError);
    setIssueDescription(newIssueDescription);
  };

  /**
   * Evalúa si la fecha de cierre es válida respecto al día actual.
   *
   * @param {Object|null} selectedDate Fecha seleccionada.
   * @returns {void}
   */
  const handleClosureDateError = (selectedDate) => {
    if (!selectedDate) {
      setClosureDateError(false);
      if (closureDate) {
        return handleClosureDateError(closureDate);
      }
      return false;
    }

    const closureDateObj = dayjs(selectedDate);
    const today = dayjs().startOf("day");

    if (selectedDate) {
      if (closureDateObj.isBefore(today.add(2, "day"), "day")) {
        setClosureDateError(true);
        showSnackbarAlert("Expected finalization date is not valid", "error");
        return true;
      }
    }

    setClosureDateError(false);
    return false;
  };

  const allData = useMemo(() => {
    return buildCreateIssueAllData({
      inputContractVersion,
      issueName,
      issueDescription,
      selectedModel,
      effectiveIsConsensus,
      alternatives,
      criteria,
      addedExperts,
      expertWeights,
      closureDate,
      expressionDomainConfig,
      criteriaWeightingConfig,
      paramValues,
      consensusMaxPhases,
      consensusThreshold,
      simulateConsensus,
      enableExperimentalLab,
    });
  }, [
    inputContractVersion,
    issueName,
    issueDescription,
    selectedModel,
    effectiveIsConsensus,
    alternatives,
    criteria,
    addedExperts,
    expertWeights,
    closureDate,
    expressionDomainConfig,
    criteriaWeightingConfig,
    paramValues,
    consensusMaxPhases,
    consensusThreshold,
    simulateConsensus,
    enableExperimentalLab,
  ]);

  /**
   * Ejecuta la creación final del issue si todas las validaciones pasan.
   *
   * @returns {Promise<void>}
   */
  const handleComplete = async () => {
    if (inputContractVersion === DECISION_INPUT_VERSION && !canCreateDecisionInput) {
      showSnackbarAlert("Review the objective measurements or choose expert evaluation before creating the issue.", "warning");
      return;
    }
    const hasClosureDateError = handleClosureDateError();

    if (hasClosureDateError || closureDateError) return;
    if (issueNameError) return;

    validateIssueName(issueName, setIssueNameError);
    validateIssueDescription(issueDescription, setIssueDescriptionError);

    if (!issueName || !issueDescription || issueNameError || issueDescriptionError) {
      return;
    }

    const requestPayload = buildCreateIssueRequestPayload({
      allData,
      selectedModel,
      modelSupportsConsensusSimulation,
      simulateConsensus,
      consensusMaxPhases,
      consensusThreshold,
      criteria,
      globalDomains,
      expressionDomains,
      expressionDomainConfig,
      criteriaWeightingConfig,
      expertWeights,
      paramValues,
    });

    if (!requestPayload.ok) {
      showSnackbarAlert(requestPayload.errorMessage, "error");
      return;
    }

    if (submitting.current) return;
    submitting.current = true;
    setLoading(true);

    let result;
    try {
      if (draft) {
        const submission = { ...requestPayload.payload };
        delete submission.selectedModel;
        const saved = await draftSync.flush(wizardSnapshot, submission);
        result = await createIssueFromSavedDraft(saved);
      } else {
        result = await createIssue(requestPayload.payload);
      }
    } catch (error) {
      showSnackbarAlert(error.message, "error");
      setLoading(false);
      return;
    } finally {
      submitting.current = false;
    }

    if (result.success) {
      draftSync.stop();
      setIssueCreated(result);
      if (storageKey) clearStoredCreateIssueData(storageKey);
      clearStoredCreateIssueActiveStep(stepStorageKey);
      navigate("/dashboard", { replace: true });
      return;
    }

    if (result.error?.field === "issueName") {
      setIssueNameError(result.message);
    }

    showSnackbarAlert(result.message, "error");
    setLoading(false);
  };

  /**
   * Mueve el flujo al paso indicado.
   *
   * @param {number} stepIndex Índice de paso.
   * @returns {void}
   */
  const goToStep = (stepIndex) => {
    setActiveStep(stepIndex);
  };

  /**
   * Avanza al siguiente paso.
   *
   * @returns {void}
   */
  const goNextStep = () => {
    if (activeStep === 2) {
      const error = validateCreatorCriteriaWeighting({
        config: criteriaWeightingConfig, models: criteriaWeightingModels,
        criteria, leafCriteria: getLeafCriteria(criteria),
      });
      if (error) {
        showSnackbarAlert(error, "error");
        return;
      }
    }
    setActiveStep((previous) => previous + 1);
  };

  /**
   * Retrocede al paso anterior.
   *
   * @returns {void}
   */
  const goPrevStep = () => {
    setActiveStep((previous) => previous - 1);
  };

  const expertWeightValidation = modelUsesExpertWeights(selectedModel)
    ? validateExpertWeights({
        expertEmails: addedExperts,
        expertWeights,
      })
    : null;
  const nextStepDisabled =
    activeStep === 3 &&
    modelUsesExpertWeights(selectedModel) &&
    addedExperts.length > 0 &&
    expertWeightValidation?.valid !== true;

  const headerSubtitle = useMemo(() => {
    return buildCreateIssueHeaderSubtitle(activeStep);
  }, [activeStep]);

  return {
    loading,
    gisDraftContextId,
    issueDraftId: draftSync.id || null,
    issueDraftSynchronized: draft ? draftSync.isSynchronized : false,
    issueDraftVersion: draftSync.version,
    inputContractVersion,
    objectiveCompatibility,
    canCreateDecisionInput,
    persistDraftNow,
    draftStatus: draft ? draftSync.status : null,
    discardDraft,
    reloadDraft: draft ? () => { draftSync.stop(); reloadDraft?.(); } : null,
    activeStep,
    completed,
    selectedModel,
    isConsensus: effectiveIsConsensus,
    alternatives,
    criteria,
    addedExperts,
    expertWeights,
    issueName,
    issueDescription,
    issueNameError,
    issueDescriptionError,
    closureDate,
    closureDateError,
    consensusMaxPhases,
    consensusThreshold,
    simulateConsensus,
    enableExperimentalLab,
    setEnableExperimentalLab,
    paramValues,
    defaultModelParams,
    expressionDomainConfig,
    criteriaWeightingConfig,
    expertWeightsCustomized,
    expertWeightValidation,
    nextStepDisabled,
    allData,
    showConsensusModels,
    headerSubtitle,
    setSelectedModel,
    setShowConsensusModels,
    setAlternatives,
    setCriteria,
    setAddedExperts,
    setExpertWeights,
    setExpertWeightsCustomized,
    setClosureDate,
    setConsensusMaxPhases,
    setConsensusThreshold,
    setSimulateConsensus,
    setParamValues,
    setDefaultModelParams,
    setExpressionDomainConfig,
    setCriteriaWeightingConfig,
    handleValidateIssueName,
    handleValidateIssueDescription,
    handleClosureDateError,
    handleComplete,
    goToStep,
    goNextStep,
    goPrevStep,
  };
};

export default useCreateIssue;
