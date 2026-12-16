import { useEffect, useState } from "react";
import { Alert, Button, Stack } from "@mui/material";
import { useAuthContext } from "../../../context/auth/auth.context";
import { CircularLoading } from "../../../components/LoadingProgress/CircularLoading";
import {
  getCurrentIssueDraft, getIssueDraft, startIssueDraft, updateIssueDraft,
} from "../../../services/issueDraft.service";
import { CreateIssueContext } from "./createIssue.context";
import { useCreateIssue } from "../hooks/useCreateIssue";
import {
  clearStoredCreateIssueData, createCreateIssueActiveStepStorageKey, readStoredCreateIssueData,
} from "../logic/createIssueDraftState";
import { isObjectiveReviewEnabled } from "../logic/createIssueDecisionInput";

export const CreateIssueProvider = ({ children }) => {
  const { value } = useAuthContext();
  if (!value.id) return <CircularLoading color="secondary" size={50} height="30vh" />;
  return <AccountDraftProvider key={value.id} accountId={value.id}>{children}</AccountDraftProvider>;
};

function AccountDraftProvider({ accountId, children }) {
  const [generation, setGeneration] = useState(0);
  const [load, setLoad] = useState({ status: "loading" });
  const reload = () => {
    const url = new URL(window.location.href);
    if (url.searchParams.has("draft")) {
      url.searchParams.delete("draft");
      window.history.replaceState(window.history.state, "", url);
    }
    setLoad({ status: "loading" });
    setGeneration((current) => current + 1);
  };

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    async function open() {
      const requested = new URLSearchParams(window.location.search).get("draft");
      let draft = requested && generation === 0
        ? await getIssueDraft(requested, signal)
        : await getCurrentIssueDraft(signal);
      if (draft && draft.state !== "active") throw new Error("This issue draft is no longer active.");
      if (!draft) {
        const storageKey = `prevCreateIssueData:${accountId}`;
        const local = { ...readStoredCreateIssueData(storageKey) };
        delete local.gisDraftContextId;
        if (local.draftVersion) {
          draft = await startIssueDraft(signal);
          if (!signal.aborted && draft.version === 1 && !Object.keys(draft.wizard).length && !Object.keys(draft.gis).length) {
            draft = await updateIssueDraft(draft.id, {
              version: draft.version, operationId: crypto.randomUUID(), wizard: local,
            }, { signal });
            if (!signal.aborted) clearStoredCreateIssueData(storageKey);
          }
        } else {
          draft = { id: null, version: 0, wizard: {} };
        }
      }
      if (!signal.aborted) setLoad({ status: "ready", draft });
    }
    void open().catch((error) => {
      if (!signal.aborted) setLoad({ status: "error", message: error.message });
    });
    return () => controller.abort();
  }, [accountId, generation]);

  if (load.status === "loading") return <CircularLoading color="secondary" size={50} height="30vh" />;
  if (load.status === "error") {
    return <Stack sx={{ p: 2 }} alignItems="flex-start">
      <Alert severity="error" action={<Button color="inherit" onClick={reload}>Open current draft</Button>}>{load.message}</Alert>
    </Stack>;
  }
  if (load.draft.wizard?.inputContractVersion === 2 && !isObjectiveReviewEnabled()) {
    const url = new URL(window.location.href);
    url.searchParams.set("objectiveReview", "1");
    return <Alert severity="info" action={import.meta.env.DEV
      ? <Button color="inherit" href={url.toString()}>Open local review</Button> : undefined}>
      This draft uses decision input version 2. Open it in the local development review environment.
    </Alert>;
  }
  return <IssueDraftProvider key={load.draft.id} accountId={accountId} draft={load.draft} reload={reload}>{children}</IssueDraftProvider>;
}

function IssueDraftProvider({ accountId, draft, reload, children }) {
  const stepStorageKey = createCreateIssueActiveStepStorageKey(accountId, draft.id);
  const state = useCreateIssue(null, draft, reload, stepStorageKey);
  return <CreateIssueContext.Provider value={state}>{children}</CreateIssueContext.Provider>;
}

export default CreateIssueProvider;
