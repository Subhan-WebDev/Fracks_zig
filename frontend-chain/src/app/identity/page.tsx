import { ContractActionForm } from "@/components/contract-action-form";
import { configuredContracts } from "@/lib/config";
import { QueryPanel } from "@/components/query-panel";

export default function IdentityPage() {
  return <div className="stack">
    <div><div className="eyebrow">KYC provider and identity operator</div><h1>Create reusable investor eligibility</h1><p>Issue claims on one investor OnChainID, then let each token IR decide whether its CTR/TIR policy accepts those claims.</p></div>
    <div className="grid two">
      <ContractActionForm title="Create investor OnChainID" action="create-onchainid" fields={[
        { key: "codeId", label: "OnChainID code ID", value: configuredContracts.onchainIdCodeId ? String(configuredContracts.onchainIdCodeId) : "", type: "number" },
        { key: "owner", label: "Investor wallet", placeholder: "Alice / Bob / Sam zig1…" },
      ]} note="The wallet that signs pays deployment; the investor remains the identity owner." />
      <ContractActionForm title="Issue KYC or AML claim" action="add-claim" fields={[
        { key: "identityAddress", label: "Investor OnChainID", placeholder: "zig1…" },
        { key: "issuer", label: "Signing KYC provider wallet", placeholder: "zig1…" },
        { key: "topic", label: "Topic", value: "1", type: "number" },
        { key: "data", label: "Opaque evidence reference / hash" },
        { key: "expiresAt", label: "Expiry (Unix seconds, optional)", type: "number" },
      ]} />
      <ContractActionForm title="Store shared investor identity" action="store-identity" fields={[
        { key: "identityStorage", label: "Shared IRS", value: configuredContracts.identityStorage, placeholder: "zig1…" },
        { key: "wallet", label: "Investor wallet", placeholder: "zig1…" },
        { key: "identityAddress", label: "Investor OnChainID", placeholder: "zig1…" },
        { key: "countryCode", label: "Country code", placeholder: "586 for Pakistan / 840 for USA", type: "number" },
      ]} note="Shared storage enables Alice’s valid claims to be evaluated by Token A, B and C policies." />
      <ContractActionForm title="Register in a token IR" action="register-identity" fields={[
        { key: "identityRegistry", label: "Token Identity Registry", placeholder: "zig1…" },
        { key: "wallet", label: "Investor wallet", placeholder: "zig1…" },
        { key: "identityAddress", label: "Investor OnChainID", placeholder: "zig1…" },
        { key: "country", label: "Country code as string", placeholder: "586" },
      ]} />
    </div>
    <QueryPanel title="Eligibility preflight" defaultMessage='{"is_verified":{"wallet":"zig1..."}}' />
  </div>;
}
