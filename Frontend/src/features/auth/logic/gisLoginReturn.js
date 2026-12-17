const STATE = /^[A-Za-z0-9_-]{32,128}$/;
const DRAFT_ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const ISSUE_ID = /^[a-f0-9]{24}$/i;
const SIGNUP_RETURN_KEY = "cv-dss-gis-signup-return";

export function configuredGisUrl(raw = import.meta.env.VITE_GIS_INTEGRATION_URL, development = import.meta.env.DEV) {
  try {
    const url = new URL(raw);
    const localHttp = development && url.protocol === "http:"
      && ["localhost", "127.0.0.1"].includes(url.hostname);
    const publicPath = url.protocol === "https:" && /^\/(?:[A-Za-z0-9._~-]+\/)*$/.test(url.pathname);
    if ((!localHttp && !publicPath) || url.username || url.password || url.search || url.hash) return null;
    return url;
  } catch {
    return null;
  }
}

export function validateGisLoginReturn(raw, configured = configuredGisUrl()) {
  if (!configured || typeof raw !== "string" || raw.length > 512) return null;
  const root = configured.toString();
  if (raw === root) return root;
  if (!raw.startsWith(root + "?") || !/^[a-zA-Z0-9_=&-]+$/.test(raw.slice(root.length + 1))) return null;

  const url = new URL(raw);
  const params = url.searchParams;
  const keys = [...params.keys()];
  if (keys.length === 1 && (STATE.test(params.get("dss_state") ?? "")
    || DRAFT_ID.test(params.get("dss_draft_id") ?? ""))) return url.toString();

  if (keys.length !== new Set(keys).size
    || !keys.every((key) => ["dss_issue_id", "dss_return_view", "dss_return_tab"].includes(key))
    || !ISSUE_ID.test(params.get("dss_issue_id") ?? "")) return null;

  const view = params.get("dss_return_view");
  const tab = params.get("dss_return_tab");
  if (view !== null && !["active", "finished"].includes(view)) return null;
  if (tab !== null && (view !== "active" || !/^[0-4]$/.test(tab))) return null;
  return url.toString();
}

export function getGisLoginReturn(search) {
  const values = new URLSearchParams(search).getAll("returnTo");
  return values.length === 1 ? validateGisLoginReturn(values[0]) : null;
}

export function authPathWithGisReturn(path, search) {
  const target = getGisLoginReturn(search);
  return target ? path + "?" + new URLSearchParams({ returnTo: target }) : path;
}

export function rememberGisReturnForSignup(search) {
  try {
    const target = getGisLoginReturn(search);
    if (target) sessionStorage.setItem(SIGNUP_RETURN_KEY, target);
    else sessionStorage.removeItem(SIGNUP_RETURN_KEY);
  } catch {
    // Registration works when the browser disallows tab storage.
  }
}

export function takeGisLoginReturn(search) {
  const direct = getGisLoginReturn(search);
  try {
    const pending = sessionStorage.getItem(SIGNUP_RETURN_KEY);
    sessionStorage.removeItem(SIGNUP_RETURN_KEY);
    return direct || (!new URLSearchParams(search).has("returnTo") && validateGisLoginReturn(pending)) || null;
  } catch {
    return direct;
  }
}
