import { Button } from "@mui/material";
import PublicIcon from "@mui/icons-material/Public";

import { configuredGisUrl } from "../auth/logic/gisLoginReturn";
import { isGisIntegrationEnabled } from "../../services/gisIntegration.service";

const buildIssueUrl = (issueId, returnView, returnTab) => {
  const id = String(issueId || "").trim();
  const url = configuredGisUrl();
  if (!isGisIntegrationEnabled() || !url || !/^[a-f0-9]{24}$/i.test(id)) return null;
  url.searchParams.set("dss_issue_id", id);
  const view = returnView === "finished" ? "finished" : "active";
  url.searchParams.set("dss_return_view", view);
  if (view === "active" && Number.isInteger(returnTab) && returnTab >= 0 && returnTab <= 4) {
    url.searchParams.set("dss_return_tab", String(returnTab));
  }
  return url.toString();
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
      color="secondary"
      startIcon={<PublicIcon />}
      aria-label="View in GIS"
      sx={{ textTransform: "none", whiteSpace: "nowrap" }}
    >
      View in GIS
    </Button>
  );
};

export default GISIssueButton;
