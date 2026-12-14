import { Stack, Typography } from "@mui/material";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";

export function CreateIssueInfoNote({ children, sx }) {
  return (
    <Stack direction="row" spacing={0.65} alignItems="flex-start" sx={{ minWidth: 0, ...sx }}>
      <InfoOutlinedIcon sx={{ color: "text.secondary", fontSize: 16, flexShrink: 0, mt: "2px" }} />
      <Typography
        component="div"
        variant="body2"
        sx={{ color: "text.secondary", fontSize: "0.875rem", lineHeight: 1.45, minWidth: 0 }}
      >
        {children}
      </Typography>
    </Stack>
  );
}
