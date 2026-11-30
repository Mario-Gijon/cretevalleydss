import { Button } from "@mui/material";
import PublicIcon from "@mui/icons-material/Public";

const GIS_URL = import.meta.env.VITE_GIS_INTEGRATION_URL;

const buildIssueUrl = (issueId, returnView, returnTab) => {
  const id = String(issueId || "").trim();
  if (!GIS_URL || !id) return null;
  try {
    const url = new URL(GIS_URL);
    url.searchParams.set("dss_issue_id", id);
    const view = returnView === "finished" ? "finished" : "active";
    url.searchParams.set("dss_return_view", view);
    if (view === "active" && Number.isInteger(returnTab) && returnTab >= 0 && returnTab <= 4) {
      url.searchParams.set("dss_return_tab", String(returnTab));
    }
    return url.toString();
  } catch {
    return null;
  }
};

/** Opens the named GIS viewer without placing session credentials in the URL. */
const GISIssueButton = ({ issueId, returnView = "active", returnTab = 0, size = "small", variant = "outlined" }) => {
  const href = buildIssueUrl(issueId, returnView, returnTab);
  if (!href) return null;
  return (
    <Button
      component="a"
      href={href}
      target="crete-valley-gis"
      rel="opener"
      referrerPolicy="no-referrer"
      size={size}
      variant={variant}
      startIcon={<PublicIcon />}
      aria-label="View alternatives in GIS"
      sx={{ textTransform: "none", whiteSpace: "nowrap" }}
    >
      View alternatives in GIS
    </Button>
  );
};

export default GISIssueButton;
