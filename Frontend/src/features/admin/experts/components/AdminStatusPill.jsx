import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";
import ScheduleOutlinedIcon from "@mui/icons-material/ScheduleOutlined";

import AppStatusChip from "../../../../components/StyledComponents/AppStatusChip";

/**
 * Chip de estado de acceso para una fila de experto.
 *
 * @param {object} props
 * @param {boolean} props.active
 * @returns {JSX.Element}
 */
const AdminStatusPill = ({ active }) => {
  return (
    <AppStatusChip
      label={active ? "Active" : "Inactive"}
      tone={active ? "success" : "warning"}
      icon={active ? <CheckCircleOutlineIcon /> : <ScheduleOutlinedIcon />}
    />
  );
};

export default AdminStatusPill;
