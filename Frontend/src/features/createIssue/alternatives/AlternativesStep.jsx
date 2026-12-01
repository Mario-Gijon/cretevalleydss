import { useMemo, useState } from "react";
import {
  Stack,
  TextField,
  Button,
  List,
  Divider,
  Collapse,
  Typography,
  Alert,
} from "@mui/material";
import { useTheme } from "@mui/material/styles";
import AddIcon from "@mui/icons-material/Add";
import CancelOutlinedIcon from "@mui/icons-material/CancelOutlined";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import InboxOutlinedIcon from "@mui/icons-material/InboxOutlined";
import { TransitionGroup } from "react-transition-group";
import PublicIcon from "@mui/icons-material/Public";
import { isGisHandoffAvailable, startGisHandoff } from "../../../services/gisIntegration.service";

import {
  addAlternative,
  removeAlternative,
  saveEditAlternative,
} from "../logic/createIssueAlternatives";
import { AlternativeItem } from "./components/AlternativeItem.jsx";
import { ConfirmationDialog } from "../../../components/StyledComponents/ConfirmationDialog";
import EmptyState from "../../../components/StyledComponents/EmptyState";
import { useCreateIssueContext } from "../context/createIssue.context";
import {
  createIssueStepContainerSx,
  getCreateIssueRowDividerSx,
  getCreateIssueStepEmptyStateSx,
  getCreateIssueStepScrollableSx,
} from "../styles/createIssueStep.styles";

export const AlternativesStep = () => {
  const theme = useTheme();
  const { alternatives, setAlternatives, gisDraftContextId, persistDraftNow } = useCreateIssueContext();
  const [gisHandoffBusy, setGisHandoffBusy] = useState(false);
  const [gisHandoffError, setGisHandoffError] = useState("");

  const [inputValue, setInputValue] = useState("");
  const [inputDescription, setInputDescription] = useState("");
  const [inputError, setInputError] = useState("");
  const [editingAlternative, setEditingAlternative] = useState(null);
  const [editValue, setEditValue] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editError, setEditError] = useState(null);
  const [openRemoveAlternativeDialog, setOpenRemoveAlternativeDialog] = useState(false);
  const [alternativeToRemove, setAlternativeToRemove] = useState(null);

  const reversed = useMemo(() => alternatives.slice().reverse(), [alternatives]);

  const handleCreateGeographicalAlternatives = async () => {
    setGisHandoffError("");
    setGisHandoffBusy(true);
    try {
      const saved = await persistDraftNow();
      const destination = await startGisHandoff(saved?.id || gisDraftContextId);
      window.location.assign(destination);
    } catch (error) {
      setGisHandoffError(error?.message || "Could not open the local GIS.");
      setGisHandoffBusy(false);
    }
  };

  const handleAddAlternative = () => {
    addAlternative(
      inputValue,
      inputDescription,
      alternatives,
      setAlternatives,
      setInputValue,
      setInputError,
      setInputDescription
    );
  };

  const handleAskRemoveAlternative = (item) => {
    setAlternativeToRemove(item);
    setOpenRemoveAlternativeDialog(true);
  };

  const handleCancelRemoveAlternative = () => {
    setOpenRemoveAlternativeDialog(false);
    setAlternativeToRemove(null);
  };

  const handleConfirmRemoveAlternative = () => {
    if (!alternativeToRemove) return;

    removeAlternative(alternativeToRemove.id, setAlternatives);
    handleCancelRemoveAlternative();
  };

  const handleSaveEdit = () => {
    saveEditAlternative(
      editValue,
      editDescription,
      editingAlternative,
      alternatives,
      setAlternatives,
      setEditingAlternative,
      setEditValue,
      setEditError
    );
  };

  const handleCancelEdit = () => {
    setEditingAlternative(null);
    setEditValue("");
    setEditDescription("");
    setEditError(null);
  };

  const handleEditAlternative = (item) => {
    setEditingAlternative(item);
    setEditValue(item.name);
    setEditDescription(item.description || "");
    setEditError(null);
  };

  return (
    <Stack spacing={1.5} sx={createIssueStepContainerSx}>
      <Stack spacing={0.25}>
        <Typography variant="h6">
          Alternatives
        </Typography>
        <Typography variant="caption" sx={{ color: "text.secondary", fontWeight: 900 }}>
          {alternatives.length} added
        </Typography>
      </Stack>

      {isGisHandoffAvailable() && <Stack spacing={0.75} sx={{ p: 1.25, border: `1px solid ${theme.palette.divider}`, borderRadius: 2, bgcolor: theme.palette.action.hover }}>
        <Stack direction={{ xs: "column", sm: "row" }} spacing={1} alignItems={{ sm: "center" }} justifyContent="space-between">
          <Stack spacing={0.2}>
            <Typography variant="subtitle2">Create geographical alternatives</Typography>
            <Typography variant="caption" color="text.secondary">Use a GIS project and return a confirmed comparison publication.</Typography>
          </Stack>
          <Button
            variant="outlined"
            color="info"
            startIcon={<PublicIcon />}
            onClick={handleCreateGeographicalAlternatives}
            disabled={gisHandoffBusy}
            sx={{ flexShrink: 0 }}
          >{gisHandoffBusy ? "Opening GIS…" : "Open Crete Valley GIS"}</Button>
        </Stack>
        {gisHandoffError && <Alert severity="error" onClose={() => setGisHandoffError("")}>{gisHandoffError}</Alert>}
      </Stack>}

      <Stack spacing={0.75}>
        <Stack direction={{ xs: "column", sm: "row" }} spacing={1.25} alignItems="stretch">
          <TextField
          variant="outlined"
          placeholder="Alternative"
          autoComplete="off"
          size="small"
          value={inputValue}
          onChange={(event) => {
            setInputValue(event.target.value);
            setInputError("");
          }}
          onKeyDown={(event) => event.key === "Enter" && handleAddAlternative()}
          error={Boolean(inputError)}
          helperText={inputError}
          color="secondary"
          inputProps={{ maxLength: 60 }}
            fullWidth
            sx={{ flex: 1 }}
          />
          <Button
            startIcon={<AddIcon />}
            sx={{ width: { xs: "100%", sm: "auto" }, alignSelf: { sm: "flex-start" } }}
            color="info" variant="outlined" onClick={handleAddAlternative}
            disabled={!inputValue.trim()}
          >Add</Button>
        </Stack>
        <TextField
          variant="outlined"
          placeholder="Optional description"
          autoComplete="off"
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

      {alternatives.length === 0 ? (
        <EmptyState icon={<InboxOutlinedIcon fontSize="large" />} title="No alternatives yet" description="Add at least two alternatives to compare them." sx={getCreateIssueStepEmptyStateSx(theme)} />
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
                <AlternativeItem
                  item={item}
                  editingAlternative={editingAlternative}
                  editValue={editValue}
                  setEditValue={setEditValue}
                  editDescription={editDescription}
                  setEditDescription={setEditDescription}
                  setEditError={setEditError}
                  editError={editError}
                  handleSaveEdit={handleSaveEdit}
                  handleCancelEdit={handleCancelEdit}
                  handleEditAlternative={handleEditAlternative}
                  handleRemoveAlternative={handleAskRemoveAlternative}
                />
                {index !== reversed.length - 1 ? (
                  <Divider sx={getCreateIssueRowDividerSx(theme)} />
                ) : null}
              </Collapse>
            ))}
          </TransitionGroup>
        </List>
      )}

      <ConfirmationDialog
        open={openRemoveAlternativeDialog}
        onClose={handleCancelRemoveAlternative}
        tone="error"
        headerIcon={<DeleteOutlineIcon />}
        title="Delete alternative?"
        subtitle={
          alternativeToRemove
            ? `Are you sure you want to delete "${alternativeToRemove.name}"?`
            : "Are you sure you want to delete this alternative?"
        }
        actions={[
          {
            id: "cancel-delete-alternative",
            label: "Cancel",
            color: "secondary",
            icon: <CancelOutlinedIcon />,
            iconOnly: true,
            ariaLabel: "Cancel alternative deletion",
            tooltip: "Cancel",
            onClick: handleCancelRemoveAlternative,
          },
          {
            id: "confirm-delete-alternative",
            label: "Delete alternative",
            color: "error",
            icon: <DeleteOutlineIcon />,
            onClick: handleConfirmRemoveAlternative,
            autoFocus: true,
          },
        ]}
        maxWidth="xs"
        fullWidth
      />
    </Stack>
  );
};
