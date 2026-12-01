import { useEffect, useState } from "react";
import Cookies from "js-cookie";

import { AuthContext } from "./auth.context.js";
import {
  EmptyAuthState,
  fetchProtectedDataForBootstrap,
  getNotifications,
  logout,
  readSharedSessionAccount,
} from "../../services/auth.service.js";
import { isRecentPendingBackendChange } from "../../utils/pendingBackendChange.js";

/**
 * Expone el estado de autenticación y las notificaciones del usuario.
 *
 * @param {object} props
 * @param {*} props.children
 * @returns {*}
 */
export const AuthProvider = ({ children }) => {
  const [value, setValue] = useState(EmptyAuthState);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notifications, setNotifications] = useState([]);

  const fetchNotifications = async () => {
    try {
      const response = await getNotifications();
      setNotifications(response?.data?.notifications ?? []);
    } catch (error) {
      console.error("Failed to load notifications", error);
    }
  };

  useEffect(() => {
    const initializeAuth = async () => {
      const emailChangeStatus = Cookies.get("emailChangeStatus");

      if (emailChangeStatus === "verified") {
        await logout();
        setLoading(false);
        return;
      }

      try {
        const response = await fetchProtectedDataForBootstrap();
        const user = response?.data?.user ?? null;

        if (response?.success && user) {
          setValue({
            id: response.data.userId || null,
            name: user.name || "",
            university: user.university || "",
            email: user.email || "",
            accountCreation: user.accountCreation || "",
            role: user.role ?? "user",
            isAdmin: user.isAdmin ?? user.role === "admin",
          });

          setIsLoggedIn(true);
          await fetchNotifications();
          return;
        }

        if (response?.status === 401 || response?.status === 403) {
          setValue(EmptyAuthState);
          setIsLoggedIn(false);
          return;
        }

        if (
          response?.error?.code === "NETWORK_ERROR" &&
          isRecentPendingBackendChange()
        ) {
          return;
        }

        setValue(EmptyAuthState);
        setIsLoggedIn(false);
      } catch (error) {
        console.error("Failed to initialize authentication", error);

        if (isRecentPendingBackendChange()) {
          return;
        }

        setValue(EmptyAuthState);
        setIsLoggedIn(false);
      } finally {
        setLoading(false);
      }
    };

    initializeAuth();
  }, []);

  useEffect(() => {
    if (!isLoggedIn || !value.id || !import.meta.env.VITE_GIS_INTEGRATION_URL) return;
    let pending;
    const recheckSharedAccount = async () => {
      if (pending || document.visibilityState !== "visible") return;
      const controller = new AbortController();
      pending = controller;
      try {
        const account = await readSharedSessionAccount(controller.signal);
        if (!controller.signal.aborted && account !== value.id) {
          setLoading(true);
          setValue(EmptyAuthState);
          setNotifications([]);
          setIsLoggedIn(false);
          window.location.reload();
        }
      } catch {
        // A transport failure is not proof of logout.
      } finally {
        if (pending === controller) pending = null;
      }
    };
    window.addEventListener("focus", recheckSharedAccount);
    document.addEventListener("visibilitychange", recheckSharedAccount);
    return () => {
      window.removeEventListener("focus", recheckSharedAccount);
      document.removeEventListener("visibilitychange", recheckSharedAccount);
      pending?.abort();
    };
  }, [isLoggedIn, value.id]);

  const authContextValue = {
    value,
    setValue,
    isLoggedIn,
    setIsLoggedIn,
    loading,
    notifications,
    setNotifications,
    fetchNotifications,
  };

  return (
    <AuthContext.Provider value={authContextValue}>
      {children}
    </AuthContext.Provider>
  );
};
