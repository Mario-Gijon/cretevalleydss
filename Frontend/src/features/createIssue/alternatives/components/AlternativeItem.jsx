import { ListItem, ListItemText, IconButton, TextField, Stack, Tooltip, Typography } from "@mui/material";
import { Edit as EditIcon, Delete as DeleteIcon, CheckRounded as CheckRoundedIcon, CloseRounded as CloseRoundedIcon } from "@mui/icons-material";
import MapOutlinedIcon from "@mui/icons-material/MapOutlined";

export const AlternativeItem = ({
  item,
  editingAlternative,
  editValue,
  setEditValue,
  editDescription,
  setEditDescription,
  setEditError,
  editError,
  handleSaveEdit,
  handleCancelEdit,
  handleEditAlternative,
  handleRemoveAlternative,
}) => {
  const gisSource = item?.gisSource;
  const isGisAlternative = gisSource?.provider === "cretevalley-gis"
    && Boolean(gisSource.publicationId && gisSource.geometryId);
  const isEditing = !isGisAlternative && editingAlternative?.id === item.id;

  return (
    <ListItem
      secondaryAction={
        <Stack direction="row" spacing={0.5}>
          {!isEditing && (isGisAlternative ? (
            <Tooltip title="Edit in GIS">
              <span><IconButton aria-label="Edit in GIS" disabled><EditIcon color="inherit" /></IconButton></span>
            </Tooltip>
          ) : (
            <IconButton aria-label="edit" title="Edit" onClick={() => handleEditAlternative(item)}>
              <EditIcon color="warning" />
            </IconButton>
          ))}
          <IconButton
            aria-label="delete"
            title="Delete"
            onClick={() => handleRemoveAlternative(item)}
          >
            <DeleteIcon color="error" />
          </IconButton>
        </Stack>
      }
    >
      {isEditing ? (
        <Stack spacing={1} sx={{ width: "100%", pr: { xs: 0, sm: 8 } }}>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={0.5} alignItems="stretch">
          <TextField variant="outlined" size="small" value={editValue} fullWidth
            onChange={(e) => { setEditValue(e.target.value); setEditError(null); }}
            onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); handleCancelEdit(); } }}
            error={!!editError} helperText={editError} color="secondary" inputProps={{ maxLength: 60 }} autoFocus />
          <Stack direction="row" spacing={0.25} sx={{ alignSelf: { xs: "flex-end", sm: "center" } }}>
            <Tooltip title="Save changes"><IconButton aria-label="Save changes" onClick={handleSaveEdit} size="medium" color="success"><CheckRoundedIcon /></IconButton></Tooltip>
            <Tooltip title="Cancel editing"><IconButton aria-label="Cancel editing" onClick={handleCancelEdit} size="medium" color="warning"><CloseRoundedIcon /></IconButton></Tooltip>
          </Stack>
          </Stack>
          <TextField variant="outlined" size="small" multiline minRows={2} maxRows={5}
            value={editDescription} onChange={(e) => setEditDescription(e.target.value)}
            onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); handleCancelEdit(); } }}
            color="secondary" inputProps={{ maxLength: 500 }} helperText={`${editDescription.length} / 500`} fullWidth />
        </Stack>
      ) : (
        <ListItemText
          disableTypography
          primary={(
            <Stack direction="row" alignItems="center" spacing={0.65} sx={{ width: "100%", minWidth: 0 }}>
              {isGisAlternative ? (
                <Tooltip title="From Crete Valley GIS">
                  <MapOutlinedIcon sx={{ flexShrink: 0, fontSize: 16, color: "text.secondary" }} />
                </Tooltip>
              ) : null}
              <Tooltip title={item.name} placement="top-start">
                <Typography component="span" variant="body1" sx={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {item.name}
                </Typography>
              </Tooltip>
            </Stack>
          )}
          secondary={item.description ? (
            <Tooltip title={item.description} placement="top-start">
              <Typography component="span" variant="body2" sx={{ width: "100%", whiteSpace: "pre-wrap", display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: 3, overflow: "hidden" }}>
                {item.description}
              </Typography>
            </Tooltip>
          ) : null}
          sx={{
            minWidth: 0,
            maxWidth: "calc(100% - 96px)",
          }}
        />
      )}
    </ListItem>
  );
};
