"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useAppContext } from "@/contexts/app-context";
import { usePlatformSession } from "@/contexts/platform-session-context";
import { apiFetch, clearTokens } from "@/lib/backend";

const PLATFORM_ADMIN_WALLET = (process.env.NEXT_PUBLIC_PLATFORM_ADMIN_WALLET || "zig1ug335mpcdn2vpk8p08v4k9z7cqtdg0jj4tqr92").toLowerCase();

type MenuItem = { name: string; href: string };

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { address } = useAppContext();
  const { user, roles, loading } = usePlatformSession();
  const isAdmin = !!user && (roles.has("admin") || roles.has("platform_owner")) && user.walletAddress?.toLowerCase() === PLATFORM_ADMIN_WALLET;
  const isIssuer = roles.has("token_issuer");
  const isCompliance = roles.has("compliance_owner");
  const isInvestor = roles.has("investor");

  const logout = async () => {
    await apiFetch("/auth/logout", { method: "POST" }).catch(() => null);
    clearTokens();
    router.push("/login");
    router.refresh();
  };

  const items: MenuItem[] = [
    { name: "Market Overview", href: "/" },
    { name: "Explore Assets", href: "/assets" },
  ];

  if (!loading && !user) {
    items.push({ name: "Sign In", href: "/login" }, { name: "Create Account", href: "/register" });
  }

  if (user) {
    if (isAdmin) {
      items.push(
        { name: "Operations", href: "/operations" },
        { name: "Personnel", href: "/personnel" },
        { name: "Activity Logs", href: "/activity-logs" },
      );
    } else {
      items.push({ name: "Role Dashboard", href: "/workspace" });
    }

    items.push({ name: "Join Platform", href: "/onboarding" });

    if (address) items.push({ name: "Investor Portfolio", href: `/investor/${address}` });
    items.push({ name: "Investor Identity", href: "/investor/onboarding" });
    if (isInvestor) items.push({ name: "Request Tokens", href: "/investor/request" });

    if (isIssuer) {
      items.push(
        { name: "Apply to Tokenize", href: "/issuer/apply" },
        { name: "Issuer Portfolio", href: "/issuers" },
        { name: "Token Administration", href: "/token-admin" },
      );
    }
    if (isCompliance) items.push({ name: "Live Compliance", href: "/token-admin" });
  }

  return (
    <aside className="w-70 h-[calc(100vh-40px)] m-5 flex flex-col app-sidebar rounded-[26px] overflow-hidden shrink-0 fixed left-0 top-0 border-r-2 border-[#CBA135]/60">
      <div className="p-8 pt-6 pb-6">
        <Link href="/" className="flex items-center gap-2">
          <Image src="/zamanat_logo.svg" alt="Zamanat" width={140} height={40} priority />
        </Link>
      </div>
      <div className="flex-1 overflow-y-auto px-4 py-3">
        <div className="space-y-1">
          {items.map((item) => {
            const isActive = pathname === item.href || (item.href.startsWith("/investor/") && pathname.startsWith("/investor/"));
            return (
              <Link key={`${item.name}-${item.href}`} href={item.href} className={cn("flex items-center gap-3 px-4 py-3 text-sm font-medium rounded-xl transition-colors relative group", isActive ? "text-slate-900 font-semibold" : "text-muted-foreground hover:text-slate-900 hover:bg-white/50")}>
                {isActive && <div className="absolute left-0 h-5 w-1 bg-[#CBA135] rounded-r-full" />}
                <span className={cn(isActive ? "translate-x-2" : "", "transition-transform")}>{item.name}</span>
              </Link>
            );
          })}
        </div>
      </div>
      <div className="p-4 mt-auto space-y-3">
        {user && <Button type="button" variant="outline" className="w-full justify-start bg-white/60" onClick={() => void logout()}><LogOut className="mr-2 h-4 w-4" />Logout</Button>}
        <div className="rounded-2xl p-5 text-white relative overflow-hidden">
          <Image src="/footer-cta-bgimage.png" alt="CTA Background" fill sizes="(max-width: 1024px) 0px, 280px" className="object-cover rounded-2xl" priority />
          <div className="absolute inset-0 bg-gradient-to-br from-[#1E40AF]/60 to-[#172554]/60 rounded-2xl" />
          <h3 className="relative z-10 text-xl font-semibold leading-tight mb-4">Own<br />Real Assets<br />On-Chain.</h3>
          <Link href="/assets" className="relative z-10 block"><Button className="w-full bg-[#CBA135] hover:bg-[#b58e2a] text-white border-0 font-medium">Explore Now</Button></Link>
        </div>
      </div>
    </aside>
  );
}
