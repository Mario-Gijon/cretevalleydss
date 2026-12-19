import { describe, expect, it } from "vitest";

import { filterAdminExperts } from "../../../src/features/admin/experts/logic/filterAdminExperts.js";

describe("filterAdminExperts", () => {
  const ana = {
    name: "Ana Pérez",
    email: "ana.perez@example.com",
    university: "Universidad de Granada",
    role: "Expert",
    accountCreation: "2024-01-15",
    accountConfirm: true,
  };
  const mario = {
    name: "Mario García",
    email: "mario@example.com",
    university: "Universidad de Oviedo",
    role: "Reviewer",
    accountCreation: "2023-08-02",
    accountConfirm: false,
  };
  const experts = [ana, mario];
  const filter = (search, statusFilter = "all") =>
    filterAdminExperts({ experts, search, statusFilter });

  it("matches terms across different fields", () => {
    expect(filter("Pérez Granada")).toEqual([ana]);
  });

  it("normalizes case, accents, and repeated or exterior whitespace", () => {
    expect(filter("  PÉREZ   granada ")).toEqual([ana]);
  });

  it("matches terms in any order", () => {
    expect(filter("granada PEREZ")).toEqual([ana]);
  });

  it("rejects a query when any term is absent", () => {
    expect(filter("Pérez Granada inexistente")).toEqual([]);
  });

  it("does not restrict results for an empty query", () => {
    expect(filter("   ")).toEqual(experts);
  });

  it("preserves partial matching for a single term", () => {
    expect(filter("perez@EXAMPLE")).toEqual([ana]);
  });

  it("combines terms across fields with each account status", () => {
    expect(filter("Universidad example.com", "active")).toEqual([ana]);
    expect(filter("Universidad example.com", "inactive")).toEqual([mario]);
  });

  it("combines the text query with the status filter", () => {
    expect(filter("Universidad", "inactive")).toEqual([mario]);
    expect(filter("Universidad", "active")).toEqual([ana]);
  });
});
