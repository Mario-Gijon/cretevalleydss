import { createServer } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import evidence from "./fixtures/numeric-evidence.json";
import { requestLabVariants } from "../../../modules/issues/experimentalLab/experimentalLabService.js";
import { makeBaseContract } from "../../../modules/issues/experimentalLab/weightContract.js";

let server;
afterEach(async () => {
  if (server) {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    server = null;
  }
});

describe("experimental lab transport", () => {
  it("uses an isolated HTTP endpoint without a calculation deadline", async () => {
    let received;
    server = createServer(async (req, res) => {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      received = { path: req.url, body: JSON.parse(Buffer.concat(chunks).toString()) };
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ success: true, data: { version: 1, variants: received.body.variants.map(({ hash }) => ({
        hash, scores: evidence.scores, ranking: evidence.ranking, ranks: evidence.ranks,
        discriminates: evidence.discriminates,
      })) } }));
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const base = makeBaseContract({ issue: { _id: "issue", model: "model", apiModelKey: "arbitrary" },
      stage: { _id: "stage", result: { rawOutput: { numericEvidence: evidence } } },
      attempt: { _id: "attempt", normalizedResult: { rawOutput: { numericEvidence: evidence } },
        request: { body: { context: { issue: { inputContractVersion: 2 },
          criteria: evidence.base.criterionIds.map((id, i) => ({ id, type: evidence.base.directions[i] })),
          alternatives: evidence.base.alternativeIds.map((id) => ({ id })) },
        modelParameters: { weights: { x: .4, y: .35, z: .25 } } } } } });
    const result = await requestLabVariants(base, [base.vector], {
      serviceBaseUrl: `http://127.0.0.1:${server.address().port}`,
    });
    expect(received.path).toBe("/experimental-lab/topsis");
    expect(received.body.evidence).toEqual(evidence);
    expect(received.body.variants).toEqual([{ hash: base.vector.hash, weights: base.vector.weights }]);
    expect(result[0].hash).toBe(base.vector.hash);
  });
});
