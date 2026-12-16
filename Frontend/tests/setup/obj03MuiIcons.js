import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

// These are the package's real components, loaded without its large barrel.
export const AddOutlined = require("@mui/icons-material/AddOutlined").default;
export const DeleteOutline = require("@mui/icons-material/DeleteOutline").default;
export const Menu = require("@mui/icons-material/Menu").default;
export const Logout = require("@mui/icons-material/Logout").default;
export const MapOutlined = require("@mui/icons-material/MapOutlined").default;
export const Person = require("@mui/icons-material/Person").default;
export const Settings = require("@mui/icons-material/Settings").default;
export const Visibility = require("@mui/icons-material/Visibility").default;
export const VisibilityOff = require("@mui/icons-material/VisibilityOff").default;
export const Edit = require("@mui/icons-material/Edit").default;
export const Delete = require("@mui/icons-material/Delete").default;
export const CheckRounded = require("@mui/icons-material/CheckRounded").default;
export const CloseRounded = require("@mui/icons-material/CloseRounded").default;
