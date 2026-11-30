import { Box, Stack, Tooltip, Typography } from "@mui/material";
import CategoryOutlinedIcon from "@mui/icons-material/CategoryOutlined";
import ViewInArRoundedIcon from "@mui/icons-material/ViewInArRounded";
import GISIssueButton from "../../../../gisIntegration/GISIssueButton.jsx";

import {
  overviewAlternativeRowSx,
  overviewInformationIconSx,
  issueInfoSharedViewportSx,
} from "../overview.styles";
import OverviewPanel from "./OverviewPanel";

const AlternativesPanel = ({ alternatives, issue }) => (
  <OverviewPanel
    title="Alternatives"
    icon={<CategoryOutlinedIcon fontSize="small" />}
    count={alternatives.length}
    action={issue?.hasGeographicAlternatives === true ? (
      <GISIssueButton issueId={issue.id} returnView="finished" />
    ) : null}
  >
    {alternatives.length ? (
      <Stack data-testid="overview-alternatives-list" spacing={0.75} sx={issueInfoSharedViewportSx}>
        {alternatives.map((alternative) => (
          <Box key={alternative.id} sx={overviewAlternativeRowSx}>
            <Box sx={overviewInformationIconSx()}>
              <ViewInArRoundedIcon fontSize="small" />
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Typography
                variant="body2"
                noWrap
                title={alternative.name}
                sx={{ fontWeight: "fontWeightBold" }}
              >
                {alternative.name}
              </Typography>
              {alternative.description ? (
                <Tooltip title={alternative.description} placement="top" describeChild>
                  <Typography
                    tabIndex={0}
                    variant="caption"
                    sx={{
                      mt: 0.15,
                      color: "text.secondary",
                      display: "-webkit-box",
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: "vertical",
                      overflow: "hidden",
                      lineHeight: 1.4,
                    }}
                  >
                    {alternative.description}
                  </Typography>
                </Tooltip>
              ) : null}
            </Box>
          </Box>
        ))}
      </Stack>
    ) : (
      <Typography color="text.secondary">
        No alternatives are available.
      </Typography>
    )}
  </OverviewPanel>
);

export default AlternativesPanel;
