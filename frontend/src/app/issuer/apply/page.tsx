"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { apiFetch, uploadDocument, type UploadedDocument } from "@/lib/backend";
import { type OnboardingRequest, type ProviderProfile, platformApi } from "@/lib/platform-api";
import { useWallet } from "@/hooks/use-wallet";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { CountryMultiSelect } from "@/components/country-multi-select";
import { CheckCircle2 } from "lucide-react";

const topicOptions = [
  { id: 1, label: "KYC", description: "Know Your Customer verification" },
  { id: 2, label: "AML", description: "Anti-Money Laundering screening" },
];

const assetClasses = {
  REAL_ESTATE: {
    label: "Real estate",
    fields: [
      ["propertyType", "Property type"], ["propertyAddress", "Property address"],
      ["valuationAmount", "Latest valuation"], ["valuationCurrency", "Valuation currency"],
      ["custodianName", "Custodian / trustee name"], ["custodianLicense", "Custodian licence or registration"],
    ],
    documents: [["ASSET_IMAGE", "Property images"], ["TITLE_DEED", "Title deed / ownership record"], ["VALUATION_REPORT", "Independent valuation report"], ["CUSTODY_AGREEMENT", "Custody or trustee agreement"]],
  },
  STABLECOIN: {
    label: "Stablecoin",
    fields: [
      ["pegCurrency", "Peg currency"], ["unitValue", "Value per token"],
      ["reserveModel", "Reserve model"], ["reserveCustodian", "Reserve custodian"],
      ["attestationFrequency", "Reserve attestation frequency"], ["redemptionTerms", "Redemption terms"],
    ],
    documents: [["ASSET_IMAGE", "Brand / asset image"], ["RESERVE_ATTESTATION", "Latest reserve attestation"], ["CUSTODY_AGREEMENT", "Reserve custody agreement"], ["REDEMPTION_POLICY", "Redemption policy"]],
  },
  DEBT: {
    label: "Debt / bond",
    fields: [
      ["principalValue", "Principal value"], ["denomination", "Currency"],
      ["couponRate", "Coupon / profit rate"], ["maturityDate", "Maturity date"],
      ["paymentFrequency", "Payment frequency"], ["collateral", "Collateral description"],
    ],
    documents: [["ASSET_IMAGE", "Asset image"], ["TERM_SHEET", "Term sheet"], ["OFFERING_MEMORANDUM", "Offering memorandum"], ["COLLATERAL_EVIDENCE", "Collateral evidence"]],
  },
  EQUITY: {
    label: "Private equity",
    fields: [
      ["legalEntity", "Issuing legal entity"], ["jurisdiction", "Incorporation jurisdiction"],
      ["shareClass", "Share class"], ["pricePerShare", "Price per share"],
      ["companyValuation", "Company valuation"], ["sharesRepresented", "Shares represented"],
    ],
    documents: [["ASSET_IMAGE", "Company image"], ["INCORPORATION_DOCUMENT", "Certificate of incorporation"], ["CAP_TABLE", "Current capitalization table"], ["SHAREHOLDER_AGREEMENT", "Shareholder agreement"]],
  },
  FUND: {
    label: "Fund interest",
    fields: [
      ["fundType", "Fund type"], ["baseCurrency", "Base currency"],
      ["navPerToken", "NAV per token"], ["fundManager", "Fund manager"],
      ["custodianName", "Fund custodian"], ["investmentStrategy", "Investment strategy"],
    ],
    documents: [["ASSET_IMAGE", "Fund image"], ["PROSPECTUS", "Prospectus / PPM"], ["NAV_REPORT", "Latest NAV report"], ["CUSTODY_AGREEMENT", "Custody agreement"]],
  },
  COMMODITY: {
    label: "Commodity",
    fields: [
      ["commodity", "Commodity"], ["measurementUnit", "Measurement unit"],
      ["totalQuantity", "Total verified quantity"], ["storageFacility", "Storage facility"],
      ["custodianName", "Custodian"], ["insuranceReference", "Insurance reference"],
    ],
    documents: [["ASSET_IMAGE", "Commodity images"], ["WAREHOUSE_RECEIPT", "Warehouse receipt"], ["INSPECTION_REPORT", "Inspection report"], ["INSURANCE_POLICY", "Insurance policy"]],
  },
} as const;

type AssetClass = keyof typeof assetClasses;
type TokenMode = "PERMISSIONED" | "STANDARD";

function AssetUpload({ label, category, document, onUploaded }: { label: string; category: string; document?: UploadedDocument; onUploaded: (document: UploadedDocument) => void }) {
  const [uploading, setUploading] = useState(false);
  const upload = async (file?: File) => {
    if (!file) return;
    setUploading(true);
    try {
      onUploaded(await uploadDocument(file, "ASSET", category));
      toast.success(label + " uploaded");
    } catch (error: any) {
      toast.error(error.message || "Upload failed");
    } finally {
      setUploading(false);
    }
  };
  return <div className="space-y-2 rounded-xl border border-dashed p-4"><Label>{label}</Label><Input type="file" accept=".pdf,image/jpeg,image/png,image/webp" disabled={uploading} onChange={(event) => void upload(event.target.files?.[0])} />{document && <p className="flex items-center gap-2 text-xs text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" />{document.originalName}</p>}</div>;
}

export default function IssuerApplyPage() {
  const router = useRouter();
  const { address, connectKeplr } = useWallet();
  const [organizations, setOrganizations] = useState<OnboardingRequest[]>([]);
  const [providers, setProviders] = useState<ProviderProfile[]>([]);
  const [organizationId, setOrganizationId] = useState("");
  const [mode, setMode] = useState<TokenMode>("PERMISSIONED");
  const [assetClass, setAssetClass] = useState<AssetClass>("REAL_ESTATE");
  const [assetDetails, setAssetDetails] = useState<Record<string, string>>({});
  const [documents, setDocuments] = useState<UploadedDocument[]>([]);
  const [kycProviderId, setKycProviderId] = useState("");
  const [complianceProviderId, setComplianceProviderId] = useState("");
  const [referenceId, setReferenceId] = useState("");
  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState("");
  const [description, setDescription] = useState("");
  const [legalOwner, setLegalOwner] = useState("");
  const [topics, setTopics] = useState<number[]>([1, 2]);
  const [countries, setCountries] = useState<string[]>(["586"]);
  const [mintingCap, setMintingCap] = useState("");
  const [maxBalanceEnabled, setMaxBalanceEnabled] = useState(false);
  const [maxBalance, setMaxBalance] = useState("");
  const [maxHoldersEnabled, setMaxHoldersEnabled] = useState(false);
  const [maxHolders, setMaxHolders] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    Promise.all([platformApi.onboarding(), platformApi.providers()]).then(([requests, rows]) => {
      const approved = requests.filter((row) => row.requestedRole === "token_issuer" && row.status === "APPROVED");
      setOrganizations(approved); setOrganizationId(approved[0]?.organization.id || ""); setProviders(rows);
      setKycProviderId(rows.find((row) => row.kind === "KYC")?.id || "");
      setComplianceProviderId(rows.find((row) => row.kind === "COMPLIANCE")?.id || "");
    }).catch((error) => toast.error(error.message || "Unable to load approved personnel"));
  }, []);
  useEffect(() => { if (address && !legalOwner) setLegalOwner(address); }, [address, legalOwner]);

  const selectedClass = assetClasses[assetClass];
  const kycProviders = useMemo(() => providers.filter((item) => item.kind === "KYC"), [providers]);
  const complianceProviders = useMemo(() => providers.filter((item) => item.kind === "COMPLIANCE"), [providers]);
  const toggleTopic = (topic: number, checked: boolean) => setTopics((current) => checked ? Array.from(new Set([...current, topic])).sort() : current.filter((item) => item !== topic));
  const setDetail = (key: string, value: string) => setAssetDetails((current) => ({ ...current, [key]: value }));
  const setDocument = (document: UploadedDocument) => setDocuments((current) => [...current.filter((item) => item.category !== document.category), document]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!address) return toast.error("Connect the issuer wallet");
    if (!organizationId) return toast.error("Select an approved issuer organization");
    const kyc = providers.find((item) => item.id === kycProviderId);
    const compliance = providers.find((item) => item.id === complianceProviderId);
    if (!kyc) return toast.error("Every token requires an approved KYC provider");
    if (mode === "PERMISSIONED" && !compliance) return toast.error("Permissioned issuance requires an approved compliance agent");
    if (!topics.length) return toast.error("Select at least one required identity claim");
    if (selectedClass.fields.some(([key]) => !assetDetails[key])) return toast.error("Complete every " + selectedClass.label + " field");
    if (selectedClass.documents.some(([category]) => !documents.some((item) => item.category === category))) return toast.error("Upload every required " + selectedClass.label + " document");

    setSubmitting(true);
    try {
      const created = await apiFetch<{ id: string }>("/platform/asset-applications", {
        method: "POST",
        body: JSON.stringify({
          tokenMode: mode, issuerOrganizationId: organizationId, referenceId, name, symbol,
          decimals: 6, assetCategory: assetClass, description, legalOwner,
          tokenOwner: legalOwner, tokenIssuer: address, tokenController: address,
          complianceAgentWallet: mode === "PERMISSIONED" ? compliance!.walletAddress : undefined,
          requiredClaimTopics: topics,
          providers: [{ providerProfileId: kyc.id, claimTopics: topics }],
          mintingCap,
          metadata: { assetClass, assetDetails },
          documentMetadata: { documents },
          complianceConfig: mode === "PERMISSIONED" ? {
            agent: compliance!.walletAddress, allowed_countries: countries.length ? countries : null,
            max_balance_enabled: maxBalanceEnabled, max_balance: maxBalanceEnabled ? maxBalance : null,
            max_holders_enabled: maxHoldersEnabled, max_holders: maxHoldersEnabled ? Number(maxHolders) : null,
            time_lock_enabled: false, unlock_time: null, transfer_window_enabled: false,
            transfer_window_open: false, conditional_transfer_enabled: false,
          } : {},
        }),
      });
      await apiFetch("/platform/asset-applications/" + created.id + "/submit", { method: "POST" });
      toast.success("Complete asset application submitted for admin review");
      router.push("/workspace");
    } catch (error: any) {
      toast.error(error.message || "Unable to submit asset application");
    } finally { setSubmitting(false); }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 rounded-[22px] bg-white/70 p-8">
      <div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-700">Issuer portal</p><h1 className="mt-2 text-3xl font-semibold">New tokenization application</h1><p className="mt-2 text-slate-600">Submit the legal, commercial, custody, KYC, and compliance package for platform review.</p></div>
      <form className="space-y-6" onSubmit={submit}>
        <Card><CardHeader><CardTitle>Token model</CardTitle><CardDescription>KYC is mandatory in both modes. Permissioned mode activates country and compliance restrictions immediately.</CardDescription></CardHeader><CardContent className="grid gap-4 md:grid-cols-2">
          <label className={"cursor-pointer rounded-xl border p-5 " + (mode === "PERMISSIONED" ? "border-blue-600 bg-blue-50" : "")}><input type="radio" className="mr-3" checked={mode === "PERMISSIONED"} onChange={() => setMode("PERMISSIONED")} /><b>Permissioned security token</b><p className="mt-2 text-sm text-slate-600">Full KYC, registry, and active compliance enforcement.</p></label>
          <label className={"cursor-pointer rounded-xl border p-5 " + (mode === "STANDARD" ? "border-blue-600 bg-blue-50" : "")}><input type="radio" className="mr-3" checked={mode === "STANDARD"} onChange={() => setMode("STANDARD")} /><b>Standard token</b><p className="mt-2 text-sm text-slate-600">KYC remains required; deployed compliance modules stay dormant for future activation.</p></label>
        </CardContent></Card>

        <Card><CardHeader><CardTitle>Asset class and token</CardTitle><CardDescription>Asset class controls the evidence package the administrator reviews.</CardDescription></CardHeader><CardContent className="grid gap-5 md:grid-cols-2">
          <div className="space-y-2 md:col-span-2"><Label>Issuer organization</Label><select required className="h-11 w-full rounded-md border bg-white px-3" value={organizationId} onChange={(e) => setOrganizationId(e.target.value)}><option value="">Select approved issuer</option>{organizations.map((row) => <option key={row.organization.id} value={row.organization.id}>{row.organization.displayName}</option>)}</select></div>
          <div className="space-y-2 md:col-span-2"><Label>Asset class</Label><select required className="h-11 w-full rounded-md border bg-white px-3" value={assetClass} onChange={(e) => { setAssetClass(e.target.value as AssetClass); setAssetDetails({}); setDocuments([]); }}>{Object.entries(assetClasses).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}</select></div>
          <div className="space-y-2"><Label>Asset reference</Label><Input required value={referenceId} onChange={(e) => setReferenceId(e.target.value)} /></div>
          <div className="space-y-2"><Label>Asset name</Label><Input required value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div className="space-y-2"><Label>Token symbol</Label><Input required value={symbol} onChange={(e) => setSymbol(e.target.value.toUpperCase())} /></div>
          <div className="space-y-2"><Label>Minting cap (base units)</Label><Input required inputMode="numeric" value={mintingCap} onChange={(e) => setMintingCap(e.target.value)} /></div>
          <div className="space-y-2 md:col-span-2"><Label>Description</Label><Input required value={description} onChange={(e) => setDescription(e.target.value)} /></div>
          <div className="space-y-2 md:col-span-2"><Label>Legal owner wallet</Label><Input required value={legalOwner} onChange={(e) => setLegalOwner(e.target.value)} /></div>
          {selectedClass.fields.map(([key, label]) => <div key={key} className="space-y-2"><Label>{label}</Label><Input required type={key.toLowerCase().includes("date") ? "date" : "text"} value={assetDetails[key] || ""} onChange={(e) => setDetail(key, e.target.value)} /></div>)}
        </CardContent></Card>

        <Card><CardHeader><CardTitle>{selectedClass.label} evidence package</CardTitle><CardDescription>Every required file is privately stored and presented to the platform administrator.</CardDescription></CardHeader><CardContent className="grid gap-4 md:grid-cols-2">{selectedClass.documents.map(([category, label]) => <AssetUpload key={category} category={category} label={label} document={documents.find((item) => item.category === category)} onUploaded={setDocument} />)}</CardContent></Card>

        <Card><CardHeader><CardTitle>Trusted identity provider</CardTitle><CardDescription>KYC remains mandatory for permissioned and standard tokens.</CardDescription></CardHeader><CardContent className="grid gap-5 md:grid-cols-2">
          <div className="space-y-3 md:col-span-2"><Label>Required investor claims</Label><div className="grid gap-3 md:grid-cols-2">{topicOptions.map((topic) => <label key={topic.id} className="flex items-start gap-3 rounded-xl border p-4"><Checkbox checked={topics.includes(topic.id)} onCheckedChange={(value) => toggleTopic(topic.id, value === true)} /><span><b>{topic.label}</b><small className="mt-1 block text-slate-500">{topic.description} · Topic {topic.id}</small></span></label>)}</div></div>
          <div className="space-y-2 md:col-span-2"><Label>KYC / AML provider</Label><select required className="h-11 w-full rounded-md border bg-white px-3" value={kycProviderId} onChange={(e) => setKycProviderId(e.target.value)}><option value="">Select approved provider</option>{kycProviders.map((row) => <option key={row.id} value={row.id}>{row.organization.displayName}</option>)}</select>{!kycProviders.length && <p className="text-sm text-amber-700">No approved KYC provider is available. <Link className="underline" href="/onboarding">Request onboarding</Link>.</p>}</div>
        </CardContent></Card>

        {mode === "PERMISSIONED" ? <Card><CardHeader><CardTitle>Active compliance policy</CardTitle><CardDescription>Select the approved agent, jurisdictions, and initial limits.</CardDescription></CardHeader><CardContent className="grid gap-5 md:grid-cols-2">
          <div className="space-y-2 md:col-span-2"><Label>Compliance agent</Label><select required className="h-11 w-full rounded-md border bg-white px-3" value={complianceProviderId} onChange={(e) => setComplianceProviderId(e.target.value)}><option value="">Select approved agent</option>{complianceProviders.map((row) => <option key={row.id} value={row.id}>{row.organization.displayName}</option>)}</select>{!complianceProviders.length && <p className="text-sm text-amber-700">No approved compliance agent is available. <Link className="underline" href="/onboarding">Request onboarding</Link>.</p>}</div>
          <div className="space-y-2 md:col-span-2"><Label>Allowed countries</Label><CountryMultiSelect value={countries} onChange={setCountries} /></div>
          <label className="flex items-start gap-3 rounded-xl border p-4"><Checkbox checked={maxBalanceEnabled} onCheckedChange={(value) => setMaxBalanceEnabled(value === true)} /><span><b>Maximum balance</b><small className="block text-slate-500">Limit per wallet.</small></span></label><Input disabled={!maxBalanceEnabled} required={maxBalanceEnabled} value={maxBalance} onChange={(e) => setMaxBalance(e.target.value)} placeholder="Maximum base units" />
          <label className="flex items-start gap-3 rounded-xl border p-4"><Checkbox checked={maxHoldersEnabled} onCheckedChange={(value) => setMaxHoldersEnabled(value === true)} /><span><b>Maximum holders</b><small className="block text-slate-500">Limit unique investors.</small></span></label><Input disabled={!maxHoldersEnabled} required={maxHoldersEnabled} value={maxHolders} onChange={(e) => setMaxHolders(e.target.value)} placeholder="Maximum holders" />
        </CardContent></Card> : <Card className="border-emerald-200 bg-emerald-50"><CardHeader><CardTitle>Dormant compliance suite</CardTitle><CardDescription>KYC and the Identity Registry remain active. Compliance contracts are deployed and stored for later activation.</CardDescription></CardHeader></Card>}

        <div className="flex justify-end gap-3">{!address && <Button type="button" variant="outline" onClick={connectKeplr}>Connect wallet</Button>}<Button type="submit" disabled={submitting || !address || !kycProviders.length || (mode === "PERMISSIONED" && !complianceProviders.length)}>{submitting ? "Submitting..." : "Submit complete application"}</Button></div>
      </form>
    </div>
  );
}