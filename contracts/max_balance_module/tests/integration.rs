use cosmwasm_std::{
    entry_point, to_json_binary, Addr, Binary, Deps, DepsMut, Empty, Env, MessageInfo, Response,
    StdResult, Uint128,
};
use cw_multi_test::{App, Contract, ContractWrapper, Executor};

use compliance_contract_cw as hub;
use max_balance_module as mb;
use transfer_window_module as tw;

fn hub_contract() -> Box<dyn Contract<cosmwasm_std::Empty>> {
    Box::new(ContractWrapper::new(
        hub::contract::execute,
        hub::contract::instantiate,
        hub::contract::query,
    ))
}
fn mb_contract() -> Box<dyn Contract<cosmwasm_std::Empty>> {
    Box::new(ContractWrapper::new(
        mb::contract::execute,
        mb::contract::instantiate,
        mb::contract::query,
    ))
}
#[derive(serde::Serialize, serde::Deserialize, Clone, Debug)]
#[serde(rename_all = "snake_case")]
enum MockTokenQuery {
    TotalSupply {},
}

#[entry_point]
fn mock_token_instantiate(
    _deps: DepsMut,
    _env: Env,
    _info: MessageInfo,
    _msg: Empty,
) -> StdResult<Response> {
    Ok(Response::new())
}

#[entry_point]
fn mock_token_execute(
    _deps: DepsMut,
    _env: Env,
    _info: MessageInfo,
    _msg: Empty,
) -> StdResult<Response> {
    Ok(Response::new())
}

#[entry_point]
fn mock_token_query(_deps: Deps, _env: Env, msg: MockTokenQuery) -> StdResult<Binary> {
    match msg {
        MockTokenQuery::TotalSupply {} => to_json_binary(&Uint128::zero()),
    }
}

fn token_contract() -> Box<dyn Contract<cosmwasm_std::Empty>> {
    Box::new(ContractWrapper::new(
        mock_token_execute,
        mock_token_instantiate,
        mock_token_query,
    ))
}

fn tw_contract() -> Box<dyn Contract<cosmwasm_std::Empty>> {
    Box::new(ContractWrapper::new(
        tw::contract::execute,
        tw::contract::instantiate,
        tw::contract::query,
    ))
}

#[test]
fn hub_consults_modules_end_to_end() {
    let mut app = App::default();
    let owner = app.api().addr_make("owner");
    let alice = app.api().addr_make("alice");
    let bob = app.api().addr_make("bob");
    let token_code = app.store_code(token_contract());
    let token = app
        .instantiate_contract(token_code, owner.clone(), &Empty {}, &[], "token", None)
        .unwrap();

    // 1. Deploy hub
    let hub_code = app.store_code(hub_contract());
    let hub_addr = app
        .instantiate_contract(
            hub_code,
            owner.clone(),
            &hub::msg::InstantiateMsg {
                owner: owner.to_string(),
                identity_registry: None,
            },
            &[],
            "hub",
            None,
        )
        .unwrap();

    app.execute_contract(
        owner.clone(),
        hub_addr.clone(),
        &hub::msg::ExecuteMsg::BindToken {
            token: token.to_string(),
        },
        &[],
    )
    .unwrap();

    // 2. Deploy transfer_window (closed) + max_balance (cap 100) modules bound to hub
    let tw_code = app.store_code(tw_contract());
    let tw_addr = app
        .instantiate_contract(
            tw_code,
            owner.clone(),
            &tw::msg::InstantiateMsg {
                owner: owner.to_string(),
                compliance_hub: hub_addr.to_string(),
                open: false,
            },
            &[],
            "tw",
            None,
        )
        .unwrap();

    let mb_code = app.store_code(mb_contract());
    let mb_addr = app
        .instantiate_contract(
            mb_code,
            owner.clone(),
            &mb::msg::InstantiateMsg {
                owner: owner.to_string(),
                compliance_hub: hub_addr.to_string(),
                max_balance: Some(Uint128::new(100)),
            },
            &[],
            "mb",
            None,
        )
        .unwrap();

    // 3. Register both modules on the hub
    for (addr, name) in [
        (&tw_addr, "transfer_window_module"),
        (&mb_addr, "max_balance_module"),
    ] {
        app.execute_contract(
            owner.clone(),
            hub_addr.clone(),
            &hub::msg::ExecuteMsg::AddModule {
                module: addr.to_string(),
                name: name.to_string(),
            },
            &[],
        )
        .unwrap();
    }

    let can = |app: &App, from: &Addr, to: &Addr, amount: u128| -> hub::msg::CanTransferResponse {
        app.wrap()
            .query_wasm_smart(
                hub_addr.clone(),
                &hub::msg::QueryMsg::CanTransfer {
                    token: token.to_string(),
                    from: from.to_string(),
                    to: to.to_string(),
                    amount: Uint128::new(amount),
                },
            )
            .unwrap()
    };

    // 4. Window closed -> hub must DENY (this is the patched path)
    let r = can(&app, &alice, &bob, 10);
    assert!(!r.allowed, "expected deny while window closed");
    assert!(r.reason.unwrap().contains("closed"));

    // 5. Open the window -> now the max_balance module governs
    app.execute_contract(
        owner.clone(),
        tw_addr.clone(),
        &tw::msg::ExecuteMsg::OpenWindow { closes_at: None },
        &[],
    )
    .unwrap();

    let r = can(&app, &alice, &bob, 10);
    assert!(r.allowed, "expected allow with window open and no balances");

    // 6. Simulate a mint of 80 to bob via hub callback -> hub fans out to modules
    app.execute_contract(
        token.clone(),
        hub_addr.clone(),
        &hub::msg::ExecuteMsg::Created {
            to: bob.to_string(),
            amount: Uint128::new(80),
        },
        &[],
    )
    .unwrap();

    // bob at 80/100: +30 must be denied, +20 allowed
    let r = can(&app, &alice, &bob, 30);
    assert!(!r.allowed, "expected deny: would exceed max balance");
    assert!(r.reason.unwrap().contains("max balance"));

    let r = can(&app, &alice, &bob, 20);
    assert!(r.allowed, "expected allow: exactly at cap");

    // 7. Module callback auth: direct (non-hub) callback to module must fail
    let err = app
        .execute_contract(
            alice.clone(),
            mb_addr.clone(),
            &mb::msg::ExecuteMsg::Created {
                to: bob.to_string(),
                amount: Uint128::new(1000),
            },
            &[],
        )
        .unwrap_err();
    assert!(format!("{err:?}").contains("Unauthorized"));
}
