use cosmwasm_std::{Addr, Uint128};
use cw_storage_plus::{Item, Map};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, JsonSchema)]
pub struct ClaimDetails {
    pub claim_topics: Vec<u32>,
    pub issuers: Vec<String>,
    pub issuer_claims: Vec<Vec<u32>>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, JsonSchema)]
pub struct ComplianceDeploymentConfig {
    pub agent: Addr,
    pub allowed_countries: Option<Vec<String>>,
    pub max_balance_enabled: bool,
    pub max_balance: Option<Uint128>,
    pub max_holders_enabled: bool,
    pub max_holders: Option<u32>,
    pub time_lock_enabled: bool,
    pub unlock_time: Option<u64>,
    pub transfer_window_enabled: bool,
    pub transfer_window_open: bool,
    pub conditional_transfer_enabled: bool,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, JsonSchema)]
pub struct PendingDeployment {
    pub asset_id: u64,
    pub name: String,
    pub symbol: String,
    pub reference_id: String,
    pub description: String,
    pub legal_owner: Addr,
    pub owner: Addr,
    pub issuer: Addr,
    pub controller: Addr,
    pub compliance_config: ComplianceDeploymentConfig,
    #[serde(default = "default_true")]
    pub activate_compliance: bool,
    pub metadata: Option<String>,
    pub decimals: u8,
    pub initial_supply: Option<Uint128>,
    pub initial_holder: Option<Addr>,
    pub deployed_at: u64,
    pub minting_cap: Uint128,
    pub claim_details: ClaimDetails,
    pub ctr_addr: Option<Addr>,
    pub tir_addr: Option<Addr>,
    pub ir_addr: Option<Addr>,
    pub compliance_addr: Option<Addr>,
    pub token_addr: Option<Addr>,
    pub max_balance_module: Option<Addr>,
    pub max_holders_module: Option<Addr>,
    pub time_lock_module: Option<Addr>,
    pub transfer_window_module: Option<Addr>,
    pub conditional_transfer_module: Option<Addr>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, JsonSchema)]
pub struct Config {
    pub admin: Addr,
    pub token_code_id: u64,
    pub ctr_code_id: u64,
    pub tir_code_id: u64,
    pub compliance_code_id: u64,
    pub ir_code_id: u64,
    pub identity_registry_storage: Addr,
    pub onchainid_code_id: u64,
    pub max_balance_module_code_id: u64,
    pub max_holders_module_code_id: u64,
    pub time_lock_module_code_id: u64,
    pub transfer_window_module_code_id: u64,
    pub conditional_transfer_module_code_id: u64,
    pub default_owner: Addr,
    pub default_issuer: Addr,
    pub default_controller: Addr,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, JsonSchema)]
pub struct TokenInfo {
    pub asset_id: u64,
    #[serde(default = "default_true")]
    pub compliance_active: bool,
    pub contract_address: Addr,
    pub name: String,
    pub symbol: String,
    pub reference_id: String,
    pub description: String,
    pub legal_owner: Addr,
    pub metadata: Option<String>,
    pub deployed_at: u64,
    pub identity_registry: Addr,
    pub trusted_issuers_registry: Addr,
    pub claim_topics_registry: Addr,
    pub compliance: Addr,
    pub compliance_agent: Addr,
    pub max_balance_module: Addr,
    pub max_holders_module: Addr,
    pub time_lock_module: Addr,
    pub transfer_window_module: Addr,
    pub conditional_transfer_module: Addr,
}

fn default_true() -> bool {
    true
}

pub const CONFIG: Item<Config> = Item::new("config");
pub const TOKEN_SEQ: Item<u64> = Item::new("token_seq");
pub const PENDING_DEPLOYMENT: Item<PendingDeployment> = Item::new("pending");
pub const TOKENS: Map<u64, TokenInfo> = Map::new("tokens");
pub const TOKEN_TO_ASSET: Map<&Addr, u64> = Map::new("token_to_asset");
