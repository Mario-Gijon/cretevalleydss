import WaspasExperiments from "./WaspasExperiments.jsx";
import VikorDeclaredLab from "./VikorDeclaredLab.jsx";

const sections = { waspasNumericExperimentsV1: WaspasExperiments, vikorNumericWeightsV1: VikorDeclaredLab };

export const resolveDeclaredLabSection = contract => Object.hasOwn(sections, contract) ? sections[contract] : null;
