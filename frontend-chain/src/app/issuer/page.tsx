import { ContractActionForm } from "@/components/contract-action-form";
import { QueryPanel } from "@/components/query-panel";

export default function IssuerPage() {
  return <div className="stack">
    <div><div className="eyebrow">Issuer dashboard</div><h1>Configure eligibility and issue allocations</h1><p>Each token’s TIR is independent. Add KYC Provider 1 to Token A and B, and Provider 2 to Token C when that is the policy.</p></div>
    <div className="grid two">
      <ContractActionForm title="Add trusted KYC provider" action="add-trusted-issuer" fields={[
        { key: "tir", label: "Token TIR address", placeholder: "zig1…" },
        { key: "issuer", label: "KYC provider wallet", placeholder: "zig1…" },
        { key: "topics", label: "Claim topics JSON", value: "[1,2]", type: "json" },
      ]} />
      <ContractActionForm title="Correct token issuer role" action="update-issuer" fields={[
        { key: "token", label: "Token contract", placeholder: "zig1..." },
        { key: "issuer", label: "New token issuer wallet", placeholder: "zig1..." },
      ]} note="Only the current token owner can sign this. The issuer, not the owner, is authorized to mint." />
      <ContractActionForm title="Create underlying asset" action="create-asset" fields={[
        { key: "token", label: "Token contract", placeholder: "zig1…" },
        { key: "referenceId", label: "Asset reference ID", placeholder: "PROPERTY-001" },
        { key: "description", label: "Asset description" },
        { key: "legalOwner", label: "Legal owner", placeholder: "zig1…" },
        { key: "metadata", label: "Metadata URI", placeholder: "ipfs://…" },
      ]} note="Each security token represents one underlying asset." />
      <ContractActionForm title="Request asset issuance" action="issue-asset" fields={[
        { key: "token", label: "Token contract", placeholder: "zig1…" },
        { key: "assetId", label: "Asset ID", value: "1", type: "number" },
        { key: "recipient", label: "Verified investor", placeholder: "zig1…" },
        { key: "amount", label: "Amount (base units)" },
      ]} />
      <ContractActionForm title="Approve issuance" action="approve-issue" fields={[
        { key: "token", label: "Token contract", placeholder: "zig1…" },
        { key: "requestId", label: "Issuance request ID", type: "number" },
      ]} note="The controller signs. The same cap, KYC, country and module checks as Mint run before balances change." />
      <ContractActionForm title="Mint to verified investor" action="mint" fields={[
        { key: "token", label: "Token contract", placeholder: "zig1…" },
        { key: "recipient", label: "Investor wallet", placeholder: "zig1…" },
        { key: "amount", label: "Amount (base units)", placeholder: "1000000" },
      ]} note="The token contract independently checks the investor Identity Registry before minting." />
      <ContractActionForm title="Emergency pause" action="pause-token" fields={[
        { key: "token", label: "Token contract", placeholder: "zig1…" },
      ]} note="Only the token owner can pause." />
      <ContractActionForm title="Remediate invalid balance" action="force-burn" fields={[
        { key: "token", label: "Token contract", placeholder: "zig1…" },
        { key: "from", label: "Investor wallet", placeholder: "zig1…" },
        { key: "amount", label: "Amount (base units)" },
      ]} note="Owner or authorized agent only. This also updates asset and compliance-module accounting." />
      <ContractActionForm title="Reject redemption" action="reject-redemption" fields={[
        { key: "token", label: "Token contract", placeholder: "zig1…" },
        { key: "requestId", label: "Redemption request ID", type: "number" },
      ]} note="Controller rejection refunds the investor's locked balance." />
    </div>
    <QueryPanel title="Token roles and supply" defaultMessage='{"roles":{}}' />
  </div>;
}
