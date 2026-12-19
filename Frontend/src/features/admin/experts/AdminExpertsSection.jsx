import { useRef } from "react";
import {
  Avatar,
  Backdrop,
  Box,
  Button,
  Chip,
  Divider,
  FormControl,
  FormControlLabel,
  IconButton,
  InputAdornment,
  MenuItem,
  Paper,
  Select,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { alpha } from "@mui/material/styles";

import SearchIcon from "@mui/icons-material/Search";
import RefreshIcon from "@mui/icons-material/Refresh";
import AddCircleOutlineIcon from "@mui/icons-material/AddCircleOutline";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import MailOutlineIcon from "@mui/icons-material/MailOutline";
import SchoolOutlinedIcon from "@mui/icons-material/SchoolOutlined";
import AccessTimeOutlinedIcon from "@mui/icons-material/AccessTimeOutlined";
import CancelOutlinedIcon from "@mui/icons-material/CancelOutlined";
import SaveOutlinedIcon from "@mui/icons-material/SaveOutlined";
import AdminPanelSettingsIcon from "@mui/icons-material/AdminPanelSettings";

import { GlassDialog } from "../../../components/StyledComponents/GlassDialog";
import { ConfirmationDialog } from "../../../components/StyledComponents/ConfirmationDialog";
import { CircularLoading } from "../../../components/LoadingProgress/CircularLoading";
import { getActiveIssuesAuroraBg } from "../../activeIssues/shared";
import {
  formatAdminExpertDateTime,
} from "./logic/formatAdminExpertDisplay";
import {
  getAdminExpertPillSx,
  getAdminExpertsSectionPanelSx,
} from "./styles/adminExperts.styles";
import AdminRolePill from "./components/AdminRolePill";
import AdminStatusPill from "./components/AdminStatusPill";
import { useAdminExpertsSection } from "./hooks/useAdminExpertsSection";

export default function AdminExpertsSection() {
  const searchInputRef = useRef(null);
  const {
    theme,
    isMdDown,
    loading,
    refreshing,
    busy,
    search,
    statusFilter,
    formOpen,
    formMode,
    form,
    confirmDelete,
    fetchExpertsData,
    experts,
    filteredExperts,
    openCreate,
    openEdit,
    closeForm,
    onChangeForm,
    handleSave,
    askDelete,
    handleDelete,
    setSearch,
    setStatusFilter,
    setForm,
    setConfirmDelete,
  } = useAdminExpertsSection();
  const hasSearch = Boolean(search.trim());

  if (loading) {
    return <CircularLoading color="secondary" size={44} height="28vh" />;
  }

  return (
    <>
      <Backdrop open={busy} sx={{ zIndex: 999999 }}>
        <CircularLoading color="secondary" size={46} height="50vh" />
      </Backdrop>

      <Stack spacing={1}>
        <Paper elevation={0} sx={{ ...getAdminExpertsSectionPanelSx(theme), p: 1 }}>
          <Box sx={{ position: "relative", zIndex: 1 }}>
            <Stack
              direction={{ xs: "column", xl: "row" }}
              spacing={1.2}
              alignItems={{ xs: "stretch", xl: "center" }}
              justifyContent="space-between"
            >
              <Stack
                direction={{ xs: "column", md: "row" }}
                spacing={1}
                alignItems={{ xs: "stretch", md: "center" }}
                useFlexGap
                flexWrap={{ md: "wrap" }}
              >
                <TextField
                  size="small"
                  inputRef={searchInputRef}
                  inputProps={{
                    "aria-label": "Search experts",
                    onKeyDown: (event) => {
                      if (event.key === "Escape" && search) {
                        event.preventDefault();
                        event.stopPropagation();
                        setSearch("");
                      }
                    },
                  }}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search experts using multiple words..."
                  autoComplete="off"
                  color="info"
                  sx={{
                    minWidth: { xs: "100%", md: 420 },
                    /* "& .MuiOutlinedInput-root": {
                      borderRadius: 3,
                      bgcolor: alpha(theme.palette.common.white, 0.04),
                    }, */
                  }}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <SearchIcon fontSize="small" sx={{ opacity: 0.72 }} />
                      </InputAdornment>
                    ),
                    endAdornment: search ? (
                      <InputAdornment position="end">
                        <IconButton
                          aria-label="Clear search"
                          size="small"
                          onClick={() => {
                            setSearch("");
                            searchInputRef.current?.focus();
                          }}
                        >
                          <CancelOutlinedIcon fontSize="small" />
                        </IconButton>
                      </InputAdornment>
                    ) : null,
                  }}
                />

                <FormControl size="small" sx={{ minWidth: 150 }}>
                  <Select
                    value={statusFilter}
                    color="info"
                    onChange={(e) => setStatusFilter(e.target.value)}
                    sx={{
                      borderRadius: 3,
                      bgcolor: alpha(theme.palette.common.white, 0.04),
                    }}
                  >
                    <MenuItem value="all">All statuses</MenuItem>
                    <MenuItem value="active">Active</MenuItem>
                    <MenuItem value="inactive">Inactive</MenuItem>
                  </Select>
                </FormControl>

                <Tooltip title="Refresh users">
                  <span>
                    <Button
                      variant="outlined"
                      color="info"
                      startIcon={<RefreshIcon />}
                      onClick={() => fetchExpertsData({ keepLoading: true })}
                      disabled={refreshing}
                      sx={{ borderRadius: 999, fontWeight: 900 }}
                    >
                      Refresh
                    </Button>
                  </span>
                </Tooltip>

                <Button
                  variant="outlined"
                  color="success"
                  startIcon={<AddCircleOutlineIcon />}
                  onClick={openCreate}
                  sx={{ borderRadius: 999, fontWeight: 950 }}
                >
                  New user
                </Button>
              </Stack>
            </Stack>
          </Box>
        </Paper>

        <Paper elevation={0} sx={{ backgroundColor: "transparent" }}>
          <Box sx={{ position: "relative", zIndex: 1 }}>
            <Typography
              role="status"
              variant="body2"
              sx={{ mb: 1, color: "text.secondary", fontWeight: 850 }}
            >
              Showing {filteredExperts.length} of {experts.length} experts
            </Typography>
            <TableContainer
              sx={{
                maxHeight: "64vh",
                borderRadius: 3,
                border: `1px solid ${alpha(theme.palette.common.white, 0.08)}`,
                bgcolor: alpha(theme.palette.common.white, 0.02),
                overflow: "auto",
                scrollbarWidth: "thin",
                scrollbarColor: `${alpha(theme.palette.common.white, 0.22)} transparent`,
                "&::-webkit-scrollbar": { width: 8, height: 8 },
                "&::-webkit-scrollbar-track": { background: "transparent" },
                "&::-webkit-scrollbar-thumb": {
                  backgroundColor: alpha(theme.palette.common.white, 0.16),
                  borderRadius: 999,
                  border: "2px solid transparent",
                  backgroundClip: "content-box",
                },
                "&::-webkit-scrollbar-thumb:hover": {
                  backgroundColor: alpha(theme.palette.common.white, 0.24),
                },
              }}
            >
              <Table stickyHeader size="small">
                <TableHead>
                  <TableRow>
                    {[
                      "User",
                      "Email",
                      "University",
                      "Role",
                      "Status",
                      "Created",
                      "Active",
                      "Finished",
                      "Domains",
                      "Own issues",
                      "Actions",
                    ].map((head) => (
                      <TableCell
                        key={head}
                        sx={{
                          fontWeight: 950,
                          color: alpha(theme.palette.common.white, 0.84),
                          borderBottom: `1px solid ${alpha(theme.palette.common.white, 0.10)}`,
                          bgcolor: "#1a2a2fcf",
                          py: 1.1,
                          whiteSpace: "nowrap",
                        }}
                      >
                        {head}
                      </TableCell>
                    ))}
                  </TableRow>
                </TableHead>

                <TableBody>
                  {filteredExperts.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={11}
                        sx={{
                          py: 4,
                          borderBottom: `1px solid ${alpha(theme.palette.common.white, 0.06)}`,
                        }}
                      >
                        <Stack spacing={0.6} alignItems="center">
                          <Typography variant="subtitle1" sx={{ fontWeight: 980 }}>
                            {hasSearch
                              ? "No experts match your search"
                              : statusFilter !== "all"
                                ? "No experts match this status"
                                : "No experts found"}
                          </Typography>
                          {hasSearch ? (
                            <>
                              <Typography variant="body2" sx={{ color: "text.secondary", fontWeight: 850 }}>
                                Try another search or clear the search to see more experts.
                              </Typography>
                              <Button
                                onClick={() => {
                                  searchInputRef.current?.focus();
                                  setSearch("");
                                }}
                              >
                                Clear search query
                              </Button>
                            </>
                          ) : statusFilter !== "all" ? (
                            <Typography variant="body2" sx={{ color: "text.secondary", fontWeight: 850 }}>
                              Try selecting another status.
                            </Typography>
                          ) : (
                            <Typography variant="body2" sx={{ color: "text.secondary", fontWeight: 850 }}>
                              Create a new user to get started.
                            </Typography>
                          )}
                        </Stack>
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredExperts.map((expert) => {
                      const ownIssues = expert?.stats?.ownedIssues?.total || 0;
                      const blockDelete = ownIssues > 0;

                      return (
                        <TableRow key={expert.id}>
                          <TableCell
                            sx={{
                              borderBottom: `1px solid ${alpha(theme.palette.common.white, 0.06)}`,
                              py: 1.15,
                              minWidth: 220,
                            }}
                          >
                            <Stack direction="row" spacing={1.1} alignItems="center">
                              <Avatar
                                sx={{
                                  width: 38,
                                  height: 38,
                                  bgcolor:
                                    expert?.role === "admin"
                                      ? alpha(theme.palette.secondary.main, 0.14)
                                      : alpha(theme.palette.info.main, 0.12),
                                  color: expert?.role === "admin" ? "secondary.main" : "info.main",
                                  border: "1px solid rgba(255,255,255,0.10)",
                                  fontWeight: 950,
                                }}
                              >
                                {expert?.role === "admin"
                                  ? <AdminPanelSettingsIcon fontSize="small" />
                                  : String(expert?.name || "?").slice(0, 1).toUpperCase()}
                              </Avatar>

                              <Stack spacing={0.1} sx={{ minWidth: 0 }}>
                                <Typography
                                  variant="body2"
                                  sx={{
                                    fontWeight: 950,
                                    color: alpha(theme.palette.common.white, 0.92),
                                    overflow: "hidden",
                                    textOverflow: "ellipsis",
                                    whiteSpace: "nowrap",
                                  }}
                                >
                                  {expert?.name || "Unnamed user"}
                                </Typography>
                                <Typography
                                  variant="caption"
                                  sx={{ color: "text.secondary", fontWeight: 850 }}
                                >
                                  ID: {expert?.id}
                                </Typography>
                              </Stack>
                            </Stack>
                          </TableCell>

                          <TableCell sx={{ borderBottom: `1px solid ${alpha(theme.palette.common.white, 0.06)}`, py: 1.15, whiteSpace: "nowrap" }}>
                            <Stack direction="row" spacing={0.8} alignItems="center">
                              <MailOutlineIcon sx={{ fontSize: 16, opacity: 0.72 }} />
                              <Typography variant="body2" sx={{ fontWeight: 850 }}>
                                {expert?.email || "—"}
                              </Typography>
                            </Stack>
                          </TableCell>

                          <TableCell sx={{ borderBottom: `1px solid ${alpha(theme.palette.common.white, 0.06)}`, py: 1.15, whiteSpace: "nowrap" }}>
                            <Stack direction="row" spacing={0.8} alignItems="center">
                              <SchoolOutlinedIcon sx={{ fontSize: 16, opacity: 0.72 }} />
                              <Typography variant="body2" sx={{ fontWeight: 850 }}>
                                {expert?.university || "—"}
                              </Typography>
                            </Stack>
                          </TableCell>

                          <TableCell sx={{ borderBottom: `1px solid ${alpha(theme.palette.common.white, 0.06)}`, py: 1.15 }}>
                            <AdminRolePill role={expert?.role} />
                          </TableCell>

                          <TableCell sx={{ borderBottom: `1px solid ${alpha(theme.palette.common.white, 0.06)}`, py: 1.15 }}>
                            <AdminStatusPill active={expert?.accountConfirm} />
                          </TableCell>

                          <TableCell sx={{ borderBottom: `1px solid ${alpha(theme.palette.common.white, 0.06)}`, py: 1.15, minWidth: 180 }}>
                            <Stack direction="row" spacing={0.8} alignItems="center">
                              <AccessTimeOutlinedIcon sx={{ fontSize: 16, opacity: 0.72 }} />
                              <Typography variant="body2" sx={{ fontWeight: 850 }}>
                                {formatAdminExpertDateTime(expert?.accountCreation)}
                              </Typography>
                            </Stack>
                          </TableCell>

                          <TableCell align="center" sx={{ borderBottom: `1px solid ${alpha(theme.palette.common.white, 0.06)}`, py: 1.15 }}>
                            <Chip
                              label={expert?.stats?.activeIssues || 0}
                              size="small"
                              variant="outlined"
                              sx={getAdminExpertPillSx(
                                theme,
                                (expert?.stats?.activeIssues || 0) > 0 ? "warning" : "info"
                              )}
                            />
                          </TableCell>

                          <TableCell align="center" sx={{ borderBottom: `1px solid ${alpha(theme.palette.common.white, 0.06)}`, py: 1.15 }}>
                            <Chip
                              label={expert?.stats?.finishedIssues || 0}
                              size="small"
                              variant="outlined"
                              sx={getAdminExpertPillSx(theme, "info")}
                            />
                          </TableCell>

                          <TableCell align="center" sx={{ borderBottom: `1px solid ${alpha(theme.palette.common.white, 0.06)}`, py: 1.15 }}>
                            <Chip
                              label={expert?.stats?.domainsOwned || 0}
                              size="small"
                              variant="outlined"
                              sx={getAdminExpertPillSx(
                                theme,
                                (expert?.stats?.domainsOwned || 0) > 0 ? "success" : "info"
                              )}
                            />
                          </TableCell>

                          <TableCell align="center" sx={{ borderBottom: `1px solid ${alpha(theme.palette.common.white, 0.06)}`, py: 1.15 }}>
                            <Chip
                              label={ownIssues}
                              size="small"
                              variant="outlined"
                              sx={getAdminExpertPillSx(
                                theme,
                                ownIssues > 0 ? "error" : "secondary"
                              )}
                            />
                          </TableCell>

                          <TableCell sx={{ borderBottom: `1px solid ${alpha(theme.palette.common.white, 0.06)}`, py: 1.15, whiteSpace: "nowrap" }}>
                            <Stack direction="row" spacing={0.4} alignItems="center">
                              <Tooltip title="Edit user" arrow placement="top">
                                <IconButton
                                  size="small"
                                  onClick={() => openEdit(expert)}
                                  sx={{
                                    border: "1px solid rgba(255,255,255,0.10)",
                                    bgcolor: alpha(theme.palette.common.white, 0.03),
                                  }}
                                >
                                  <EditOutlinedIcon fontSize="small" />
                                </IconButton>
                              </Tooltip>

                              <Tooltip
                                title={
                                  blockDelete
                                    ? "This user owns issues and cannot be deleted"
                                    : "Delete user"
                                }
                                arrow
                                placement="top"
                              >
                                <span>
                                  <IconButton
                                    size="small"
                                    disabled={blockDelete}
                                    onClick={() => askDelete(expert)}
                                    sx={{
                                      border: "1px solid rgba(255,255,255,0.10)",
                                      bgcolor: alpha(theme.palette.common.white, 0.03),
                                    }}
                                  >
                                    <DeleteOutlineIcon
                                      fontSize="small"
                                      color={blockDelete ? "disabled" : "error"}
                                    />
                                  </IconButton>
                                </span>
                              </Tooltip>
                            </Stack>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </TableContainer>

            {isMdDown ? (
              <Typography
                variant="caption"
                sx={{ display: "block", mt: 1, color: "text.secondary", fontWeight: 850 }}
              >
                Scroll horizontally to view all columns.
              </Typography>
            ) : null}
          </Box>
        </Paper>
      </Stack>

      <GlassDialog
        open={formOpen}
        onClose={busy ? undefined : closeForm}
        maxWidth="sm"
        fullWidth
      >
        <Box
          sx={{
            position: "relative",
            overflow: "hidden",
            ...getActiveIssuesAuroraBg(theme, 0.16),
            "&:after": {
              content: '""',
              position: "absolute",
              inset: 0,
              pointerEvents: "none",
              background: `linear-gradient(180deg, ${alpha(theme.palette.common.white, 0.10)}, transparent 55%)`,
              opacity: 0.18,
            },
          }}
        >
          <Box sx={{ p: 2.1, position: "relative", zIndex: 1 }}>
            <Stack direction="row" spacing={1.2} alignItems="center">
              <Avatar
                sx={{
                  width: 42,
                  height: 42,
                  bgcolor: alpha(form.role === "admin" ? theme.palette.secondary.main : theme.palette.info.main, 0.12),
                  color: form.role === "admin" ? "secondary.main" : "info.main",
                  border: "1px solid rgba(255,255,255,0.10)",
                }}
              >
                {form.role === "admin" ? <AdminPanelSettingsIcon /> : (formMode === "create" ? <AddCircleOutlineIcon /> : <EditOutlinedIcon />)}
              </Avatar>

              <Stack spacing={0.15}>
                <Typography variant="h6" sx={{ fontWeight: 980, lineHeight: 1.05 }}>
                  {formMode === "create" ? "Create user" : "Edit user"}
                </Typography>
                <Typography variant="body2" sx={{ color: "text.secondary", fontWeight: 850 }}>
                  {formMode === "create"
                    ? "Add a new user account to the platform."
                    : "Update user information, account state and permissions."}
                </Typography>
              </Stack>
            </Stack>
          </Box>
        </Box>

        <Box sx={{ p: 2.1 }}>
          <Stack spacing={1.35}>
            <TextField
              label="Name"
              value={form.name}
              onChange={onChangeForm("name")}
              fullWidth
              color="info"
              autoComplete="off"
              sx={{
                "& .MuiOutlinedInput-root": {
                  borderRadius: 3,
                  bgcolor: alpha(theme.palette.common.white, 0.04),
                },
              }}
            />

            <TextField
              label="University"
              value={form.university}
              onChange={onChangeForm("university")}
              fullWidth
              autoComplete="off"
              color="info"
              sx={{
                "& .MuiOutlinedInput-root": {
                  borderRadius: 3,
                  bgcolor: alpha(theme.palette.common.white, 0.04),
                },
              }}
            />

            <TextField
              label="Email"
              value={form.email}
              onChange={onChangeForm("email")}
              fullWidth
              autoComplete="off"
              color="info"
              sx={{
                "& .MuiOutlinedInput-root": {
                  borderRadius: 3,
                  bgcolor: alpha(theme.palette.common.white, 0.04),
                },
              }}
            />

            <TextField
              label={formMode === "create" ? "Password" : "New password (optional)"}
              type="password"
              value={form.password}
              onChange={onChangeForm("password")}
              fullWidth
              color="info"
              autoComplete="new-password"
              helperText={
                formMode === "create"
                  ? "Minimum 6 characters."
                  : "Leave empty to keep the current password."
              }
              sx={{
                "& .MuiOutlinedInput-root": {
                  borderRadius: 3,
                  bgcolor: alpha(theme.palette.common.white, 0.04),
                },
              }}
            />

            {form.role !== "admin" ? (
              <FormControlLabel
                control={
                  <Switch
                    checked={Boolean(form.accountConfirm)}
                    onChange={onChangeForm("accountConfirm")}
                    color="success"
                  />
                }
                label={
                  <Typography variant="body2" sx={{ fontWeight: 850 }}>
                    Account active
                  </Typography>
                }
              />
            ) : (
              <FormControlLabel
                control={<Switch checked disabled color="secondary" />}
                label={
                  <Typography variant="body2" sx={{ fontWeight: 850 }}>
                    Admin accounts are always active
                  </Typography>
                }
              />
            )}

            <FormControlLabel
              control={
                <Switch
                  checked={form.role === "admin"}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      role: e.target.checked ? "admin" : "user",
                    }))
                  }
                  color="secondary"
                />
              }
              label={
                <Typography variant="body2" sx={{ fontWeight: 850 }}>
                  Admin account
                </Typography>
              }
            />
          </Stack>

          <Divider sx={{ opacity: 0.12, my: 2 }} />

          <Stack
            direction={{ xs: "column-reverse", sm: "row" }}
            spacing={1}
            justifyContent="flex-end"
          >
            <Button
              onClick={closeForm}
              color="warning"
              variant="outlined"
              startIcon={<CancelOutlinedIcon />}
            >
              Cancel
            </Button>

            <Button
              onClick={handleSave}
              color="info"
              variant="outlined"
              startIcon={<SaveOutlinedIcon />}
            >
              {formMode === "create" ? "Create user" : "Save changes"}
            </Button>
          </Stack>
        </Box>
      </GlassDialog>

      <ConfirmationDialog
        open={confirmDelete.open}
        onClose={() => setConfirmDelete({ open: false, expert: null })}
        tone="error"
        headerIcon={<DeleteOutlineIcon />}
        title="Delete user"
        subtitle="This action can affect active and finished issues."
        actions={[
          {
            id: "cancel-delete-admin-user",
            label: "Cancel",
            color: "secondary",
            variant: "outlined",
            icon: <CancelOutlinedIcon />,
            iconOnly: true,
            ariaLabel: "Cancel user deletion",
            tooltip: "Cancel",
            onClick: () => setConfirmDelete({ open: false, expert: null }),
          },
          {
            id: "confirm-delete-admin-user",
            label: "Delete user",
            color: "error",
            variant: "outlined",
            icon: <DeleteOutlineIcon />,
            onClick: handleDelete,
          },
        ]}
        maxWidth="xs"
        fullWidth
      >
        <Box sx={{ pt: 0.5 }}>
          <Stack spacing={1.2}>
            <Typography variant="body2" sx={{ color: "text.secondary", fontWeight: 850 }}>
              You are about to delete:
            </Typography>

            <Paper
              elevation={0}
              sx={{
                borderRadius: 3,
                p: 1.25,
                bgcolor: alpha(theme.palette.common.white, 0.04),
                border: "1px solid rgba(255,255,255,0.08)",
              }}
            >
              <Stack spacing={0.35}>
                <Typography sx={{ fontWeight: 950 }}>
                  {confirmDelete.expert?.name || "Unknown user"}
                </Typography>
                <Typography variant="body2" sx={{ color: "text.secondary", fontWeight: 850 }}>
                  {confirmDelete.expert?.email || "—"}
                </Typography>
                <Typography variant="body2" sx={{ color: "text.secondary", fontWeight: 850 }}>
                  {confirmDelete.expert?.university || "—"}
                </Typography>
                <Typography variant="body2" sx={{ color: "text.secondary", fontWeight: 850 }}>
                  Role: {confirmDelete.expert?.role || "user"}
                </Typography>
              </Stack>
            </Paper>

            <Stack direction="row" flexWrap="wrap" gap={1}>
              <Chip
                label={`Active: ${confirmDelete.expert?.stats?.activeIssues || 0}`}
                size="small"
                variant="outlined"
                sx={getAdminExpertPillSx(theme, "warning")}
              />
              <Chip
                label={`Finished: ${confirmDelete.expert?.stats?.finishedIssues || 0}`}
                size="small"
                variant="outlined"
                sx={getAdminExpertPillSx(theme, "info")}
              />
              <Chip
                label={`Domains: ${confirmDelete.expert?.stats?.domainsOwned || 0}`}
                size="small"
                variant="outlined"
                sx={getAdminExpertPillSx(theme, "success")}
              />
            </Stack>

            <Typography variant="body2" sx={{ color: "text.secondary", fontWeight: 850 }}>
              The user account will be removed in cascade.
            </Typography>
          </Stack>
        </Box>
      </ConfirmationDialog>
    </>
  );
}
