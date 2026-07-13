use cosmwasm_schema::{cw_serde, QueryResponses};
use cosmwasm_std::Uint128;

#[cw_serde]
pub struct ClaimDetails {
    pub claim_topics: Vec<u32>,
    pub issuers: Vec<String>,
    pub issuer_claims: Vec<Vec<u32>>,
}

#[cw_serde]
pub struct ComplianceDeploymentConfig {
    pub agent: String,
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

#[cw_serde]
pub struct InstantiateMsg {
    pub token_code_id: u64,
    pub ctr_code_id: u64,
    pub tir_code_id: u64,
    pub compliance_code_id: u64,
    pub ir_code_id: u64,
    pub identity_registry_storage: String,
    pub onchainid_code_id: u64,
    pub max_balance_module_code_id: u64,
    pub max_holders_module_code_id: u64,
    pub time_lock_module_code_id: u64,
    pub transfer_window_module_code_id: u64,
    pub conditional_transfer_module_code_id: u64,
    pub default_owner: String,
    pub default_issuer: String,
    pub default_controller: String,
}

#[cw_serde]
pub enum ExecuteMsg {
    CreateToken {
        reference_id: String,
        name: String,
        symbol: String,
        decimals: u8,
        description: String,
        legal_owner: String,
        owner: Option<String>,
        issuer: Option<String>,
        controller: Option<String>,
        compliance_config: ComplianceDeploymentConfig,
        metadata: Option<String>,
        initial_supply: Option<Uint128>,
        initial_holder: Option<String>,
        minting_cap: Uint128,
        claim_details: ClaimDetails,
        activate_compliance: Option<bool>,
    },
    UpdateConfig {
        token_code_id: Option<u64>,
        ctr_code_id: Option<u64>,
        tir_code_id: Option<u64>,
        compliance_code_id: Option<u64>,
        ir_code_id: Option<u64>,
        identity_registry_storage: Option<String>,
        onchainid_code_id: Option<u64>,
        max_balance_module_code_id: Option<u64>,
        max_holders_module_code_id: Option<u64>,
        time_lock_module_code_id: Option<u64>,
        transfer_window_module_code_id: Option<u64>,
        conditional_transfer_module_code_id: Option<u64>,
        default_owner: Option<String>,
        default_issuer: Option<String>,
        default_controller: Option<String>,
    },
    UpdateAdmin {
        new_admin: String,
    },
}

#[cw_serde]
#[derive(QueryResponses)]
pub enum QueryMsg {
    #[returns(ConfigResponse)]
    Config {},
    #[returns(TokenInfoResponse)]
    Token { asset_id: u64 },
    #[returns(AllTokensResponse)]
    AllTokens {
        start_after: Option<u64>,
        limit: Option<u32>,
    },
    #[returns(AssetIdResponse)]
    AssetIdByContract { contract: String },
}

#[cw_serde]
pub struct ConfigResponse {
    pub admin: String,
    pub token_code_id: u64,
    pub ctr_code_id: u64,
    pub tir_code_id: u64,
    pub compliance_code_id: u64,
    pub ir_code_id: u64,
    pub identity_registry_storage: String,
    pub onchainid_code_id: u64,
    pub max_balance_module_code_id: u64,
    pub max_holders_module_code_id: u64,
    pub time_lock_module_code_id: u64,
    pub transfer_window_module_code_id: u64,
    pub conditional_transfer_module_code_id: u64,
    pub default_owner: String,
    pub default_issuer: String,
    pub default_controller: String,
}

#[cw_serde]
pub struct TokenInfoResponse {
    pub asset_id: u64,
    pub compliance_active: bool,
    pub contract_address: String,
    pub name: String,
    pub symbol: String,
    pub reference_id: String,
    pub description: String,
    pub legal_owner: String,
    pub metadata: Option<String>,
    pub deployed_at: u64,
    pub identity_registry: String,
    pub trusted_issuers_registry: String,
    pub claim_topics_registry: String,
    pub compliance: String,
    pub compliance_agent: String,
    pub max_balance_module: String,
    pub max_holders_module: String,
    pub time_lock_module: String,
    pub transfer_window_module: String,
    pub conditional_transfer_module: String,
}

#[cw_serde]
pub struct AllTokensResponse {
    pub tokens: Vec<TokenInfoResponse>,
}
#[cw_serde]
pub struct AssetIdResponse {
    pub asset_id: u64,
}
#[cw_serde]
pub struct MigrateMsg {}
