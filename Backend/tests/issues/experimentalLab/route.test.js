import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../../middlewares/requireToken.js", () => ({
  requireToken: (req, _res, next) => { req.uid = "user"; next(); },
}));
vi.mock("../../../modules/issues/experimentalLab/experimentalLabService.js", () => ({
  getExperimentalLab: vi.fn(),
  runExperimentalLab: vi.fn(),
}));
import router from "../../../routes/issue.route.js";
import { runExperimentalLab } from "../../../modules/issues/experimentalLab/experimentalLabService.js";

const app = express();
app.use(express.json(), router);

describe("experimental lab run HTTP status", () => {
  it("returns 202 with Retry-After only while pending", async () => {
    vi.mocked(runExperimentalLab).mockResolvedValueOnce({ status: "pending", hash: "abc" })
      .mockResolvedValueOnce({ status: "ready", entry: { hash: "abc" } });
    const pending = await request(app).post("/finished/123/experimental-lab/run").send({});
    expect(pending.status).toBe(202);
    expect(pending.headers["retry-after"]).toBe("2");
    const ready = await request(app).post("/finished/123/experimental-lab/run").send({});
    expect(ready.status).toBe(200);
    expect(ready.headers["retry-after"]).toBeUndefined();
  });
});
