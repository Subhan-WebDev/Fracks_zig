export type ChainTxResponse = {
  height?: string;
  txhash?: string;
  code?: number;
  raw_log?: string;
  timestamp?: string;
  messages?: Array<{
    "@type"?: string;
    contract?: string;
    msg?: string | Record<string, unknown>;
    sender?: string;
  }>;
  events?: Array<{
    type: string;
    attributes: Array<{ key: string; value: string }>;
  }>;
  logs?: Array<{
    events?: Array<{
      type: string;
      attributes: Array<{ key: string; value: string }>;
    }>;
  }>;
};

type SmartQueryResponse<T> = T | { data?: T };
export type TxSearchResponse = {
  txs?: Array<{
    body?: {
      messages?: Array<{
        "@type"?: string;
        contract?: string;
        msg?: string | Record<string, unknown>;
        sender?: string;
      }>;
    };
  }>;
  tx_responses?: ChainTxResponse[];
  pagination?: { next_key?: string | null };
};

export class ChainClient {
  private baseUrl: string;

  constructor(restEndpoint: string) {
    this.baseUrl = restEndpoint.replace(/\/+$/, "");
  }

  async querySmart<T>(contract: string, query: Record<string, unknown>): Promise<T> {
    const encoded = Buffer.from(JSON.stringify(query)).toString("base64");
    const url = `${this.baseUrl}/cosmwasm/wasm/v1/contract/${contract}/smart/${encoded}`;
    let response: Response;
    try {
      response = await fetch(url);
    } catch (error: any) {
      throw new Error(`Smart query fetch failed: ${url} (${error?.message || error})`);
    }
    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Smart query failed ${response.status}: ${text}`);
    }
    const json = (await response.json()) as SmartQueryResponse<T>;
    return (json as { data?: T }).data ?? (json as T);
  }

  async queryTx(txHash: string): Promise<ChainTxResponse | null> {
    const url = `${this.baseUrl}/cosmos/tx/v1beta1/txs/${txHash}`;
    let response: Response;
    try {
      response = await fetch(url);
    } catch (error: any) {
      throw new Error(`Transaction fetch failed: ${url} (${error?.message || error})`);
    }
    if (response.status === 404) return null;
    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Transaction query failed ${response.status}: ${text}`);
    }
    const json = (await response.json()) as {
      tx_response?: ChainTxResponse;
      tx?: { body?: { messages?: ChainTxResponse["messages"] } };
    };
    return json.tx_response
      ? { ...json.tx_response, messages: json.tx?.body?.messages ?? [] }
      : null;
  }

  async queryTxsByContract(contract: string, limit: number, pageKey?: string | null): Promise<TxSearchResponse> {
    const params = new URLSearchParams();
    params.append("events", `wasm._contract_address='${contract}'`);
    params.append("pagination.limit", `${limit}`);
    if (pageKey) params.append("pagination.key", pageKey);
    const url = `${this.baseUrl}/cosmos/tx/v1beta1/txs?${params.toString()}`;
    let response: Response;
    try {
      response = await fetch(url);
    } catch (error: any) {
      throw new Error(`Tx search fetch failed: ${url} (${error?.message || error})`);
    }
    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Tx search failed ${response.status}: ${text}`);
    }
    return (await response.json()) as TxSearchResponse;
  }

  async queryRecentTxsByContract(contract: string, limit = 100): Promise<TxSearchResponse> {
    const params = new URLSearchParams();
    params.append("events", `wasm._contract_address='${contract}'`);
    params.append("pagination.limit", String(limit));
    params.append("order_by", "ORDER_BY_DESC");
    const response = await fetch(`${this.baseUrl}/cosmos/tx/v1beta1/txs?${params.toString()}`);
    if (!response.ok) {
      throw new Error("Recent transaction query failed (" + response.status + ")");
    }
    return (await response.json()) as TxSearchResponse;
  }
}
