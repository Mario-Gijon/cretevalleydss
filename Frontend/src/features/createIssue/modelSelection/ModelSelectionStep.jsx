import { useMemo, useState } from "react";
import {
  Stack,
  Typography,
  Grid2 as Grid,
  TextField,
  IconButton,
  Box,
  ToggleButton,
  InputAdornment,
  Tooltip,
} from "@mui/material";
import { useTheme } from "@mui/material/styles";

import FilterListIcon from "@mui/icons-material/FilterList";
import SearchIcon from "@mui/icons-material/Search";
import ClearIcon from "@mui/icons-material/Clear";
import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";

import { filterModels } from "../logic/createIssueModelSelection";
import { getLeafCriteria } from "../../../utils/criteria.utils";
import { useSnackbarAlertContext } from "../../../context/snackbarAlert/snackbarAlert.context";
import { useIssuesDataContext } from "../../../context/issues/issues.context";
import { useCreateIssueContext } from "../context/createIssue.context";
import {
  createIssueStepContainerSx,
  getCreateIssueModelPillToggleSx,
  getCreateIssueModelSelectedBadgeSx,
  getCreateIssueModelTileSx,
} from "../styles/createIssueStep.styles";

export const ModelSelectionStep = () => {
  const theme = useTheme();
  const { models } = useIssuesDataContext();
  const { showSnackbarAlert } = useSnackbarAlertContext();
  const {
    selectedModel,
    setSelectedModel,
    showConsensusModels,
    setShowConsensusModels,
    criteria,
  } = useCreateIssueContext();

  const [searchQuery, setSearchQuery] = useState("");

  const filteredModels = useMemo(
    () => filterModels(models, showConsensusModels, searchQuery),
    [models, showConsensusModels, searchQuery]
  );

  const handleConsensus = () => {
    setShowConsensusModels((previous) => !previous);
  };

  const handleSelectModel = (model) => {
    const leafCriteria = getLeafCriteria(criteria);
    if (model?.isMultiCriteria !== true && leafCriteria.length > 1) {
      showSnackbarAlert("This model does not support multiple criteria.", "error");
      return;
    }

    setSelectedModel(model);
  };

  return (
    <Stack spacing={2} sx={{ ...createIssueStepContainerSx, minHeight: "auto" }}>
      <Stack
        direction={{ xs: "column", sm: "row" }}
        spacing={1.25}
        alignItems={{ xs: "stretch", sm: "flex-end" }}
      >
        <Tooltip title="Show only decision models that support consensus.">
          <ToggleButton
            value="consensus"
            selected={showConsensusModels}
            onChange={handleConsensus}
            color="secondary"
            size="small"
            sx={getCreateIssueModelPillToggleSx(theme)}
          >
            <FilterListIcon sx={{ mr: 1 }} />
            Consensus
          </ToggleButton>
        </Tooltip>

        <TextField
          size="small"
          color="info"
          placeholder="Search model"
          variant="outlined"
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          sx={{ flex: 1, maxWidth: { xs: "100%", sm: 320 } }}
          autoComplete="off"
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon fontSize="small" />
                </InputAdornment>
              ),
              endAdornment: searchQuery ? (
                <InputAdornment position="end">
                  <IconButton onClick={() => setSearchQuery("")} size="small" edge="end">
                    <ClearIcon fontSize="small" />
                  </IconButton>
                </InputAdornment>
              ) : null,
            },
          }}
        />
      </Stack>

      <Grid container spacing={1.5} sx={{ width: "100%" }}>
        {filteredModels.map((model) => {
          const selected = selectedModel?._id === model?._id;

          return (
            <Grid key={model._id || model.name} item size={{ xs: 12, sm: 6, lg: 4 }}>
              <Box
                role="button"
                aria-pressed={selected}
                tabIndex={0}
                onClick={() => handleSelectModel(model)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    handleSelectModel(model);
                  }
                }}
                sx={getCreateIssueModelTileSx(theme, selected)}
              >
                {selected && (
                  <Box sx={getCreateIssueModelSelectedBadgeSx(theme)}>
                    <CheckCircleOutlineIcon sx={{ fontSize: 16 }} />
                    Selected
                  </Box>
                )}

                <Typography variant="subtitle1" sx={{ fontWeight: "fontWeightBold" }}>
                  {model.name}
                </Typography>

                <Typography variant="body2" sx={{ color: "text.secondary", fontWeight: 850, mt: 1 }}>
                  {model.smallDescription}
                </Typography>
              </Box>
            </Grid>
          );
        })}
      </Grid>
    </Stack>
  );
};
