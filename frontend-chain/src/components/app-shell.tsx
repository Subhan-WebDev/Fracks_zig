"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { WalletButton } from "@/components/wallet-button";

const nav = [
  ["/", "Control centre"],
  ["/marketplace", "Asset marketplace"],
  ["/platform", "Platform owner"],
  ["/issuer", "Issuer dashboard"],
  ["/identity", "KYC provider"],
  ["/compliance", "Compliance agent"],
  ["/investor", "Investor portal"],
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  return <div className="shell">
    <aside className="sidebar">
      <div className="brand">FRACKS<small>CW-3643 ON ZIGCHAIN</small></div>
      <nav className="nav">{nav.map(([href, label]) => (
        <Link key={href} href={href} className={path === href ? "active" : ""}>{label}</Link>
      ))}</nav>
    </aside>
    <main className="main">
      <header className="topbar">
        <span className="eyebrow">Chain-only compliance console</span>
        <WalletButton />
      </header>
      <section className="content">{children}</section>
    </main>
  </div>;
}
