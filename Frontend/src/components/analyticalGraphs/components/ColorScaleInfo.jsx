import { useState } from "react";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import { Box, ClickAwayListener, IconButton, Tooltip, Typography } from "@mui/material";

export default function ColorScaleInfo({ colors = [], minimum, maximum, guidance, details, label = "Color scale information" }) {
  const [open, setOpen] = useState(false);
  const hasScale = minimum != null && maximum != null;
  return <ClickAwayListener onClickAway={() => setOpen(false)}>
    <Box sx={{ display: "inline-flex", alignSelf: "flex-start" }} onKeyDown={(event) => {
      if (event.key === "Escape" && open) { event.stopPropagation(); setOpen(false); }
    }}>
      <Tooltip open={open} onOpen={() => setOpen(true)} onClose={() => setOpen(false)} describeChild enterTouchDelay={0} leaveTouchDelay={4000}
        title={<Box>
          {hasScale && colors.length > 1 && minimum !== maximum && <Box sx={{ width: 140, height: 8, borderRadius: 1, background: `linear-gradient(to right, ${colors.join(", ")})` }} />}
          {hasScale && <Typography component="span" variant="caption">{minimum === maximum ? `Value ${minimum}` : `Min ${minimum} · Max ${maximum}`}</Typography>}
          {guidance && <Typography component="span" variant="caption" sx={{ display: "block" }}>{guidance}</Typography>}
          {details && <Typography component="span" variant="caption" sx={{ display: "block" }}>{details}</Typography>}
        </Box>}>
        <IconButton size="small" aria-label={label} onClick={() => setOpen(true)}><InfoOutlinedIcon fontSize="small" /></IconButton>
      </Tooltip>
    </Box>
  </ClickAwayListener>;
}
