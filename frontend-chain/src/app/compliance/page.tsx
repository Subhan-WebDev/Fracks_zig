import { ContractActionForm } from "@/components/contract-action-form";
import { QueryPanel } from "@/components/query-panel";

export default function CompliancePage() {
  return <div className="stack">
    <div><div className="eyebrow">Compliance agent dashboard</div><h1>Manage offering restrictions</h1><p>Each token suite owns a unique five-module stack. Use the module addresses returned by the factory catalogue.</p></div>
    <div className="notice">Modules are created and attached by the factory before the first mint. The connected wallet must be the suite's compliance agent to change these settings.</div>
    <div className="grid two">
      <ContractActionForm title="Set allowed countries" action="set-countries" fields={[
        { key: "compliance", label: "Compliance contract", placeholder: "zig1..." },
        { key: "countries", label: "Allowed country codes JSON", value: "[\"586\",\"840\"]", type: "json" },
      ]} />
      <ContractActionForm title="Configure maximum balance" action="set-max-balance" fields={[
        { key: "module", label: "Max balance module", placeholder: "zig1..." },
        { key: "maxBalance", label: "Maximum balance per wallet (base units)", placeholder: "100000000" },
      ]} note="Leave blank for unlimited. Sign with the compliance-agent wallet." />
      <ContractActionForm title="Configure maximum holders" action="set-max-holders" fields={[
        { key: "module", label: "Max holders module", placeholder: "zig1..." },
        { key: "maxHolders", label: "Maximum holder count", placeholder: "100" },
      ]} note="Leave blank for unlimited." />
      <ContractActionForm title="Configure time lock" action="set-unlock-time" fields={[
        { key: "module", label: "Time lock module", placeholder: "zig1..." },
        { key: "unlockTime", label: "Unlock Unix timestamp", placeholder: "1780000000" },
      ]} note="Leave blank to remove the lock." />
      <ContractActionForm title="Open transfer window" action="open-transfer-window" fields={[
        { key: "module", label: "Transfer window module", placeholder: "zig1..." },
        { key: "closesAt", label: "Auto-close Unix timestamp (optional)", placeholder: "1780000000" },
      ]} />
      <ContractActionForm title="Close transfer window" action="close-transfer-window" fields={[
        { key: "module", label: "Transfer window module", placeholder: "zig1..." },
      ]} />
      <ContractActionForm title="Approve conditional transfer" action="approve-conditional-transfer" fields={[
        { key: "module", label: "Conditional transfer module", placeholder: "zig1..." },
        { key: "from", label: "Sender wallet", placeholder: "zig1..." },
        { key: "to", label: "Recipient wallet", placeholder: "zig1..." },
        { key: "amount", label: "Approved amount (base units)", placeholder: "1000000" },
      ]} />
      <ContractActionForm title="Investor transfer" action="transfer" fields={[
        { key: "token", label: "Token contract", placeholder: "zig1..." },
        { key: "recipient", label: "Recipient", placeholder: "zig1..." },
        { key: "amount", label: "Amount (base units)", placeholder: "1000000" },
      ]} />
    </div>
    <QueryPanel title="Compliance preflight" defaultMessage='{"can_transfer":{"token":"zig1...","from":"zig1...","to":"zig1...","amount":"1000000"}}' />
    <QueryPanel title="Module configuration" defaultMessage='{"config":{}}' />
  </div>;
}
