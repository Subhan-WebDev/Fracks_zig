"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { usePlatformSession } from "@/contexts/platform-session-context";

const ADMIN_WALLET = (process.env.NEXT_PUBLIC_PLATFORM_ADMIN_WALLET || "zig1ug335mpcdn2vpk8p08v4k9z7cqtdg0jj4tqr92").toLowerCase();

export default function DashboardRedirect() {
  const router = useRouter();
  const { user, roles, loading } = usePlatformSession();

  useEffect(() => {
    if (loading) return;
    if (!user) return router.replace("/login");
    const admin = (roles.has("admin") || roles.has("platform_owner")) && user.walletAddress?.toLowerCase() === ADMIN_WALLET;
    router.replace(admin ? "/operations" : "/workspace");
  }, [loading, roles, router, user]);

  return <div className="p-10 text-center text-sm text-slate-500">Opening your dashboard...</div>;
}
