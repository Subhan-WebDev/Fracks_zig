"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { apiFetch } from "@/lib/backend";
import { useWallet } from "@/hooks/use-wallet";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { verifyConnectedWallet } from "@/lib/wallet-proof";

const roles = [
  { value: "token_issuer", label: "Token issuer", type: "ISSUER" },
  { value: "kyc_provider", label: "KYC / AML provider", type: "KYC_PROVIDER" },
  { value: "compliance_owner", label: "Compliance agent", type: "COMPLIANCE_AGENT" },
];

const claimTopics = [
  { topic: 1, label: "KYC", description: "Know Your Customer verification" },
  { topic: 2, label: "AML", description: "Anti-Money Laundering screening" },
];

export default function OnboardingPage() {
  const router = useRouter();
  const { address, connectKeplr, isConnecting } = useWallet();
  const [role, setRole] = useState("token_issuer");
  const [legalName, setLegalName] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [jurisdiction, setJurisdiction] = useState("");
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [countries, setCountries] = useState("586");
  const [topics, setTopics] = useState<number[]>([1, 2]);
  const [submitting, setSubmitting] = useState(false);

  const toggleTopic = (topic: number, checked: boolean) => {
    setTopics((current) => checked ? Array.from(new Set([...current, topic])).sort() : current.filter((item) => item !== topic));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!address) return toast.error("Connect the wallet that will act for this organization");
    if (role === "kyc_provider" && topics.length === 0) return toast.error("Select at least one KYC or AML authorization");
    const selected = roles.find((item) => item.value === role)!;
    setSubmitting(true);
    try {
      await verifyConnectedWallet(address);
      await apiFetch("/platform/onboarding", {
        method: "POST",
        body: JSON.stringify({
          requestedRole: role,
          walletAddress: address,
          organization: {
            type: selected.type,
            legalName,
            displayName,
            jurisdiction: jurisdiction || undefined,
            registrationNumber: registrationNumber || undefined,
          },
          profile: {
            walletAddress: address,
            supportedTopics: role === "kyc_provider" ? topics : [],
            supportedCountries: role === "token_issuer" ? [] : countries.split(",").map((item) => item.trim()).filter(Boolean),
          },
        }),
      });
      toast.success("Onboarding request submitted for platform review");
      router.push("/workspace");
    } catch (error: any) {
      toast.error(error.message || "Unable to submit request");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 rounded-[22px] bg-white/70 p-8">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-700">Personnel onboarding</p>
        <h1 className="mt-2 text-3xl font-semibold">Request a platform role</h1>
        <p className="mt-2 text-slate-600">The platform owner reviews the legal organization and binds the approved role to your authenticated account and connected wallet.</p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Organization application</CardTitle>
          <CardDescription>No mnemonic or private key is stored. The connected wallet becomes the authorized signing wallet for this account.</CardDescription>
        </CardHeader>
        <CardContent>
          <form className="grid gap-5 md:grid-cols-2" onSubmit={submit}>
            <div className="space-y-2 md:col-span-2">
              <Label>Requested role</Label>
              <select className="h-11 w-full rounded-md border bg-white px-3" value={role} onChange={(event) => setRole(event.target.value)}>
                {roles.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
            </div>
            <div className="space-y-2"><Label>Legal organization name</Label><Input required value={legalName} onChange={(event) => setLegalName(event.target.value)} /></div>
            <div className="space-y-2"><Label>Display name</Label><Input required value={displayName} onChange={(event) => setDisplayName(event.target.value)} /></div>
            <div className="space-y-2"><Label>Jurisdiction</Label><Input value={jurisdiction} onChange={(event) => setJurisdiction(event.target.value)} placeholder="Pakistan" /></div>
            <div className="space-y-2"><Label>Registration number</Label><Input value={registrationNumber} onChange={(event) => setRegistrationNumber(event.target.value)} /></div>

            {role !== "token_issuer" && (
              <div className="space-y-2 md:col-span-2">
                <Label>Supported ISO numeric countries</Label>
                <Input value={countries} onChange={(event) => setCountries(event.target.value)} placeholder="586,840" />
                <p className="text-xs text-slate-500">Enter comma-separated ISO numeric country codes.</p>
              </div>
            )}

            {role === "kyc_provider" && (
              <div className="space-y-3 md:col-span-2">
                <Label>Authorized claim topics</Label>
                <div className="grid gap-3 md:grid-cols-2">
                  {claimTopics.map((item) => (
                    <label key={item.topic} htmlFor={`claim-topic-${item.topic}`} className="flex cursor-pointer items-start gap-3 rounded-xl border bg-white p-4">
                      <Checkbox id={`claim-topic-${item.topic}`} checked={topics.includes(item.topic)} onCheckedChange={(checked) => toggleTopic(item.topic, checked === true)} />
                      <span>
                        <span className="block font-semibold">{item.label} <span className="text-xs font-normal text-slate-500">Topic {item.topic}</span></span>
                        <span className="mt-1 block text-xs text-slate-500">{item.description}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div className="rounded-xl border bg-slate-50 p-4 text-sm md:col-span-2">
              <p className="font-medium">Signing wallet</p>
              <p className="mt-1 break-all font-mono text-xs text-slate-600">{address || "Not connected"}</p>
            </div>
            <div className="flex justify-end gap-3 md:col-span-2">
              {!address && <Button type="button" variant="outline" onClick={connectKeplr} disabled={isConnecting}>Connect wallet</Button>}
              <Button type="submit" disabled={submitting || !address}>{submitting ? "Submitting..." : "Submit for review"}</Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
