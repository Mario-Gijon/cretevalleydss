import { useMemo, useState } from "react";
import { ExperimentalLabOption } from "./components/ExperimentalLabOption";
import {
  Stack,
  Typography,
  Box,
  TextField,
  Chip,
  Accordion,
  AccordionSummary,
  AccordionDetails,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Divider,
} from "@mui/material";
import { useTheme } from "@mui/material/styles";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import MapOutlinedIcon from "@mui/icons-material/MapOutlined";

import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";

import dayjs from "dayjs";
import duration from "dayjs/plugin/duration";
import customParseFormat from "dayjs/plugin/customParseFormat";
import "dayjs/locale/en-gb";

import { useIssuesDataContext } from "../../../context/issues/issues.context";
import { CriterionAccordion } from "./components/CriterionAccordion";
import { ModelParameters } from "./components/ModelParameters";
import { useCreateIssueContext } from "../context/createIssue.context";

import { getRemainingTime } from "../logic/createIssueDates";
import { buildCreateIssueParameterDefaults } from "../../modelParameters/draft";
import {
  buildDefaultCriteriaWeightingConfig,
  modelUsesCriteriaWeights,
} from "../logic/createIssueCriteriaWeighting";
import { normalizeCriteriaWeightingLevel } from "../logic/createIssueCriteriaWeightingModes";
import { modelUsesExpertWeights } from "../logic/createIssueExpertWeights";
import { getRenderableNormalModelParameters } from "./logic/getRenderableNormalModelParameters";
import {
  getExpressionDomainAssignmentsByCriterion,
} from "../../../utils/domainAssignments.utils";
import { getLeafCriteria } from "../../../utils/criteria.utils";
import { DECISION_INPUT_VERSION, getDecisionDomainLeaves, requiresIssueExperts } from "../logic/createIssueDecisionInput";
import { ActiveIssuesPill } from "../../activeIssues/shared";
import {
  getCreateIssueSummaryAccordionSx,
  getCreateIssueSummaryAlternativeItemSx,
  getCreateIssueSummaryDomainHeaderCellSx,
  getCreateIssueSummaryDomainTableContainerSx,
  getCreateIssueSummaryExpertChipSx,
  getCreateIssueSummaryUnlimitedToggleSx,
} from "../styles/createIssueStep.styles";

dayjs.extend(duration);
dayjs.extend(customParseFormat);

const KVRow = ({ k, v }) => (
  <Stack
    direction={{ xs: "column", sm: "row" }}
    spacing={{ xs: 0.2, sm: 1 }}
    sx={{ alignItems: { xs: "stretch", sm: "baseline" } }}
  >
    <Typography
      variant="caption"
      sx={{ color: "text.secondary", fontWeight: 950, minWidth: { sm: 150 } }}
    >
      {k}
    </Typography>
    <Typography variant="body2" sx={{ fontWeight: 850, wordBreak: "break-word" }}>
      {v ?? "—"}
    </Typography>
  </Stack>
);

const ContextualHelp = ({ description }) => (
  <Tooltip title={description}>
    <Box
      component="span"
      tabIndex={0}
      aria-label={description}
      sx={{ display: "inline-flex", color: "text.secondary", opacity: 0.76 }}
    >
      <InfoOutlinedIcon sx={{ fontSize: 16 }} />
    </Box>
  </Tooltip>
);

export const SummaryStep = () => {
  const theme = useTheme();
  const { globalDomains, expressionDomains, criteriaWeightingModels = [] } = useIssuesDataContext();
  const {
    allData,
    issueName,
    issueDescription,
    issueNameError,
    issueDescriptionError,
    handleValidateIssueName,
    handleValidateIssueDescription,
    closureDate,
    setClosureDate,
    closureDateError,
    handleClosureDateError,
    consensusMaxPhases,
    setConsensusMaxPhases,
    consensusThreshold,
    setConsensusThreshold,
    simulateConsensus,
    setSimulateConsensus,
    enableExperimentalLab,
    setEnableExperimentalLab,
    paramValues,
    setParamValues,
    defaultModelParams,
    setDefaultModelParams,
    setCriteriaWeightingConfig,
    expertWeights,
    inputContractVersion,
    objectiveCompatibility,
  } = useCreateIssueContext();

  const [unlimited, setUnlimited] = useState(consensusMaxPhases === null);
  const [openCalendar, setOpenCalendar] = useState(false);

  const {
    selectedModel,
    isConsensus,
    simulateConsensus: currentSimulateConsensus,
    alternatives,
    criteria,
    addedExperts,
    expressionDomainConfig,
    criteriaWeightingConfig,
  } = allData;
  const showSimulationModeToggle =
    isConsensus &&
    selectedModel?.supportsConsensus === true &&
    selectedModel?.supportsConsensusSimulation === true;
  const showExpertWeights = modelUsesExpertWeights(selectedModel);
  const showCriteriaWeighting = modelUsesCriteriaWeights(selectedModel);
  const decisionInput = inputContractVersion === DECISION_INPUT_VERSION;
  const needsExperts = requiresIssueExperts({ inputContractVersion, criteria,
    usesExpertWeights: modelUsesExpertWeights(selectedModel), criteriaWeightingConfig });
  const criteriaWeightingLevel = normalizeCriteriaWeightingLevel(
    criteriaWeightingConfig?.level
  );

  const domainNameMap = useMemo(
    () =>
      Object.fromEntries(
        [...globalDomains, ...expressionDomains].map((domain) => [domain._id, domain.name])
      ),
    [globalDomains, expressionDomains]
  );

  const domainAssignmentsByCriterion = useMemo(
    () =>
      getExpressionDomainAssignmentsByCriterion({
        expressionDomainConfig,
        leafCriteria: getDecisionDomainLeaves(criteria, inputContractVersion),
      }),
    [criteria, expressionDomainConfig, inputContractVersion]
  );
  const hasNormalModelParameters = useMemo(
    () => getRenderableNormalModelParameters(selectedModel).length > 0,
    [selectedModel]
  );

  const handleDefaultChange = () => {
    const leafCriteria = getLeafCriteria(criteria);
    setParamValues(
      buildCreateIssueParameterDefaults({
        selectedModel,
      })
    );
    setCriteriaWeightingConfig(
      buildDefaultCriteriaWeightingConfig(selectedModel, leafCriteria)
    );
    setDefaultModelParams(true);
  };

  if (
    !selectedModel ||
    (needsExperts && addedExperts.length === 0) ||
    alternatives.length === 0 ||
    criteria.length === 0
  ) {
    return (
      <Typography pt={8} variant="h5">
        You must finish previous steps
      </Typography>
    );
  }

  const accordionSx = getCreateIssueSummaryAccordionSx(theme);
  const domainHeaderCellSx = getCreateIssueSummaryDomainHeaderCellSx(theme);

  const sectionHeader = (title, right, description) => (
    <Stack direction="row" spacing={1} sx={{ alignItems: "center", width: "100%" }}>
      <Stack spacing={0.1} sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 980 }}>
          {title}
        </Typography>
        {description ? (
          <Typography variant="caption" sx={{ color: "text.secondary", fontWeight: 700 }}>
            {description}
          </Typography>
        ) : null}
      </Stack>
      {right}
    </Stack>
  );

  return (
    <Box>
      <Stack spacing={1.25} sx={{ position: "relative", zIndex: 1 }}>
        <Accordion disableGutters elevation={0} defaultExpanded sx={accordionSx}>
          <AccordionSummary expandIcon={<ExpandMoreIcon />}>
            {sectionHeader("Basic info", null)}
          </AccordionSummary>

          <AccordionDetails sx={{ pt: 0 }}>
            <Stack spacing={1.4}>
                <TextField
                  label="Issue name"
                  variant="outlined"
                  size="small"
                  color="secondary"
                  inputProps={{ maxLength: 80 }}
                  fullWidth
                  autoComplete="off"
                  value={issueName}
                  onChange={(event) => handleValidateIssueName(event.target.value)}
                  error={Boolean(issueNameError)}
                  helperText={issueNameError || undefined}
                  onKeyDown={(event) =>
                    event.key === "Enter" && handleValidateIssueName(event.target.value)
                  }
                />
                <TextField
                  label="Description"
                  variant="outlined"
                  size="small"
                  color="secondary"
                  fullWidth
                  multiline
                  minRows={3}
                  maxRows={8}
                  inputProps={{ maxLength: 500 }}
                  autoComplete="off"
                  value={issueDescription}
                  onChange={(event) => handleValidateIssueDescription(event.target.value)}
                  error={Boolean(issueDescriptionError)}
                  helperText={issueDescriptionError || `${issueDescription.length} / 500`}
                />
                <Stack spacing={1}>
                  <KVRow k="Model" v={selectedModel?.name} />
                  <KVRow
                    k="Consensus"
                    v={isConsensus ? "Enabled" : "Disabled"}
                  />
                  {showSimulationModeToggle && (
                    <KVRow
                      k="Consensus rounds"
                      v={currentSimulateConsensus ? "Simulated rounds" : "Manual rounds"}
                    />
                  )}
                </Stack>
            </Stack>
          </AccordionDetails>
        </Accordion>

        <Divider />

        <Accordion disableGutters elevation={0} sx={accordionSx}>
          <AccordionSummary expandIcon={<ExpandMoreIcon />}>
            {sectionHeader(
              "Alternatives",
              <ActiveIssuesPill tone="info">{alternatives.length}</ActiveIssuesPill>
            )}
          </AccordionSummary>

          <AccordionDetails sx={{ pt: 0 }}>
            <Stack spacing={0.8}>
              {alternatives.map((alternative) => (
                <Box
                  key={alternative.id}
                  sx={getCreateIssueSummaryAlternativeItemSx(theme)}
                >
                  <Stack direction="row" spacing={0.65} alignItems="center" sx={{ minWidth: 0 }}>
                    {alternative?.gisSource?.provider === "cretevalley-gis" ? (
                      <Tooltip title="From Crete Valley GIS">
                        <MapOutlinedIcon sx={{ flexShrink: 0, fontSize: 16, color: "text.secondary" }} />
                      </Tooltip>
                    ) : null}
                    <Tooltip title={alternative.name} placement="top-start">
                      <Typography variant="body2" sx={{ fontWeight: 950, minWidth: 0, overflowWrap: "anywhere" }}>
                        {alternative.name}
                      </Typography>
                    </Tooltip>
                  </Stack>
                  {alternative.description ? (
                    <Typography variant="body2" sx={{ color: "text.secondary", whiteSpace: "pre-wrap" }}>
                      {alternative.description}
                    </Typography>
                  ) : null}
                </Box>
              ))}
            </Stack>
          </AccordionDetails>
        </Accordion>

        <Divider />

        <Accordion disableGutters elevation={0} sx={accordionSx}>
          <AccordionSummary expandIcon={<ExpandMoreIcon />}>
            {sectionHeader(
              "Criteria",
              <ActiveIssuesPill tone="info">{criteria.length}</ActiveIssuesPill>
            )}
          </AccordionSummary>

          <AccordionDetails sx={{ pt: 0 }}>
            <Stack spacing={0.8}>
              {criteria.map((criterion) => (
                <CriterionAccordion key={criterion.id} criterion={criterion} selectedModel={selectedModel}
                  decisionInput={decisionInput} verification={objectiveCompatibility} alternatives={alternatives}
                  domainAssignments={domainAssignmentsByCriterion} domainNameMap={domainNameMap}
                  weightingConfig={criteriaWeightingConfig} />
              ))}
              {showCriteriaWeighting ? (
                <Stack spacing={0.2} sx={{ pt: 0.65 }}>
                  <KVRow
                    k="Weighting level"
                    v={
                      criteriaWeightingLevel === "parent"
                        ? "Parent criteria"
                        : "Leaf criteria"
                    }
                  />
                  {decisionInput && <KVRow k="Weighting method"
                    v={criteriaWeightingModels.find((model) => model.apiModelKey === criteriaWeightingConfig?.criteriaWeightingModelKey)?.name
                      || ({ manual: "Manual", fuzzy: "Fuzzy", apiModel: "Model" })[criteriaWeightingConfig?.method] || "Not selected"} />}
                  {criteriaWeightingLevel === "parent" ? (
                    <Typography variant="caption" sx={{ color: "text.secondary" }}>
                      Parent weights are distributed equally to direct leaf criteria.
                    </Typography>
                  ) : null}
                </Stack>
              ) : null}
            </Stack>
          </AccordionDetails>
        </Accordion>

        <Divider />

        <Accordion disableGutters elevation={0} sx={accordionSx}>
          <AccordionSummary expandIcon={<ExpandMoreIcon />}>
            {sectionHeader(
              "Experts",
              <ActiveIssuesPill tone="warning">{addedExperts.length}</ActiveIssuesPill>
            )}
          </AccordionSummary>

          <AccordionDetails sx={{ pt: 0 }}>
            <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
              {addedExperts.map((expert, index) => (
                <Chip
                  key={index}
                  variant="outlined"
                  label={
                    showExpertWeights && expertWeights
                      ? `${expert} · ${Number(expertWeights[expert] || 0).toFixed(3)}`
                      : expert
                  }
                  size="small"
                  sx={getCreateIssueSummaryExpertChipSx(theme)}
                />
              ))}
            </Box>
          </AccordionDetails>
        </Accordion>

        {hasNormalModelParameters ? (
          <>
            <Divider />

            <Accordion disableGutters elevation={0} defaultExpanded sx={accordionSx}>
              <AccordionSummary expandIcon={<ExpandMoreIcon />}>
                {sectionHeader(
                  "Model parameters",
                  null,
                  "Review model-specific settings or keep the defaults."
                )}
              </AccordionSummary>

              <AccordionDetails sx={{ pt: 0 }}>
                <ModelParameters
                  selectedModel={selectedModel}
                  allData={allData}
                  paramValues={paramValues}
                  setParamValues={setParamValues}
                  defaultModelParams={defaultModelParams}
                  setDefaultModelParams={setDefaultModelParams}
                  handleDefaultChange={handleDefaultChange}
                />
              </AccordionDetails>
            </Accordion>
          </>
        ) : null}

        <Divider />

        <Accordion disableGutters elevation={0} defaultExpanded sx={accordionSx}>
          <AccordionSummary expandIcon={<ExpandMoreIcon />}>
            {sectionHeader(
              "Scheduling",
              null,
              isConsensus
                ? "Set an expected finalization date and the consensus threshold."
                : "Set an expected finalization date."
            )}
          </AccordionSummary>

          <AccordionDetails sx={{ pt: 0 }}>
            <Stack spacing={2}>
              <Stack spacing={0.65} alignItems="flex-start">
                <Stack direction="row" spacing={0.9} alignItems="center">
                  <LocalizationProvider dateAdapter={AdapterDayjs} adapterLocale="en-gb">
                    <DatePicker
                      label="Expected finalization date"
                      value={closureDate}
                      minDate={dayjs().add(2, "day")}
                      onChange={(newValue) => {
                        setClosureDate(newValue);
                        handleClosureDateError(newValue);
                      }}
                      openTo="day"
                      open={openCalendar}
                      onOpen={() => setOpenCalendar(true)}
                      onClose={() => setOpenCalendar(false)}
                      slotProps={{
                        textField: {
                          size: "small",
                          color: "secondary",
                          error: closureDateError,
                          onClick: () => setOpenCalendar(true),
                        },
                      }}
                    />
                  </LocalizationProvider>

                  <ContextualHelp description="This date is only an estimate. The issue will not be finalized automatically when it is reached." />
                </Stack>

                <Typography
                  variant="caption"
                  sx={{ color: "text.secondary", fontWeight: 900 }}
                >
                  {getRemainingTime(closureDate)}
                </Typography>
              </Stack>

              <ExperimentalLabOption model={selectedModel} enabled={enableExperimentalLab}
                onChange={setEnableExperimentalLab} />

              {isConsensus && (
                <Stack
                  direction={{ xs: "column", sm: "row" }}
                  spacing={{ xs: 1.8, sm: 3 }}
                  useFlexGap
                  flexWrap={{ xs: "nowrap", sm: "wrap" }}
                  alignItems="flex-start"
                >
                  <Stack spacing={0.9} sx={{ flex: "0 0 auto", minWidth: 0 }}>
                    <Stack direction="row" spacing={0.4} alignItems="center">
                      <Typography variant="body2" sx={{ fontWeight: 950 }}>
                        Consensus threshold
                      </Typography>
                      <ContextualHelp description="Minimum agreement level required to complete the consensus process." />
                    </Stack>

                    <TextField
                      variant="outlined"
                      type="number"
                      size="small"
                      color="secondary"
                      value={consensusThreshold}
                      onChange={(event) => {
                        let value = event.target.value;
                        if (value === "") {
                          setConsensusThreshold("");
                          return;
                        }

                        value = value.replace(/[^0-9.]/g, "");
                        if (value.split(".").length > 2) return;

                        const numberValue = parseFloat(value);
                        if (!isNaN(numberValue) && numberValue >= 0 && numberValue <= 1) {
                          setConsensusThreshold(value);
                        }
                      }}
                      inputProps={{ min: 0, max: 1, step: 0.1 }}
                      sx={{ width: { xs: "100%", sm: 180 } }}
                    />
                  </Stack>

                  <Stack spacing={0.9} sx={{ flex: "0 0 auto", minWidth: 0 }}>
                    <Stack direction="row" spacing={0.4} alignItems="center">
                      <Typography variant="body2" sx={{ fontWeight: 950 }}>
                        Max consensus rounds
                      </Typography>
                      <ContextualHelp description="Maximum number of consensus rounds before the process stops." />
                    </Stack>

                    <Stack direction={{ xs: "column", sm: "row" }} spacing={1.2} alignItems={{ xs: "stretch", sm: "center" }}>
                      {!unlimited && (
                        <TextField
                          variant="outlined"
                          type="number"
                          size="small"
                          color="secondary"
                          value={unlimited ? "" : consensusMaxPhases}
                          onChange={(event) => {
                            let value = event.target.value.replace(/\D/g, "");
                            value = value ? Math.max(1, parseInt(value, 10)) : "";
                            setConsensusMaxPhases(value);
                          }}
                          disabled={unlimited}
                          inputProps={{ min: 1 }}
                          sx={{ width: { xs: "100%", sm: 120 } }}
                        />
                      )}

                      <ToggleButton
                        value="unlimited"
                        selected={unlimited}
                        onChange={() => {
                          setUnlimited(!unlimited);
                          setConsensusMaxPhases(!unlimited ? null : 3);
                        }}
                        color="secondary"
                        size="small"
                        sx={getCreateIssueSummaryUnlimitedToggleSx(theme, unlimited)}
                      >
                        Unlimited
                      </ToggleButton>
                    </Stack>
                  </Stack>

                  {showSimulationModeToggle && (
                    <Stack spacing={0.9} sx={{ flex: "0 0 auto", minWidth: 0 }}>
                        <Stack direction="row" spacing={0.4} alignItems="center">
                          <Typography variant="body2" sx={{ fontWeight: 950 }}>
                            Consensus rounds
                          </Typography>
                          <ContextualHelp description="Manual rounds require new expert evaluations; simulated rounds generate the following rounds automatically." />
                        </Stack>

                        <ToggleButtonGroup
                          exclusive
                          color="secondary"
                          size="small"
                          value={simulateConsensus ? "simulated" : "manual"}
                          onChange={(_, value) => {
                            if (!value) return;
                            setSimulateConsensus(value === "simulated");
                          }}
                        >
                          <ToggleButton value="manual">Manual rounds</ToggleButton>
                          <ToggleButton value="simulated">Simulated rounds</ToggleButton>
                        </ToggleButtonGroup>

                        {simulateConsensus && (
                          <Typography variant="caption" sx={{ color: "text.secondary", fontWeight: 900 }}>
                            Experts submit only the first round; next rounds are generated automatically.
                          </Typography>
                        )}
                    </Stack>
                  )}
                </Stack>
              )}
            </Stack>
          </AccordionDetails>
        </Accordion>

        <Divider />

        <Accordion disableGutters elevation={0} sx={accordionSx}>
          <AccordionSummary expandIcon={<ExpandMoreIcon />}>
            {sectionHeader("Expression domain", null)}
          </AccordionSummary>

          <AccordionDetails sx={{ pt: 0 }}>
            {decisionInput && !getDecisionDomainLeaves(criteria, inputContractVersion).length ? (
              <Typography variant="body2" color="text.secondary">No preference domains required.</Typography>
            ) : expressionDomainConfig?.mode === "global" ? (
              <Stack spacing={0.5}>
                <Typography variant="caption" sx={{ color: "text.secondary", fontWeight: 900 }}>
                  Global
                </Typography>
                <Typography variant="body2" sx={{ fontWeight: 900 }}>
                  {domainNameMap[expressionDomainConfig?.globalDomainId] || "Not assigned"}
                </Typography>
              </Stack>
            ) : (
              <TableContainer sx={getCreateIssueSummaryDomainTableContainerSx(theme)}>
                <Table stickyHeader size="small">
                  <TableHead>
                    <TableRow>
                      {["Criterion", "Domain"].map((header) => (
                        <TableCell key={header} sx={domainHeaderCellSx}>
                          {header}
                        </TableCell>
                      ))}
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {Object.entries(domainAssignmentsByCriterion).map(([criterionName, domainId]) => (
                      <TableRow key={criterionName} hover>
                        <TableCell sx={{ fontWeight: 850 }}>{criterionName}</TableCell>
                        <TableCell sx={{ fontWeight: 850 }}>
                          {domainNameMap[domainId] || "Not assigned"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </AccordionDetails>
        </Accordion>
      </Stack>
    </Box>
  );
};
