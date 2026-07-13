"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { platformApi, type PlatformUser } from "@/lib/platform-api";
import { hasSessionHint } from "@/lib/backend";

type PlatformSession = {
  user: PlatformUser | null;
  loading: boolean;
  roles: Set<string>;
  refresh: () => Promise<void>;
};

const PlatformSessionContext = createContext<PlatformSession | null>(null);

export function PlatformSessionProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<PlatformUser | null>(null);
  const [loading, setLoading] = useState(true);
  const refreshInFlight = useRef<Promise<void> | null>(null);

  const refresh = useCallback(() => {
    if (refreshInFlight.current) return refreshInFlight.current;

    const request = (async () => {
      setLoading(true);
      try {
        setUser(await platformApi.me());
      } catch {
        setUser(null);
      } finally {
        setLoading(false);
      }
    })();

    refreshInFlight.current = request;
    void request.finally(() => {
      if (refreshInFlight.current === request) refreshInFlight.current = null;
    });
    return request;
  }, []);

  const syncSession = useCallback(() => {
    if (!hasSessionHint()) {
      setUser(null);
      setLoading(false);
      return Promise.resolve();
    }
    return refresh();
  }, [refresh]);

  useEffect(() => {
    void syncSession();
    window.addEventListener("rwa-auth-changed", syncSession);
    return () => window.removeEventListener("rwa-auth-changed", syncSession);
  }, [syncSession]);

  const value = useMemo(
    () => ({ user, loading, roles: new Set(user?.roles ?? []), refresh: syncSession }),
    [user, loading, syncSession],
  );
  return <PlatformSessionContext.Provider value={value}>{children}</PlatformSessionContext.Provider>;
}

export function usePlatformSession() {
  const context = useContext(PlatformSessionContext);
  if (!context) throw new Error("usePlatformSession must be used within PlatformSessionProvider");
  return context;
}
