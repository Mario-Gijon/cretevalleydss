import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../../src/services/issue.service", () => ({ getFinishedIssueInfo: vi.fn() }));

import { AuthContext } from "../../../src/context/auth/auth.context";
import { getFinishedIssueInfo } from "../../../src/services/issue.service";
import { useFinishedIssueData } from "../../../src/features/finishedIssueDialog/hooks/useFinishedIssueData.js";
import { resolveEvaluationsWorkspaceSelection } from "../../../src/features/finishedIssueDialog/sections/evaluations/logic/buildEvaluationsWorkspaceData.js";
import { buildModelsParameterContextData } from "../../../src/features/finishedIssueDialog/sections/models/logic/buildModelsData.js";
import { selectFinishedIssueExecution } from "../../../src/features/finishedIssueDialog/logic/selectFinishedIssueExecution.js";
import { buildFinishedIssuePayloadFixture } from "../../mocks/fixtures/finishedIssueDialog.fixtures.js";

const wrapper = ({ children }) => <AuthContext.Provider value={{ value: { id: "actor-1" } }}>{children}</AuthContext.Provider>;

describe("Finished Issue architecture integrity", () => {
  it("rejects retired response-shape wrappers and accepts only the definitive contract", async () => {
    const canonical = buildFinishedIssuePayloadFixture();
    getFinishedIssueInfo.mockResolvedValueOnce({ data: { payload: canonical } });
    const { result } = renderHook(() => useFinishedIssueData({ selectedIssue: { id: "issue-1" }, open: true }), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.payload).toBeNull();
    expect(result.current.error).toBeInstanceOf(Error);

    getFinishedIssueInfo.mockResolvedValueOnce({ data: { issueInfo: canonical } });
    await act(async () => { await result.current.refreshPayload(); });
    expect(result.current.payload).toBeNull();
    expect(result.current.error).toBeInstanceOf(Error);

    getFinishedIssueInfo.mockResolvedValueOnce({ data: canonical });
    await act(async () => { await result.current.refreshPayload(); });
    expect(result.current.payload).toEqual(canonical);
  });

  it("resets payload and errors on close and stores rejected requests as errors", async () => {
    const canonical = buildFinishedIssuePayloadFixture();
    getFinishedIssueInfo.mockResolvedValueOnce({ data: canonical });
    const { result, rerender } = renderHook(({ open }) => useFinishedIssueData({ selectedIssue: { id: "issue-1" }, open }), { initialProps: { open: true }, wrapper });
    await waitFor(() => expect(result.current.payload).toEqual(canonical));
    rerender({ open: false });
    expect(result.current.payload).toBeNull();
    expect(result.current.error).toBeNull();
  });

  it("stores rejected requests without leaving a payload", async () => {
    getFinishedIssueInfo.mockRejectedValueOnce(new Error("network failure"));
    const { result } = renderHook(() => useFinishedIssueData({ selectedIssue: { id: "issue-1" }, open: true }), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.payload).toBeNull();
    expect(result.current.error).toBeInstanceOf(Error);
  });

  it("clears private payloads and ignores responses when the account changes", async () => {
    let actor = "first";
    const switchingWrapper = ({ children }) => <AuthContext.Provider value={{ value: { id: actor } }}>{children}</AuthContext.Provider>;
    const first = buildFinishedIssuePayloadFixture();
    const second = buildFinishedIssuePayloadFixture();
    second.issue = { ...second.issue, name: "Second account" };
    let release;
    getFinishedIssueInfo.mockReturnValueOnce(new Promise((resolve) => { release = resolve; }));
    getFinishedIssueInfo.mockResolvedValueOnce({ data: second });
    const { result, rerender } = renderHook(() => useFinishedIssueData({ selectedIssue: { id: "issue-1" }, open: true }), { wrapper: switchingWrapper });
    actor = "second";
    rerender();
    await waitFor(() => expect(result.current.payload).toEqual(second));
    await act(async () => { release({ data: first }); });
    expect(result.current.payload).toEqual(second);
  });

  it("resolves the shared evaluation workspace selection", () => {
    const payload = buildFinishedIssuePayloadFixture();
    expect(resolveEvaluationsWorkspaceSelection({ payload, selectedPhase: 5, selectedExpertId: "expert-1" })).toEqual({ selectedExpertId: "expert-1", canShowCollective: true });
  });

  it("builds complete immutable parameter context data for base and scenario executions", () => {
    const payload = buildFinishedIssuePayloadFixture();
    payload.expressionDomains.push({ id: "domain-2", name: "Ordinal", typeKey: "ordinal", definition: {} });
    payload.criteria.nodes.find((node) => node.id === "quality").expressionDomainId = "domain-2";
    const base = buildModelsParameterContextData({ payload, selectedExecution: selectFinishedIssueExecution(payload, "base") });
    const scenario = buildModelsParameterContextData({ payload, selectedExecution: selectFinishedIssueExecution(payload, "scenario-ok") });
    expect(base.alternatives.map((alternative) => alternative.id)).toEqual(["a", "b"]);
    expect(base.criteriaTree[0].children.map((criterion) => criterion.type)).toEqual([null, null]);
    expect(base.leafCriteria.map((criterion) => criterion.expressionDomain.id)).toEqual(["domain-1", "domain-2"]);
    expect(base.model.id).toBe("model-base");
    expect(scenario.model.id).toBe("model-scenario");
  });
});
