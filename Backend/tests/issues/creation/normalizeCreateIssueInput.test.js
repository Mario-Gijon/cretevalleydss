import mongoose from "mongoose";
import { describe, expect, it } from "vitest";

import { normalizeCreateIssueInput } from "../../../modules/issues/creation/normalizeCreateIssueInput.js";

const createValidIssueInfo = (overrides = {}) => ({
  issueName: "  New issue  ",
  issueDescription: "  Description  ",
  selectedModelId: new mongoose.Types.ObjectId().toString(),
  alternatives: [
    { name: "  Option A  ", description: "  First option\r\nDetails  " },
    { name: "Option B", description: "" },
    { name: "Option A", description: "Duplicate is ignored" },
  ],
  addedExperts: ["  Expert1@example.com  ", "expert2@example.com"],
  criteria: [
    {
      name: "  Main criterion  ",
      type: "group",
      children: [
        {
          name: "  Leaf criterion  ",
          type: "numeric",
          children: [],
        },
      ],
    },
  ],
  expressionDomainConfig: {
    mode: "global",
    globalDomainId: "  global-domain-id  ",
  },
  ...overrides,
});

describe("normalizeCreateIssueInput", () => {
  it("accepts a minimal valid issue input", () => {
    const result = normalizeCreateIssueInput(createValidIssueInfo());

    expect(result.issueName).toBe("New issue");
    expect(result.issueDescription).toBe("Description");
    expect(result.selectedModelId).toEqual(expect.any(String));
    expect(result.normalizedAlternatives).toEqual([
      { name: "Option A", description: "First option\nDetails" },
      { name: "Option B", description: null },
    ]);
    expect(result.uniqueExpertEmails).toEqual([
      "expert1@example.com",
      "expert2@example.com",
    ]);
    expect(result.expressionDomainConfig).toEqual({
      mode: "global",
      globalDomainId: "global-domain-id",
    });
  });

  it("trims and normalizes issue name, alternatives, expert emails, and criteria names", () => {
    const result = normalizeCreateIssueInput(
      createValidIssueInfo({
        issueName: "   Roadmap issue   ",
        alternatives: [
          { name: "  Alpha  ", description: "  Alpha description  " },
          { name: "Beta" },
          { name: "Alpha", description: "Duplicate" },
        ],
        addedExperts: [
          "  Expert@One.com  ",
          "expert@two.com",
          "expert@two.com",
        ],
        criteria: [
          {
            name: "  Parent criterion  ",
            type: "group",
            children: [
              {
                name: "  Child criterion  ",
                type: "numeric",
                children: [],
              },
            ],
          },
        ],
      })
    );

    expect(result.issueName).toBe("Roadmap issue");
    expect(result.normalizedAlternatives).toEqual([
      { name: "Alpha", description: "Alpha description" },
      { name: "Beta", description: null },
    ]);
    expect(result.uniqueExpertEmails).toEqual([
      "expert@one.com",
      "expert@two.com",
    ]);
    expect(result.criteria[0].name).toBe("Parent criterion");
    expect(result.criteria[0].children[0].name).toBe("Child criterion");
  });

  it("rejects missing issueInfo", () => {
    expect(() => normalizeCreateIssueInput(undefined)).toThrow(/issueInfo is required/);
  });

  it("rejects fewer than two valid alternatives", () => {
    expect(() =>
      normalizeCreateIssueInput(
        createValidIssueInfo({
          alternatives: [{ name: "  Only option  " }, { name: "Only option" }],
        })
      )
    ).toThrow(/Must be at least two valid alternatives/);
  });

  it("rejects no experts", () => {
    expect(() =>
      normalizeCreateIssueInput(
        createValidIssueInfo({
          addedExperts: [],
        })
      )
    ).toThrow(/Must be at least one expert/);
  });

  it("rejects legacy string alternatives and invalid metadata", () => {
    expect(() =>
      normalizeCreateIssueInput(
        createValidIssueInfo({ alternatives: ["Option A", "Option B"] })
      )
    ).toThrow(/Each alternative must be an object/);

    expect(() =>
      normalizeCreateIssueInput(
        createValidIssueInfo({
          alternatives: [
            { name: "Option A", description: "a".repeat(501) },
            { name: "Option B" },
          ],
        })
      )
    ).toThrow(/alternatives\[0\]\.description/);
  });

  it("rejects invalid expressionDomainConfig", () => {
    expect(() =>
      normalizeCreateIssueInput(
        createValidIssueInfo({
          expressionDomainConfig: {
            mode: "byCriterion",
            domainsByCriterion: null,
          },
        })
      )
    ).toThrow(/expressionDomainConfig\.domainsByCriterion is required/);
  });

  it("preserves exact solar cell sources with GIS UUID project identities", () => {
    const criterionId = "solar-irradiation-mean-pvgis6-sarah3-horizontal-2014-2024";
    const publicationIds = [
      "0dd799fc-ded5-5c59-98ae-5fcc83e367df",
      "07a8ad55-4acd-5428-851d-34fccf63eca5",
    ];
    const geometryIds = [
      "4dfedc2b-8359-4cbc-a30e-e13e7b29c4ff",
      "fa383c62-b81c-41c8-b097-8e1125c04c15",
    ];
    const projectIds = [
      "e8f4a80c-3b8d-4b72-aae5-e9f7061a705b",
      "d85d39af-41fe-4b1c-86b4-12a379ac1970",
    ];
    const sources = geometryIds.map((geometryId, index) => ({
      criterionId,
      geometryId,
      publicationId: publicationIds[index],
      preparationFingerprint: "a".repeat(64),
      snapshotId: index === 0 ? "bfe9367c-6290-4004-9203-b9ac76cc0757" : "27f75bfc-3c7c-4c62-9afd-4306fa611a2f",
      projectId: projectIds[index],
      geometryRevision: 1,
      geometryFingerprintFormat: "sha256-postgis-ewkb-v1",
      geometryFingerprint: "b".repeat(64),
      solarGeometryFingerprintFormat: "sha256-solar-canonical-geojson-binary64-v1",
      solarGeometryFingerprint: "c".repeat(64),
      executionFingerprint: "d".repeat(64),
      contentFingerprint: "e".repeat(64),
      compatibilitySha256: "f".repeat(64),
      productId: "pvgis6.annual_irradiation.sarah3.horizontal.2014-2024",
    }));
    const result = normalizeCreateIssueInput(createValidIssueInfo({
      alternatives: geometryIds.map((geometryId, index) => ({
        id: `draft-${index}`,
        name: `GIS alternative ${index}`,
        gisSource: { provider: "cretevalley-gis", publicationId: publicationIds[index], geometryId },
      })),
      criteria: [{
        id: criterionId,
        name: "Solar irradiation",
        type: "benefit",
        children: [],
        gisSource: {
          provider: "cretevalley-gis",
          publicationId: publicationIds[0],
          publicationIds,
          criterionId,
          cellSources: sources,
        },
      }],
    }));

    expect(result.criteria[0].gisSource.cellSources).toEqual(sources);
  });
});
