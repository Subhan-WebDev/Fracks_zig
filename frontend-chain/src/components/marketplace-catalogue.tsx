"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { configuredContracts } from "@/lib/config";

type FactoryToken = {
  asset_id: number; contract_address: string; name: string; symbol: string;
  reference_id: string; description: string; legal_owner: string; metadata?: string | null;
};
type Asset = { reference_id: string; description: string; legal_owner: string; metadata?: string | null; total_tokenized: string };

async function query(contract: string, msg: Record<string, unknown>) {
  const response = await fetch("/api/query", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ contract, msg }) });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error ?? "Chain query failed");
  return body;
}

export function MarketplaceCatalogue() {
  const [assets, setAssets] = useState<FactoryToken[]>([]);
  const [details, setDetails] = useState<Record<number, Asset>>({});
  const [status, setStatus] = useState("Enter a factory address in .env.local to load the on-chain catalogue.");

  useEffect(() => {
    if (!configuredContracts.factory) return;
    void (async () => {
      try {
        setStatus("Reading the factory registry directly from ZIGChain...");    
        const data = await query(configuredContracts.factory, { all_tokens: { start_after: null, limit: 100 } });
        console.log(data);
        const tokens = (data.result.tokens ?? []) as FactoryToken[];
        setAssets(tokens);
        const loaded = await Promise.all(tokens.map(async token => {
          try { return [token.asset_id, await query(token.contract_address, { asset_info: { asset_id: 1 } })] as const; }
          catch { return [token.asset_id, null] as const; }
        }));
        setDetails(Object.fromEntries(loaded.filter((entry): entry is [number, Asset] => entry[1] !== null)));
        setStatus(tokens.length ? `${tokens.length} asset suite(s) discovered on-chain.` : "No deployed token suites were returned by this factory.");
      } catch (error) { setStatus(error instanceof Error ? error.message : "Could not query the factory"); }
    })();
  }, []);

  return <div className="stack">
    <div className="notice"><strong>Discovery only today.</strong> The catalogue is fully on-chain, but the current contracts do not contain price, payment currency, offer inventory, order, or settlement state. Investment is an issuer allocation after eligibility - not a buyer-paid order yet.</div>
    <div className="market-grid">
      {assets.map(token => {
        const asset = details[token.asset_id];
        return <article className="card asset-card" key={token.asset_id}>
          <div className="row between"><span className="badge ok">On-chain asset #{token.asset_id}</span><span className="badge warn">Allocation only</span></div>
          <h2>{token.name} <span className="muted">({token.symbol})</span></h2>
          <p>{asset?.description || token.description || "No public description supplied."}</p>
          <dl className="asset-facts"><div><dt>Reference</dt><dd>{asset?.reference_id || token.reference_id}</dd></div><div><dt>Legal owner</dt><dd className="mono">{asset?.legal_owner || token.legal_owner}</dd></div><div><dt>Tokenized</dt><dd>{asset?.total_tokenized ?? "Not created in this token contract"}</dd></div></dl>
          <div className="row"><Link className="button secondary" href={`/investor?token=${token.contract_address}`}>Check eligibility</Link><Link className="button secondary" href={`/issuer?token=${token.contract_address}`}>Issuer actions</Link></div>
        </article>;
      })}
    </div>
    {!assets.length && <div className="card"><h2>Factory catalogue</h2><p>{status}</p><p className="mono">NEXT_PUBLIC_FACTORY_ADDRESS={configuredContracts.factory || "<not configured>"}</p></div>}
    {assets.length > 0 && <p className="muted">{status}</p>}
  </div>;
}
