module merak::assets_system;

use dubhe::dapp_service::DappStorage;
use merak::errors;
use merak::events;
use merak::storage;
use std::u256;

/// Create a new Merak asset.
///
/// When `is_transferable` is `false` (e.g. Soulbound points such as `Numeron Rewards`),
/// all user-to-user transfers AND all DEX pool/swap operations are blocked at the Move VM level.
/// Only the designated `owner` (issuer) may `mint` or `burn`.
public entry fun create_asset(
    ds: &mut DappStorage,
    name: vector<u8>,
    symbol: vector<u8>,
    description: vector<u8>,
    decimals: u8,
    icon_url: vector<u8>,
    owner: address,
    is_mintable: bool,
    is_burnable: bool,
    is_freezable: bool,
    is_transferable: bool,
    initial_supply: u256,
    recipient: address,
    ctx: &TxContext,
): address {
    errors::invalid_metadata(!name.is_empty() && !symbol.is_empty());
    let effective_owner = if (owner == @0x0) { ctx.sender() } else { owner };
    let asset_type = if (is_transferable) {
        storage::asset_type_standard()
    } else {
        storage::asset_type_soulbound()
    };
    let asset_id = do_create(
        ds,
        asset_type,
        effective_owner,
        name,
        symbol,
        description,
        decimals,
        icon_url,
        is_mintable,
        is_burnable,
        is_freezable,
        is_transferable,
    );
    if (initial_supply > 0) {
        let to = if (recipient == @0x0) { effective_owner } else { recipient };
        do_mint(ds, asset_id, to, initial_supply);
    };
    asset_id
}

/// Update asset display metadata (owner only).
public entry fun set_metadata(
    ds: &mut DappStorage,
    asset_id: address,
    name: vector<u8>,
    symbol: vector<u8>,
    description: vector<u8>,
    icon_url: vector<u8>,
    ctx: &TxContext,
) {
    errors::asset_not_found(storage::has_asset_metadata(ds, asset_id));
    let meta = storage::get_asset_metadata(ds, asset_id);
    errors::no_permission(storage::meta_owner(&meta) == ctx.sender());
    errors::invalid_metadata(!name.is_empty() && !symbol.is_empty());

    storage::set_asset_metadata(
        ds,
        asset_id,
        name,
        symbol,
        description,
        storage::meta_decimals(&meta),
        icon_url,
        storage::meta_owner(&meta),
        storage::meta_status(&meta),
        storage::meta_is_mintable(&meta),
        storage::meta_is_burnable(&meta),
        storage::meta_is_freezable(&meta),
        storage::meta_is_transferable(&meta),
        storage::meta_asset_type(&meta),
    );
}

/// Mint `amount` of `asset_id` to `to` (owner/issuer only).
public entry fun mint(
    ds: &mut DappStorage,
    asset_id: address,
    to: address,
    amount: u256,
    ctx: &TxContext,
) {
    errors::asset_not_found(storage::has_asset_metadata(ds, asset_id));
    let meta = storage::get_asset_metadata(ds, asset_id);
    errors::no_permission(storage::meta_owner(&meta) == ctx.sender());
    errors::asset_not_mintable(storage::meta_is_mintable(&meta));
    errors::zero_amount(amount > 0);
    do_mint(ds, asset_id, to, amount);
}

/// Burn `amount` of `asset_id` from `from` (owner/issuer only; supports Soulbound redemption).
public entry fun burn(
    ds: &mut DappStorage,
    asset_id: address,
    from: address,
    amount: u256,
    ctx: &TxContext,
) {
    errors::asset_not_found(storage::has_asset_metadata(ds, asset_id));
    let meta = storage::get_asset_metadata(ds, asset_id);
    errors::no_permission(storage::meta_owner(&meta) == ctx.sender());
    errors::asset_not_burnable(storage::meta_is_burnable(&meta));
    errors::zero_amount(amount > 0);
    do_burn(ds, asset_id, from, amount);
}

/// Transfer `amount` of `asset_id` from caller to `to`.
/// Aborts with `EAssetNotTransferable` for Soulbound assets (e.g. `Numeron Rewards`).
public entry fun transfer(
    ds: &mut DappStorage,
    asset_id: address,
    to: address,
    amount: u256,
    ctx: &TxContext,
) {
    errors::zero_amount(amount > 0);
    do_transfer(ds, asset_id, ctx.sender(), to, amount);
}

/// Transfer the caller's entire balance of `asset_id` to `to`.
public entry fun transfer_all(
    ds: &mut DappStorage,
    asset_id: address,
    to: address,
    ctx: &TxContext,
) {
    let from = ctx.sender();
    let balance = balance_of(ds, asset_id, from);
    errors::zero_amount(balance > 0);
    do_transfer(ds, asset_id, from, to, balance);
}

public entry fun freeze_asset(ds: &mut DappStorage, asset_id: address, ctx: &TxContext) {
    errors::asset_not_found(storage::has_asset_metadata(ds, asset_id));
    let meta = storage::get_asset_metadata(ds, asset_id);
    errors::no_permission(storage::meta_owner(&meta) == ctx.sender());
    errors::asset_not_freezable(storage::meta_is_freezable(&meta));
    let status = storage::asset_status_frozen();
    storage::set_asset_metadata(
        ds,
        asset_id,
        storage::meta_name(&meta),
        storage::meta_symbol(&meta),
        storage::meta_description(&meta),
        storage::meta_decimals(&meta),
        storage::meta_icon_url(&meta),
        storage::meta_owner(&meta),
        status,
        storage::meta_is_mintable(&meta),
        storage::meta_is_burnable(&meta),
        storage::meta_is_freezable(&meta),
        storage::meta_is_transferable(&meta),
        storage::meta_asset_type(&meta),
    );
    events::emit_asset_status_updated(asset_id, status);
}

public entry fun thaw_asset(ds: &mut DappStorage, asset_id: address, ctx: &TxContext) {
    errors::asset_not_found(storage::has_asset_metadata(ds, asset_id));
    let meta = storage::get_asset_metadata(ds, asset_id);
    errors::no_permission(storage::meta_owner(&meta) == ctx.sender());
    let status = storage::asset_status_liquid();
    storage::set_asset_metadata(
        ds,
        asset_id,
        storage::meta_name(&meta),
        storage::meta_symbol(&meta),
        storage::meta_description(&meta),
        storage::meta_decimals(&meta),
        storage::meta_icon_url(&meta),
        storage::meta_owner(&meta),
        status,
        storage::meta_is_mintable(&meta),
        storage::meta_is_burnable(&meta),
        storage::meta_is_freezable(&meta),
        storage::meta_is_transferable(&meta),
        storage::meta_asset_type(&meta),
    );
    events::emit_asset_status_updated(asset_id, status);
}

public entry fun freeze_address(
    ds: &mut DappStorage,
    asset_id: address,
    who: address,
    ctx: &TxContext,
) {
    errors::asset_not_found(storage::has_asset_metadata(ds, asset_id));
    let meta = storage::get_asset_metadata(ds, asset_id);
    errors::no_permission(storage::meta_owner(&meta) == ctx.sender());
    errors::asset_not_freezable(storage::meta_is_freezable(&meta));
    let (balance, _) = if (storage::has_asset_account(ds, asset_id, who)) {
        storage::get_asset_account(ds, asset_id, who)
    } else {
        (0, storage::account_status_liquid())
    };
    let status = storage::account_status_frozen();
    storage::set_asset_account(ds, asset_id, who, balance, status);
    events::emit_account_status_updated(asset_id, who, status);
}

public entry fun block_address(
    ds: &mut DappStorage,
    asset_id: address,
    who: address,
    ctx: &TxContext,
) {
    errors::asset_not_found(storage::has_asset_metadata(ds, asset_id));
    let meta = storage::get_asset_metadata(ds, asset_id);
    errors::no_permission(storage::meta_owner(&meta) == ctx.sender());
    let (balance, _) = if (storage::has_asset_account(ds, asset_id, who)) {
        storage::get_asset_account(ds, asset_id, who)
    } else {
        (0, storage::account_status_liquid())
    };
    let status = storage::account_status_blocked();
    storage::set_asset_account(ds, asset_id, who, balance, status);
    events::emit_account_status_updated(asset_id, who, status);
}

public entry fun thaw_address(
    ds: &mut DappStorage,
    asset_id: address,
    who: address,
    ctx: &TxContext,
) {
    errors::asset_not_found(storage::has_asset_metadata(ds, asset_id));
    let meta = storage::get_asset_metadata(ds, asset_id);
    errors::no_permission(storage::meta_owner(&meta) == ctx.sender());
    if (storage::has_asset_account(ds, asset_id, who)) {
        let (balance, _) = storage::get_asset_account(ds, asset_id, who);
        let status = storage::account_status_liquid();
        storage::set_asset_account(ds, asset_id, who, balance, status);
        events::emit_account_status_updated(asset_id, who, status);
    };
}

public entry fun transfer_ownership(
    ds: &mut DappStorage,
    asset_id: address,
    to: address,
    ctx: &TxContext,
) {
    errors::asset_not_found(storage::has_asset_metadata(ds, asset_id));
    errors::invalid_address(to != @0x0);
    let meta = storage::get_asset_metadata(ds, asset_id);
    errors::no_permission(storage::meta_owner(&meta) == ctx.sender());
    storage::set_asset_metadata(
        ds,
        asset_id,
        storage::meta_name(&meta),
        storage::meta_symbol(&meta),
        storage::meta_description(&meta),
        storage::meta_decimals(&meta),
        storage::meta_icon_url(&meta),
        to,
        storage::meta_status(&meta),
        storage::meta_is_mintable(&meta),
        storage::meta_is_burnable(&meta),
        storage::meta_is_freezable(&meta),
        storage::meta_is_transferable(&meta),
        storage::meta_asset_type(&meta),
    );
}

// ─── Package-internal primitives (shared with dex_system) ────────────────────

public(package) fun do_create(
    ds: &mut DappStorage,
    asset_type: u8,
    owner: address,
    name: vector<u8>,
    symbol: vector<u8>,
    description: vector<u8>,
    decimals: u8,
    icon_url: vector<u8>,
    is_mintable: bool,
    is_burnable: bool,
    is_freezable: bool,
    is_transferable: bool,
): address {
    let cfg = storage::get_config(ds);
    let index = storage::config_next_asset_id(&cfg);
    let asset_id = storage::asset_to_entity_id(&symbol, index);

    storage::set_asset_metadata(
        ds,
        asset_id,
        name,
        symbol,
        description,
        decimals,
        icon_url,
        owner,
        storage::asset_status_liquid(),
        is_mintable,
        is_burnable,
        is_freezable,
        is_transferable,
        asset_type,
    );
    storage::set_asset_index(ds, index, asset_id);
    storage::set_asset_supply(ds, asset_id, 0, 0);
    storage::set_config(
        ds,
        index + 1,
        storage::config_swap_fee_bps(&cfg),
        storage::config_max_swap_path_len(&cfg),
        storage::config_fee_to(&cfg),
        storage::config_admin(&cfg),
    );

    events::emit_asset_created(
        asset_id,
        index,
        owner,
        name,
        symbol,
        decimals,
        is_mintable,
        is_burnable,
        is_freezable,
        is_transferable,
        asset_type,
    );
    asset_id
}

public(package) fun do_mint(ds: &mut DappStorage, asset_id: address, to: address, amount: u256) {
    errors::invalid_address(to != @0x0);
    errors::asset_not_found(storage::has_asset_metadata(ds, asset_id));
    let (supply, mut holders) = storage::get_asset_supply(ds, asset_id);
    errors::overflow(amount <= u256::max_value!() - supply);
    let new_supply = supply + amount;

    if (storage::has_asset_account(ds, asset_id, to)) {
        let (balance, status) = storage::get_asset_account(ds, asset_id, to);
        errors::account_blocked(status != storage::account_status_blocked());
        storage::set_asset_account(ds, asset_id, to, balance + amount, status);
    } else {
        holders = holders + 1;
        storage::set_asset_account(ds, asset_id, to, amount, storage::account_status_liquid());
    };
    storage::set_asset_supply(ds, asset_id, new_supply, holders);
    events::emit_asset_minted(asset_id, to, amount, new_supply);
}

public(package) fun do_burn(ds: &mut DappStorage, asset_id: address, from: address, amount: u256) {
    errors::invalid_address(from != @0x0);
    errors::asset_not_found(storage::has_asset_metadata(ds, asset_id));
    errors::balance_too_low(storage::has_asset_account(ds, asset_id, from));
    let (balance, status) = storage::get_asset_account(ds, asset_id, from);
    errors::balance_too_low(balance >= amount);
    let (supply, mut holders) = storage::get_asset_supply(ds, asset_id);
    let new_supply = supply - amount;

    if (balance == amount) {
        if (holders > 0) { holders = holders - 1 };
        storage::delete_asset_account(ds, asset_id, from);
    } else {
        storage::set_asset_account(ds, asset_id, from, balance - amount, status);
    };
    storage::set_asset_supply(ds, asset_id, new_supply, holders);
    events::emit_asset_burned(asset_id, from, amount, new_supply);
}

public(package) fun do_transfer(
    ds: &mut DappStorage,
    asset_id: address,
    from: address,
    to: address,
    amount: u256,
) {
    errors::invalid_address(from != @0x0 && to != @0x0);
    errors::asset_not_found(storage::has_asset_metadata(ds, asset_id));
    let meta = storage::get_asset_metadata(ds, asset_id);
    // CRITICAL INVARIANT: Soulbound / non-transferable assets (e.g. Numeron Rewards)
    // can NEVER be transferred between accounts or into DEX pools.
    errors::asset_not_transferable(storage::meta_is_transferable(&meta));
    errors::asset_frozen(storage::meta_status(&meta) != storage::asset_status_frozen());

    errors::balance_too_low(storage::has_asset_account(ds, asset_id, from));
    let (from_balance, from_status) = storage::get_asset_account(ds, asset_id, from);
    errors::balance_too_low(from_balance >= amount);
    errors::account_frozen(from_status != storage::account_status_frozen());
    errors::account_blocked(from_status != storage::account_status_blocked());

    let (supply, mut holders) = storage::get_asset_supply(ds, asset_id);
    if (from != to) {
        if (from_balance == amount) {
            if (holders > 0) { holders = holders - 1 };
            storage::delete_asset_account(ds, asset_id, from);
        } else {
            storage::set_asset_account(ds, asset_id, from, from_balance - amount, from_status);
        };

        if (storage::has_asset_account(ds, asset_id, to)) {
            let (to_balance, to_status) = storage::get_asset_account(ds, asset_id, to);
            errors::account_blocked(to_status != storage::account_status_blocked());
            storage::set_asset_account(ds, asset_id, to, to_balance + amount, to_status);
        } else {
            holders = holders + 1;
            storage::set_asset_account(ds, asset_id, to, amount, storage::account_status_liquid());
        };
        storage::set_asset_supply(ds, asset_id, supply, holders);
    };
    events::emit_asset_transferred(asset_id, from, to, amount);
}

// ─── Read-only views (callable via dubhe_inspectMoveCall) ────────────────────

public fun balance_of(ds: &DappStorage, asset_id: address, account: address): u256 {
    if (storage::has_asset_account(ds, asset_id, account)) {
        let (balance, _) = storage::get_asset_account(ds, asset_id, account);
        balance
    } else {
        0
    }
}

public fun supply_of(ds: &DappStorage, asset_id: address): u256 {
    if (storage::has_asset_metadata(ds, asset_id)) {
        let (supply, _) = storage::get_asset_supply(ds, asset_id);
        supply
    } else {
        0
    }
}

public fun holders_of(ds: &DappStorage, asset_id: address): u64 {
    if (storage::has_asset_metadata(ds, asset_id)) {
        let (_, holders) = storage::get_asset_supply(ds, asset_id);
        holders
    } else {
        0
    }
}

public fun owner_of(ds: &DappStorage, asset_id: address): address {
    errors::asset_not_found(storage::has_asset_metadata(ds, asset_id));
    let meta = storage::get_asset_metadata(ds, asset_id);
    storage::meta_owner(&meta)
}

public fun is_transferable(ds: &DappStorage, asset_id: address): bool {
    errors::asset_not_found(storage::has_asset_metadata(ds, asset_id));
    let meta = storage::get_asset_metadata(ds, asset_id);
    storage::meta_is_transferable(&meta)
}

public fun next_asset_id(ds: &DappStorage): u256 {
    let cfg = storage::get_config(ds);
    storage::config_next_asset_id(&cfg)
}

public fun asset_id_at(ds: &DappStorage, index: u256): address {
    errors::asset_not_found(storage::has_asset_index(ds, index));
    storage::get_asset_id_at(ds, index)
}

public fun asset_metadata_summary(
    ds: &DappStorage,
    asset_id: address,
): (vector<u8>, vector<u8>, u8, address, bool, bool, bool, bool) {
    errors::asset_not_found(storage::has_asset_metadata(ds, asset_id));
    let meta = storage::get_asset_metadata(ds, asset_id);
    (
        storage::meta_name(&meta),
        storage::meta_symbol(&meta),
        storage::meta_decimals(&meta),
        storage::meta_owner(&meta),
        storage::meta_is_mintable(&meta),
        storage::meta_is_burnable(&meta),
        storage::meta_is_freezable(&meta),
        storage::meta_is_transferable(&meta),
    )
}
