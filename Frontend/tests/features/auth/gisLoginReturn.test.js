import { describe, expect, it, vi } from "vitest";
import {
  authPathWithGisReturn,
  configuredGisUrl,
  getGisLoginReturn,
  rememberGisReturnForSignup,
  takeGisLoginReturn,
  validateGisLoginReturn,
} from "../../../src/features/auth/logic/gisLoginReturn";

const root = "http://localhost:5177/";
const configured = new URL(root);
const draft = root + "?dss_state=" + "a".repeat(43);
const issueId = "b".repeat(24);
const search = (returnTo) => "?" + new URLSearchParams({ returnTo });

describe("GIS authentication return", () => {
  it.each([root, draft, root + "?dss_issue_id=" + issueId + "&dss_return_view=active&dss_return_tab=2"])(
    "preserves a supported context",
    (target) => expect(validateGisLoginReturn(target, configured)).toBe(target),
  );

  it.each([
    "https://example.invalid/", "//localhost:5177/", "javascript:alert(1)",
    "http://localhost:5177.evil.test/", "http://name@localhost:5177/",
    "http://localhost:5177/./", "http://localhost:5177/%2e/", root + "#login",
    root + "login", root + "?returnTo=" + root, root + "?dss_state=%61",
    draft + "&dss_state=" + "b".repeat(43), draft + "&dss_issue_id=" + issueId,
    root + "?dss_issue_id=" + issueId + "&dss_return_view=finished&dss_return_tab=1",
  ])("rejects unsafe or ambiguous destinations", (target) => {
    expect(validateGisLoginReturn(target, configured)).toBeNull();
  });

  it("allows explicit HTTPS and development loopback only", () => {
    expect(configuredGisUrl(root, false)).toBeNull();
    expect(configuredGisUrl("https://gis.example.test/", false)?.origin).toBe("https://gis.example.test");
  });

  it("preserves a configured HTTPS GIS subpath in login returns", () => {
    const productionGis = new URL("https://cretevalleydss.ujaen.es/gis/");
    const issue = productionGis.toString() + "?dss_issue_id=" + issueId + "&dss_return_view=finished";
    expect(configuredGisUrl(productionGis.toString(), false)?.pathname).toBe("/gis/");
    expect(validateGisLoginReturn(issue, productionGis)).toBe(issue);
    expect(validateGisLoginReturn("https://evil.example/gis/?dss_state=" + "a".repeat(43), productionGis)).toBeNull();
  });

  it("returns only one configured GIS destination from the DSS login query", () => {
    vi.stubEnv("VITE_GIS_INTEGRATION_URL", root);
    try {
      expect(getGisLoginReturn(search(draft))).toBe(draft);
      expect(getGisLoginReturn(search("https://example.invalid/"))).toBeNull();
      expect(getGisLoginReturn(search(draft) + "&returnTo=" + encodeURIComponent(root))).toBeNull();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("preserves the verified destination through signup in the same tab, once", () => {
    vi.stubEnv("VITE_GIS_INTEGRATION_URL", root);
    try {
      expect(authPathWithGisReturn("/signup", search(draft))).toBe("/signup" + search(draft));
      rememberGisReturnForSignup(search(draft));
      expect(takeGisLoginReturn("")).toBe(draft);
      expect(takeGisLoginReturn("")).toBeNull();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
