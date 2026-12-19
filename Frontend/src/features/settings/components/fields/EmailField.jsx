import { TextField, IconButton, Button, CircularProgress } from "@mui/material";
import RefreshIcon from "@mui/icons-material/Refresh";
import EmailIcon from "@mui/icons-material/Email";

export default function EmailField({
  initialValue,
  value,
  setValue,
  currentPassword,
  setCurrentPassword,
  currentPasswordError,
  showReset,
  onSave,
  error,
  color,
  loading,
}) {
  const canSave = showReset && Boolean(currentPassword) && !loading;

  const handleKeyDown = (event) => {
    if (event.key === "Enter" && canSave) onSave();
  };

  return (
    <>
      <TextField
        label="Email"
        variant="filled"
        fullWidth
        value={value}
        onChange={(e) => setValue(e.target.value)}
        color={color}
        error={Boolean(error)}
        helperText={error}
        autoComplete="off"
        disabled={loading}
        onKeyDown={handleKeyDown}
        InputProps={{
          endAdornment: showReset ? (
            <IconButton
              aria-label="Reset email"
              onClick={() => setValue(initialValue)}
              disabled={loading}
              color="secondary"
              sx={{ ml: 1 }}
            >
              <RefreshIcon color={color} />
            </IconButton>
          ) : null,
        }}
        sx={{
          "& .MuiFilledInput-root": {
            borderRadius: 2,
            backgroundColor: "rgba(255,255,255,0.06)",
            border: "1px solid rgba(255,255,255,0.08)",
          },
          "& .MuiFilledInput-root:hover": {
            backgroundColor: "rgba(255,255,255,0.08)",
          },
          "& .MuiFilledInput-root.Mui-focused": {
            backgroundColor: "rgba(255,255,255,0.10)",
          },
        }}
      />
      {showReset && (
        <TextField
          label="Current password"
          type="password"
          autoComplete="current-password"
          variant="filled"
          fullWidth
          sx={{ mt: 2 }}
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          onKeyDown={handleKeyDown}
          error={Boolean(currentPasswordError)}
          helperText={currentPasswordError}
          disabled={loading}
        />
      )}
      <Button
        variant="contained"
        color={color}
        fullWidth
        sx={{ mt: 2, borderRadius: 2, fontWeight: 700, textTransform: "none", py: 1 }}
        startIcon={!loading && <EmailIcon />}
        disabled={!canSave}
        onClick={onSave}
      >
        {loading && <CircularProgress size={24} color="inherit" sx={{ mr: 1 }} />}
        Modify Email
      </Button>
    </>
  );
}
