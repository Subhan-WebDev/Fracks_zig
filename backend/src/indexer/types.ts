export interface FactoryTokenInfo {
  asset_id: number;
  contract_address: string;
  name: string;
  symbol: string;
  reference_id: string;
  description: string;
  legal_owner: string;
  metadata?: string;
  deployed_at: number;
  identity_registry?: string;
  trusted_issuers_registry?: string;
  claim_topics_registry?: string;
  compliance?: string;
  compliance_active?: boolean;
  compliance_agent?: string;
  max_balance_module?: string;
  max_holders_module?: string;
  time_lock_module?: string;
  transfer_window_module?: string;
  conditional_transfer_module?: string;
}

export interface TokenInfoResponse {
  name: string;
  symbol: string;
  decimals: number;
  total_supply: string;
}

export interface RolesResponse {
  owner: string;
  issuer: string;
  controller: string;
}

export interface TokenAssetInfo {
  asset_id: number;
  reference_id: string;
  description: string;
  legal_owner: string;
  metadata?: string | null;
  total_tokenized: string;
}

export interface RedemptionRequestResponse {
  id: number;
  asset_id: number;
  requester: string;
  amount: string;
  approved: boolean;
  reason?: string | null;
}
