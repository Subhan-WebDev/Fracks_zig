"use client";

import { FormEvent, useEffect, useState } from "react";
import { toast } from "sonner";
import { apiFetch, uploadDocument, type UploadedDocument } from "@/lib/backend";
import { useWallet } from "@/hooks/use-wallet";
import { useIdentity } from "@/hooks/use-identity";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { CountryMultiSelect } from "@/components/country-multi-select";
import { CheckCircle2, FileUp, ShieldCheck } from "lucide-react";
import { verifyConnectedWallet } from "@/lib/wallet-proof";

type Profile = {
  walletAddress: string;
  onchainIdAddress?: string;
  countryCode: string;
  fullLegalName?: string;
  email?: string;
  dateOfBirth?: string;
  nationality?: string;
  residentialCountry?: string;
  phoneNumber?: string;
  occupation?: string;
  sourceOfFunds?: string;
  governmentIdType?: string;
  governmentIdNumber?: string;
  address?: {
    line1?: string; line2?: string; city?: string; state?: string; postalCode?: string;
  };
  documentMetadata?: { documents?: UploadedDocument[]; politicallyExposed?: boolean };
  kycProfileStatus?: string;
};

const emptyProfile = (wallet = ""): Profile => ({
  walletAddress: wallet,
  countryCode: "586",
  address: {},
  documentMetadata: { documents: [], politicallyExposed: false },
});

function UploadField({
  label,
  category,
  files,
  onUploaded,
}: {
  label: string;
  category: string;
  files: UploadedDocument[];
  onUploaded: (document: UploadedDocument) => void;
}) {
  const [uploading, setUploading] = useState(false);
  const upload = async (file?: File) => {
    if (!file) return;
    setUploading(true);
    try {
      const document = await uploadDocument(file, "KYC", category);
      onUploaded(document);
      toast.success(label + " uploaded");
    } catch (error: any) {
      toast.error(error.message || "Upload failed");
    } finally {
      setUploading(false);
    }
  };
  return (
    <div className="space-y-2 rounded-xl border border-dashed p-4">
      <Label>{label}</Label>
      <Input type="file" accept=".pdf,image/jpeg,image/png,image/webp" disabled={uploading} onChange={(event) => void upload(event.target.files?.[0])} />
      <p className="text-xs text-slate-500">PDF or image, maximum 10 MB.</p>
      {files.filter((item) => item.category === category).map((item) => (
        <p key={item.id} className="flex items-center gap-2 text-xs text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" />{item.originalName}</p>
      ))}
    </div>
  );
}

export default function InvestorOnboardingPage() {
  const { address, connectKeplr } = useWallet();
  const { createOnchainId } = useIdentity();
  const [profile, setProfile] = useState<Profile>(emptyProfile());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!address) return;
    apiFetch<Profile | null>("/platform/investor/profile")
      .then((current) => setProfile(current ? {
        ...current,
        address: current.address || {},
        documentMetadata: current.documentMetadata || { documents: [] },
      } : emptyProfile(address)))
      .catch(() => setProfile(emptyProfile(address)));
  }, [address]);

  const set = <K extends keyof Profile>(key: K, value: Profile[K]) =>
    setProfile((current) => ({ ...current, [key]: value }));
  const setAddress = (key: keyof NonNullable<Profile["address"]>, value: string) =>
    setProfile((current) => ({ ...current, address: { ...current.address, [key]: value } }));
  const documents = profile.documentMetadata?.documents || [];
  const addDocument = (document: UploadedDocument) =>
    setProfile((current) => ({
      ...current,
      documentMetadata: {
        ...current.documentMetadata,
        documents: [...(current.documentMetadata?.documents || []).filter((item) => item.category !== document.category), document],
      },
    }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!address) return toast.error("Connect your investor wallet");
    if (profile.walletAddress && profile.walletAddress.toLowerCase() !== address.toLowerCase()) {
      return toast.error("The connected wallet must match this investor profile");
    }
    if (!documents.some((item) => item.category === "IDENTITY_DOCUMENT")) {
      return toast.error("Upload a passport, national ID, or driving licence");
    }
    if (!documents.some((item) => item.category === "PROOF_OF_ADDRESS")) {
      return toast.error("Upload proof of address");
    }

    setSaving(true);
    try {
      let onchainIdAddress = profile.onchainIdAddress;
      if (!onchainIdAddress) {
        toast.info("Approve the wallet transaction to create your OnChainID");
        onchainIdAddress = await createOnchainId();
      }
      await verifyConnectedWallet(address);
      const saved = await apiFetch<Profile>("/platform/investor/profile", {
        method: "POST",
        body: JSON.stringify({ ...profile, walletAddress: address, onchainIdAddress }),
      });
      setProfile(saved);
      toast.success("Identity created and KYC profile submitted", {
        description: "Your provider will issue claims separately for each token request.",
      });
    } catch (error: any) {
      toast.error(error.message || "Unable to complete investor onboarding");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 rounded-[22px] bg-white/70 p-8">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-700">Investor onboarding</p>
        <h1 className="mt-2 text-3xl font-semibold">Identity and reusable KYC profile</h1>
        <p className="mt-2 text-slate-600">Complete this once. Your wallet creates the OnChainID, while KYC and AML claims remain controlled by approved providers for each token suite.</p>
      </div>

      {profile.onchainIdAddress && (
        <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
          <ShieldCheck className="mt-0.5 h-5 w-5 text-emerald-700" />
          <div><p className="font-semibold text-emerald-900">OnChainID created</p><p className="break-all font-mono text-xs text-emerald-700">{profile.onchainIdAddress}</p></div>
        </div>
      )}

      <form className="space-y-6" onSubmit={submit}>
        <Card>
          <CardHeader><CardTitle>Personal identity</CardTitle><CardDescription>The connected wallet is the owner of the OnChainID. You never paste a contract address.</CardDescription></CardHeader>
          <CardContent className="grid gap-5 md:grid-cols-2">
            <div className="space-y-2 md:col-span-2"><Label>Investor wallet</Label><Input readOnly value={address || profile.walletAddress} placeholder="Connect wallet" /></div>
            <div className="space-y-2"><Label>Full legal name</Label><Input required value={profile.fullLegalName || ""} onChange={(e) => set("fullLegalName", e.target.value)} /></div>
            <div className="space-y-2"><Label>Email</Label><Input required type="email" value={profile.email || ""} onChange={(e) => set("email", e.target.value)} /></div>
            <div className="space-y-2"><Label>Date of birth</Label><Input required type="date" value={profile.dateOfBirth || ""} onChange={(e) => set("dateOfBirth", e.target.value)} /></div>
            <div className="space-y-2"><Label>Phone number</Label><Input required value={profile.phoneNumber || ""} onChange={(e) => set("phoneNumber", e.target.value)} /></div>
            <div className="space-y-2"><Label>Nationality</Label><Input required value={profile.nationality || ""} onChange={(e) => set("nationality", e.target.value)} placeholder="Pakistani" /></div>
            <div className="space-y-2"><Label>Country of residence</Label><Input required value={profile.residentialCountry || ""} onChange={(e) => set("residentialCountry", e.target.value)} placeholder="Pakistan" /></div>
            <div className="space-y-2 md:col-span-2"><Label>Investor ISO numeric country</Label><CountryMultiSelect value={[profile.countryCode].filter(Boolean)} onChange={(values) => set("countryCode", values.at(-1) || "")} /><p className="text-xs text-slate-500">This code is saved with your profile and used by the issuer when registering you in each token Identity Registry.</p></div>
            <div className="space-y-2"><Label>Government ID type</Label><select required className="h-11 w-full rounded-md border bg-white px-3" value={profile.governmentIdType || ""} onChange={(e) => set("governmentIdType", e.target.value)}><option value="">Select document</option><option value="PASSPORT">Passport</option><option value="NATIONAL_ID">National identity card</option><option value="DRIVING_LICENCE">Driving licence</option></select></div>
            <div className="space-y-2"><Label>Government ID number</Label><Input required value={profile.governmentIdNumber || ""} onChange={(e) => set("governmentIdNumber", e.target.value)} /></div>
            <div className="space-y-2"><Label>Occupation</Label><Input value={profile.occupation || ""} onChange={(e) => set("occupation", e.target.value)} /></div>
            <div className="space-y-2"><Label>Source of funds</Label><select required className="h-11 w-full rounded-md border bg-white px-3" value={profile.sourceOfFunds || ""} onChange={(e) => set("sourceOfFunds", e.target.value)}><option value="">Select source</option><option value="EMPLOYMENT">Employment income</option><option value="BUSINESS">Business income</option><option value="INVESTMENTS">Investments</option><option value="INHERITANCE">Inheritance</option><option value="OTHER">Other</option></select></div>
            <label className="flex items-center gap-3 rounded-xl border p-4 md:col-span-2"><Checkbox checked={profile.documentMetadata?.politicallyExposed === true} onCheckedChange={(value) => set("documentMetadata", { ...profile.documentMetadata, politicallyExposed: value === true })} /><span><b>Politically exposed person (PEP)</b><small className="block text-slate-500">Select if you or a close associate holds a prominent public function.</small></span></label>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Residential address</CardTitle><CardDescription>Used by the assigned KYC provider during review.</CardDescription></CardHeader>
          <CardContent className="grid gap-5 md:grid-cols-2">
            <div className="space-y-2 md:col-span-2"><Label>Address line 1</Label><Input required value={profile.address?.line1 || ""} onChange={(e) => setAddress("line1", e.target.value)} /></div>
            <div className="space-y-2 md:col-span-2"><Label>Address line 2</Label><Input value={profile.address?.line2 || ""} onChange={(e) => setAddress("line2", e.target.value)} /></div>
            <div className="space-y-2"><Label>City</Label><Input required value={profile.address?.city || ""} onChange={(e) => setAddress("city", e.target.value)} /></div>
            <div className="space-y-2"><Label>State / province</Label><Input value={profile.address?.state || ""} onChange={(e) => setAddress("state", e.target.value)} /></div>
            <div className="space-y-2"><Label>Postal code</Label><Input required value={profile.address?.postalCode || ""} onChange={(e) => setAddress("postalCode", e.target.value)} /></div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>KYC evidence uploads</CardTitle><CardDescription>Files are stored privately by the backend; the database stores their immutable references.</CardDescription></CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            <UploadField label="Passport, national ID, or driving licence" category="IDENTITY_DOCUMENT" files={documents} onUploaded={addDocument} />
            <UploadField label="Proof of residential address" category="PROOF_OF_ADDRESS" files={documents} onUploaded={addDocument} />
            <UploadField label="Selfie / liveness image (optional)" category="SELFIE" files={documents} onUploaded={addDocument} />
            <UploadField label="Source-of-funds evidence (optional)" category="SOURCE_OF_FUNDS" files={documents} onUploaded={addDocument} />
          </CardContent>
        </Card>

        <div className="flex justify-end gap-3">
          {!address && <Button type="button" variant="outline" onClick={connectKeplr}>Connect wallet</Button>}
          <Button type="submit" disabled={saving || !address}><FileUp className="mr-2 h-4 w-4" />{saving ? "Creating identity and saving..." : profile.onchainIdAddress ? "Update KYC profile" : "Create identity & submit KYC"}</Button>
        </div>
      </form>
    </div>
  );
}
