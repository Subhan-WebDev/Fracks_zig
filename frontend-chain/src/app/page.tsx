import Link from "next/link";

const flows = [
  ["Platform owner", "Sets the next issuer roles, deploys A/B/C suites, then verifies deployment readiness."],
  ["Issuer", "Configures trusted KYC providers, compliance rules and modules, then mints only to eligible investors."],
  ["KYC provider", "Creates or records investor OnChainIDs and issues/revokes topic-specific claims."],
  ["Investor", "Checks eligibility for a token, receives allocations, transfers only when compliance permits."],
];

export default function HomePage() {
  return <div className="stack">
    <div>
      <div className="eyebrow">CW-3643 / T-REX adaptation</div>
      <h1>Role-based regulated asset operations.</h1>
      <p>Choose the dashboard matching the wallet's operational role. The same wallet may hold more than one role, but every transaction is still enforced by the contracts on-chain.</p>
    </div>
    <div className="grid three">
      <div className="card"><div className="eyebrow">No backend</div><div className="metric">0</div><p>database or indexer dependencies</p></div>
      <div className="card"><div className="eyebrow">On-chain source</div><div className="metric">13</div><p>contracts and modules surfaced by the console</p></div>
      <div className="card"><div className="eyebrow">Marketplace source</div><div className="metric">Factory</div><p>direct asset registry queries</p></div>
    </div>
    <div className="grid two">
      {flows.map(([role, copy]) => <div className="card" key={role}><h2>{role}</h2><p>{copy}</p></div>)}
    </div>
    <div className="grid two">
      <Link className="card role-link" href="/marketplace"><h2>Browse regulated assets &rarr;</h2><p>Investor discovery, asset details and eligibility entry point.</p></Link>
      <Link className="card role-link" href="/platform"><h2>Begin platform setup &rarr;</h2><p>Deploy a suite, then hand its operational controls to the issuer and agents.</p></Link>
    </div>
    <div className="notice">Operational order: <Link href="/platform"><u>platform deploys</u></Link> &rarr; <Link href="/issuer"><u>issuer configures policy</u></Link> &rarr; <Link href="/identity"><u>KYC provider issues claims</u></Link> &rarr; <Link href="/compliance"><u>compliance verifies rules</u></Link> &rarr; <Link href="/investor"><u>investor checks eligibility</u></Link>.</div>
  </div>;
}
