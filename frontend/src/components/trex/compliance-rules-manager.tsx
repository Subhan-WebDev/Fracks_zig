"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, RefreshCw, Shield } from "lucide-react";
import { useWallet } from "@/hooks/use-wallet";
import { CountryMultiSelect } from "@/components/country-multi-select";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";

interface ComplianceRulesManagerProps {
  onUpdate?: () => void;
  complianceAddress?: string;
}

type HubConfig = {
  owner: string;
  identity_registry?: string;
  bound_token?: string;
  allowed_countries?: string[] | null;
  module_count: number;
};

type ModuleRow = {
  address: string;
  name: string;
  config?: Record<string, unknown> | null;
};

export function ComplianceRulesManager({ onUpdate, complianceAddress }: ComplianceRulesManagerProps) {
  const { trexClient, address } = useWallet();
  const [hub, setHub] = useState<HubConfig | null>(null);
  const [modules, setModules] = useState<ModuleRow[]>([]);
  const [countries, setCountries] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [maxBalance, setMaxBalance] = useState("");
  const [maxHolders, setMaxHolders] = useState("");
  const [unlockTime, setUnlockTime] = useState("");
  const [windowClose, setWindowClose] = useState("");
  const [limitAddress, setLimitAddress] = useState("");
  const [limitAmount, setLimitAmount] = useState("");
  const [approvalFrom, setApprovalFrom] = useState("");
  const [approvalTo, setApprovalTo] = useState("");
  const [approvalAmount, setApprovalAmount] = useState("");

  const load = useCallback(async () => {
    if (!trexClient || !complianceAddress) {
      setHub(null);
      setModules([]);
      return;
    }
    setLoading(true);
    try {
      const [config, response] = await Promise.all([
        trexClient.queryContract<HubConfig>(complianceAddress, { config: {} }),
        trexClient.queryContract<{ modules: Array<{ address: string; name: string }> }>(complianceAddress, { modules: {} }),
      ]);
      const rows = await Promise.all(response.modules.map(async (module) => ({
        ...module,
        config: await trexClient.queryContract<Record<string, unknown>>(module.address, { config: {} }).catch(() => null),
      })));
      setHub(config);
      setCountries(config.allowed_countries || []);
      setModules(rows);
      const byName = (name: string) => rows.find((item) => item.name === name)?.config;
      setMaxBalance(String(byName("max_balance_module")?.max_balance ?? ""));
      setMaxHolders(String(byName("max_holders_module")?.max_holders ?? ""));
      const unix = Number(byName("time_lock_module")?.unlock_time || 0);
      setUnlockTime(unix ? new Date(unix * 1000).toISOString().slice(0, 16) : "");
    } catch (error: any) {
      toast.error(error.message || "Unable to query live compliance suite");
    } finally {
      setLoading(false);
    }
  }, [trexClient, complianceAddress]);

  useEffect(() => { void load(); }, [load]);

  const moduleByName = useMemo(() => new Map(modules.map((item) => [item.name, item])), [modules]);
  const authorized = Boolean(address && hub?.owner && address.toLowerCase() === hub.owner.toLowerCase());

  const execute = async (contract: string | undefined, msg: Record<string, unknown>, label: string) => {
    if (!trexClient || !contract) return toast.error("This compliance module is not deployed");
    setLoading(true);
    const pending = toast.loading(label + "...");
    try {
      const result = await trexClient.executeIntent(contract, msg, label);
      toast.success(label + " confirmed", { id: pending, description: result.transactionHash });
      await load();
      onUpdate?.();
    } catch (error: any) {
      toast.error(error.message || label + " failed", { id: pending });
    } finally {
      setLoading(false);
    }
  };

  if (!complianceAddress) {
    return <Card><CardHeader><CardTitle>Live compliance suite</CardTitle><CardDescription>Select a deployed token to resolve its compliance hub.</CardDescription></CardHeader></Card>;
  }

  return (
    <Card className="glass-panel rounded-2xl border border-slate-200/70">
      <CardHeader>
        <div className="flex items-start justify-between gap-4">
          <div><CardTitle className="flex items-center gap-2"><Shield className="h-5 w-5 text-blue-700" />Live compliance suite</CardTitle><CardDescription>Every value below is queried from this token’s actual compliance hub and attached module contracts.</CardDescription></div>
          <Button type="button" variant="outline" size="sm" disabled={loading} onClick={() => void load()}><RefreshCw className="mr-2 h-4 w-4" />Refresh</Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid gap-3 rounded-xl border bg-slate-50 p-4 text-xs md:grid-cols-2">
          <div><p className="text-slate-500">Compliance hub</p><p className="break-all font-mono">{complianceAddress}</p></div>
          <div><p className="text-slate-500">Contract owner</p><p className="break-all font-mono">{hub?.owner || "Loading"}</p></div>
          <div><p className="text-slate-500">Identity Registry</p><p className="break-all font-mono">{hub?.identity_registry || "Not configured"}</p></div>
          <div><p className="text-slate-500">Bound token</p><p className="break-all font-mono">{hub?.bound_token || "Dormant / not bound"}</p></div>
        </div>

        {!authorized && hub && <div className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"><AlertTriangle className="h-4 w-4 shrink-0" />The connected wallet is not the compliance owner. You may inspect live rules, but updates will be rejected on-chain.</div>}

        <section className="space-y-3 rounded-xl border p-4">
          <div><h3 className="font-semibold">Allowed investor countries</h3><p className="text-xs text-slate-500">Uses the actual set_allowed_countries hub message and numeric ISO codes, matching Identity Registry country values.</p></div>
          <CountryMultiSelect value={countries} onChange={setCountries} />
          <Button type="button" disabled={loading || !authorized} onClick={() => void execute(complianceAddress, { set_allowed_countries: { countries: countries.length ? countries : null } }, "Update allowed countries")}>Save countries on-chain</Button>
        </section>

        <section className="space-y-3 rounded-xl border p-4">
          <div><h3 className="font-semibold">Legacy per-address transfer cap</h3><p className="text-xs text-slate-500">This is a real rule on the compliance hub, separate from the maximum wallet-balance module.</p></div>
          <div className="grid gap-3 md:grid-cols-2"><div><Label>Wallet</Label><Input value={limitAddress} onChange={(e) => setLimitAddress(e.target.value)} placeholder="zig1..." /></div><div><Label>Maximum transfer amount</Label><Input value={limitAmount} onChange={(e) => setLimitAmount(e.target.value)} placeholder="Blank removes limit" /></div></div>
          <Button type="button" disabled={loading || !authorized || !limitAddress} onClick={() => void execute(complianceAddress, { set_per_address_limit: { address: limitAddress, limit: limitAmount || null } }, "Update address transfer cap")}>Save transfer cap</Button>
        </section>

        <div className="grid gap-4 xl:grid-cols-2">
          <ModuleCard module={moduleByName.get("max_balance_module")} title="Maximum wallet balance">
            <Label>Maximum base units</Label><Input value={maxBalance} onChange={(e) => setMaxBalance(e.target.value)} placeholder="Blank means unlimited" />
            <Button type="button" disabled={loading || !authorized} onClick={() => void execute(moduleByName.get("max_balance_module")?.address, { set_max_balance: { max_balance: maxBalance || null } }, "Update maximum balance")}>Save maximum balance</Button>
          </ModuleCard>

          <ModuleCard module={moduleByName.get("max_holders_module")} title="Maximum token holders">
            <Label>Maximum holders</Label><Input value={maxHolders} onChange={(e) => setMaxHolders(e.target.value)} placeholder="Blank means unlimited" />
            <Button type="button" disabled={loading || !authorized} onClick={() => void execute(moduleByName.get("max_holders_module")?.address, { set_max_holders: { max_holders: maxHolders ? Number(maxHolders) : null } }, "Update maximum holders")}>Save holder limit</Button>
          </ModuleCard>

          <ModuleCard module={moduleByName.get("time_lock_module")} title="Transfer time lock">
            <Label>Unlock date and time</Label><Input type="datetime-local" value={unlockTime} onChange={(e) => setUnlockTime(e.target.value)} />
            <Button type="button" disabled={loading || !authorized} onClick={() => void execute(moduleByName.get("time_lock_module")?.address, { set_unlock_time: { unlock_time: unlockTime ? Math.floor(new Date(unlockTime).getTime() / 1000) : null } }, "Update transfer lock")}>Save time lock</Button>
          </ModuleCard>

          <ModuleCard module={moduleByName.get("transfer_window_module")} title="Transfer window">
            <p className="text-xs text-slate-600">Current state: <b>{String(moduleByName.get("transfer_window_module")?.config?.open ?? "unknown")}</b></p>
            <Label>Optional auto-close date</Label><Input type="datetime-local" value={windowClose} onChange={(e) => setWindowClose(e.target.value)} />
            <div className="flex gap-2"><Button type="button" disabled={loading || !authorized} onClick={() => void execute(moduleByName.get("transfer_window_module")?.address, { open_window: { closes_at: windowClose ? Math.floor(new Date(windowClose).getTime() / 1000) : null } }, "Open transfer window")}>Open</Button><Button type="button" variant="outline" disabled={loading || !authorized} onClick={() => void execute(moduleByName.get("transfer_window_module")?.address, { close_window: {} }, "Close transfer window")}>Close</Button></div>
          </ModuleCard>

          <ModuleCard module={moduleByName.get("conditional_transfer_module")} title="Conditional transfer approval">
            <div className="grid gap-2"><Input value={approvalFrom} onChange={(e) => setApprovalFrom(e.target.value)} placeholder="From wallet" /><Input value={approvalTo} onChange={(e) => setApprovalTo(e.target.value)} placeholder="To wallet" /><Input value={approvalAmount} onChange={(e) => setApprovalAmount(e.target.value)} placeholder="Approved base units" /></div>
            <div className="flex gap-2"><Button type="button" disabled={loading || !authorized || !approvalFrom || !approvalTo || !approvalAmount} onClick={() => void execute(moduleByName.get("conditional_transfer_module")?.address, { approve_transfer: { from: approvalFrom, to: approvalTo, amount: approvalAmount } }, "Approve conditional transfer")}>Approve</Button><Button type="button" variant="outline" disabled={loading || !authorized || !approvalFrom || !approvalTo} onClick={() => void execute(moduleByName.get("conditional_transfer_module")?.address, { revoke_approval: { from: approvalFrom, to: approvalTo } }, "Revoke conditional approval")}>Revoke</Button></div>
          </ModuleCard>
        </div>
      </CardContent>
    </Card>
  );
}

function ModuleCard({ module, title, children }: { module?: ModuleRow; title: string; children: React.ReactNode }) {
  return <div className="space-y-3 rounded-xl border p-4"><div className="flex items-start justify-between gap-2"><div><h3 className="font-semibold">{title}</h3><p className="break-all font-mono text-[11px] text-slate-500">{module?.address || "Not deployed"}</p></div><Badge className={module ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}>{module ? <><CheckCircle2 className="mr-1 h-3 w-3" />Attached</> : "Unavailable"}</Badge></div>{module?.config && <pre className="max-h-32 overflow-auto rounded-lg bg-slate-950 p-3 text-[10px] text-slate-100">{JSON.stringify(module.config, null, 2)}</pre>}{children}</div>;
}