import { Box, Typography } from "@mui/material";
import AccountTreeRoundedIcon from "@mui/icons-material/AccountTreeRounded";
import BarChartRoundedIcon from "@mui/icons-material/BarChartRounded";
import EmojiEventsRoundedIcon from "@mui/icons-material/EmojiEventsRounded";
import GroupsRoundedIcon from "@mui/icons-material/GroupsRounded";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import LightbulbRoundedIcon from "@mui/icons-material/LightbulbRounded";
import InsightsRoundedIcon from "@mui/icons-material/InsightsRounded";
import LightbulbOutlinedIcon from "@mui/icons-material/LightbulbOutlined";
import TuneRoundedIcon from "@mui/icons-material/TuneRounded";
import ViewListRoundedIcon from "@mui/icons-material/ViewListRounded";
import {
  dashboardRootSx,
  issueSummaryGridSx,
  summaryValueSx,
  summaryValueIconSx,
  sectionTitleSx,
  summaryPanelSx,
  summaryPanelHeaderSx,
  summaryHeaderIconSx,
  findingsGridSx,
  keyFindingsPanelSx,
  findingCardSx,
  findingListSx,
  findingHeadlineSx,
  findingBodySx,
  findingTitleSx,
} from "../dashboard.styles.js";

import FinalResultRanking from "./FinalResultRanking.jsx";

const SummaryValue = ({ icon, label, value }) => (
  <Box sx={summaryValueSx}>
    <Box sx={summaryValueIconSx} aria-hidden="true">{icon}</Box>
    <Box sx={{ minWidth: 0 }}>
      <Typography variant="body2" color="text.secondary">{label}</Typography>
      <Typography variant="body1" sx={{ mt: 0.2, minWidth: 0, fontWeight: 500, overflowWrap: "break-word" }}>{value}</Typography>
    </Box>
  </Box>
);

const findingIcons = [LightbulbOutlinedIcon, BarChartRoundedIcon, InsightsRoundedIcon];

const FindingCard = ({ finding, index }) => {
  const FindingIcon = findingIcons[index] ?? BarChartRoundedIcon;
  return (
    <Box sx={findingCardSx(index)}>
      <FindingIcon className="finding-icon" sx={{ fontSize: 21 }} aria-hidden="true" />
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="subtitle2" sx={findingTitleSx}>{finding.title}</Typography>
        {Array.isArray(finding.items) ? (
          <Box component="ul" sx={findingListSx}>
            {finding.items.map((item) => <Box component="li" key={item}><Typography variant="body2">{item}</Typography></Box>)}
          </Box>
        ) : (
          <>
            {finding.headline && <Typography variant="body1" sx={findingHeadlineSx}>{finding.headline}</Typography>}
            <Typography variant="body2" sx={findingBodySx}>{finding.text}</Typography>
          </>
        )}
      </Box>
    </Box>
  );
};

const DashboardView = ({ data }) => {
  const ranking = data.result.ranking;

  return (
    <Box sx={dashboardRootSx}>
      <Box component="section" aria-labelledby="issue-summary-title" sx={summaryPanelSx}>
        <Box sx={summaryPanelHeaderSx}>
          <Box sx={summaryHeaderIconSx()}><InfoOutlinedIcon sx={{ fontSize: 18 }} /></Box>
          <Typography id="issue-summary-title" variant="h6" sx={sectionTitleSx}>Issue summary</Typography>
        </Box>
        <Box sx={issueSummaryGridSx}>
          <SummaryValue icon={<ViewListRoundedIcon sx={{ fontSize: 18 }} />} label="Alternatives" value={data.issueSummary.alternativesCount} />
          <SummaryValue icon={<AccountTreeRoundedIcon sx={{ fontSize: 18 }} />} label="Criteria" value={data.issueSummary.criteriaCount} />
          <SummaryValue icon={<GroupsRoundedIcon sx={{ fontSize: 18 }} />} label="Experts" value={data.issueSummary.expertsCount} />
          <SummaryValue icon={<TuneRoundedIcon sx={{ fontSize: 18 }} />} label="Evaluation model" value={data.issueSummary.modelName} />
        </Box>
      </Box>

      <Box component="section" aria-labelledby="final-result-title" sx={summaryPanelSx}>
        <Box sx={summaryPanelHeaderSx}>
          <Box sx={summaryHeaderIconSx("gold")}><EmojiEventsRoundedIcon sx={{ fontSize: 18 }} /></Box>
          <Typography id="final-result-title" variant="h6" sx={sectionTitleSx}>Final result</Typography>
        </Box>
        {data.result.available ? (
          <FinalResultRanking ranking={ranking} decoration={data.result.decoration} />
        ) : (
          <Typography variant="body2" color="text.secondary">{data.result.vikorRanking?.status === "invalid"
            ? data.result.unavailableReason : "No final result is available."}</Typography>
        )}
      </Box>

      {data.findings.length > 0 && (
        <Box component="section" aria-labelledby="key-findings-title" sx={keyFindingsPanelSx}>
          <Box sx={summaryPanelHeaderSx}>
            <Box sx={summaryHeaderIconSx("gold")}><LightbulbRoundedIcon sx={{ fontSize: 18 }} /></Box>
            <Typography id="key-findings-title" variant="h6" sx={sectionTitleSx}>Key findings</Typography>
          </Box>
          <Box sx={[findingsGridSx, { gridTemplateColumns: { xs: "minmax(0, 1fr)", lg: `repeat(${data.findings.length}, minmax(0, 1fr))` } }]}>
            {data.findings.map((finding, index) => <FindingCard key={finding.kind} finding={finding} index={index} />)}
          </Box>
        </Box>
      )}
    </Box>
  );
};

export default DashboardView;
