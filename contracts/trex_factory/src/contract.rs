use cosmwasm_std::{
    entry_point, to_json_binary, Addr, Binary, Deps, DepsMut, Env, MessageInfo, Order, Reply,
    Response, StdResult, SubMsg, Uint128, WasmMsg,
};
use cw2::set_contract_version;

use crate::error::ContractError;
use crate::msg::{
    AllTokensResponse, AssetIdResponse, ConfigResponse, ExecuteMsg, InstantiateMsg, MigrateMsg,
    QueryMsg, TokenInfoResponse,
};
use crate::state::{
    Config, TokenInfo, CONFIG, PENDING_DEPLOYMENT, TOKENS, TOKEN_SEQ, TOKEN_TO_ASSET,
};

const CONTRACT_NAME: &str = "crates.io:trex-factory";
const CONTRACT_VERSION: &str = env!("CARGO_PKG_VERSION");

const REPLY_CTR: u64 = 1;
const REPLY_TIR: u64 = 2;
const REPLY_IR: u64 = 3;
const REPLY_COMPLIANCE: u64 = 4;
const REPLY_TOKEN: u64 = 5;
const REPLY_MAX_BALANCE: u64 = 6;
const REPLY_MAX_HOLDERS: u64 = 7;
const REPLY_TIME_LOCK: u64 = 8;
const REPLY_TRANSFER_WINDOW: u64 = 9;
const REPLY_CONDITIONAL_TRANSFER: u64 = 10;

#[entry_point]
pub fn instantiate(
    deps: DepsMut,
    _env: Env,
    _info: MessageInfo,
    msg: InstantiateMsg,
) -> Result<Response, ContractError> {
    set_contract_version(deps.storage, CONTRACT_NAME, CONTRACT_VERSION)?;

    let config = Config {
        admin: _info.sender.clone(),
        token_code_id: msg.token_code_id,
        ctr_code_id: msg.ctr_code_id,
        tir_code_id: msg.tir_code_id,
        compliance_code_id: msg.compliance_code_id,
        ir_code_id: msg.ir_code_id,
        identity_registry_storage: deps.api.addr_validate(&msg.identity_registry_storage)?,
        onchainid_code_id: msg.onchainid_code_id,
        max_balance_module_code_id: msg.max_balance_module_code_id,
        max_holders_module_code_id: msg.max_holders_module_code_id,
        time_lock_module_code_id: msg.time_lock_module_code_id,
        transfer_window_module_code_id: msg.transfer_window_module_code_id,
        conditional_transfer_module_code_id: msg.conditional_transfer_module_code_id,
        default_owner: deps.api.addr_validate(&msg.default_owner)?,
        default_issuer: deps.api.addr_validate(&msg.default_issuer)?,
        default_controller: deps.api.addr_validate(&msg.default_controller)?,
    };

    CONFIG.save(deps.storage, &config)?;
    TOKEN_SEQ.save(deps.storage, &0u64)?;

    Ok(Response::new()
        .add_attribute("method", "instantiate")
        .add_attribute("admin", _info.sender)
        .add_attribute("token_code_id", msg.token_code_id.to_string())
        .add_attribute("ctr_code_id", msg.ctr_code_id.to_string())
        .add_attribute("tir_code_id", msg.tir_code_id.to_string())
        .add_attribute("compliance_code_id", msg.compliance_code_id.to_string()))
}

#[entry_point]
pub fn execute(
    deps: DepsMut,
    env: Env,
    info: MessageInfo,
    msg: ExecuteMsg,
) -> Result<Response, ContractError> {
    match msg {
        ExecuteMsg::CreateToken {
            reference_id,
            name,
            symbol,
            decimals,
            description,
            legal_owner,
            owner,
            issuer,
            controller,
            compliance_config,
            metadata,
            initial_supply,
            initial_holder,
            minting_cap,
            claim_details,
            activate_compliance,
        } => execute_create_token(
            deps,
            env,
            info,
            reference_id,
            name,
            symbol,
            decimals,
            description,
            legal_owner,
            owner,
            issuer,
            controller,
            compliance_config,
            metadata,
            initial_supply,
            initial_holder,
            minting_cap,
            claim_details,
            activate_compliance,
        ),
        ExecuteMsg::UpdateConfig {
            token_code_id,
            ctr_code_id,
            tir_code_id,
            compliance_code_id,
            ir_code_id,
            identity_registry_storage,
            onchainid_code_id,
            max_balance_module_code_id,
            max_holders_module_code_id,
            time_lock_module_code_id,
            transfer_window_module_code_id,
            conditional_transfer_module_code_id,
            default_owner,
            default_issuer,
            default_controller,
        } => execute_update_config(
            deps,
            info,
            token_code_id,
            ctr_code_id,
            tir_code_id,
            compliance_code_id,
            ir_code_id,
            identity_registry_storage,
            onchainid_code_id,
            max_balance_module_code_id,
            max_holders_module_code_id,
            time_lock_module_code_id,
            transfer_window_module_code_id,
            conditional_transfer_module_code_id,
            default_owner,
            default_issuer,
            default_controller,
        ),
        ExecuteMsg::UpdateAdmin { new_admin } => execute_update_admin(deps, info, new_admin),
    }
}

fn execute_create_token(
    deps: DepsMut,
    env: Env,
    info: MessageInfo,
    reference_id: String,
    name: String,
    symbol: String,
    decimals: u8,
    description: String,
    legal_owner: String,
    owner: Option<String>,
    issuer: Option<String>,
    controller: Option<String>,
    compliance_config: crate::msg::ComplianceDeploymentConfig,
    metadata: Option<String>,
    initial_supply: Option<Uint128>,
    initial_holder: Option<String>,
    minting_cap: Uint128,
    claim_details: crate::msg::ClaimDetails,
    activate_compliance: Option<bool>,
) -> Result<Response, ContractError> {
    let config = CONFIG.load(deps.storage)?;

    if info.sender != config.admin {
        return Err(ContractError::Unauthorized {});
    }

    let mut seq = TOKEN_SEQ.load(deps.storage)?;
    seq += 1;
    TOKEN_SEQ.save(deps.storage, &seq)?;

    if initial_supply.map(|v| !v.is_zero()).unwrap_or(false) || initial_holder.is_some() {
        return Err(ContractError::Std(cosmwasm_std::StdError::generic_err(
            "initial supply is disabled for compliant suites; mint to a verified investor after deployment",
        )));
    }
    if claim_details.issuers.len() != claim_details.issuer_claims.len() {
        return Err(ContractError::Std(cosmwasm_std::StdError::generic_err(
            "issuers and issuer_claims length mismatch",
        )));
    }
    let mut seen_issuers = std::collections::BTreeSet::new();
    for (trusted, topics) in claim_details
        .issuers
        .iter()
        .zip(&claim_details.issuer_claims)
    {
        let validated = deps.api.addr_validate(trusted)?;
        if !seen_issuers.insert(validated.to_string()) {
            return Err(ContractError::Std(cosmwasm_std::StdError::generic_err(
                "duplicate trusted issuer",
            )));
        }
        if topics.is_empty()
            || topics
                .iter()
                .any(|topic| !claim_details.claim_topics.contains(topic))
        {
            return Err(ContractError::Std(cosmwasm_std::StdError::generic_err(
                "issuer topics must be a non-empty subset of required claim topics",
            )));
        }
    }

    let legal_owner_addr = deps.api.addr_validate(&legal_owner)?;
    let token_owner = owner
        .map(|value| deps.api.addr_validate(&value))
        .transpose()?
        .unwrap_or_else(|| config.default_owner.clone());
    let token_issuer = issuer
        .map(|value| deps.api.addr_validate(&value))
        .transpose()?
        .unwrap_or_else(|| config.default_issuer.clone());
    let token_controller = controller
        .map(|value| deps.api.addr_validate(&value))
        .transpose()?
        .unwrap_or_else(|| config.default_controller.clone());
    let compliance_agent = deps.api.addr_validate(&compliance_config.agent)?;
    for country in compliance_config
        .allowed_countries
        .as_deref()
        .unwrap_or(&[])
    {
        if country.len() != 3 || !country.bytes().all(|b| b.is_ascii_digit()) || country == "000" {
            return Err(ContractError::Std(cosmwasm_std::StdError::generic_err(
                "country codes must be three numeric digits from 001 to 999",
            )));
        }
    }
    let initial_holder_addr = match &initial_holder {
        Some(holder) => Some(deps.api.addr_validate(holder)?),
        None => None,
    };

    let pending = crate::state::PendingDeployment {
        asset_id: seq,
        name: name.clone(),
        symbol: symbol.clone(),
        reference_id: reference_id.clone(),
        decimals,
        description,
        legal_owner: legal_owner_addr,
        owner: token_owner,
        issuer: token_issuer,
        controller: token_controller,
        compliance_config: crate::state::ComplianceDeploymentConfig {
            agent: compliance_agent,
            allowed_countries: compliance_config.allowed_countries,
            max_balance_enabled: compliance_config.max_balance_enabled,
            max_balance: compliance_config.max_balance,
            max_holders_enabled: compliance_config.max_holders_enabled,
            max_holders: compliance_config.max_holders,
            time_lock_enabled: compliance_config.time_lock_enabled,
            unlock_time: compliance_config.unlock_time,
            transfer_window_enabled: compliance_config.transfer_window_enabled,
            transfer_window_open: compliance_config.transfer_window_open,
            conditional_transfer_enabled: compliance_config.conditional_transfer_enabled,
        },
        activate_compliance: activate_compliance.unwrap_or(true),
        metadata,
        initial_supply,
        initial_holder: initial_holder_addr,
        deployed_at: env.block.height,
        minting_cap, // SECURITY: Save minting cap for token
        claim_details: crate::state::ClaimDetails {
            claim_topics: claim_details.claim_topics,
            issuers: claim_details.issuers,
            issuer_claims: claim_details.issuer_claims,
        },
        ctr_addr: None,
        tir_addr: None,
        ir_addr: None,
        compliance_addr: None,
        token_addr: None,
        max_balance_module: None,
        max_holders_module: None,
        time_lock_module: None,
        transfer_window_module: None,
        conditional_transfer_module: None,
    };

    PENDING_DEPLOYMENT.save(deps.storage, &pending)?;

    let ctr_msg = WasmMsg::Instantiate {
        admin: Some(config.admin.to_string()),
        code_id: config.ctr_code_id,
        msg: to_json_binary(&CtrInstantiateMsg {
            owner: pending.owner.to_string(),
            required_topics: pending.claim_details.claim_topics.clone(),
        })?,
        funds: vec![],
        label: format!("CTR-{}", seq),
    };

    Ok(Response::new()
        .add_submessage(SubMsg::reply_on_success(ctr_msg, REPLY_CTR))
        .add_attribute("method", "create_token")
        .add_attribute("asset_id", seq.to_string())
        .add_attribute("reference_id", reference_id))
}

#[entry_point]
pub fn reply(deps: DepsMut, env: Env, msg: Reply) -> Result<Response, ContractError> {
    match msg.id {
        REPLY_CTR => handle_ctr_reply(deps, msg),
        REPLY_TIR => handle_tir_reply(deps, msg),
        REPLY_IR => handle_ir_reply(deps, env.clone(), msg),
        REPLY_COMPLIANCE => handle_compliance_reply(deps, msg),
        REPLY_TOKEN => handle_token_reply(deps, msg),
        REPLY_MAX_BALANCE => handle_max_balance_reply(deps, msg),
        REPLY_MAX_HOLDERS => handle_max_holders_reply(deps, msg),
        REPLY_TIME_LOCK => handle_time_lock_reply(deps, msg),
        REPLY_TRANSFER_WINDOW => handle_transfer_window_reply(deps, msg),
        REPLY_CONDITIONAL_TRANSFER => handle_conditional_transfer_reply(deps, msg),
        _ => Err(ContractError::Std(cosmwasm_std::StdError::generic_err(
            "Unknown reply ID",
        ))),
    }
}

fn extract_contract_address(msg: &Reply) -> Result<Addr, ContractError> {
    let res = match &msg.result {
        cosmwasm_std::SubMsgResult::Ok(res) => res,
        cosmwasm_std::SubMsgResult::Err(e) => {
            return Err(ContractError::Std(cosmwasm_std::StdError::generic_err(
                format!("Submessage failed: {}", e),
            )))
        }
    };

    let contract_address = res
        .events
        .iter()
        .find(|e| e.ty == "instantiate")
        .and_then(|e| {
            e.attributes
                .iter()
                .find(|a| a.key == "_contract_address")
                .map(|a| a.value.clone())
        })
        .ok_or_else(|| {
            ContractError::Std(cosmwasm_std::StdError::generic_err(
                "Contract address not found in reply",
            ))
        })?;

    Ok(Addr::unchecked(contract_address))
}

fn handle_ctr_reply(deps: DepsMut, msg: Reply) -> Result<Response, ContractError> {
    let ctr_addr = extract_contract_address(&msg)?;
    let config = CONFIG.load(deps.storage)?;

    let mut pending = PENDING_DEPLOYMENT.load(deps.storage)?;
    pending.ctr_addr = Some(ctr_addr.clone());
    PENDING_DEPLOYMENT.save(deps.storage, &pending)?;

    let tir_msg = WasmMsg::Instantiate {
        admin: Some(config.admin.to_string()),
        code_id: config.tir_code_id,
        msg: to_json_binary(&TirInstantiateMsg {
            owner: pending.owner.to_string(),
            initial_issuers: pending
                .claim_details
                .issuers
                .iter()
                .zip(&pending.claim_details.issuer_claims)
                .map(|(issuer, topics)| TirInitialIssuer {
                    issuer: issuer.clone(),
                    topics: topics.clone(),
                })
                .collect(),
        })?,
        funds: vec![],
        label: format!("TIR-{}", pending.asset_id),
    };

    Ok(Response::new()
        .add_submessage(SubMsg::reply_on_success(tir_msg, REPLY_TIR))
        .add_attribute("ctr_deployed", ctr_addr))
}

fn handle_tir_reply(deps: DepsMut, msg: Reply) -> Result<Response, ContractError> {
    let tir_addr = extract_contract_address(&msg)?;
    let config = CONFIG.load(deps.storage)?;

    let mut pending = PENDING_DEPLOYMENT.load(deps.storage)?;
    pending.tir_addr = Some(tir_addr.clone());
    PENDING_DEPLOYMENT.save(deps.storage, &pending)?;

    // NOTE: Trusted issuers must be added to TIR manually by the TIR owner after token deployment
    // Factory cannot add issuers because TIR requires info.sender == owner, and Factory is not the owner
    // The TIR owner (default_owner from config) must execute AddIssuer for each issuer

    // Instantiate Identity Registry (IR) per token
    let ir_msg = WasmMsg::Instantiate {
        admin: Some(config.admin.to_string()),
        code_id: config.ir_code_id,
        msg: to_json_binary(&IrInstantiateMsg {
            owner: pending.owner.to_string(),
            trusted_issuers: Some(tir_addr.to_string()),
            claim_topics: Some(pending.ctr_addr.clone().unwrap().to_string()),
            identity_storage: Some(config.identity_registry_storage.to_string()),
        })?,
        funds: vec![],
        label: format!("IR-{}", pending.asset_id),
    };

    Ok(Response::new()
        .add_submessage(SubMsg::reply_on_success(ir_msg, REPLY_IR))
        .add_attribute("tir_deployed", tir_addr))
}

fn handle_ir_reply(deps: DepsMut, env: Env, msg: Reply) -> Result<Response, ContractError> {
    let ir_addr = extract_contract_address(&msg)?;
    let config = CONFIG.load(deps.storage)?;

    let mut pending = PENDING_DEPLOYMENT.load(deps.storage)?;
    pending.ir_addr = Some(ir_addr.clone());
    PENDING_DEPLOYMENT.save(deps.storage, &pending)?;

    // Note: IR binding to IRS must be done by owner after deployment
    // Owner must execute: IRS.execute(BindIdentityRegistry { registry: IR_ADDRESS })
    // This is required because only IRS owner can bind registries (security requirement)

    let compliance_msg = WasmMsg::Instantiate {
        admin: Some(config.admin.to_string()),
        code_id: config.compliance_code_id,
        msg: to_json_binary(&ComplianceInstantiateMsg {
            owner: env.contract.address.to_string(),
            identity_registry: Some(ir_addr.to_string()),
        })?,
        funds: vec![],
        label: format!("COMPLIANCE-{}", pending.asset_id),
    };

    Ok(Response::new()
        .add_submessage(SubMsg::reply_on_success(compliance_msg, REPLY_COMPLIANCE))
        .add_attribute("ir_deployed", ir_addr)
        .add_attribute("action", "bind_ir_to_irs_required"))
}

fn handle_compliance_reply(deps: DepsMut, msg: Reply) -> Result<Response, ContractError> {
    let compliance_addr = extract_contract_address(&msg)?;
    let config = CONFIG.load(deps.storage)?;

    let mut pending = PENDING_DEPLOYMENT.load(deps.storage)?;
    pending.compliance_addr = Some(compliance_addr.clone());
    PENDING_DEPLOYMENT.save(deps.storage, &pending)?;

    let initial_balances = match (pending.initial_supply, &pending.initial_holder) {
        (Some(supply), Some(holder)) => vec![InitialBalance {
            address: holder.to_string(),
            amount: supply,
        }],
        _ => vec![],
    };

    let token_msg = WasmMsg::Instantiate {
        admin: Some(config.admin.to_string()),
        code_id: config.token_code_id,
        msg: to_json_binary(&TokenInstantiateMsg {
            name: pending.name.clone(),
            symbol: pending.symbol.clone(),
            decimals: pending.decimals,
            initial_balances,
            issuer: pending.issuer.to_string(),
            controller: pending.controller.to_string(),
            owner: pending.owner.to_string(),
            cap: None,
            minting_cap: pending.minting_cap, // SECURITY: Pass minting cap to token
            require_kyc_for_transfer: Some(true),
            identity_registry: Some(pending.ir_addr.clone().unwrap().to_string()),
            compliance: pending
                .activate_compliance
                .then(|| compliance_addr.to_string()),
        })?,
        funds: vec![],
        label: format!("TOKEN-{}", pending.asset_id),
    };

    Ok(Response::new()
        .add_submessage(SubMsg::reply_on_success(token_msg, REPLY_TOKEN))
        .add_attribute("compliance_deployed", compliance_addr))
}

fn handle_token_reply(deps: DepsMut, msg: Reply) -> Result<Response, ContractError> {
    let token_addr = extract_contract_address(&msg)?;
    let config = CONFIG.load(deps.storage)?;
    let mut pending = PENDING_DEPLOYMENT.load(deps.storage)?;
    pending.token_addr = Some(token_addr.clone());
    PENDING_DEPLOYMENT.save(deps.storage, &pending)?;
    let instantiate = WasmMsg::Instantiate {
        admin: Some(config.admin.to_string()),
        code_id: config.max_balance_module_code_id,
        msg: to_json_binary(&MaxBalanceInstantiateMsg {
            owner: pending.compliance_config.agent.to_string(),
            compliance_hub: pending.compliance_addr.as_ref().unwrap().to_string(),
            max_balance: pending.compliance_config.max_balance,
        })?,
        funds: vec![],
        label: format!("MAX-BALANCE-{}", pending.asset_id),
    };
    Ok(Response::new()
        .add_submessage(SubMsg::reply_on_success(instantiate, REPLY_MAX_BALANCE))
        .add_attribute("token_deployed", token_addr))
}

fn handle_max_balance_reply(deps: DepsMut, msg: Reply) -> Result<Response, ContractError> {
    let address = extract_contract_address(&msg)?;
    let config = CONFIG.load(deps.storage)?;
    let mut pending = PENDING_DEPLOYMENT.load(deps.storage)?;
    pending.max_balance_module = Some(address);
    PENDING_DEPLOYMENT.save(deps.storage, &pending)?;
    let instantiate = WasmMsg::Instantiate {
        admin: Some(config.admin.to_string()),
        code_id: config.max_holders_module_code_id,
        msg: to_json_binary(&MaxHoldersInstantiateMsg {
            owner: pending.compliance_config.agent.to_string(),
            compliance_hub: pending.compliance_addr.as_ref().unwrap().to_string(),
            max_holders: pending.compliance_config.max_holders,
        })?,
        funds: vec![],
        label: format!("MAX-HOLDERS-{}", pending.asset_id),
    };
    Ok(Response::new().add_submessage(SubMsg::reply_on_success(instantiate, REPLY_MAX_HOLDERS)))
}

fn handle_max_holders_reply(deps: DepsMut, msg: Reply) -> Result<Response, ContractError> {
    let address = extract_contract_address(&msg)?;
    let config = CONFIG.load(deps.storage)?;
    let mut pending = PENDING_DEPLOYMENT.load(deps.storage)?;
    pending.max_holders_module = Some(address);
    PENDING_DEPLOYMENT.save(deps.storage, &pending)?;
    let instantiate = WasmMsg::Instantiate {
        admin: Some(config.admin.to_string()),
        code_id: config.time_lock_module_code_id,
        msg: to_json_binary(&TimeLockInstantiateMsg {
            owner: pending.compliance_config.agent.to_string(),
            compliance_hub: pending.compliance_addr.as_ref().unwrap().to_string(),
            unlock_time: pending.compliance_config.unlock_time,
        })?,
        funds: vec![],
        label: format!("TIME-LOCK-{}", pending.asset_id),
    };
    Ok(Response::new().add_submessage(SubMsg::reply_on_success(instantiate, REPLY_TIME_LOCK)))
}

fn handle_time_lock_reply(deps: DepsMut, msg: Reply) -> Result<Response, ContractError> {
    let address = extract_contract_address(&msg)?;
    let config = CONFIG.load(deps.storage)?;
    let mut pending = PENDING_DEPLOYMENT.load(deps.storage)?;
    pending.time_lock_module = Some(address);
    PENDING_DEPLOYMENT.save(deps.storage, &pending)?;
    let instantiate = WasmMsg::Instantiate {
        admin: Some(config.admin.to_string()),
        code_id: config.transfer_window_module_code_id,
        msg: to_json_binary(&TransferWindowInstantiateMsg {
            owner: pending.compliance_config.agent.to_string(),
            compliance_hub: pending.compliance_addr.as_ref().unwrap().to_string(),
            open: pending.compliance_config.transfer_window_open,
        })?,
        funds: vec![],
        label: format!("TRANSFER-WINDOW-{}", pending.asset_id),
    };
    Ok(
        Response::new()
            .add_submessage(SubMsg::reply_on_success(instantiate, REPLY_TRANSFER_WINDOW)),
    )
}

fn handle_transfer_window_reply(deps: DepsMut, msg: Reply) -> Result<Response, ContractError> {
    let address = extract_contract_address(&msg)?;
    let config = CONFIG.load(deps.storage)?;
    let mut pending = PENDING_DEPLOYMENT.load(deps.storage)?;
    pending.transfer_window_module = Some(address);
    PENDING_DEPLOYMENT.save(deps.storage, &pending)?;
    let instantiate = WasmMsg::Instantiate {
        admin: Some(config.admin.to_string()),
        code_id: config.conditional_transfer_module_code_id,
        msg: to_json_binary(&ConditionalTransferInstantiateMsg {
            owner: pending.compliance_config.agent.to_string(),
            compliance_hub: pending.compliance_addr.as_ref().unwrap().to_string(),
        })?,
        funds: vec![],
        label: format!("CONDITIONAL-TRANSFER-{}", pending.asset_id),
    };
    Ok(Response::new().add_submessage(SubMsg::reply_on_success(
        instantiate,
        REPLY_CONDITIONAL_TRANSFER,
    )))
}

fn handle_conditional_transfer_reply(deps: DepsMut, msg: Reply) -> Result<Response, ContractError> {
    let address = extract_contract_address(&msg)?;
    let mut pending = PENDING_DEPLOYMENT.load(deps.storage)?;
    pending.conditional_transfer_module = Some(address);
    let token_addr = pending.token_addr.clone().unwrap();
    let compliance_addr = pending.compliance_addr.clone().unwrap();
    let token_info = TokenInfo {
        asset_id: pending.asset_id,
        compliance_active: pending.activate_compliance,
        contract_address: token_addr.clone(),
        name: pending.name.clone(),
        symbol: pending.symbol.clone(),
        reference_id: pending.reference_id.clone(),
        description: pending.description.clone(),
        legal_owner: pending.legal_owner.clone(),
        metadata: pending.metadata.clone(),
        deployed_at: pending.deployed_at,
        identity_registry: pending.ir_addr.clone().unwrap(),
        trusted_issuers_registry: pending.tir_addr.clone().unwrap(),
        claim_topics_registry: pending.ctr_addr.clone().unwrap(),
        compliance: compliance_addr.clone(),
        compliance_agent: pending.compliance_config.agent.clone(),
        max_balance_module: pending.max_balance_module.clone().unwrap(),
        max_holders_module: pending.max_holders_module.clone().unwrap(),
        time_lock_module: pending.time_lock_module.clone().unwrap(),
        transfer_window_module: pending.transfer_window_module.clone().unwrap(),
        conditional_transfer_module: pending.conditional_transfer_module.clone().unwrap(),
    };
    TOKENS.save(deps.storage, pending.asset_id, &token_info)?;
    TOKEN_TO_ASSET.save(deps.storage, &token_addr, &pending.asset_id)?;

    let mut messages: Vec<WasmMsg> = vec![];
    if pending.activate_compliance {
        messages.push(WasmMsg::Execute {
            contract_addr: compliance_addr.to_string(),
            msg: to_json_binary(&ComplianceExecuteMsg::BindToken {
                token: token_addr.to_string(),
            })?,
            funds: vec![],
        });
        let candidates = [
            (
                pending.compliance_config.max_balance_enabled,
                pending.max_balance_module.as_ref().unwrap(),
                "max_balance_module",
            ),
            (
                pending.compliance_config.max_holders_enabled,
                pending.max_holders_module.as_ref().unwrap(),
                "max_holders_module",
            ),
            (
                pending.compliance_config.time_lock_enabled,
                pending.time_lock_module.as_ref().unwrap(),
                "time_lock_module",
            ),
            (
                pending.compliance_config.transfer_window_enabled,
                pending.transfer_window_module.as_ref().unwrap(),
                "transfer_window_module",
            ),
            (
                pending.compliance_config.conditional_transfer_enabled,
                pending.conditional_transfer_module.as_ref().unwrap(),
                "conditional_transfer_module",
            ),
        ];
        for (enabled, module, name) in candidates {
            if enabled {
                messages.push(WasmMsg::Execute {
                    contract_addr: compliance_addr.to_string(),
                    msg: to_json_binary(&ComplianceExecuteMsg::AddModule {
                        module: module.to_string(),
                        name: name.to_string(),
                    })?,
                    funds: vec![],
                });
            }
        }
        messages.push(WasmMsg::Execute {
            contract_addr: compliance_addr.to_string(),
            msg: to_json_binary(&ComplianceExecuteMsg::SetAllowedCountries {
                countries: pending.compliance_config.allowed_countries.clone(),
            })?,
            funds: vec![],
        });
    }
    messages.push(WasmMsg::Execute {
        contract_addr: compliance_addr.to_string(),
        msg: to_json_binary(&ComplianceExecuteMsg::UpdateOwner {
            owner: pending.compliance_config.agent.to_string(),
        })?,
        funds: vec![],
    });
    PENDING_DEPLOYMENT.remove(deps.storage);
    Ok(Response::new()
        .add_messages(messages)
        .add_attribute("suite_ready", token_addr)
        .add_attribute("compliance_active", pending.activate_compliance.to_string())
        .add_attribute("compliance_agent", pending.compliance_config.agent)
        .add_attribute("asset_id", pending.asset_id.to_string()))
}

fn execute_update_config(
    deps: DepsMut,
    info: MessageInfo,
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
) -> Result<Response, ContractError> {
    let mut config = CONFIG.load(deps.storage)?;

    if info.sender != config.admin {
        return Err(ContractError::Unauthorized {});
    }

    if let Some(code_id) = token_code_id {
        config.token_code_id = code_id;
    }
    if let Some(code_id) = ctr_code_id {
        config.ctr_code_id = code_id;
    }
    if let Some(code_id) = tir_code_id {
        config.tir_code_id = code_id;
    }
    if let Some(code_id) = compliance_code_id {
        config.compliance_code_id = code_id;
    }
    if let Some(code_id) = ir_code_id {
        config.ir_code_id = code_id;
    }
    if let Some(irs) = identity_registry_storage {
        config.identity_registry_storage = deps.api.addr_validate(&irs)?;
    }
    if let Some(code_id) = onchainid_code_id {
        config.onchainid_code_id = code_id;
    }
    if let Some(code_id) = max_balance_module_code_id {
        config.max_balance_module_code_id = code_id;
    }
    if let Some(code_id) = max_holders_module_code_id {
        config.max_holders_module_code_id = code_id;
    }
    if let Some(code_id) = time_lock_module_code_id {
        config.time_lock_module_code_id = code_id;
    }
    if let Some(code_id) = transfer_window_module_code_id {
        config.transfer_window_module_code_id = code_id;
    }
    if let Some(code_id) = conditional_transfer_module_code_id {
        config.conditional_transfer_module_code_id = code_id;
    }
    if let Some(owner) = default_owner {
        config.default_owner = deps.api.addr_validate(&owner)?;
    }
    if let Some(issuer) = default_issuer {
        config.default_issuer = deps.api.addr_validate(&issuer)?;
    }
    if let Some(controller) = default_controller {
        config.default_controller = deps.api.addr_validate(&controller)?;
    }

    CONFIG.save(deps.storage, &config)?;

    Ok(Response::new().add_attribute("method", "update_config"))
}

fn execute_update_admin(
    deps: DepsMut,
    info: MessageInfo,
    new_admin: String,
) -> Result<Response, ContractError> {
    let mut config = CONFIG.load(deps.storage)?;

    if info.sender != config.admin {
        return Err(ContractError::Unauthorized {});
    }

    config.admin = deps.api.addr_validate(&new_admin)?;
    CONFIG.save(deps.storage, &config)?;

    Ok(Response::new()
        .add_attribute("method", "update_admin")
        .add_attribute("new_admin", new_admin))
}

#[entry_point]
pub fn query(deps: Deps, _env: Env, msg: QueryMsg) -> StdResult<Binary> {
    match msg {
        QueryMsg::Config {} => to_json_binary(&query_config(deps)?),
        QueryMsg::Token { asset_id } => to_json_binary(&query_token(deps, asset_id)?),
        QueryMsg::AllTokens { start_after, limit } => {
            to_json_binary(&query_all_tokens(deps, start_after, limit)?)
        }
        QueryMsg::AssetIdByContract { contract } => {
            to_json_binary(&query_asset_id_by_contract(deps, contract)?)
        }
    }
}

fn query_config(deps: Deps) -> StdResult<ConfigResponse> {
    let config = CONFIG.load(deps.storage)?;
    Ok(ConfigResponse {
        admin: config.admin.to_string(),
        token_code_id: config.token_code_id,
        ctr_code_id: config.ctr_code_id,
        tir_code_id: config.tir_code_id,
        compliance_code_id: config.compliance_code_id,
        ir_code_id: config.ir_code_id,
        identity_registry_storage: config.identity_registry_storage.to_string(),
        onchainid_code_id: config.onchainid_code_id,
        max_balance_module_code_id: config.max_balance_module_code_id,
        max_holders_module_code_id: config.max_holders_module_code_id,
        time_lock_module_code_id: config.time_lock_module_code_id,
        transfer_window_module_code_id: config.transfer_window_module_code_id,
        conditional_transfer_module_code_id: config.conditional_transfer_module_code_id,
        default_owner: config.default_owner.to_string(),
        default_issuer: config.default_issuer.to_string(),
        default_controller: config.default_controller.to_string(),
    })
}

fn token_response(token: TokenInfo) -> TokenInfoResponse {
    TokenInfoResponse {
        asset_id: token.asset_id,
        compliance_active: token.compliance_active,
        contract_address: token.contract_address.to_string(),
        name: token.name,
        symbol: token.symbol,
        reference_id: token.reference_id,
        description: token.description,
        legal_owner: token.legal_owner.to_string(),
        metadata: token.metadata,
        deployed_at: token.deployed_at,
        identity_registry: token.identity_registry.to_string(),
        trusted_issuers_registry: token.trusted_issuers_registry.to_string(),
        claim_topics_registry: token.claim_topics_registry.to_string(),
        compliance: token.compliance.to_string(),
        compliance_agent: token.compliance_agent.to_string(),
        max_balance_module: token.max_balance_module.to_string(),
        max_holders_module: token.max_holders_module.to_string(),
        time_lock_module: token.time_lock_module.to_string(),
        transfer_window_module: token.transfer_window_module.to_string(),
        conditional_transfer_module: token.conditional_transfer_module.to_string(),
    }
}

fn query_token(deps: Deps, asset_id: u64) -> StdResult<TokenInfoResponse> {
    TOKENS.load(deps.storage, asset_id).map(token_response)
}

fn query_all_tokens(
    deps: Deps,
    start_after: Option<u64>,
    limit: Option<u32>,
) -> StdResult<AllTokensResponse> {
    let start = start_after.map(|id| id + 1).unwrap_or(1);
    let limit = limit.unwrap_or(30).min(100) as usize;
    let tokens = TOKENS
        .range(deps.storage, None, None, Order::Ascending)
        .filter_map(|item| match item {
            Ok((id, token)) if id >= start => Some(Ok(token_response(token))),
            Ok(_) => None,
            Err(error) => Some(Err(error)),
        })
        .take(limit)
        .collect::<StdResult<Vec<_>>>()?;
    Ok(AllTokensResponse { tokens })
}

fn query_asset_id_by_contract(deps: Deps, contract: String) -> StdResult<AssetIdResponse> {
    let contract_addr = deps.api.addr_validate(&contract)?;
    let asset_id = TOKEN_TO_ASSET.load(deps.storage, &contract_addr)?;
    Ok(AssetIdResponse { asset_id })
}

#[entry_point]
pub fn migrate(deps: DepsMut, _env: Env, _msg: MigrateMsg) -> Result<Response, ContractError> {
    set_contract_version(deps.storage, CONTRACT_NAME, CONTRACT_VERSION)?;
    Ok(Response::new().add_attribute("method", "migrate"))
}

#[derive(serde::Serialize, serde::Deserialize)]
struct CtrInstantiateMsg {
    pub owner: String,
    pub required_topics: Vec<u32>,
}

#[derive(serde::Serialize, serde::Deserialize)]
struct TirInstantiateMsg {
    pub owner: String,
    pub initial_issuers: Vec<TirInitialIssuer>,
}

#[derive(serde::Serialize, serde::Deserialize)]
struct TirInitialIssuer {
    pub issuer: String,
    pub topics: Vec<u32>,
}

#[allow(dead_code)]
#[derive(serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "snake_case")]
enum TirExecuteMsg {
    AddIssuer { issuer: String, topics: Vec<u32> },
}

#[derive(serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "snake_case")]
enum ComplianceExecuteMsg {
    BindToken { token: String },
    AddModule { module: String, name: String },
    SetAllowedCountries { countries: Option<Vec<String>> },
    UpdateOwner { owner: String },
}

#[derive(serde::Serialize, serde::Deserialize)]
struct MaxBalanceInstantiateMsg {
    owner: String,
    compliance_hub: String,
    max_balance: Option<Uint128>,
}
#[derive(serde::Serialize, serde::Deserialize)]
struct MaxHoldersInstantiateMsg {
    owner: String,
    compliance_hub: String,
    max_holders: Option<u32>,
}
#[derive(serde::Serialize, serde::Deserialize)]
struct TimeLockInstantiateMsg {
    owner: String,
    compliance_hub: String,
    unlock_time: Option<u64>,
}
#[derive(serde::Serialize, serde::Deserialize)]
struct TransferWindowInstantiateMsg {
    owner: String,
    compliance_hub: String,
    open: bool,
}
#[derive(serde::Serialize, serde::Deserialize)]
struct ConditionalTransferInstantiateMsg {
    owner: String,
    compliance_hub: String,
}

#[derive(serde::Serialize, serde::Deserialize)]
struct IrInstantiateMsg {
    pub owner: String,
    pub trusted_issuers: Option<String>,
    pub claim_topics: Option<String>,
    pub identity_storage: Option<String>,
}

// Note: IrsExecuteMsg kept for reference but binding is now done manually by owner
#[allow(dead_code)]
#[derive(serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "snake_case")]
enum IrsExecuteMsg {
    BindIdentityRegistry { registry: String },
}

#[derive(serde::Serialize, serde::Deserialize)]
struct ComplianceInstantiateMsg {
    pub owner: String,
    pub identity_registry: Option<String>,
}

#[derive(serde::Serialize, serde::Deserialize)]
struct TokenInstantiateMsg {
    pub name: String,
    pub symbol: String,
    pub decimals: u8,
    pub initial_balances: Vec<InitialBalance>,
    pub issuer: String,
    pub controller: String,
    pub owner: String,
    pub cap: Option<Uint128>,
    pub minting_cap: Uint128, // SECURITY: Maximum tokens that can be minted
    pub require_kyc_for_transfer: Option<bool>,
    pub identity_registry: Option<String>,
    pub compliance: Option<String>,
}

#[derive(serde::Serialize, serde::Deserialize)]
struct InitialBalance {
    pub address: String,
    pub amount: Uint128,
}

#[cfg(test)]
mod security_tests {
    use super::*;
    use cosmwasm_std::testing::{message_info, mock_dependencies, mock_env};
    use cosmwasm_std::Uint128;

    fn factory_msg(api: &cosmwasm_std::testing::MockApi) -> InstantiateMsg {
        InstantiateMsg {
            token_code_id: 1,
            ctr_code_id: 2,
            tir_code_id: 3,
            compliance_code_id: 4,
            ir_code_id: 5,
            identity_registry_storage: api.addr_make("irs").to_string(),
            onchainid_code_id: 6,
            max_balance_module_code_id: 7,
            max_holders_module_code_id: 8,
            time_lock_module_code_id: 9,
            transfer_window_module_code_id: 10,
            conditional_transfer_module_code_id: 11,
            default_owner: api.addr_make("default_owner").to_string(),
            default_issuer: api.addr_make("default_issuer").to_string(),
            default_controller: api.addr_make("default_controller").to_string(),
        }
    }

    fn compliance_config(agent: &Addr) -> crate::msg::ComplianceDeploymentConfig {
        crate::msg::ComplianceDeploymentConfig {
            agent: agent.to_string(),
            allowed_countries: Some(vec!["586".into()]),
            max_balance_enabled: true,
            max_balance: Some(Uint128::new(100_000)),
            max_holders_enabled: true,
            max_holders: Some(100),
            time_lock_enabled: false,
            unlock_time: None,
            transfer_window_enabled: false,
            transfer_window_open: true,
            conditional_transfer_enabled: false,
        }
    }

    #[test]
    fn create_token_preserves_per_suite_roles_and_issuer_policy() {
        let mut deps = mock_dependencies();
        let api = cosmwasm_std::testing::MockApi::default();
        let admin = api.addr_make("admin");
        let owner = api.addr_make("owner");
        let issuer = api.addr_make("issuer");
        let controller = api.addr_make("controller");
        let kyc = api.addr_make("kyc");

        instantiate(
            deps.as_mut(),
            mock_env(),
            message_info(&admin, &[]),
            factory_msg(&api),
        )
        .unwrap();

        execute(
            deps.as_mut(),
            mock_env(),
            message_info(&admin, &[]),
            ExecuteMsg::CreateToken {
                reference_id: "ASSET-1".into(),
                name: "Asset One".into(),
                symbol: "AONE".into(),
                decimals: 6,
                description: "test".into(),
                legal_owner: owner.to_string(),
                owner: Some(owner.to_string()),
                issuer: Some(issuer.to_string()),
                controller: Some(controller.to_string()),
                compliance_config: compliance_config(&controller),
                metadata: None,
                initial_supply: None,
                initial_holder: None,
                minting_cap: Uint128::new(1_000_000),
                claim_details: crate::msg::ClaimDetails {
                    claim_topics: vec![1, 2],
                    issuers: vec![kyc.to_string()],
                    issuer_claims: vec![vec![1, 2]],
                },
                activate_compliance: Some(false),
            },
        )
        .unwrap();

        let pending = PENDING_DEPLOYMENT.load(&deps.storage).unwrap();
        assert_eq!(pending.owner, owner);
        assert_eq!(pending.issuer, issuer);
        assert_eq!(pending.controller, controller);
        assert_eq!(pending.claim_details.issuers, vec![kyc.to_string()]);
        assert_eq!(pending.claim_details.issuer_claims, vec![vec![1, 2]]);
        assert!(!pending.activate_compliance);
    }

    #[test]
    fn create_token_rejects_mismatched_issuer_policy() {
        let mut deps = mock_dependencies();
        let api = cosmwasm_std::testing::MockApi::default();
        let admin = api.addr_make("admin");
        let owner = api.addr_make("owner");
        let kyc = api.addr_make("kyc");

        instantiate(
            deps.as_mut(),
            mock_env(),
            message_info(&admin, &[]),
            factory_msg(&api),
        )
        .unwrap();

        let result = execute(
            deps.as_mut(),
            mock_env(),
            message_info(&admin, &[]),
            ExecuteMsg::CreateToken {
                reference_id: "ASSET-1".into(),
                name: "Asset One".into(),
                symbol: "AONE".into(),
                decimals: 6,
                description: "test".into(),
                legal_owner: owner.to_string(),
                owner: Some(owner.to_string()),
                issuer: Some(owner.to_string()),
                controller: Some(owner.to_string()),
                compliance_config: compliance_config(&owner),
                metadata: None,
                initial_supply: None,
                initial_holder: None,
                minting_cap: Uint128::new(1_000_000),
                claim_details: crate::msg::ClaimDetails {
                    claim_topics: vec![1],
                    issuers: vec![kyc.to_string()],
                    issuer_claims: vec![],
                },
                activate_compliance: None,
            },
        );
        assert!(result.is_err());
    }
}
