"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { apiFetch } from "@/lib/backend";
import type { AssetApplication, PurchaseRequest } from "@/lib/platform-api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function InvestorRequestPage() {
  const [assets, setAssets] = useState<AssetApplication[]>([]);
  const [requests, setRequests] = useState<PurchaseRequest[]>([]);
  const [assetApplicationId, setAssetApplicationId] = useState("");
  const [amount, setAmount] = useState("");
  const [profileReady, setProfileReady] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    Promise.all([
      apiFetch<AssetApplication[]>("/platform/marketplace"),
      apiFetch<{ onchainIdAddress?: string } | null>("/platform/investor/profile"),
      apiFetch<PurchaseRequest[]>("/platform/purchases"),
    ]).then(([rows, profile, purchases]) => {
      setAssets(rows);
      setRequests(purchases);
      const preferred = new URLSearchParams(window.location.search).get("asset");
      setAssetApplicationId(rows.some((row) => row.id === preferred) ? preferred || "" : rows[0]?.id || "");
      setProfileReady(Boolean(profile?.onchainIdAddress));
    }).catch((error) => toast.error(error.message || "Unable to load investment options"));
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    try {
      await apiFetch("/platform/purchases", { method: "POST", body: JSON.stringify({ assetApplicationId, amount }) });
      toast.success("Token request submitted and routed to the required provider");
      setAmount("");
      setRequests(await apiFetch<PurchaseRequest[]>("/platform/purchases"));
    } catch (error: any) {
      toast.error(error.message || "Unable to submit token request");
    } finally {
      setSubmitting(false);
    }
  }

  const selected = assets.find((asset) => asset.id === assetApplicationId);
  return <div className="mx-auto max-w-4xl space-y-6 rounded-[22px] bg-white/70 p-8">
    <div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-700">Investor portal</p><h1 className="mt-2 text-3xl font-semibold">Request token allocation</h1><p className="mt-2 text-slate-600">Your reusable KYC profile is snapshotted for this request. Missing token-specific claims are routed automatically to trusted providers.</p></div>
    {!profileReady && <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><span>Create and save OnChainID before requesting an allocation.</span><Link href="/investor/onboarding"><Button size="sm">Complete identity</Button></Link></div>}
    {!assets.length && <div className="rounded-xl border bg-slate-50 p-5 text-sm text-slate-600">No deployed assets are available for requests yet.</div>}
    <Card><CardHeader><CardTitle>New allocation request</CardTitle><CardDescription>Payment is intentionally outside this release. The issuer allocates tokens after KYC, registry, and compliance checks.</CardDescription></CardHeader><CardContent><form className="space-y-5" onSubmit={submit}>
      <div className="space-y-2"><Label>Tokenized asset</Label><select className="h-11 w-full rounded-md border bg-white px-3" required value={assetApplicationId} onChange={(event) => setAssetApplicationId(event.target.value)}><option value="">Select asset</option>{assets.map((asset) => <option key={asset.id} value={asset.id}>{asset.name} ({asset.symbol})</option>)}</select></div>
      {selected && <div className="grid gap-3 rounded-xl border bg-slate-50 p-4 text-sm md:grid-cols-3"><span><b>Required claims</b><br />{selected.requiredClaimTopics.map((topic) => topic === 1 ? "KYC" : topic === 2 ? "AML" : topic).join(", ")}</span><span><b>Mode</b><br />{selected.tokenMode}</span><span><b>Issuer</b><br />{selected.issuerOrganization.displayName}</span></div>}
      <div className="space-y-2"><Label>Amount (base units)</Label><Input required inputMode="numeric" pattern="[0-9]+" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="10000000" /></div>
      <div className="flex justify-end"><Button type="submit" disabled={!profileReady || !assetApplicationId || !amount || submitting}>{submitting ? "Submitting..." : "Submit token request"}</Button></div>
    </form></CardContent></Card>
    <Card><CardHeader><CardTitle>Your allocation requests</CardTitle><CardDescription>Provider review, issuer registration, and minting status.</CardDescription></CardHeader><CardContent className="space-y-3">{requests.length ? requests.map((request) => <div key={request.id} className="flex flex-col justify-between gap-2 rounded-xl border p-4 md:flex-row md:items-center"><div><p className="font-medium">{request.assetApplication.name} ({request.assetApplication.symbol}) · {request.amount} base units</p><p className="text-sm text-slate-500">Missing claims: {request.missingClaimTopics.join(", ") || "none"} · Settlement: {request.settlementStatus}</p></div><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold">{request.status.replaceAll("_", " ")}</span></div>) : <p className="text-sm text-slate-500">You have not submitted any token requests yet.</p>}</CardContent></Card>
  </div>;
}