"use client";

import { createContext, useContext, useSyncExternalStore } from "react";

const AuthContext = createContext({ isAdmin: false });

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener("authChanged", onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener("authChanged", onChange);
  };
}

export function saveToken(token: string) {
  localStorage.setItem("token", token);
  window.dispatchEvent(new Event("authChanged"));
}

// UI hint only. The API verifies the signature and role for each removal.
function isAdminSession() {
  try {
    const payload = localStorage.getItem("token")?.split(".")[1];
    if (!payload) return false;
    const { role, exp } = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
    return role === "admin" && exp * 1000 > Date.now();
  } catch {
    return false;
  }
}

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const isAdmin = useSyncExternalStore(subscribe, isAdminSession, () => false);

  return (
    <AuthContext.Provider value={{ isAdmin }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
