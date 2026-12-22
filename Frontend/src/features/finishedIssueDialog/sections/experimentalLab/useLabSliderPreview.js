import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { AuthContext } from "../../../../context/auth/auth.context.js";

// Plugins supply input keys, trusted previews and confirmation. Only server
// confirmations enter the save cache. Pointer holds never start confirmations.
export function useLabSliderPreview({ scope: snapshotScope, inputKey, input, enabled = true, curveKey = null,
  loadCurve, readCurve, localPreview, initialConfirmed = null, confirm, delay = 250 }) {
  const accountId = useContext(AuthContext)?.value?.id ?? null;
  const scope = snapshotScope ? JSON.stringify([accountId, snapshotScope]) : null;
  const latest = useRef(null);
  latest.current = { scope, inputKey, input, enabled, curveKey, loadCurve, confirm };
  const cache = useRef({ scope: null, entries: new Map(), curves: new Map() });
  if (cache.current.scope !== scope) cache.current = { scope, entries: new Map(), curves: new Map() };
  const [curve, setCurve] = useState(null);
  const [previous, setPrevious] = useState(null);
  const [state, setState] = useState(null);
  const [blockedScope, setBlockedScope] = useState(null);
  const [blockedMessage, setBlockedMessage] = useState("");
  const [revision, setRevision] = useState(0);
  const [commitRevision, setCommitRevision] = useState(0);
  const [interacting, setInteracting] = useState(false);
  const pointer = useRef(null);
  const blockedRef = useRef(null);
  const committed = useRef(0);

  const endInteraction = useCallback((event) => {
    const active = pointer.current;
    if (!active || (event?.pointerId != null && event.pointerId !== active.id)) return;
    pointer.current = null;
    window.removeEventListener("pointerup", endInteraction, true);
    window.removeEventListener("pointercancel", endInteraction, true);
    window.removeEventListener("blur", endInteraction);
    setInteracting(false);
    setCommitRevision((n) => n + 1);
  }, []);
  const startInteraction = useCallback((event) => {
    if (pointer.current || event.isPrimary === false || (event.button != null && event.button !== 0)) return;
    pointer.current = { id: event.pointerId, target: event.currentTarget };
    setInteracting(true);
    window.addEventListener("pointerup", endInteraction, true);
    window.addEventListener("pointercancel", endInteraction, true);
    window.addEventListener("blur", endInteraction);
  }, [endInteraction]);
  useEffect(() => () => {
    pointer.current = null;
    window.removeEventListener("pointerup", endInteraction, true);
    window.removeEventListener("pointercancel", endInteraction, true);
    window.removeEventListener("blur", endInteraction);
  }, [endInteraction]);

  useEffect(() => {
    if (!scope || !curveKey || blockedScope === scope || !latest.current.loadCurve) return undefined;
    const curves = cache.current.curves;
    const hit = curves.get(curveKey);
    if (hit && hit.expires > Date.now()) {
      setCurve({ scope, key: curveKey, value: hit.value });
      return undefined;
    }
    const controller = new AbortController();
    let active = true;
    Promise.resolve().then(() => {
      if (!active || latest.current.scope !== scope || latest.current.curveKey !== curveKey) return null;
      return latest.current.loadCurve(curveKey, controller.signal);
    }).then((value) => {
      if (!active || !value || latest.current.scope !== scope || latest.current.curveKey !== curveKey) return;
      if (value.status === "stale") {
        cache.current.entries.clear(); curves.clear(); blockedRef.current = scope; setBlockedScope(scope); setBlockedMessage(value.message || "The official snapshot has changed.");
        setState({ scope, key: latest.current.inputKey, status: "stale", message: value.message });
        return;
      }
      curves.delete(curveKey);
      curves.set(curveKey, { value, expires: Date.now() + 10 * 60_000 });
      if (curves.size > 8) curves.delete(curves.keys().next().value);
      setCurve({ scope, key: curveKey, value });
    }).catch(() => { /* An unavailable curve falls back to confirmation. */ });
    return () => { active = false; controller.abort(); };
  }, [scope, curveKey, revision, blockedScope]);

  useEffect(() => {
    if (!scope || !inputKey || !enabled || !latest.current.confirm || interacting || blockedScope === scope) return undefined;
    const entries = cache.current.entries;
    if (initialConfirmed) {
      setPrevious({ scope, key: inputKey, value: initialConfirmed });
      setState({ scope, key: inputKey, status: "ready" });
      return undefined;
    }
    const hit = entries.get(inputKey);
    if (hit && hit.expires > Date.now()) {
      setPrevious({ scope, key: inputKey, value: hit.value });
      setState({ scope, key: inputKey, status: "ready" });
      committed.current = commitRevision;
      return undefined;
    }
    const controller = new AbortController();
    let active = true;
    const current = () => active && !pointer.current && blockedRef.current !== scope && latest.current.scope === scope
      && latest.current.inputKey === inputKey && latest.current.enabled;
    const run = async () => {
      if (!current()) return;
      setState({ scope, key: inputKey, status: "loading" });
      try {
        const response = await latest.current.confirm(latest.current.input, controller.signal);
        if (!current()) return;
        if (response?.status !== "ready" || !response.value) {
          if (response?.status === "stale") {
            entries.clear(); cache.current.curves.clear(); blockedRef.current = scope; setBlockedScope(scope); setBlockedMessage(response.message || "The official snapshot has changed.");
          }
          setState({ scope, key: inputKey, status: response?.status || "error", message: response?.message });
          return;
        }
        entries.delete(inputKey);
        entries.set(inputKey, { value: response.value, expires: Date.now() + 10 * 60_000 });
        if (entries.size > 128) entries.delete(entries.keys().next().value);
        setPrevious({ scope, key: inputKey, value: response.value });
        setState({ scope, key: inputKey, status: "ready" });
      } catch {
        if (current()) setState({ scope, key: inputKey, status: "error" });
      }
    };
    const immediate = commitRevision !== committed.current;
    committed.current = commitRevision;
    const timer = setTimeout(run, immediate ? 0 : delay);
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [scope, inputKey, enabled, revision, commitRevision, delay, interacting, blockedScope, initialConfirmed]);

  const hit = enabled && inputKey ? cache.current.entries.get(inputKey) : null;
  const blocked = !!scope && blockedScope === scope;
  const confirmed = !blocked && !interacting && enabled
    ? initialConfirmed || (hit && hit.expires > Date.now() ? hit.value : null) : null;
  const activeState = state?.scope === scope && state.key === inputKey ? state : null;
  const activeCurve = curve?.scope === scope && curve.key === curveKey ? curve.value : null;
  const curveValue = activeCurve && readCurve?.(activeCurve, input);
  const live = enabled && inputKey && !blocked ? (confirmed || localPreview?.(input)
    || (curveValue?.gap ? null : curveValue)) : null;
  const prior = previous?.scope === scope ? previous : null;
  return { confirmed, display: live || prior?.value || null, previousKey: prior?.key ?? null,
    curveSource: activeCurve?.source ?? null, curveGap: !!curveValue?.gap && !confirmed,
    isLive: !!live && !confirmed, interacting,
    status: !enabled ? "invalid" : blocked ? "stale" : confirmed ? "ready" : interacting ? "loading" : activeState?.status || "loading",
    message: blocked ? blockedMessage : activeState?.message, sliderProps: { onPointerDownCapture: startInteraction,
      onChangeCommitted: (event) => { if (!event?.type?.startsWith("key")) endInteraction(event); },
      onBlur: (event) => { if (pointer.current?.target === event.currentTarget) endInteraction(); } },
    retry: () => {
      cache.current.entries.delete(inputKey); blockedRef.current = null; setBlockedScope(null); setBlockedMessage(""); setRevision((n) => n + 1);
    } };
}
