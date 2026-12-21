import { selectVikorFinalRanking } from "../../dashboard/logic/selectVikorFinalRanking.js";
import { readVikorSensitivity } from "./vikorSensitivity.js";

// Describe verified, saved analysis values. This never runs the model or
// derives a new score or compromise set.
const finite = (n) => typeof n === "number" && Number.isFinite(n);
const nameList = (items) => {
  const names = items.map((item) => item.name);
  if (names.length < 2) return names[0] || "";
  if (names.length === 2) return names.join(" and ");
  return `${names.slice(0, -1).join(", ")}, and ${names.at(-1)}`;
};
const has = (items, id) => items.some((item) => item.id === id);

function nativeLeaders(items, execution) {
  const native = execution?.rawOutput?.vikorRanking;
  if (!Array.isArray(native?.alternativeIds) || !Array.isArray(native?.ranks)) return null;
  const ranking = items.map((item) => ({ id: item.id, score: 1 - item.q,
    position: native.ranks[native.alternativeIds.indexOf(item.id)] }))
    .sort((a, b) => a.position - b.position);
  const evidence = selectVikorFinalRanking({ model: { technical: { apiModelKey: "vikor" } },
    rawOutput: { vikorRanking: native } }, ranking);
  return evidence && evidence.status !== "invalid" ? items.filter((item) =>
    native.ranks[native.alternativeIds.indexOf(item.id)] === 1) : null;
}

export function describeVikorResult(facts, execution) {
  if (!facts?.available || facts.sourcePhase !== execution?.sourcePhase || !Array.isArray(facts.items)
    || facts.items.length < 2 || facts.items.some((x) => !x || typeof x.id !== "string" || !x.id
      || typeof x.name !== "string" || !x.name.trim() || !finite(x.s) || x.s < 0 || x.s > 1
      || !finite(x.r) || x.r < 0 || x.r > 1 || !finite(x.q) || x.q < 0 || x.q > 1)
    || new Set(facts.items.map((x) => x.id)).size !== facts.items.length) return null;
  const items = [...facts.items].sort((a, b) => a.id.localeCompare(b.id));
  const evidence = execution?.rawOutput?.vikorRanking;
  let leaders;
  if (evidence != null) {
    leaders = nativeLeaders(items, execution);
    if (!leaders?.length) return null;
  } else {
    // Older evidence has no tie marker. Describe only the recorded values.
    const lowest = Math.min(...items.map((x) => x.q));
    leaders = items.filter((x) => x.q === lowest);
  }
  const lead = leaders.length === items.length
    ? "The recorded index does not separate the alternatives under this balance of priorities."
    : leaders.length > 1
      ? evidence ? `${nameList(leaders)} share the leading position under the recorded balance of priorities.`
        : `${nameList(leaders)} share the lowest recorded index value.`
      : `${nameList(leaders)} ranks first under the recorded balance of priorities.`;
  const best = (key) => {
    const min = Math.min(...items.map((x) => x[key]));
    return items.filter((x) => x[key] === min);
  };
  const overall = best("s"), worst = best("r");
  const measure = (rows, label) => rows.length === items.length
    ? `All alternatives have the same recorded ${label}.`
    : `${nameList(rows)} ${rows.length === 1 ? "has" : "have"} the least ${label}.`;
  const tradeoff = overall.length === 1 && worst.length === 1 && overall[0].id !== worst[0].id
    ? `${overall[0].name} has less to make up across the criteria, while ${worst[0].name} is better protected against a poor result on any one criterion. Both comparisons use the recorded weights.`
    : overall.length === 1 && worst.length === 1
      ? `${overall[0].name} has less to make up across the criteria and is better protected against a poor result on any one criterion. Both comparisons use the recorded weights.`
      : `${measure(overall, "total weighted shortfall")} ${measure(worst, "exposure to a poor result on any one weighted criterion")}`;
  const comp = facts.compromise;
  const ids = comp?.alternativeIds;
  const verified = comp?.status === "verified" && typeof comp.c1 === "boolean" && typeof comp.c2 === "boolean"
    && Array.isArray(ids) && ids.length > 0 && new Set(ids).size === ids.length && ids.every((id) => has(items, id));
  let compromise;
  if (verified) {
    const members = ids.map((id) => items.find((x) => x.id === id));
    if (!comp.c1) {
      compromise = `The gap at the top is too small to recommend one option on its own. ${nameList(members)} ${members.length === 1 ? "remains" : "remain"} in the compromise set for consideration.`;
    } else if (!comp.c2) {
      compromise = `The gap is large enough, but the leading option has neither the lowest overall shortfall nor the lowest worst shortfall. The compromise set includes ${nameList(members)}.`;
    } else {
      compromise = `The lead is large enough, and the leading option also has the lowest overall or worst shortfall. ${nameList(members)} ${members.length === 1 ? "is" : "are"} in the compromise set.`;
    }
  } else {
    compromise = comp?.reason === "dss_flat_terms_extension"
      ? "A part of the evaluation does not distinguish the alternatives. The saved result does not certify a compromise set."
      : "The saved evidence does not verify a compromise set, so the ranking alone cannot establish one.";
  }
  return { lead, tradeoff, compromise, verified };
}

// Interpretation expands the verified conditions into decision language.
// The conditions and membership come from the saved analysis.
export function describeVikorCompromiseForDecision(facts, description) {
  if (!description?.verified) return description?.compromise ?? null;
  const comp = facts.compromise;
  const members = comp.alternativeIds.map((id) => facts.items.find((item) => item.id === id));
  const names = nameList(members);
  if (!comp.c1) {
    return `The gap between the first two options falls short of the required margin. ${names} ${members.length === 1 ? "remains" : "remain"} in the compromise set, so the ranking alone does not settle the choice.`;
  }
  if (!comp.c2) {
    return `The gap meets the required margin, but the leading option has neither the lowest overall shortfall nor the lowest worst shortfall. The compromise set therefore includes ${names} for consideration.`;
  }
  return `The lead meets the required margin and the leading option also has the lowest overall or worst shortfall. ${names} ${members.length === 1 ? "is" : "are"} in the compromise set.`;
}

export function describeVikorStrategy(stage, execution, changeOnly = false) {
  const facts = stage?.analysis?.facts;
  const items = facts?.items;
  if (stage?.apiModelKey === "vikor" && facts?.available && facts.sourcePhase === execution?.sourcePhase
    && finite(facts.v) && facts.v >= 0 && facts.v <= 1 && Array.isArray(items) && items.length >= 2
    && items.every((x) => x && typeof x.id === "string" && x.id && typeof x.name === "string"
      && finite(x.s) && finite(x.r) && finite(x.q) && x.s === items[0].s && x.r === items[0].r && x.q === items[0].q)
    && new Set(items.map((x) => x.id)).size === items.length
    && (execution?.rawOutput?.vikorRanking == null || nativeLeaders(items, execution)?.length === items.length)) {
    return changeOnly ? null : "The recorded shortfalls do not separate the options at any balance.";
  }
  const contract = readVikorSensitivity({ modelApiKey: "vikor", sourcePhase: execution?.sourcePhase,
    stageAnalyses: { alternativeEvaluation: stage } });
  if (!contract) return null;
  const uniqueEnd = (key) => {
    if (!(key === "s" ? contract.ds : contract.dr)) return null;
    const ordered = [...contract.lines].sort((a, b) => a[key] - b[key]);
    const rawKey = key === "s" ? "rawS" : "rawR";
    return ordered[1][key] - ordered[0][key] > 1e-10
      && ordered[1][rawKey] - ordered[0][rawKey] > 1e-10 ? ordered[0] : null;
  };
  const overall = uniqueEnd("s"), worst = uniqueEnd("r");
  const ordered = [...contract.lines].sort((a, b) => a.q - b.q);
  const native = execution?.rawOutput?.vikorRanking;
  let leaders;
  if (native != null) leaders = nativeLeaders(contract.lines, execution);
  else if (ordered[1].q - ordered[0].q > 1e-10) leaders = [ordered[0]];
  if (!leaders?.length) return changeOnly ? null : "The recorded lead is too close to identify a single option reliably from the saved values.";
  if (leaders.length === contract.lines.length) {
    const end = worst || overall;
    const emphasis = worst ? "the largest individual" : "the overall";
    if (changeOnly) return end ? `Giving all the emphasis to ${emphasis} shortfall would put ${end.name} alone in the lead.` : null;
    return end ? `The official balance leaves all options tied. Giving all the emphasis to ${emphasis} shortfall would put ${end.name} alone in the lead.`
      : "The official balance leaves all options tied, and neither end identifies a single leader from the saved values.";
  }
  const current = nameList(leaders);
  const changed = [[worst, "the largest individual"], [overall, "the overall"]]
    .find(([end]) => end && (leaders.length !== 1 || end.id !== leaders[0].id));
  if (changed) {
    const [end, emphasis] = changed;
    const alreadyLeading = has(leaders, end.id);
    const outcome = alreadyLeading ? `${end.name} would lead alone` : `${end.name} would lead instead`;
    return changeOnly ? `If all the emphasis went to ${emphasis} shortfall, ${outcome}.`
      : `At the official balance, ${current} ${leaders.length === 1 ? "leads" : "share the lead"}. If all the emphasis went to ${emphasis} shortfall, ${outcome}.`;
  }
  if (changeOnly) return null;
  if (overall && worst && overall.id === worst.id && leaders.length === 1 && overall.id === leaders[0].id) {
    return `${current} leads at the recorded balance and at both ends of the strategy range.`;
  }
  return "At least one end of the strategy range is too close to identify a single leading option from the saved values.";
}

export function vikorFindingCards(description, strategy) {
  return description ? [
    { kind: "shortfalls", title: "Overall and individual shortfalls", text: description.tradeoff },
    { kind: "strategy", title: "Changing the balance", text: strategy || "The saved shortfalls do not support a comparison of both ends of the strategy range." },
    { kind: "compromise", title: "Compromise set", text: description.compromise },
  ] : [
    { kind: "shortfalls", title: "Shortfall detail unavailable", text: "The saved analysis does not verify overall or individual shortfalls." },
    { kind: "strategy", title: "Strategy comparison unavailable", text: "The saved analysis does not verify how the balance affects the result." },
    { kind: "compromise", title: "Compromise unverified", text: "The saved evidence does not establish a compromise set." },
  ];
}
