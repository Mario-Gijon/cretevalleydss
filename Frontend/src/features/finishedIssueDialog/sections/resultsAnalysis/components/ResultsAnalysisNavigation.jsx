import { Tab, Tabs } from "@mui/material";
import ScienceRoundedIcon from "@mui/icons-material/ScienceRounded";
import { RESULTS_ANALYSIS_VIEWS } from "../logic/resultsAnalysisNavigation";

const labels = {
  [RESULTS_ANALYSIS_VIEWS.VISUALIZATIONS]: "Visualizations",
  [RESULTS_ANALYSIS_VIEWS.INTERPRETATION]: "Interpretation",
  [RESULTS_ANALYSIS_VIEWS.EXPERIMENTAL_LAB]: "Experimental Lab",
};

const ResultsAnalysisNavigation = ({ activeView, onChange, showLab = false }) => (
  <Tabs aria-label="Analysis views" value={activeView} onChange={(_, view) => onChange(view)} variant="standard" textColor="secondary"
    sx={[{ minHeight: 42, "& .MuiTabs-scroller": { overflow: "visible !important" },
      "& .MuiTabs-flexContainer": { flexWrap: "wrap" }, "& .MuiTabs-indicator": { display: "none" },
      "& .MuiTab-root": { minWidth: 0, minHeight: 42, px: { xs: 1, sm: 2 }, fontSize: { xs: "0.8rem", sm: "0.875rem" }, borderBottom: "2px solid transparent" },
      "& .MuiTab-root.Mui-selected": { borderBottomColor: "secondary.main" },
      "& .MuiTab-root.Mui-focusVisible": { outline: "2px solid", outlineColor: "secondary.main", outlineOffset: -2 },
    }, (theme) => theme.applyStyles("light", {
      "& .MuiTab-root.Mui-selected": { color: "primary.main", borderBottomColor: "primary.main" },
    })]}>
    {Object.values(RESULTS_ANALYSIS_VIEWS).filter((view) => view !== RESULTS_ANALYSIS_VIEWS.EXPERIMENTAL_LAB || showLab).map((view) =>
      <Tab key={view} value={view} label={labels[view]} id={`analysis-tab-${view}`} aria-label={labels[view]} aria-controls={`analysis-panel-${view}`}
        {...(view === RESULTS_ANALYSIS_VIEWS.EXPERIMENTAL_LAB ? { icon: <ScienceRoundedIcon fontSize="small" sx={{ color: "experimentalLab.main" }} />, iconPosition: "start" } : {})}
        sx={{ textTransform: "none", ...(view === RESULTS_ANALYSIS_VIEWS.EXPERIMENTAL_LAB ? { color: "experimentalLab.main", "&.Mui-selected": { color: "experimentalLab.main", borderBottomColor: "experimentalLab.main" }, "&.Mui-focusVisible": { outlineColor: "experimentalLab.main" } } : {}) }} />)}
  </Tabs>
);

export default ResultsAnalysisNavigation;
