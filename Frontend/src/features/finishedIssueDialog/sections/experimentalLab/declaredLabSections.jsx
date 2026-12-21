import WaspasExperiments from "./WaspasExperiments.jsx";

const sections = { waspasNumericExperimentsV1: WaspasExperiments };

export const resolveDeclaredLabSection = contract => Object.hasOwn(sections, contract) ? sections[contract] : null;
