"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertCircle, Building2, CheckCircle2, ClipboardCheck, FileText, RefreshCw, ShieldCheck, Users } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useWallet } from "@/hooks/use-wallet";
import {
  type AssetApplication,
  type ClaimTask,
  type OnboardingRequest,
  type PlatformUser,
  type PurchaseRequest,
  platformApi,
  signAndTrackIntent,
} from "@/lib/platform-api";
import { apiFetch, downloadDocument, type UploadedDocument } from "@/lib/backend";

function Status({ value }: { value: string }) {
  const good = ["APPROVED", "ACTIVE", "DEPLOYED", "COMPLETED", "CONFIRMED"].includes(value);
  const bad = ["REJECTED", "FAILED"].includes(value);
  return (
    <Badge className={good ? "bg-emerald-100 text-emerald-800" : bad ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-800"}>
      {value.replaceAll("_", " ")}
    </Badge>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <div className="rounded-xl border border-dashed p-8 text-center text-sm text-slate-500">{children}</div>;
}

export default function OperationsPage() {
  const { address, trexClient, connectKeplr, isConnecting } = useWallet();
  const [user, setUser] = useState<PlatformUser | null>(null);
  const [onboarding, setOnboarding] = useState<OnboardingRequest[]>([]);
  const [applications, setApplications] = useState<AssetApplication[]>([]);
  const [purchases, setPurchases] = useState<PurchaseRequest[]>([]);
  const [tasks, setTasks] = useState<ClaimTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState<string | null>(null);
  const [authError, setAuthError] = useState(false);

  const roles = useMemo(() => new Set(user?.roles ?? []), [user]);
  const isAdmin = roles.has("admin") || roles.has("platform_owner");
  const isIssuer = roles.has("token_issuer");
  const isProvider = roles.has("kyc_provider");
  const isCompliance = roles.has("compliance_owner");
  const isInvestor = roles.has("investor");

  const load = useCallback(async () => {
    setLoading(true);
    setAuthError(false);
    try {
      const current = await platformApi.me();
      setUser(current);
      const admin = current.roles.includes("admin") || current.roles.includes("platform_owner");
      const [onboardingRows, applicationRows, purchaseRows, taskRows] = await Promise.all([
        admin ? platformApi.adminOnboarding() : platformApi.onboarding(),
        current.roles.includes("compliance_owner")
          ? apiFetch<AssetApplication[]>("/platform/compliance/assets").catch(() => [])
          : platformApi.applications().catch(() => []),
        platformApi.purchases().catch(() => []),
        current.roles.includes("kyc_provider") ? platformApi.providerTasks().catch(() => []) : Promise.resolve([]),
      ]);
      setOnboarding(onboardingRows);
      setApplications(applicationRows);
      setPurchases(purchaseRows);
      setTasks(taskRows);
    } catch {
      setAuthError(true);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => void load(), [load]);

  const run = async (key: string, operation: () => Promise<unknown>) => {
    setWorking(key);
    try {
      await operation();
      toast.success("Action submitted successfully");
      await load();
    } catch (error: any) {
      toast.error(error?.message || "Action failed");
    } finally {
      setWorking(null);
    }
  };

  const signIntent = async (intentPromise: Promise<any>) => {
    if (!address || !trexClient) throw new Error("Connect the authorized wallet first");
    const intent = await intentPromise;
    if (!intent?.kind) {
      toast.success(intent?.message || "On-chain state reconciled");
      return;
    }
    const hash = await signAndTrackIntent(trexClient, address, intent);
    toast.success("Transaction confirmed and recorded", { description: hash });
  };

  if (loading) {
    return <div className="p-10 text-center text-sm text-slate-500">Loading your operations workspaceâ€¦</div>;
  }

  if (authError || !user) {
    return (
      <Card className="mx-auto mt-16 max-w-xl bg-white">
        <CardHeader>
          <CardTitle>Sign in to the platform</CardTitle>
          <CardDescription>Your backend account controls platform access; your connected wallet signs blockchain transactions.</CardDescription>
        </CardHeader>
        <CardContent className="flex gap-3">
          <Link href="/login"><Button>Platform sign in</Button></Link>
          {!address && <Button variant="outline" onClick={connectKeplr} disabled={isConnecting}>Connect wallet</Button>}
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6 rounded-[22px] bg-white/70 p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-700">Role operations</p>
          <h1 className="mt-2 text-3xl font-semibold">Workflow Command Center</h1>
          <p className="mt-1 text-sm text-slate-600">{user.email} Â· {address || "Wallet not connected"}</p>
        </div>
        <Button variant="outline" onClick={load}><RefreshCw className="mr-2 h-4 w-4" />Refresh</Button>
      </div>
      <div className="flex flex-wrap gap-3">
        <Link href="/onboarding"><Button variant="outline">Request platform role</Button></Link>
        {isIssuer && <Link href="/issuer/apply"><Button>New asset application</Button></Link>}
        {isInvestor && <Link href="/investor/onboarding"><Button variant="outline">Investor identity</Button></Link>}
        {isCompliance && <Link href="/compliance"><Button>Open compliance controls</Button></Link>}
        {isInvestor && <Link href="/investor/request"><Button>Request tokens</Button></Link>}
      </div>


      <div className="grid gap-4 md:grid-cols-4">
        <Card><CardContent className="pt-6"><Users className="mb-3 h-5 w-5 text-blue-700" /><p className="text-2xl font-semibold">{onboarding.filter((row) => row.status === "SUBMITTED").length}</p><p className="text-xs text-slate-500">Onboarding reviews</p></CardContent></Card>
        <Card><CardContent className="pt-6"><Building2 className="mb-3 h-5 w-5 text-blue-700" /><p className="text-2xl font-semibold">{applications.length}</p><p className="text-xs text-slate-500">Asset applications</p></CardContent></Card>
        <Card><CardContent className="pt-6"><ClipboardCheck className="mb-3 h-5 w-5 text-blue-700" /><p className="text-2xl font-semibold">{tasks.length}</p><p className="text-xs text-slate-500">Provider tasks</p></CardContent></Card>
        <Card><CardContent className="pt-6"><ShieldCheck className="mb-3 h-5 w-5 text-blue-700" /><p className="text-2xl font-semibold">{purchases.length}</p><p className="text-xs text-slate-500">Token requests</p></CardContent></Card>
      </div>

      {!address && (
        <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <span>Connect the approved wallet before an on-chain action.</span>
          <Button size="sm" onClick={connectKeplr}>Connect wallet</Button>
        </div>
      )}

      {isAdmin && (
        <Card>
          <CardHeader><CardTitle>Platform approval queue</CardTitle><CardDescription>Approve issuers, KYC providers, and compliance agents only after reviewing their organization and wallet.</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            {onboarding.filter((row) => row.status === "SUBMITTED").length === 0 ? <Empty>No onboarding requests awaiting review.</Empty> :
              onboarding.filter((row) => row.status === "SUBMITTED").map((row) => (
                <div key={row.id} className="flex flex-wrap items-center justify-between gap-4 rounded-xl border p-4">
                  <div><p className="font-semibold">{row.organization.displayName}</p><p className="text-sm text-slate-500">{row.requestedRole.replaceAll("_", " ")} Â· {row.applicant?.walletAddress || String(row.profile.walletAddress || "No wallet bound")}</p></div>
                  <div className="flex gap-2">
                    <Button disabled={working === row.id} onClick={() => run(row.id, () => platformApi.reviewOnboarding(row.id, "APPROVED"))}>Approve</Button>
                    <Button variant="outline" disabled={working === row.id} onClick={() => {
                      const reason = window.prompt("Rejection reason");
                      if (reason) void run(row.id, () => platformApi.reviewOnboarding(row.id, "REJECTED", reason));
                    }}>Reject</Button>
                  </div>
                </div>
              ))}
          </CardContent>
        </Card>
      )}

      {(isAdmin || isIssuer || isCompliance) && (
        <Card>
          <CardHeader><CardTitle>{isAdmin ? "Asset issuance review" : isCompliance ? "Assigned compliance suites" : "Your asset applications"}</CardTitle><CardDescription>{isCompliance ? "Review the deployed policy and open on-chain compliance controls for suites assigned to your wallet." : "Issuers submit the complete asset, trusted-provider, claim, and compliance configuration. Platform approval precedes deployment."}</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            {applications.length === 0 ? <Empty>No asset applications found.</Empty> : applications.map((app) => (
              <div key={app.id} className="rounded-xl border p-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div><div className="flex items-center gap-2"><p className="font-semibold">{app.name} ({app.symbol})</p><Status value={app.status} /></div><p className="mt-1 text-sm text-slate-500">{app.issuerOrganization.displayName} Â· topics {app.requiredClaimTopics.join(", ")}</p></div>
                  {isAdmin && app.status === "SUBMITTED" && <div className="flex gap-2">
                    <Button onClick={() => run(app.id, () => platformApi.reviewApplication(app.id, "APPROVED"))}>Approve</Button>
                    <Button variant="outline" onClick={() => { const reason = window.prompt("Rejection reason"); if (reason) void run(app.id, () => platformApi.reviewApplication(app.id, "REJECTED", reason)); }}>Reject</Button>
                  </div>}
                  {isAdmin && ["APPROVED_FOR_DEPLOYMENT", "DEPLOYMENT_AUTHORIZED"].includes(app.status) && <Button disabled={working === app.id} onClick={() => run(app.id, () => signIntent(platformApi.deploymentIntent(app.id)))}>Deploy suite</Button>}
                </div>
                <div className="mt-3 grid gap-2 text-xs text-slate-600 md:grid-cols-3">
                  <span>Providers: {app.providers.map((item) => item.providerProfile.organization.displayName).join(", ")}</span>
                  <span>Max balance: {String(app.complianceConfig.max_balance ?? "unlimited")}</span>
                  <span>Max holders: {String(app.complianceConfig.max_holders ?? "unlimited")}</span>
                </div>
                <details className="mt-4 rounded-xl border bg-slate-50">
                  <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">Review complete application</summary>
                  <div className="space-y-5 border-t p-4">
                    <div className="grid gap-3 text-sm md:grid-cols-3">
                      <div><p className="text-xs text-slate-500">Asset class</p><p className="font-medium">{app.assetCategory || "Not specified"}</p></div>
                      <div><p className="text-xs text-slate-500">Token model</p><p className="font-medium">{app.tokenMode}</p></div>
                      <div><p className="text-xs text-slate-500">Reference</p><p className="font-medium">{app.referenceId}</p></div>
                      <div><p className="text-xs text-slate-500">Legal owner</p><p className="break-all font-mono text-xs">{app.legalOwner}</p></div>
                      <div><p className="text-xs text-slate-500">Issuer wallet</p><p className="break-all font-mono text-xs">{app.tokenIssuer}</p></div>
                      <div><p className="text-xs text-slate-500">Compliance agent</p><p className="break-all font-mono text-xs">{app.complianceAgentWallet}</p></div>
                      <div><p className="text-xs text-slate-500">Decimals</p><p>{app.decimals}</p></div>
                      <div><p className="text-xs text-slate-500">Minting cap</p><p>{app.mintingCap || "No cap"}</p></div>
                      <div><p className="text-xs text-slate-500">Allowed countries</p><p>{Array.isArray(app.complianceConfig.allowed_countries) ? app.complianceConfig.allowed_countries.join(", ") : "No country restriction"}</p></div>
                    </div>
                    <div><p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Description</p><p className="text-sm">{app.description}</p></div>
                    <div>
                      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Asset-specific facts</p>
                      <div className="grid gap-3 md:grid-cols-2">
                        {Object.entries(((app.metadata?.assetDetails as Record<string, unknown> | undefined) || {})).map(([key, value]) => (
                          <div key={key} className="rounded-lg border bg-white p-3"><p className="text-xs capitalize text-slate-500">{key.replace(/([A-Z])/g, " $1")}</p><p className="text-sm font-medium">{String(value)}</p></div>
                        ))}
                      </div>
                    </div>
                    <div>
                      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Uploaded evidence</p>
                      <div className="grid gap-2 md:grid-cols-2">
                        {(app.documentMetadata?.documents || []).map((document: UploadedDocument) => (
                          <Button key={document.id} type="button" variant="outline" className="h-auto justify-start py-3" onClick={() => downloadDocument(document).catch((error) => toast.error(error.message))}>
                            <FileText className="mr-2 h-4 w-4" /><span className="text-left"><span className="block text-xs">{document.category.replaceAll("_", " ")}</span><span className="block max-w-64 truncate text-xs text-slate-500">{document.originalName}</span></span>
                          </Button>
                        ))}
                        {!app.documentMetadata?.documents?.length && <p className="text-sm text-amber-700">No evidence documents were attached.</p>}
                      </div>
                    </div>
                    {app.deploymentTxHash && <div className="rounded-lg border bg-white p-3"><p className="text-xs text-slate-500">Deployment transaction</p><p className="break-all font-mono text-xs">{app.deploymentTxHash}</p></div>}
                  </div>
                </details>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {isProvider && (
        <Card>
          <CardHeader><CardTitle>Assigned investor claim reviews</CardTitle><CardDescription>Evidence remains off-chain; the approved provider wallet signs only the claim topic assigned to it.</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            {tasks.length === 0 ? <Empty>No investor reviews assigned to this wallet.</Empty> : tasks.map((task) => (
              <div key={task.id} className="flex flex-wrap items-center justify-between gap-4 rounded-xl border p-4">
                <div><p className="font-semibold">{task.purchaseRequest.investorProfile.fullLegalName || task.purchaseRequest.investorProfile.walletAddress}</p><p className="text-sm text-slate-500">{task.purchaseRequest.assetApplication.name} Â· claim topic {task.topic}</p></div>
                <div className="flex gap-2">
                  <Button disabled={working === task.id} onClick={() => {
                    const evidenceReference = window.prompt("Opaque evidence reference or document hash");
                    if (!evidenceReference) return;
                    const expiresAt = Math.floor(Date.now() / 1000) + 365 * 24 * 60 * 60;
                    void run(task.id, async () => {
                      const intent = await platformApi.decideClaim(task.id, { decision: "APPROVED", evidenceReference, expiresAt });
                      if ("kind" in intent) await signIntent(Promise.resolve(intent));
                    });
                  }}><CheckCircle2 className="mr-2 h-4 w-4" />Approve & issue claim</Button>
                  <Button variant="outline" onClick={() => { const reason = window.prompt("Rejection reason"); if (reason) void run(task.id, () => platformApi.decideClaim(task.id, { decision: "REJECTED", reason })); }}>Reject</Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {(isIssuer || isInvestor || isAdmin) && (
        <Card>
          <CardHeader><CardTitle>{isInvestor && !isIssuer ? "My token requests" : "Investor purchase queue"}</CardTitle><CardDescription>Payment is intentionally deferred. Requests move through identity, claim, issuer registration, compliance preflight, and mint confirmation.</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            {purchases.length === 0 ? <Empty>No token purchase requests found.</Empty> : purchases.map((purchase) => (
              <div key={purchase.id} className="flex flex-wrap items-center justify-between gap-4 rounded-xl border p-4">
                <div><div className="flex items-center gap-2"><p className="font-semibold">{purchase.assetApplication.name}</p><Status value={purchase.status} /></div><p className="text-sm text-slate-500">{purchase.amount} base units {purchase.investorProfile ? `Â· ${purchase.investorProfile.walletAddress}` : ""}</p></div>
                {isIssuer && purchase.status === "PENDING_ISSUER_REVIEW" && <Button onClick={() => run(purchase.id, () => signIntent(platformApi.issuerIntent(purchase.id, "REGISTER_IDENTITY")))}>Whitelist / register investor</Button>}
                {isIssuer && purchase.status === "IDENTITY_REGISTERED" && <Button onClick={() => run(purchase.id, () => signIntent(platformApi.issuerIntent(purchase.id, "MINT")))}>Mint allocation</Button>}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {!isAdmin && !isIssuer && !isProvider && !isCompliance && !isInvestor && (
        <div className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
          <AlertCircle className="h-5 w-5" />Your account has no active platform role. Submit an onboarding request or contact the platform administrator.
        </div>
      )}
    </div>
  );
}
