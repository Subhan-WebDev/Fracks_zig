"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { usePlatformSession } from "@/contexts/platform-session-context";

const ADMIN_WALLET = (process.env.NEXT_PUBLIC_PLATFORM_ADMIN_WALLET || "zig1ug335mpcdn2vpk8p08v4k9z7cqtdg0jj4tqr92").toLowerCase();
const PUBLIC_PREFIXES = ["/login", "/register", "/assets"];

function allowed(pathname: string, roles: Set<string>, wallet?: string) {
  if (pathname === "/" || PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return true;
  const admin = (roles.has("admin") || roles.has("platform_owner")) && wallet?.toLowerCase() === ADMIN_WALLET;
  if (pathname.startsWith("/operations") || pathname.startsWith("/personnel") || pathname.startsWith("/activity-logs") || pathname.startsWith("/issuance")) return admin;
  if (pathname.startsWith("/issuer/apply") || pathname.startsWith("/issuers")) return roles.has("token_issuer");
  if (pathname.startsWith("/token-admin")) return roles.has("token_issuer") || roles.has("compliance_owner");
  if (pathname.startsWith("/investor/")) return roles.has("investor");
  if (pathname.startsWith("/kyc-provider")) return roles.has("kyc_provider");
  if (pathname.startsWith("/compliance")) return roles.has("compliance_owner");
  if (pathname.startsWith("/admin/identities")) return roles.has("token_issuer") || roles.has("kyc_provider");
  return roles.size > 0;
}

export function RouteAccessGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, roles, loading } = usePlatformSession();
  const isPublic = pathname === "/" || PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix));
  const hasAccess = isPublic || (!!user && allowed(pathname, roles, user.walletAddress));

  useEffect(() => {
    if (loading || hasAccess) return;
    router.replace(user ? "/dashboard" : "/login");
  }, [hasAccess, loading, router, user]);

  if (!isPublic && loading) return <div className="p-10 text-center text-sm text-slate-500">Loading your workspace...</div>;
  if (!hasAccess) return null;
  return <>{children}</>;
}
