import VikorInterpretation from "../components/VikorInterpretation.jsx";

// Saved reports without a declared Markdown presentation retain their renderer.
const renderers = { structuredCompromise: VikorInterpretation };
export const resolveLegacyInterpretationRenderer = key => Object.hasOwn(renderers, key) ? renderers[key] : null;
