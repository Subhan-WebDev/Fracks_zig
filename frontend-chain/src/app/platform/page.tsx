import { ContractActionForm } from "@/components/contract-action-form";
import { configuredContracts } from "@/lib/config";
import { QueryPanel } from "@/components/query-panel";

export default function PlatformPage() {
  return <div className="stack">
    <div><div className="eyebrow">Platform owner dashboard</div><h1>Deploy and supervise regulated token suites</h1><p>The platform owner configures the factory, deploys a CTR, TIR, IR, compliance and token suite, and monitors the registry. Issuers operate their own deployed suite afterwards.</p></div>
    <div className="notice">Roles, trusted KYC providers and a unique five-module compliance stack are assigned atomically. The compliance agent manages policy after deployment.</div>
    <div className="grid two">
      <ContractActionForm title="Deploy token suite" action="create-token" fields={[
        { key: "factory", label: "Factory", value: configuredContracts.factory, placeholder: "zig1…" },
        { key: "referenceId", label: "Reference ID", placeholder: "ASSET-A-001" },
        { key: "name", label: "Token name", placeholder: "Asset A" },
        { key: "symbol", label: "Symbol", placeholder: "ASSTA" },
        { key: "decimals", label: "Decimals", value: "6", type: "number" },
        { key: "description", label: "Offering description", placeholder: "Short asset description" },
        { key: "metadata", label: "Metadata URI (optional)", placeholder: "ipfs://…" },
        { key: "legalOwner", label: "Legal owner", placeholder: "zig1…" },
        { key: "owner", label: "Token owner", placeholder: "zig1…" },
        { key: "issuer", label: "Token issuer / minter", placeholder: "zig1…" },
        { key: "controller", label: "Token controller", placeholder: "zig1..." },
        { key: "complianceAgent", label: "Compliance agent", placeholder: "zig1..." },
        { key: "allowedCountries", label: "Allowed countries JSON", value: "[\"586\"]", type: "json" },
        { key: "maxBalanceEnabled", label: "Enable max balance (true/false)", value: "true" },
        { key: "maxBalance", label: "Maximum balance (base units; blank = unlimited)", placeholder: "100000000" },
        { key: "maxHoldersEnabled", label: "Enable max holders (true/false)", value: "true" },
        { key: "maxHolders", label: "Maximum holders (blank = unlimited)", placeholder: "100" },
        { key: "timeLockEnabled", label: "Enable time lock (true/false)", value: "false" },
        { key: "unlockTime", label: "Unlock Unix timestamp (optional)", placeholder: "1780000000" },
        { key: "transferWindowEnabled", label: "Enable transfer window (true/false)", value: "false" },
        { key: "transferWindowOpen", label: "Transfer window initially open (true/false)", value: "true" },
        { key: "conditionalTransferEnabled", label: "Require conditional approvals (true/false)", value: "false" },
        { key: "mintingCap", label: "Minting cap (base units)", placeholder: "1000000000" },
        { key: "claimTopics", label: "Required topics JSON", value: "[1,2]", type: "json" },
        { key: "trustedIssuers", label: "Trusted provider addresses JSON", value: "[]", type: "json" },
        { key: "issuerClaims", label: "Provider topics JSON", value: "[]", type: "json" },
      ]} note="The factory creates a unique five-module compliance stack, applies enabled policies, and hands ownership to the compliance agent before minting." />
    </div>
    <QueryPanel title="Factory catalogue" defaultContract={configuredContracts.factory} defaultMessage='{"all_tokens":{"start_after":null,"limit":50}}' />
  </div>;
}
