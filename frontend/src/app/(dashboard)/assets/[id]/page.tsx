"use client";

import { use, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Building2, Download, FileText, Shield, WalletCards } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiFetch, downloadDocument, type UploadedDocument } from "@/lib/backend";
import type { AssetApplication } from "@/lib/platform-api";
import { useWallet } from "@/hooks/use-wallet";

type TokenInfo = { name: string; symbol: string; decimals: number; total_supply: string };
type HubConfig = { owner: string; allowed_countries?: string[] | null; module_count: number };
type LiveModule = { address: string; name: string; config?: Record<string, unknown> | null };
type InvestorProfile = { onchainIdAddress?: string; countryCode?: string };

const title = (value: string) => value.replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
const short = (value?: string) => !value ? "Not indexed" : value.length > 28 ? value.slice(0, 14) + "..." + value.slice(-9) : value;

function ContractRow({ label, value }: { label: string; value?: string }) {
  return <div className="rounded-xl border bg-slate-50 p-3"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p><p className="mt-1 break-all font-mono text-xs">{value || "Not indexed"}</p></div>;
}

export default function AssetDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { trexClient, address } = useWallet();
  const [asset, setAsset] = useState<AssetApplication | null>(null);
  const [token, setToken] = useState<TokenInfo | null>(null);
  const [hub, setHub] = useState<HubConfig | null>(null);
  const [modules, setModules] = useState<LiveModule[]>([]);
  const [profile, setProfile] = useState<InvestorProfile | null>(null);
  const [verified, setVerified] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const row = await apiFetch<AssetApplication>("/platform/marketplace/" + encodeURIComponent(id));
        if (!active) return;
        setAsset(row);
        const investor = await apiFetch<InvestorProfile | null>("/platform/investor/profile").catch(() => null);
        if (active) setProfile(investor);
        const indexed = row.indexedAsset;
        const tokenAddress = indexed?.tokenContract || row.deployedTokenContract;
        if (trexClient && tokenAddress) setToken(await trexClient.getTokenInfo(tokenAddress).catch(() => null));
        if (trexClient && indexed?.complianceContract) {
          const [config, response] = await Promise.all([
            trexClient.queryContract<HubConfig>(indexed.complianceContract, { config: {} }).catch(() => null),
            trexClient.queryContract<{ modules: Array<{ address: string; name: string }> }>(indexed.complianceContract, { modules: {} }).catch(() => ({ modules: [] })),
          ]);
          const rows = await Promise.all(response.modules.map(async (module) => ({ ...module, config: await trexClient.queryContract<Record<string, unknown>>(module.address, { config: {} }).catch(() => null) })));
          if (active) { setHub(config); setModules(rows); }
        }
        if (trexClient && address && indexed?.identityRegistry) {
          const result = await trexClient.isVerified(address, indexed.identityRegistry).catch(() => null);
          if (active) setVerified(result?.verified ?? false);
        }
      } catch (reason: any) {
        if (active) setError(reason.message || "Unable to load asset");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [address, id, trexClient]);

  const documents = (asset?.documentMetadata?.documents || []) as UploadedDocument[];
  const details = useMemo(() => {
    const value = asset?.metadata?.assetDetails;
    return value && typeof value === "object" ? Object.entries(value as Record<string, unknown>) : [];
  }, [asset]);

  if (loading) return <div className="p-12 text-center text-slate-500">Loading database and live-chain details...</div>;
  if (error || !asset) return <div className="space-y-4 p-8"><Alert variant="destructive"><AlertDescription>{error || "Asset not found"}</AlertDescription></Alert><Button onClick={() => router.push("/assets")}><ArrowLeft className="mr-2 h-4 w-4" />Back</Button></div>;

  const indexed = asset.indexedAsset;
  const requestReady = Boolean(profile?.onchainIdAddress);
  return <div className="space-y-6 rounded-[22px] bg-white/70 p-8">
    <Button variant="ghost" onClick={() => router.push("/assets")}><ArrowLeft className="mr-2 h-4 w-4" />Back to assets</Button>
    <div className="flex flex-col justify-between gap-4 md:flex-row"><div className="flex gap-4"><div className="rounded-xl bg-blue-50 p-3"><Building2 className="h-7 w-7 text-blue-700" /></div><div><div className="flex flex-wrap items-center gap-2"><h1 className="text-3xl font-semibold">{asset.name}</h1><Badge>{asset.symbol}</Badge><Badge variant="outline">{title(asset.assetCategory || "other")}</Badge></div><p className="mt-2 max-w-3xl text-slate-600">{asset.description}</p></div></div><Badge className="h-fit">{asset.tokenMode === "PERMISSIONED" ? "Permissioned" : "Standard with KYC"}</Badge></div>
    <div className="grid gap-4 md:grid-cols-4"><Card><CardHeader className="pb-2"><CardDescription>Total supply</CardDescription></CardHeader><CardContent className="text-xl font-semibold">{token?.total_supply || "Unavailable"}</CardContent></Card><Card><CardHeader className="pb-2"><CardDescription>Decimals</CardDescription></CardHeader><CardContent className="text-xl font-semibold">{token?.decimals ?? asset.decimals}</CardContent></Card><Card><CardHeader className="pb-2"><CardDescription>Minting cap</CardDescription></CardHeader><CardContent className="break-all text-lg font-semibold">{asset.mintingCap || "No cap"}</CardContent></Card><Card><CardHeader className="pb-2"><CardDescription>Factory asset ID</CardDescription></CardHeader><CardContent className="text-xl font-semibold">{indexed?.factoryAssetId ?? asset.deployedFactoryAssetId ?? "-"}</CardContent></Card></div>
    <Alert><Shield className="h-4 w-4" /><AlertDescription>Approved platform records are combined with live token, registry, and module queries from ZigChain. Every deployed asset has its own CW3643 contract suite.</AlertDescription></Alert>

    <Tabs defaultValue="asset" className="space-y-4"><TabsList className="h-auto flex-wrap"><TabsTrigger value="asset">Asset</TabsTrigger><TabsTrigger value="compliance">Compliance</TabsTrigger><TabsTrigger value="documents">Documents</TabsTrigger><TabsTrigger value="contracts">Contracts</TabsTrigger></TabsList>
      <TabsContent value="asset" className="space-y-4"><Card><CardHeader><CardTitle>Approved issuance details</CardTitle><CardDescription>Legal, commercial, custody, and asset-class data reviewed by the platform owner.</CardDescription></CardHeader><CardContent className="grid gap-4 md:grid-cols-2"><div><p className="text-xs text-slate-500">Reference ID</p><p>{asset.referenceId}</p></div><div><p className="text-xs text-slate-500">Issuer organization</p><p>{asset.issuerOrganization.displayName}</p></div><ContractRow label="Legal owner" value={asset.legalOwner} /><ContractRow label="Compliance agent" value={asset.complianceAgentWallet} />{details.map(([key, value]) => <div key={key}><p className="text-xs text-slate-500">{title(key)}</p><p>{String(value || "-")}</p></div>)}</CardContent></Card><Card><CardHeader><CardTitle>On-chain roles</CardTitle></CardHeader><CardContent className="grid gap-3 md:grid-cols-3"><ContractRow label="Token owner" value={indexed?.tokenOwner || asset.tokenOwner} /><ContractRow label="Token issuer" value={indexed?.tokenIssuer || asset.tokenIssuer} /><ContractRow label="Token controller" value={indexed?.tokenController || asset.tokenController} /></CardContent></Card></TabsContent>

      <TabsContent value="compliance" className="space-y-4"><Card><CardHeader><CardTitle>Identity and claim policy</CardTitle><CardDescription>KYC is token-specific in both modes. Standard mode only leaves optional transfer-rule modules dormant.</CardDescription></CardHeader><CardContent className="space-y-4"><div className="flex flex-wrap gap-2">{asset.requiredClaimTopics.map((topic) => <Badge key={topic} variant="outline">{topic === 1 ? "KYC (topic 1)" : topic === 2 ? "AML (topic 2)" : "Claim topic " + topic}</Badge>)}</div>{asset.providers.map((provider) => <div key={provider.providerProfile.id} className="rounded-xl border p-3"><p className="font-medium">{provider.providerProfile.organization.displayName}</p><p className="text-sm text-slate-500">Topics {provider.claimTopics.join(", ")} · Countries {provider.providerProfile.supportedCountries.join(", ") || "Not restricted"}</p></div>)}</CardContent></Card><Card><CardHeader><CardTitle>Live compliance modules</CardTitle><CardDescription>Read from {short(indexed?.complianceContract)}. Allowed countries: {hub?.allowed_countries?.join(", ") || "unrestricted"}.</CardDescription></CardHeader><CardContent className="grid gap-3 md:grid-cols-2">{modules.length ? modules.map((module) => <div key={module.address} className="rounded-xl border p-3"><p className="font-medium">{title(module.name)}</p><p className="break-all font-mono text-xs text-slate-500">{module.address}</p><pre className="mt-2 overflow-auto rounded bg-slate-50 p-2 text-xs">{module.config ? JSON.stringify(module.config, null, 2) : "No config query exposed"}</pre></div>) : <p className="text-sm text-slate-500">No active optional transfer-rule modules.</p>}</CardContent></Card><Card><CardHeader><CardTitle>Connected investor</CardTitle></CardHeader><CardContent><p>Profile OnChainID: {short(profile?.onchainIdAddress)}</p><p className="text-sm text-slate-500">This token registry: {verified === null ? "connect wallet to check" : verified ? "verified" : "not registered/verified yet"}</p></CardContent></Card></TabsContent>

      <TabsContent value="documents"><Card><CardHeader><CardTitle>Approved asset documents</CardTitle><CardDescription>Deeds, custody evidence, valuation reports, and other issuer uploads.</CardDescription></CardHeader><CardContent className="space-y-3">{documents.length ? documents.map((document) => <div key={document.id} className="flex items-center justify-between rounded-xl border p-3"><div className="flex gap-3"><FileText className="h-5 w-5" /><div><p className="font-medium">{document.originalName}</p><p className="text-xs text-slate-500">{title(document.category)} · {(document.size / 1024).toFixed(1)} KB</p></div></div><Button variant="outline" size="sm" onClick={() => void downloadDocument(document).catch((reason) => toast.error(reason.message))}><Download className="mr-2 h-4 w-4" />Download</Button></div>) : <p className="py-8 text-center text-slate-500">No approved asset documents uploaded.</p>}</CardContent></Card></TabsContent>

      <TabsContent value="contracts"><Card><CardHeader><CardTitle>Dedicated CW3643 suite</CardTitle></CardHeader><CardContent className="grid gap-3 md:grid-cols-2"><ContractRow label="Token" value={indexed?.tokenContract || asset.deployedTokenContract} /><ContractRow label="Identity Registry" value={indexed?.identityRegistry} /><ContractRow label="Trusted Issuers Registry" value={indexed?.trustedIssuersRegistry} /><ContractRow label="Claim Topics Registry" value={indexed?.claimTopicsRegistry} /><ContractRow label="Compliance hub" value={indexed?.complianceContract} />{modules.map((module) => <ContractRow key={module.address} label={title(module.name)} value={module.address} />)}</CardContent></Card></TabsContent>
    </Tabs>

    <Card className="border-blue-200 bg-blue-50/60"><CardContent className="flex flex-col justify-between gap-4 pt-6 md:flex-row md:items-center"><div className="flex gap-3"><WalletCards className="h-6 w-6 text-blue-700" /><div><p className="font-semibold">Request an allocation of {asset.symbol}</p><p className="text-sm text-slate-600">The workflow routes missing claims to trusted providers and then sends the approved request to the token issuer.</p></div></div><Button disabled={!requestReady} onClick={() => router.push("/investor/request?asset=" + encodeURIComponent(asset.id))}>{requestReady ? "Request tokens" : "Complete identity first"}</Button></CardContent></Card>
  </div>;
}
