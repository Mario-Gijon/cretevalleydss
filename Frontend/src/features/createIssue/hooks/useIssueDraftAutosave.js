import { useCallback, useEffect, useRef, useState } from "react";
import {
  discardIssueDraft,
  getIssueDraft,
  startIssueDraft,
  updateIssueDraft,
} from "../../../services/issueDraft.service";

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
  (_key, value) => value && typeof value === "object" && !Array.isArray(value)
    ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]]))
    : value,
);

const errorStatus = (error) => ({
  kind: error?.code === "DRAFT_CONFLICT" ? "conflict" : "error",
  message: error?.message || "The issue draft could not be saved.",
});

export function useIssueDraftAutosave(draft, wizard) {
  const [status, setStatus] = useState({ kind: draft?.id ? "saved" : "new" });
  const statusKind = useRef(status.kind);
  const current = useRef(draft);
  const autosaveEnabled = useRef(Boolean(draft));
  const latest = useRef(wizard);
  const snapshot = issueDataSnapshot(wizard);
  latest.current = wizard;
  const renderedSnapshot = useRef(snapshot);

  const lastSaved = useRef(snapshot);
  const lastSubmission = useRef(draft?.submission ? JSON.stringify(draft.submission) : null);
  const desired = useRef({ wizard, snapshot });
  const desiredSubmission = useRef(null);
  const pending = useRef(null);
  const active = useRef(true);
  const write = useRef(null);
  const timer = useRef(null);
  statusKind.current = status.kind;

  if (snapshot !== renderedSnapshot.current) {
    renderedSnapshot.current = snapshot;
    desired.current = { wizard, snapshot };
    if (desiredSubmission.current?.snapshot !== snapshot) desiredSubmission.current = null;
  }

  const flush = useCallback((next = latest.current, submission = null) => {
    if (!current.current || !autosaveEnabled.current) return Promise.resolve(null);

    clearTimeout(timer.current);
    const dataSnapshot = issueDataSnapshot(next);
    desired.current = { wizard: next, snapshot: dataSnapshot };

    if (submission !== null) {
      desiredSubmission.current = {
        value: submission,
        key: JSON.stringify(submission),
        snapshot: dataSnapshot,
      };
    } else if (desiredSubmission.current?.snapshot !== dataSnapshot) {
      desiredSubmission.current = null;
    }

    if (active.current) setStatus({ kind: "saving" });
    if (write.current) return write.current;

    const run = async () => {
      try {
        while (autosaveEnabled.current) {
          const target = desired.current;
          const targetSubmission = desiredSubmission.current;
          const submissionKey = targetSubmission?.key ?? null;

          if (!current.current.id) {
            const started = await startIssueDraft();
            if (started.version !== 1 || Object.keys(started.wizard).length || Object.keys(started.gis).length) {
              const error = new Error("You already have an issue draft in another tab. Open it before continuing.");
              error.code = "DRAFT_CONFLICT";
              throw error;
            }
            current.current = started;
            lastSaved.current = issueDataSnapshot(started.wizard);
            lastSubmission.current = null;
          }

          if (!pending.current && lastSaved.current === target.snapshot
            && lastSubmission.current === submissionKey) {
            if (active.current) setStatus({ kind: current.current.id ? "saved" : "new" });
            return current.current;
          }

          if (!pending.current) {
            pending.current = {
              version: current.current.version,
              operationId: crypto.randomUUID(),
              wizard: target.wizard,
              ...(targetSubmission ? { submission: targetSubmission.value } : {}),
            };
          }

          const operation = pending.current;
          const saved = await updateIssueDraft(
            current.current.id,
            operation,
            { keepalive: JSON.stringify(operation).length < 15_000 },
          );
          current.current = saved;
          // The server merges partial wizard updates and may retain older fields.
          // Compare only the fields submitted by this operation.
          const savedWizard = saved.wizard ?? operation.wizard;
          const acknowledged = Object.fromEntries(
            Object.keys(operation.wizard)
              .filter((key) => Object.hasOwn(savedWizard, key))
              .map((key) => [key, savedWizard[key]]),
          );
          lastSaved.current = issueDataSnapshot(acknowledged);
          lastSubmission.current = operation.submission ? JSON.stringify(operation.submission) : null;
          pending.current = null;
          if (lastSaved.current !== issueDataSnapshot(operation.wizard)) {
            const error = new Error("The saved draft differs from the submitted changes. Reload the draft before continuing.");
            error.code = "DRAFT_CONFLICT";
            throw error;
          }
        }
        return current.current;
      } catch (error) {
        if (active.current) setStatus(errorStatus(error));
        if (error?.code === "DRAFT_CONFLICT") clearTimeout(timer.current);
        throw error;
      }
    };

    const writing = run();
    write.current = writing;
    const clearWrite = () => {
      if (write.current === writing) write.current = null;
    };
    writing.then(clearWrite, clearWrite);
    return writing;
  }, []);

  useEffect(() => {
    if (!draft || !autosaveEnabled.current) return undefined;
    if (statusKind.current === "conflict") return undefined;

    const submissionKey = desiredSubmission.current?.key ?? null;
    const isSaved = snapshot === lastSaved.current && lastSubmission.current === submissionKey;
    if (isSaved && !write.current && !pending.current) {
      setStatus({ kind: current.current?.id ? "saved" : "new" });
      clearTimeout(timer.current);
      return undefined;
    }

    setStatus((previous) => ["error", "conflict"].includes(previous.kind)
      ? previous
      : { kind: "saving" });
    timer.current = setTimeout(() => { void flush().catch(() => {}); }, WAIT_MS);
    return () => clearTimeout(timer.current);
  }, [draft, flush, snapshot]);

  useEffect(() => {
    if (!draft) return undefined;
    active.current = true;
    const warn = (event) => {
      const currentSnapshot = issueDataSnapshot(latest.current);
      if (!autosaveEnabled.current
        || (lastSaved.current === currentSnapshot && !pending.current && !write.current)) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      active.current = false;
      window.removeEventListener("beforeunload", warn);
      if (autosaveEnabled.current && !pending.current
        && lastSaved.current !== issueDataSnapshot(latest.current)) {
        void flush().catch(() => {});
      }
    };
  }, [draft, flush]);

  const stop = () => {
    autosaveEnabled.current = false;
    clearTimeout(timer.current);
  };

  const discard = async () => {
    stop();
    try {
      if (write.current) {
        try {
          await write.current;
        } catch {
          // A lost response is reconciled by retrying the same idempotent operation below.
        }
      }

      if (pending.current && current.current?.id) {
        const operation = pending.current;
        const saved = await updateIssueDraft(current.current.id, operation, {
          keepalive: JSON.stringify(operation).length < 15_000,
        });
        current.current = saved;
        lastSaved.current = issueDataSnapshot(saved.wizard ?? operation.wizard);
        lastSubmission.current = operation.submission ? JSON.stringify(operation.submission) : null;
        pending.current = null;
      }

      if (current.current?.id) {
        try {
          await discardIssueDraft(current.current);
        } catch (error) {
          const latestDraft = await getIssueDraft(current.current.id).catch(() => null);
          if (latestDraft?.state !== "discarded") throw error;
          current.current = latestDraft;
        }
      }
      return current.current;
    } catch (error) {
      autosaveEnabled.current = true;
      if (active.current) setStatus(errorStatus(error));
      if (lastSaved.current !== issueDataSnapshot(latest.current)) {
        timer.current = setTimeout(() => { void flush().catch(() => {}); }, WAIT_MS);
      }
      throw error;
    }
  };

  const isSynchronized = Boolean(current.current?.id
    && (!draft?.id || current.current.id === draft.id)
    && snapshot === lastSaved.current
    && !pending.current
    && !write.current
    && status.kind === "saved");

  return {
    flush,
    status,
    isSynchronized,
    id: current.current?.id ?? draft?.id ?? null,
    version: current.current?.version ?? draft?.version ?? null,
    discard,
    stop,
  };
}
