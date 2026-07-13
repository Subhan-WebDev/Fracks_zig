//! Compliance Contract
//!
//! This contract enforces compliance rules for token transfers including
//! per-address limits and country-based restrictions using the identity registry.
//! Now supports modular compliance architecture per ERC-3643 T-REX standard.

use cosmwasm_std::{
    entry_point, to_json_binary, Addr, Binary, Deps, DepsMut, Env, MessageInfo, Response,
    StdResult, Uint128, WasmMsg,
};
use cw2::set_contract_version;

use crate::error::ContractError;
use crate::module::{ModuleCanTransferResponse, ModuleExecuteMsg, ModuleQueryMsg};
use crate::msg::*;
use crate::state::*;

const CONTRACT_NAME: &str = "crates.io:compliance-contract-cw";
const CONTRACT_VERSION: &str = env!("CARGO_PKG_VERSION");

#[entry_point]
pub fn instantiate(
    deps: DepsMut,
    _env: Env,
    info: MessageInfo,
    msg: InstantiateMsg,
) -> Result<Response, ContractError> {
    set_contract_version(deps.storage, CONTRACT_NAME, CONTRACT_VERSION)?;
    let owner = deps.api.addr_validate(&msg.owner)?;
    OWNER.save(deps.storage, &owner)?;
    DEPLOYER.save(deps.storage, &info.sender)?;
    BOUND_TOKEN.save(deps.storage, &None)?;
    let ir = msg
        .identity_registry
        .map(|s| deps.api.addr_validate(&s))
        .transpose()?;
    IDENTITY_REGISTRY_ADDR.save(deps.storage, &ir)?;
    ALLOWED_COUNTRIES.save(deps.storage, &None)?;
    Ok(Response::new()
        .add_attribute("method", "instantiate")
        .add_attribute("owner", info.sender))
}

#[entry_point]
pub fn execute(
    deps: DepsMut,
    _env: Env,
    info: MessageInfo,
    msg: ExecuteMsg,
) -> Result<Response, ContractError> {
    match msg {
        ExecuteMsg::BindToken { token } => {
            only_owner_or_deployer(deps.as_ref(), &info)?;
            let token = deps.api.addr_validate(&token)?;
            BOUND_TOKEN.save(deps.storage, &Some(token.clone()))?;
            Ok(Response::new()
                .add_attribute("action", "bind_token")
                .add_attribute("token", token))
        }
        ExecuteMsg::UnbindToken {} => {
            only_owner(deps.as_ref(), &info)?;
            BOUND_TOKEN.save(deps.storage, &None)?;
            Ok(Response::new().add_attribute("action", "unbind_token"))
        }

        // Module management
        ExecuteMsg::AddModule { module, name } => {
            only_owner(deps.as_ref(), &info)?;
            execute_add_module(deps, module, name)
        }
        ExecuteMsg::RemoveModule { module } => {
            only_owner(deps.as_ref(), &info)?;
            execute_remove_module(deps, module)
        }

        // Legacy compliance rules
        ExecuteMsg::SetPerAddressLimit { address, limit } => {
            only_owner(deps.as_ref(), &info)?;
            let addr = deps.api.addr_validate(&address)?;
            PER_ADDR_LIMIT.save(deps.storage, &addr, &limit)?;
            Ok(Response::new()
                .add_attribute("action", "set_per_address_limit")
                .add_attribute("address", address))
        }
        ExecuteMsg::SetAllowedCountries { countries } => {
            only_owner(deps.as_ref(), &info)?;
            let countries = match countries {
                Some(values) => {
                    let mut seen = std::collections::BTreeSet::new();
                    let mut normalized = Vec::with_capacity(values.len());
                    for value in values {
                        let code: u16 = value.parse().map_err(|_| ContractError::CustomError {
                            msg: "country codes must be ISO-3166 numeric strings".to_string(),
                        })?;
                        if code == 0 || code > 999 {
                            return Err(ContractError::CustomError {
                                msg: "country code must be between 001 and 999".to_string(),
                            });
                        }
                        let canonical = code.to_string();
                        if seen.insert(canonical.clone()) {
                            normalized.push(canonical);
                        }
                    }
                    Some(normalized)
                }
                None => None,
            };
            ALLOWED_COUNTRIES.save(deps.storage, &countries)?;
            Ok(Response::new().add_attribute("action", "set_allowed_countries"))
        }

        // TREX callback functions
        ExecuteMsg::Transferred { from, to, amount } => {
            only_bound_token(deps.as_ref(), &info)?;
            execute_transferred(deps, from, to, amount)
        }
        ExecuteMsg::Created { to, amount } => {
            only_bound_token(deps.as_ref(), &info)?;
            execute_created(deps, to, amount)
        }
        ExecuteMsg::Destroyed { from, amount } => {
            only_bound_token(deps.as_ref(), &info)?;
            execute_destroyed(deps, from, amount)
        }

        // Configuration
        ExecuteMsg::SetIdentityRegistry { addr } => {
            only_owner(deps.as_ref(), &info)?;
            let parsed = addr.map(|s| deps.api.addr_validate(&s)).transpose()?;
            IDENTITY_REGISTRY_ADDR.save(deps.storage, &parsed)?;
            Ok(Response::new().add_attribute("action", "set_identity_registry"))
        }
        ExecuteMsg::UpdateOwner { owner } => {
            only_owner(deps.as_ref(), &info)?;
            let o = deps.api.addr_validate(&owner)?;
            OWNER.save(deps.storage, &o)?;
            Ok(Response::new()
                .add_attribute("action", "update_owner")
                .add_attribute("owner", owner))
        }
    }
}

#[entry_point]
pub fn query(deps: Deps, _env: Env, msg: QueryMsg) -> StdResult<Binary> {
    match msg {
        QueryMsg::CanTransfer {
            token,
            from,
            to,
            amount,
        } => to_json_binary(&query_can_transfer(deps, token, from, to, amount)?),
        QueryMsg::CanMint { token, to, amount } => {
            to_json_binary(&query_can_mint(deps, token, to, amount)?)
        }
        QueryMsg::IsTokenBound { token } => {
            let token = deps.api.addr_validate(&token)?;
            to_json_binary(&(BOUND_TOKEN.load(deps.storage)? == Some(token)))
        }
        QueryMsg::Config {} => to_json_binary(&query_config(deps)?),
        QueryMsg::Modules {} => to_json_binary(&query_modules(deps)?),
        QueryMsg::ModuleInfo { module } => to_json_binary(&query_module_info(deps, module)?),
    }
}

fn query_can_mint(
    deps: Deps,
    token: String,
    to: String,
    amount: Uint128,
) -> StdResult<CanTransferResponse> {
    let token_addr = deps.api.addr_validate(&token)?;
    let bound = BOUND_TOKEN.load(deps.storage)?;
    if bound.as_ref() != Some(&token_addr) {
        return Ok(CanTransferResponse {
            allowed: false,
            reason: Some("token is not bound to this compliance contract".to_string()),
        });
    }

    let to_addr = deps.api.addr_validate(&to)?;

    // A mint has no sender. Apply recipient-specific limits to the recipient.
    if let Some(limit) = PER_ADDR_LIMIT.may_load(deps.storage, &to_addr)?.flatten() {
        if amount > limit {
            return Ok(CanTransferResponse {
                allowed: false,
                reason: Some("amount exceeds per-address limit".to_string()),
            });
        }
    }

    // Country policy must protect minting as well as transfers. Only the recipient
    // is evaluated because new tokens do not have a source wallet.
    if let Some(list) = ALLOWED_COUNTRIES.load(deps.storage)? {
        let ir = match IDENTITY_REGISTRY_ADDR.may_load(deps.storage)?.flatten() {
            Some(ir) => ir,
            None => {
                return Ok(CanTransferResponse {
                    allowed: false,
                    reason: Some("identity registry is not configured".to_string()),
                })
            }
        };
        let country = query_country(deps, &ir, &to_addr)?;
        match country {
            Some(country) if list.contains(&country) => {}
            Some(_) => {
                return Ok(CanTransferResponse {
                    allowed: false,
                    reason: Some("country not allowed".to_string()),
                })
            }
            None => {
                return Ok(CanTransferResponse {
                    allowed: false,
                    reason: Some("missing country info".to_string()),
                })
            }
        }
    }

    let modules: Vec<_> = MODULES
        .keys(deps.storage, None, None, cosmwasm_std::Order::Ascending)
        .collect::<StdResult<Vec<_>>>()?;
    for module_addr in modules {
        let resp: ModuleCanTransferResponse = deps.querier.query_wasm_smart(
            module_addr.to_string(),
            &ModuleQueryMsg::CanMint {
                to: to.clone(),
                amount,
            },
        )?;
        if !resp.allowed {
            return Ok(CanTransferResponse {
                allowed: false,
                reason: resp
                    .reason
                    .or_else(|| Some(format!("mint denied by module {}", module_addr))),
            });
        }
    }

    Ok(CanTransferResponse {
        allowed: true,
        reason: None,
    })
}

fn query_can_transfer(
    deps: Deps,
    token: String,
    from: String,
    to: String,
    amount: Uint128,
) -> StdResult<CanTransferResponse> {
    let token_addr = deps.api.addr_validate(&token)?;
    let bound = BOUND_TOKEN.load(deps.storage)?;
    if bound.as_ref() != Some(&token_addr) {
        return Ok(CanTransferResponse {
            allowed: false,
            reason: Some("token is not bound to this compliance contract".to_string()),
        });
    }

    let from_addr = deps.api.addr_validate(&from)?;
    let to_addr = deps.api.addr_validate(&to)?;

    // Per-address limit check for sender
    if let Some(limit) = PER_ADDR_LIMIT.may_load(deps.storage, &from_addr)?.flatten() {
        if amount > limit {
            return Ok(CanTransferResponse {
                allowed: false,
                reason: Some("amount exceeds per-address limit".to_string()),
            });
        }
    }

    // Country whitelist check using IR if configured
    let allowed_countries = ALLOWED_COUNTRIES.load(deps.storage)?;
    if let Some(list) = allowed_countries {
        if let Some(ir) = IDENTITY_REGISTRY_ADDR.may_load(deps.storage)?.flatten() {
            let from_country: Option<String> = query_country(deps, &ir, &from_addr)?;
            let to_country: Option<String> = query_country(deps, &ir, &to_addr)?;
            if from_country.is_none() || to_country.is_none() {
                return Ok(CanTransferResponse {
                    allowed: false,
                    reason: Some("missing country info".to_string()),
                });
            }
            let fc = from_country.unwrap();
            let tc = to_country.unwrap();
            if !list.contains(&fc) || !list.contains(&tc) {
                return Ok(CanTransferResponse {
                    allowed: false,
                    reason: Some("country not allowed".to_string()),
                });
            }
        } else {
            return Ok(CanTransferResponse {
                allowed: false,
                reason: Some("identity registry is not configured".to_string()),
            });
        }
    }

    // NEW: consult every registered compliance module — first denial wins
    let modules: Vec<_> = MODULES
        .keys(deps.storage, None, None, cosmwasm_std::Order::Ascending)
        .collect::<StdResult<Vec<_>>>()?;

    for module_addr in modules {
        let resp: ModuleCanTransferResponse = deps.querier.query_wasm_smart(
            module_addr.to_string(),
            &ModuleQueryMsg::CanTransfer {
                from: from.clone(),
                to: to.clone(),
                amount,
            },
        )?;
        if !resp.allowed {
            return Ok(CanTransferResponse {
                allowed: false,
                reason: resp
                    .reason
                    .or_else(|| Some(format!("denied by module {}", module_addr))),
            });
        }
    }

    Ok(CanTransferResponse {
        allowed: true,
        reason: None,
    })
}

fn query_config(deps: Deps) -> StdResult<ConfigResponse> {
    let owner = OWNER.load(deps.storage)?;
    let ir = IDENTITY_REGISTRY_ADDR
        .may_load(deps.storage)?
        .flatten()
        .map(|a| a.to_string());
    let bound_token = BOUND_TOKEN.load(deps.storage)?.map(|a| a.to_string());
    let allowed = ALLOWED_COUNTRIES.load(deps.storage)?;
    let module_count = MODULES
        .keys(deps.storage, None, None, cosmwasm_std::Order::Ascending)
        .count() as u32;
    Ok(ConfigResponse {
        owner: owner.to_string(),
        identity_registry: ir,
        bound_token,
        allowed_countries: allowed,
        module_count,
    })
}

fn query_country(deps: Deps, ir: &Addr, wallet: &Addr) -> StdResult<Option<String>> {
    // Use the IR Identity query to get country
    #[derive(serde::Serialize)]
    #[serde(rename_all = "snake_case")]
    enum IrQuery<'a> {
        Identity { wallet: &'a str },
    }

    #[derive(serde::Deserialize)]
    struct IdentityResp {
        country: Option<String>,
    }

    let resp: IdentityResp = deps.querier.query_wasm_smart(
        ir.clone(),
        &IrQuery::Identity {
            wallet: wallet.as_str(),
        },
    )?;
    Ok(resp.country)
}

fn only_owner(deps: Deps, info: &MessageInfo) -> Result<(), ContractError> {
    let owner = OWNER.load(deps.storage)?;
    if info.sender != owner {
        return Err(ContractError::Unauthorized {});
    }
    Ok(())
}

fn only_owner_or_deployer(deps: Deps, info: &MessageInfo) -> Result<(), ContractError> {
    let owner = OWNER.load(deps.storage)?;
    let deployer = DEPLOYER.load(deps.storage)?;
    if info.sender != owner && info.sender != deployer {
        return Err(ContractError::Unauthorized {});
    }
    Ok(())
}

fn only_bound_token(deps: Deps, info: &MessageInfo) -> Result<(), ContractError> {
    if BOUND_TOKEN.load(deps.storage)?.as_ref() != Some(&info.sender) {
        return Err(ContractError::Unauthorized {});
    }
    Ok(())
}

// Module management functions
fn execute_add_module(
    deps: DepsMut,
    module: String,
    name: String,
) -> Result<Response, ContractError> {
    let module_addr = deps.api.addr_validate(&module)?;

    let bound_token =
        BOUND_TOKEN
            .load(deps.storage)?
            .ok_or_else(|| ContractError::CustomError {
                msg: "bind the token before adding modules".to_string(),
            })?;
    #[derive(serde::Serialize)]
    #[serde(rename_all = "snake_case")]
    enum TokenQuery {
        TotalSupply {},
    }
    let total_supply: Uint128 = deps
        .querier
        .query_wasm_smart(bound_token, &TokenQuery::TotalSupply {})?;
    if !total_supply.is_zero() {
        return Err(ContractError::CustomError {
            msg: "modules must be attached before the first mint".to_string(),
        });
    }

    let declared: crate::module::ModuleInfoResponse = deps
        .querier
        .query_wasm_smart(module_addr.clone(), &ModuleQueryMsg::ModuleInfo {})?;
    if declared.name != name {
        return Err(ContractError::CustomError {
            msg: format!("module name mismatch: expected {}", declared.name),
        });
    }

    // Check if module already exists
    if MODULES.has(deps.storage, &module_addr) {
        return Err(ContractError::CustomError {
            msg: "Module already exists".to_string(),
        });
    }

    // Check if name is already taken
    if MODULE_NAMES.has(deps.storage, &name) {
        return Err(ContractError::CustomError {
            msg: "Module name already exists".to_string(),
        });
    }

    // Add module
    let module_info = crate::state::ModuleInfo { name: name.clone() };
    MODULES.save(deps.storage, &module_addr, &module_info)?;
    MODULE_NAMES.save(deps.storage, &name, &module_addr)?;

    Ok(Response::new()
        .add_attribute("action", "add_module")
        .add_attribute("module", module)
        .add_attribute("name", name))
}

fn execute_remove_module(deps: DepsMut, module: String) -> Result<Response, ContractError> {
    let module_addr = deps.api.addr_validate(&module)?;

    // Get module info to remove name mapping
    if let Some(module_info) = MODULES.may_load(deps.storage, &module_addr)? {
        MODULE_NAMES.remove(deps.storage, &module_info.name);
    }

    // Remove module
    MODULES.remove(deps.storage, &module_addr);

    Ok(Response::new()
        .add_attribute("action", "remove_module")
        .add_attribute("module", module))
}

// TREX callback functions
fn execute_transferred(
    deps: DepsMut,
    from: String,
    to: String,
    amount: Uint128,
) -> Result<Response, ContractError> {
    let mut response = Response::new()
        .add_attribute("action", "transferred")
        .add_attribute("from", from.clone())
        .add_attribute("to", to.clone())
        .add_attribute("amount", amount.to_string());

    // Call all modules
    let modules: Vec<_> = MODULES
        .keys(deps.storage, None, None, cosmwasm_std::Order::Ascending)
        .collect::<StdResult<_>>()?;

    for module_addr in modules {
        let msg = WasmMsg::Execute {
            contract_addr: module_addr.to_string(),
            msg: to_json_binary(&ModuleExecuteMsg::Transferred {
                from: from.clone(),
                to: to.clone(),
                amount,
            })?,
            funds: vec![],
        };
        response = response.add_message(msg);
    }

    Ok(response)
}

fn execute_created(deps: DepsMut, to: String, amount: Uint128) -> Result<Response, ContractError> {
    let mut response = Response::new()
        .add_attribute("action", "created")
        .add_attribute("to", to.clone())
        .add_attribute("amount", amount.to_string());

    // Call all modules
    let modules: Vec<_> = MODULES
        .keys(deps.storage, None, None, cosmwasm_std::Order::Ascending)
        .collect::<StdResult<_>>()?;

    for module_addr in modules {
        let msg = WasmMsg::Execute {
            contract_addr: module_addr.to_string(),
            msg: to_json_binary(&ModuleExecuteMsg::Created {
                to: to.clone(),
                amount,
            })?,
            funds: vec![],
        };
        response = response.add_message(msg);
    }

    Ok(response)
}

fn execute_destroyed(
    deps: DepsMut,
    from: String,
    amount: Uint128,
) -> Result<Response, ContractError> {
    let mut response = Response::new()
        .add_attribute("action", "destroyed")
        .add_attribute("from", from.clone())
        .add_attribute("amount", amount.to_string());

    // Call all modules
    let modules: Vec<_> = MODULES
        .keys(deps.storage, None, None, cosmwasm_std::Order::Ascending)
        .collect::<StdResult<_>>()?;

    for module_addr in modules {
        let msg = WasmMsg::Execute {
            contract_addr: module_addr.to_string(),
            msg: to_json_binary(&ModuleExecuteMsg::Destroyed {
                from: from.clone(),
                amount,
            })?,
            funds: vec![],
        };
        response = response.add_message(msg);
    }

    Ok(response)
}

// Query functions
fn query_modules(deps: Deps) -> StdResult<ModulesResponse> {
    let modules: StdResult<Vec<_>> = MODULES
        .range(deps.storage, None, None, cosmwasm_std::Order::Ascending)
        .map(|item| {
            let (addr, info) = item?;
            Ok(crate::msg::ModuleInfo {
                address: addr.to_string(),
                name: info.name,
            })
        })
        .collect();

    Ok(ModulesResponse { modules: modules? })
}

fn query_module_info(deps: Deps, module: String) -> StdResult<crate::msg::ModuleInfoResponse> {
    let module_addr = deps.api.addr_validate(&module)?;
    let info = MODULES.may_load(deps.storage, &module_addr)?;
    Ok(crate::msg::ModuleInfoResponse {
        info: info.map(|i| crate::msg::ModuleInfo {
            address: module,
            name: i.name,
        }),
    })
}

#[entry_point]
pub fn migrate(deps: DepsMut, _env: Env, _msg: MigrateMsg) -> Result<Response, ContractError> {
    set_contract_version(deps.storage, CONTRACT_NAME, CONTRACT_VERSION)?;
    Ok(Response::new().add_attribute("action", "migrate"))
}

#[cfg(test)]
mod security_tests {
    use super::*;
    use cosmwasm_std::testing::{message_info, mock_dependencies, mock_env};
    use cosmwasm_std::{ContractResult, SystemResult, WasmQuery};

    #[derive(serde::Serialize)]
    struct CountryResponse {
        country: Option<String>,
    }

    #[test]
    fn can_mint_rejects_recipient_outside_country_allowlist() {
        let mut deps = mock_dependencies();
        let api = cosmwasm_std::testing::MockApi::default();
        let owner = api.addr_make("owner");
        let ir = api.addr_make("ir");
        let token = api.addr_make("token");
        let investor = api.addr_make("investor");

        instantiate(
            deps.as_mut(),
            mock_env(),
            message_info(&owner, &[]),
            InstantiateMsg {
                owner: owner.to_string(),
                identity_registry: Some(ir.to_string()),
            },
        )
        .unwrap();
        execute(
            deps.as_mut(),
            mock_env(),
            message_info(&owner, &[]),
            ExecuteMsg::BindToken {
                token: token.to_string(),
            },
        )
        .unwrap();
        execute(
            deps.as_mut(),
            mock_env(),
            message_info(&owner, &[]),
            ExecuteMsg::SetAllowedCountries {
                countries: Some(vec!["586".to_string()]),
            },
        )
        .unwrap();

        deps.querier.update_wasm(move |query| match query {
            WasmQuery::Smart { .. } => SystemResult::Ok(ContractResult::Ok(
                to_json_binary(&CountryResponse {
                    country: Some("840".to_string()),
                })
                .unwrap(),
            )),
            _ => panic!("unexpected query"),
        });

        let response: CanTransferResponse = cosmwasm_std::from_json(
            query(
                deps.as_ref(),
                mock_env(),
                QueryMsg::CanMint {
                    token: token.to_string(),
                    to: investor.to_string(),
                    amount: Uint128::new(1),
                },
            )
            .unwrap(),
        )
        .unwrap();
        assert!(!response.allowed);
        assert_eq!(response.reason.as_deref(), Some("country not allowed"));
    }
}
