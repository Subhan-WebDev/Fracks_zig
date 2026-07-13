export const INDEXER_DEFAULTS = {
  restEndpoint: "https://public-zigchain-testnet-lcd.numia.xyz",
  factoryContract:
    "zig1j2rlxne0yuce8akduv90dtaa4xy2ect5y5pfm565kenm7v3ym4zqs0hmge",
  tokenList: [
    "zig1j2rlxne0yuce8akduv90dtaa4xy2ect5y5pfm565kenm7v3ym4zqs0hmge",
    "zig1j2rlxne0yuce8akduv90dtaa4xy2ect5y5pfm565kenm7v3ym4zqs0hmge",
  ],
  maxAssetScan: 25,
  txScanLimit: 100,
  txScanPages: 1,
};

export function getIndexerConfig() {
  const restEndpoint =
    process.env.INDEXER_REST_ENDPOINT || INDEXER_DEFAULTS.restEndpoint;
  const factoryContract =
    process.env.INDEXER_FACTORY || INDEXER_DEFAULTS.factoryContract;
  const tokenListRaw =
    process.env.INDEXER_TOKENS || INDEXER_DEFAULTS.tokenList.join(",");

  const tokenContracts = tokenListRaw
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

  const maxAssetScan = parseInt(
    process.env.INDEXER_MAX_ASSETS || `${INDEXER_DEFAULTS.maxAssetScan}`,
    10
  );

  const txScanLimit = parseInt(
    process.env.INDEXER_TX_SCAN_LIMIT || `${INDEXER_DEFAULTS.txScanLimit}`,
    10
  );

  const txScanPages = parseInt(
    process.env.INDEXER_TX_SCAN_PAGES || `${INDEXER_DEFAULTS.txScanPages}`,
    10
  );

  return {
    restEndpoint,
    factoryContract,
    tokenContracts,
    maxAssetScan,
    txScanLimit,
    txScanPages,
  };
}
