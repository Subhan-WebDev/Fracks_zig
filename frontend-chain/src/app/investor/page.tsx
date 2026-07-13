"use client";

import { useState } from "react";
import { QueryPanel } from "@/components/query-panel";
import { ContractActionForm } from "@/components/contract-action-form";

export default function InvestorPage() {
  const [wallet, setWallet] = useState("");
  const [identityRegistry, setIdentityRegistry] = useState("");
  const [result, setResult] = useState("");
  async function check() {
    try {
      const response = await fetch("/api/query", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ contract: identityRegistry, msg: { is_verified: { wallet } } }),
      });
      setResult(JSON.stringify(await response.json(), null, 2));
    } catch (cause) {
      setResult(cause instanceof Error ? cause.message : "Eligibility query failed");
    }
  }
  return <div className="stack">
    <div><div className="eyebrow">Investor portal</div><h1>Check eligibility before investing</h1><p>Use the selected token’s Identity Registry. A green result means your OnChainID satisfies that token’s current CTR and TIR policy.</p></div>
    <div className="card stack">
      <label>Investor wallet<input className="input mono" value={wallet} onChange={e => setWallet(e.target.value)} placeholder="Alice / Bob / Sam zig1…" /></label>
      <label>Selected token Identity Registry<input className="input mono" value={identityRegistry} onChange={e => setIdentityRegistry(e.target.value)} placeholder="zig1…" /></label>
      <button className="button" onClick={check}>Check my eligibility</button>
      {result && <pre className="textarea">{result}</pre>}
    </div>
    <div className="grid two">
      <ContractActionForm title="Request redemption" action="request-redemption" fields={[
        { key: "token", label: "Token contract", placeholder: "zig1…" },
        { key: "assetId", label: "Asset ID", value: "1", type: "number" },
        { key: "amount", label: "Amount (base units)" },
        { key: "reason", label: "Reason (optional)" },
      ]} note="The requested balance is locked until approval, cancellation or rejection." />
      <ContractActionForm title="Cancel redemption" action="cancel-redemption" fields={[
        { key: "token", label: "Token contract", placeholder: "zig1…" },
        { key: "requestId", label: "Redemption request ID", type: "number" },
      ]} note="Only the requesting investor can cancel; the locked balance is refunded." />
    </div>
    <QueryPanel title="Portfolio balance" defaultMessage='{"balance":{"address":"zig1..."}}' />
  </div>;
}
