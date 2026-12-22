import WaspasExperiments from "./WaspasExperiments.jsx";
import VikorDeclaredLab from "./VikorDeclaredLab.jsx";

import EdasDeclaredLab from "./EdasDeclaredLab.jsx";
import PrivateWeightDeclaredLab from "./PrivateWeightDeclaredLab.jsx";

const ArasLab = () => <PrivateWeightDeclaredLab model="aras" />;
const MarcosLab = () => <PrivateWeightDeclaredLab model="marcos" />;

const sections = { arasNumericWeightsV1: ArasLab, marcosNumericWeightsV1: MarcosLab, edasNumericWeightsV1: EdasDeclaredLab, waspasNumericExperimentsV1: WaspasExperiments, vikorNumericWeightsV1: VikorDeclaredLab };

export const resolveDeclaredLabSection = contract => Object.hasOwn(sections, contract) ? sections[contract] : null;
