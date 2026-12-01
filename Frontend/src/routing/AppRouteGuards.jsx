import { useEffect } from "react";
import { Navigate, useLocation } from "react-router-dom";

import { getGisLoginReturn } from "../features/auth/logic/gisLoginReturn.js";
import {
  APP_PATHS,
  getPrivateRedirect,
  getPublicOnlyRedirect,
} from "./appRouteDecisions.js";

function ExternalRedirect({ destination }) {
  useEffect(() => {
    window.location.replace(destination);
  }, [destination]);
  return null;
}

export function PublicOnlyRoute({
  isLoggedIn,
  hasPendingBackendChange,
  children,
}) {
  const location = useLocation();
  const gisReturn = isLoggedIn ? getGisLoginReturn(location.search) : null;
  const redirectTo = getPublicOnlyRedirect({
    isLoggedIn,
    hasPendingBackendChange,
    gisReturn,
  });

  if (gisReturn && redirectTo === gisReturn) return <ExternalRedirect destination={gisReturn} />;
  return redirectTo ? <Navigate to={redirectTo} replace /> : children;
}

export function PrivateRoute({
  isLoggedIn,
  hasPendingBackendChange,
  children,
}) {
  const redirectTo = getPrivateRedirect({
    isLoggedIn,
    hasPendingBackendChange,
  });

  return redirectTo ? <Navigate to={redirectTo} replace /> : children;
}
