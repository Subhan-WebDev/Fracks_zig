import { MarketplaceCatalogue } from "@/components/marketplace-catalogue";

export default function MarketplacePage() {
  return <div className="stack">
    <div><div className="eyebrow">Investor discovery</div><h1>Regulated asset marketplace</h1><p>Every card is sourced from the factory's registered token suites. No database, indexer, or off-chain catalogue is used.</p></div>
    <MarketplaceCatalogue />
  </div>;
}
