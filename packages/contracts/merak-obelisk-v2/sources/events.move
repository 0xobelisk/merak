module merak::events;

use sui::event;

public struct AssetCreated has copy, drop {
    asset_id: address,
    index: u256,
    owner: address,
    name: vector<u8>,
    symbol: vector<u8>,
    decimals: u8,
    is_mintable: bool,
    is_burnable: bool,
    is_freezable: bool,
    is_transferable: bool,
    asset_type: u8,
}

public struct AssetMinted has copy, drop {
    asset_id: address,
    to: address,
    amount: u256,
    total_supply: u256,
}

public struct AssetBurned has copy, drop {
    asset_id: address,
    from: address,
    amount: u256,
    total_supply: u256,
}

public struct AssetTransferred has copy, drop {
    asset_id: address,
    from: address,
    to: address,
    amount: u256,
}

public struct AssetStatusUpdated has copy, drop {
    asset_id: address,
    status: u8,
}

public struct AccountStatusUpdated has copy, drop {
    asset_id: address,
    account: address,
    status: u8,
}

public struct PoolCreated has copy, drop {
    asset_0: address,
    asset_1: address,
    pool_address: address,
    lp_asset_id: address,
}

public struct LiquidityAdded has copy, drop {
    provider: address,
    asset_0: address,
    asset_1: address,
    amount_0: u256,
    amount_1: u256,
    liquidity: u256,
    to: address,
}

public struct LiquidityRemoved has copy, drop {
    provider: address,
    asset_0: address,
    asset_1: address,
    amount_0: u256,
    amount_1: u256,
    liquidity: u256,
    to: address,
}

public struct SwapExecuted has copy, drop {
    sender: address,
    asset_in: address,
    asset_out: address,
    amount_in: u256,
    amount_out: u256,
    to: address,
}

public(package) fun emit_asset_created(
    asset_id: address,
    index: u256,
    owner: address,
    name: vector<u8>,
    symbol: vector<u8>,
    decimals: u8,
    is_mintable: bool,
    is_burnable: bool,
    is_freezable: bool,
    is_transferable: bool,
    asset_type: u8,
) {
    event::emit(AssetCreated {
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
    });
}

public(package) fun emit_asset_minted(asset_id: address, to: address, amount: u256, total_supply: u256) {
    event::emit(AssetMinted { asset_id, to, amount, total_supply });
}

public(package) fun emit_asset_burned(asset_id: address, from: address, amount: u256, total_supply: u256) {
    event::emit(AssetBurned { asset_id, from, amount, total_supply });
}

public(package) fun emit_asset_transferred(asset_id: address, from: address, to: address, amount: u256) {
    event::emit(AssetTransferred { asset_id, from, to, amount });
}

public(package) fun emit_asset_status_updated(asset_id: address, status: u8) {
    event::emit(AssetStatusUpdated { asset_id, status });
}

public(package) fun emit_account_status_updated(asset_id: address, account: address, status: u8) {
    event::emit(AccountStatusUpdated { asset_id, account, status });
}

public(package) fun emit_pool_created(
    asset_0: address,
    asset_1: address,
    pool_address: address,
    lp_asset_id: address,
) {
    event::emit(PoolCreated { asset_0, asset_1, pool_address, lp_asset_id });
}

public(package) fun emit_liquidity_added(
    provider: address,
    asset_0: address,
    asset_1: address,
    amount_0: u256,
    amount_1: u256,
    liquidity: u256,
    to: address,
) {
    event::emit(LiquidityAdded { provider, asset_0, asset_1, amount_0, amount_1, liquidity, to });
}

public(package) fun emit_liquidity_removed(
    provider: address,
    asset_0: address,
    asset_1: address,
    amount_0: u256,
    amount_1: u256,
    liquidity: u256,
    to: address,
) {
    event::emit(LiquidityRemoved { provider, asset_0, asset_1, amount_0, amount_1, liquidity, to });
}

public(package) fun emit_swap_executed(
    sender: address,
    asset_in: address,
    asset_out: address,
    amount_in: u256,
    amount_out: u256,
    to: address,
) {
    event::emit(SwapExecuted { sender, asset_in, asset_out, amount_in, amount_out, to });
}
