import { useCallback, useContext, useEffect, useRef, useState } from "react";

import { AuthContext } from "../../../context/auth/auth.context";
import { getFinishedIssueInfo } from "../../../services/issue.service";
import { validateFinishedIssuePayload } from "../logic/validateFinishedIssuePayload.js";

const unwrap = (response) =>
  response && typeof response === "object" && "data" in response ? response.data : response;

const getIssueId = (issue) => issue?.id || issue?._id || null;

export const useFinishedIssueData = ({ selectedIssue, open }) => {
  const issueId = getIssueId(selectedIssue);
  const accountId = useContext(AuthContext)?.value?.id ?? null;
  const scope = accountId && issueId && open ? JSON.stringify([accountId, issueId]) : null;
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const tokenRef = useRef(0);
  const [payload, setPayload] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const refreshPayload = useCallback(async () => {
    if (!scope) return null;
    const token = ++tokenRef.current;
    setLoading(true);
    setError(null);
    try {
      const response = unwrap(await getFinishedIssueInfo(issueId));
      const nextPayload = response || null;
      if (token !== tokenRef.current || scopeRef.current !== scope) return null;
      const validation = validateFinishedIssuePayload(nextPayload);
      if (!validation.valid) {
        setPayload(null);
        setError(new Error(validation.error));
        return null;
      }
      setPayload({ scope, data: nextPayload });
      return nextPayload;
    } catch (caught) {
      if (token === tokenRef.current && scopeRef.current === scope) {
        setPayload(null);
        setError(caught);
      }
      return null;
    } finally {
      if (token === tokenRef.current) setLoading(false);
    }
  }, [issueId, scope]);

  useEffect(() => {
    if (!scope) {
      tokenRef.current += 1;
      setPayload(null);
      setLoading(false);
      setError(null);
      return undefined;
    }
    setPayload(null);
    refreshPayload();
    return () => { tokenRef.current += 1; };
  }, [scope, refreshPayload]);

  return { issueId, payload: scope && payload?.scope === scope ? payload.data : null, loading, error, refreshPayload };
};

export default useFinishedIssueData;
