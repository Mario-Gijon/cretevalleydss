import { describe, expect, it } from "vitest";
import { remapPrometheeViParameters } from "../../../modules/issues/creation/remapPrometheeViParameters.js";

describe("PROMETHEE VI creation parameters",() => {
  it("links all criterion maps to the persisted IDs used in the phase request",() => {
    const keys=["q","p","s","f","w_lower","w_upper"];
    const draft={a:"1".repeat(24),b:"2".repeat(24)};
    const parameters=Object.fromEntries(keys.map((k,i) => [k,{a:i,b:i+1}]));
    parameters.iterations=100;
    const mapped=remapPrometheeViParameters(parameters,[{id:"b"},{id:"a"}],new Map(Object.entries(draft)));
    for (const key of keys) expect(mapped[key]).toEqual({[draft.a]:parameters[key].a,[draft.b]:parameters[key].b});
    expect(mapped.iterations).toBe(100);
    expect(parameters.q).toEqual({a:0,b:1});
  });
  it("rejects incomplete or unlinked maps without positional fallback",() => {
    expect(() => remapPrometheeViParameters({q:{a:1}},[{id:"a"}],new Map())).toThrow(/linked/);
    expect(() => remapPrometheeViParameters({q:{a:1,extra:2}},[{id:"a"}],new Map([["a","id"]]))).toThrow(/linked/);
  });
});
