import { fileURLToPath } from "node:url";
import { mergeConfig } from "vite";
import base from "./vitest.config.js";

// Resolve the same MUI icons individually during the OBJ.03 regression run.
export default mergeConfig(base, {
  resolve: {
    alias: [{
      find: /^@mui\/icons-material$/,
      replacement: fileURLToPath(new URL("./tests/setup/obj03MuiIcons.js", import.meta.url)),
    }],
  },
});
