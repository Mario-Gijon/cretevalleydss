import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Chip,
  Divider,
  Stack,
  Typography,
  Tooltip,
  styled,
} from "@mui/material";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import MapOutlinedIcon from "@mui/icons-material/MapOutlined";
import {
  getCreateIssueCriterionDisplayName,
  getEffectiveGisEvaluationMode,
} from "../../logic/createIssueDisplayLabels";
import { ObjectiveCriterionStatus } from "../../objectiveValues/ObjectiveCriterionStatus";

const GlassAccordion = styled(Accordion)(() => ({
  transition: "transform 0.2s, boxShadow 0.2s, background 0.3s",
  background: "rgba(131, 211, 245, 0.02)",
  color: "#FFFFFF",
  backdropFilter: "blur(15px)",
  WebkitBackdropFilter: "blur(15px)",
  "&:before": {
    display: "none",
  },
  "&.Mui-expanded": {
    background: "rgba(131, 211, 245, 0.02)",
  },
}));

export const CriterionAccordion = ({ criterion, weightMap, selectedModel, elevation = 1,
  decisionInput = false, verification, alternatives, domainAssignments, domainNameMap, weightingConfig }) => {
  const isLeaf = !criterion.children || criterion.children.length === 0;
  const isGisCriterion = criterion?.gisSource?.provider === "cretevalley-gis";

  const weight = weightMap?.[criterion.name] ?? (decisionInput ? weightingConfig?.payload?.weightsByCriterion?.[criterion.id] : null);
  const report = verification?.reports?.find((item) => item.criterionId === criterion.id);
  const domainName = domainNameMap?.[domainAssignments?.[criterion.name]];

  const formatWeight = (num) =>
    new Intl.NumberFormat("en-US", {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }).format(num);

  return (
    <GlassAccordion disableGutters elevation={elevation} square={false}>
      <AccordionSummary
        expandIcon={!isLeaf ? <ExpandMoreIcon /> : null}
        sx={{
          m: 0,
          pl: 1,
          pointerEvents: isLeaf ? "none" : "auto",
        }}
      >
        <Stack direction="row" spacing={2} alignItems="center" justifyContent="space-between" width="100%">
          <Stack spacing={0.35} sx={{ minWidth: 0 }}>
            <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
              {isGisCriterion ? (
                <Tooltip title="Defined by GIS">
                  <MapOutlinedIcon sx={{ flexShrink: 0, fontSize: 16, color: "text.secondary" }} />
                </Tooltip>
              ) : null}
              <Tooltip title={criterion.name} placement="top-start">
                <Typography variant="body1" sx={{ color: "#FFFFFF", minWidth: 0, overflowWrap: "anywhere" }}>
                  {getCreateIssueCriterionDisplayName(criterion)}
                </Typography>
              </Tooltip>
              {elevation === 1 && (
              <Chip
                variant="outlined"
                label={criterion.type === "cost" ? "Cost" : "Benefit"}
                color={criterion.type === "cost" ? "error" : "success"}
                size="small"
              />
              )}
              {(decisionInput ? isLeaf : isGisCriterion && isLeaf) ? (
                <Chip
                  variant="outlined"
                  label={(decisionInput ? criterion.evaluationMode : getEffectiveGisEvaluationMode(criterion, selectedModel)) === "objective" ? "Objective values" : "Expert evaluation"}
                  size="small"
                />
              ) : null}
            </Stack>
            {decisionInput && isLeaf && <>
              {isGisCriterion && <Typography variant="caption" color="text.secondary" title={criterion.name}>
                GIS · {criterion.gisSource.criterionId}
              </Typography>}
              {criterion.evaluationMode === "expert" && <Typography variant="caption" color="text.secondary">
                Preference domain · {domainName || "Not assigned"}
              </Typography>}
              <ObjectiveCriterionStatus report={report} alternatives={alternatives} mode={criterion.evaluationMode} />
            </>}
            {criterion.description ? (
              <Typography variant="body2" sx={{ color: "text.secondary", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                {criterion.description}
              </Typography>
            ) : null}
          </Stack>

          <Stack direction={"row"} spacing={1.5} alignItems={"center"}>
            <Divider flexItem orientation="vertical" />
            <Stack minWidth={42}>
              {isLeaf && weight != null && (!decisionInput || typeof weight === "number") && (
                <Chip
                  variant="outlined"
                  label={`${formatWeight(Number(weight))}`}
                  color="secondary"
                  size="small"
                />
              )}
            </Stack>
          </Stack>
        </Stack>
      </AccordionSummary>
      {!isLeaf && (
        <AccordionDetails sx={{ pl: 2, pt: 0, pb: elevation === 1 ? 1.5 : 1 }}>
          <Stack spacing={0}>
            {criterion.children.map((child) => (
              <CriterionAccordion
                key={child.id}
                criterion={child}
                weightMap={weightMap}
                selectedModel={selectedModel}
                decisionInput={decisionInput} verification={verification} alternatives={alternatives}
                domainAssignments={domainAssignments} domainNameMap={domainNameMap} weightingConfig={weightingConfig}
                elevation={0}
              />
            ))}
          </Stack>
        </AccordionDetails>
      )}
    </GlassAccordion>
  );
};
