import { useCallback, useEffect, useRef, useState } from "react";
import { discardIssueDraft, startIssueDraft, updateIssueDraft } from "../../../services/issueDraft.service";

const WAIT_MS = 1200;
const LOCAL_ONLY_FIELDS = new Set([
  "activeStep",
  "completed",
  "showConsensusModels",
  "draftVersion",
  "gisDraftContextId",
]);

const issueDataSnapshot = (wizard) => JSON.stringify(
  Object.fromEntries(
    Object.entries(wizard || {}).filter(([key]) => !LOCAL_ONLY_FIELDS.has(key)),
  ),
);

export function useIssueDraftAutosave(draft, wizard) {
  const [status, setStatus] = useState({ kind: draft?.id ? "saved" : "new" });
  const current = useRef(draft);
  const autosaveEnabled = useRef(Boolean(draft));
  const latest = useRef(wizard);
  latest.current = wizard;
  const lastSaved = useRef(issueDataSnapshot(wizard));
  const lastSubmission = useRef(null);
  const active = useRef(true);
  const write = useRef(null);
  const pending = useRef(null);
  const timer = useRef(null);
  const snapshot = issueDataSnapshot(wizard);

  const flush = useCallback(async (next = latest.current, submission = null) => {
    if (!current.current || !autosaveEnabled.current) return null;
    clearTimeout(timer.current);
    const dataSnapshot = issueDataSnapshot(next);
    const submissionKey = submission ? JSON.stringify(submission) : null;

    while (true) {
      if (write.current) await write.current;
      if (!autosaveEnabled.current) return null;
      if (!current.current.id) {
        if (active.current) setStatus({ kind: "saving" });
        write.current = startIssueDraft().then((started) => {
          if (started.version !== 1 || Object.keys(started.wizard).length || Object.keys(started.gis).length) {
            const error = new Error("You already have an issue draft in another tab. Open it before continuing.");
            error.code = "DRAFT_CONFLICT";
            throw error;
          }
          current.current = started;
          if (active.current) setStatus({ kind: "saved" });
        }).catch((error) => {
          if (active.current) setStatus({ kind: error.code === "DRAFT_CONFLICT" ? "conflict" : "error", message: error.message });
          throw error;
        }).finally(() => { write.current = null; });
        await write.current;
      }
      if (!pending.current && lastSaved.current === dataSnapshot
        && (!submissionKey || lastSubmission.current === submissionKey)) return current.current;
      if (!pending.current) {
        pending.current = {
          version: current.current.version,
          operationId: crypto.randomUUID(),
          wizard: next,
          ...(submission ? { submission } : {}),
        };
      }
      const operation = pending.current;
      if (active.current) setStatus({ kind: "saving" });
      write.current = updateIssueDraft(current.current.id, operation, { keepalive: JSON.stringify(operation).length < 15_000 })
        .then((saved) => {
          current.current = saved;
          lastSaved.current = issueDataSnapshot(operation.wizard);
          lastSubmission.current = operation.submission ? JSON.stringify(operation.submission) : null;
          pending.current = null;
          if (active.current) setStatus({ kind: "saved" });
        })
        .catch((error) => {
          if (active.current) setStatus({ kind: error.code === "DRAFT_CONFLICT" ? "conflict" : "error", message: error.message });
          throw error;
        })
        .finally(() => { write.current = null; });
      await write.current;
    }
  }, []);

  useEffect(() => {
    if (!draft || snapshot === lastSaved.current) return;
    setStatus((previous) => ["new", "saved"].includes(previous.kind) ? { kind: "saving" } : previous);
    timer.current = setTimeout(() => { void flush().catch(() => {}); }, WAIT_MS);
    return () => clearTimeout(timer.current);
  }, [draft, flush, snapshot]);

  useEffect(() => {
    if (!draft) return;
    active.current = true;
    const warn = (event) => {
      if (!autosaveEnabled.current || (lastSaved.current === issueDataSnapshot(latest.current) && !pending.current)) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      active.current = false;
      window.removeEventListener("beforeunload", warn);
      if (autosaveEnabled.current && !pending.current && lastSaved.current !== issueDataSnapshot(latest.current)) {
        void flush().catch(() => {});
      }
    };
  }, [draft, flush]);

  const stop = () => { autosaveEnabled.current = false; clearTimeout(timer.current); };
  const discard = async () => {
    stop();
    try {
      if (write.current) await write.current;
      if (current.current?.id) await discardIssueDraft(current.current);
    } catch (error) {
      autosaveEnabled.current = true;
      throw error;
    }
  };
  return { flush, status, discard, stop };
}
