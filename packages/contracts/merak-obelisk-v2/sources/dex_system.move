module merak::dex_system;

use dubhe::dapp_service::DappStorage;
use dubhe::dubhe_math;
use merak::assets_system;
use merak::errors;
use merak::events;
use merak::storage::{Self, AssetPool};
use std::u256;
use sui::address;
use sui::bcs;
use sui::hash;

const MINIMUM_LIQUIDITY: u256 = 1000;
const FEE_DENOMINATOR: u256 = 10000;
const LP_ASSET_NAME: vector<u8> = b"Merak LP Asset";
const LP_ASSET_DESCRIPTION: vector<u8> = b"Merak AMM Liquidity Pool Share";

public fun sort_assets(asset_a: address, asset_b: address): (address, address) {
    errors::same_asset(asset_a != asset_b);
    if (asset_a.to_u256() < asset_b.to_u256()) {
        (asset_a, asset_b)
    } else {
        (asset_b, asset_a)
    }
}

public fun pair_for(asset_a: address, asset_b: address): address {
    let (asset_0, asset_1) = sort_assets(asset_a, asset_b);
    let mut raw = bcs::to_bytes(&asset_0);
    raw.append(bcs::to_bytes(&asset_1));
    address::from_bytes(hash::blake2b256(&raw))
}

fun build_lp_symbol(sym0: vector<u8>, sym1: vector<u8>): vector<u8> {
    let mut out = sym0;
    out.append(b"-");
    out.append(sym1);
    out.append(b"-LP");
    out
}

/// Create a constant-product AMM pool for `(asset_a, asset_b)`.
/// Blocks non-transferable / Soulbound assets (e.g. `Numeron Rewards`) at the Move VM level.
public entry fun create_pool(
    ds: &mut DappStorage,
    asset_a: address,
    asset_b: address,
    _ctx: &TxContext,
): address {
    let (asset_0, asset_1) = sort_assets(asset_a, asset_b);
    errors::asset_not_found(storage::has_asset_metadata(ds, asset_0));
    errors::asset_not_found(storage::has_asset_metadata(ds, asset_1));
    errors::pool_already_exists(!storage::has_asset_pool(ds, asset_0, asset_1));

    let meta_0 = storage::get_asset_metadata(ds, asset_0);
    let meta_1 = storage::get_asset_metadata(ds, asset_1);
    // CRITICAL INVARIANT: Non-transferable Soulbound assets cannot enter DEX pools.
    errors::asset_not_transferable(
        storage::meta_is_transferable(&meta_0) && storage::meta_is_transferable(&meta_1),
    );

    let lp_symbol = build_lp_symbol(storage::meta_symbol(&meta_0), storage::meta_symbol(&meta_1));
    let pool_address = pair_for(asset_0, asset_1);
    let lp_asset_id = assets_system::do_create(
        ds,
        storage::asset_type_lp(),
        @0x0,
        LP_ASSET_NAME,
        lp_symbol,
        LP_ASSET_DESCRIPTION,
        9,
        b"",
        false,
        false,
        false,
        true,
    );

    let pool = storage::get_asset_pool_init(pool_address, lp_asset_id);
    storage::set_asset_pool(ds, asset_0, asset_1, pool);
    events::emit_pool_created(asset_0, asset_1, pool_address, lp_asset_id);
    pool_address
}

public entry fun add_liquidity(
    ds: &mut DappStorage,
    asset_a: address,
    asset_b: address,
    amount_a_desired: u256,
    amount_b_desired: u256,
    amount_a_min: u256,
    amount_b_min: u256,
    to: address,
    ctx: &TxContext,
): u256 {
    let sender = ctx.sender();
    let recipient = if (to == @0x0) { sender } else { to };
    let (asset_0, asset_1) = sort_assets(asset_a, asset_b);
    errors::pool_not_found(storage::has_asset_pool(ds, asset_0, asset_1));

    let (reserve_a, reserve_b) = get_reserves(ds, asset_a, asset_b);
    let (amount_a, amount_b) = if (reserve_a == 0 && reserve_b == 0) {
        (amount_a_desired, amount_b_desired)
    } else {
        let amount_b_optimal = quote(amount_a_desired, reserve_a, reserve_b);
        if (amount_b_optimal <= amount_b_desired) {
            errors::below_min_amount(amount_b_optimal >= amount_b_min);
            (amount_a_desired, amount_b_optimal)
        } else {
            let amount_a_optimal = quote(amount_b_desired, reserve_b, reserve_a);
            errors::below_min_amount(
                amount_a_optimal <= amount_a_desired && amount_a_optimal >= amount_a_min,
            );
            (amount_a_optimal, amount_b_desired)
        }
    };

    errors::zero_amount(amount_a > 0 && amount_b > 0);
    let mut pool = storage::get_asset_pool(ds, asset_0, asset_1);
    let pool_addr = storage::pool_address(&pool);
    assets_system::do_transfer(ds, asset_a, sender, pool_addr, amount_a);
    assets_system::do_transfer(ds, asset_b, sender, pool_addr, amount_b);

    let balance_0 = assets_system::balance_of(ds, asset_0, pool_addr);
    let balance_1 = assets_system::balance_of(ds, asset_1, pool_addr);
    let reserve_0 = storage::pool_reserve_0(&pool);
    let reserve_1 = storage::pool_reserve_1(&pool);
    let amount_0 = balance_0 - reserve_0;
    let amount_1 = balance_1 - reserve_1;

    let lp_asset = storage::pool_lp_asset_id(&pool);
    let total_supply = assets_system::supply_of(ds, lp_asset);
    let liquidity = if (total_supply == 0) {
        let root = dubhe_math::safe_mul_sqrt(amount_0, amount_1);
        errors::zero_liquidity(root > MINIMUM_LIQUIDITY);
        assets_system::do_mint(ds, lp_asset, @0xdead, MINIMUM_LIQUIDITY);
        root - MINIMUM_LIQUIDITY
    } else {
        u256::min(
            dubhe_math::safe_mul_div(amount_0, total_supply, reserve_0),
            dubhe_math::safe_mul_div(amount_1, total_supply, reserve_1),
        )
    };
    errors::zero_liquidity(liquidity > 0);
    assets_system::do_mint(ds, lp_asset, recipient, liquidity);
    storage::set_pool_reserves(&mut pool, balance_0, balance_1);
    storage::set_asset_pool(ds, asset_0, asset_1, pool);

    events::emit_liquidity_added(sender, asset_0, asset_1, amount_0, amount_1, liquidity, recipient);
    liquidity
}

public entry fun remove_liquidity(
    ds: &mut DappStorage,
    asset_a: address,
    asset_b: address,
    liquidity: u256,
    amount_a_min: u256,
    amount_b_min: u256,
    to: address,
    ctx: &TxContext,
): (u256, u256) {
    let sender = ctx.sender();
    let recipient = if (to == @0x0) { sender } else { to };
    let (asset_0, asset_1) = sort_assets(asset_a, asset_b);
    errors::pool_not_found(storage::has_asset_pool(ds, asset_0, asset_1));
    errors::zero_liquidity(liquidity > 0);

    let mut pool = storage::get_asset_pool(ds, asset_0, asset_1);
    let pool_addr = storage::pool_address(&pool);
    let lp_asset = storage::pool_lp_asset_id(&pool);

    assets_system::do_transfer(ds, lp_asset, sender, pool_addr, liquidity);

    let balance_0 = assets_system::balance_of(ds, asset_0, pool_addr);
    let balance_1 = assets_system::balance_of(ds, asset_1, pool_addr);
    let total_supply = assets_system::supply_of(ds, lp_asset);
    let amount_0 = dubhe_math::safe_mul_div(liquidity, balance_0, total_supply);
    let amount_1 = dubhe_math::safe_mul_div(liquidity, balance_1, total_supply);
    errors::zero_amount(amount_0 > 0 && amount_1 > 0);

    assets_system::do_burn(ds, lp_asset, pool_addr, liquidity);
    assets_system::do_transfer(ds, asset_0, pool_addr, recipient, amount_0);
    assets_system::do_transfer(ds, asset_1, pool_addr, recipient, amount_1);

    let new_balance_0 = assets_system::balance_of(ds, asset_0, pool_addr);
    let new_balance_1 = assets_system::balance_of(ds, asset_1, pool_addr);
    storage::set_pool_reserves(&mut pool, new_balance_0, new_balance_1);
    storage::set_asset_pool(ds, asset_0, asset_1, pool);

    let (amount_a, amount_b) = if (asset_0 == asset_a) {
        (amount_0, amount_1)
    } else {
        (amount_1, amount_0)
    };
    errors::below_min_amount(amount_a >= amount_a_min && amount_b >= amount_b_min);
    events::emit_liquidity_removed(
        sender,
        asset_0,
        asset_1,
        amount_0,
        amount_1,
        liquidity,
        recipient,
    );
    (amount_a, amount_b)
}

public entry fun swap_exact_tokens_for_tokens(
    ds: &mut DappStorage,
    amount_in: u256,
    amount_out_min: u256,
    path: vector<address>,
    to: address,
    ctx: &TxContext,
): vector<u256> {
    let sender = ctx.sender();
    let recipient = if (to == @0x0) { sender } else { to };
    let amounts = get_amounts_out(ds, amount_in, path);
    let last_idx = amounts.length() - 1;
    errors::below_min_amount(amounts[last_idx] >= amount_out_min);

    let first_pair = pair_for(path[0], path[1]);
    assets_system::do_transfer(ds, path[0], sender, first_pair, amounts[0]);
    execute_swap_path(ds, sender, &amounts, &path, recipient);
    amounts
}

public entry fun swap_tokens_for_exact_tokens(
    ds: &mut DappStorage,
    amount_out: u256,
    amount_in_max: u256,
    path: vector<address>,
    to: address,
    ctx: &TxContext,
): vector<u256> {
    let sender = ctx.sender();
    let recipient = if (to == @0x0) { sender } else { to };
    let amounts = get_amounts_in(ds, amount_out, path);
    errors::exceeds_max_in(amounts[0] <= amount_in_max);

    let first_pair = pair_for(path[0], path[1]);
    assets_system::do_transfer(ds, path[0], sender, first_pair, amounts[0]);
    execute_swap_path(ds, sender, &amounts, &path, recipient);
    amounts
}

fun execute_swap_path(
    ds: &mut DappStorage,
    sender: address,
    amounts: &vector<u256>,
    path: &vector<address>,
    final_to: address,
) {
    let mut i = 0;
    let hops = path.length() - 1;
    while (i < hops) {
        let input = path[i];
        let output = path[i + 1];
        let amount_out = amounts[i + 1];
        let (asset_0, asset_1) = sort_assets(input, output);
        let (amount_0_out, amount_1_out) = if (input == asset_0) {
            (0, amount_out)
        } else {
            (amount_out, 0)
        };
        let hop_to = if (i < hops - 1) {
            pair_for(output, path[i + 2])
        } else {
            final_to
        };
        swap_hop(ds, sender, asset_0, asset_1, amount_0_out, amount_1_out, hop_to);
        i = i + 1;
    };
}

fun swap_hop(
    ds: &mut DappStorage,
    sender: address,
    asset_0: address,
    asset_1: address,
    amount_0_out: u256,
    amount_1_out: u256,
    to: address,
) {
    errors::pool_not_found(storage::has_asset_pool(ds, asset_0, asset_1));
    let mut pool = storage::get_asset_pool(ds, asset_0, asset_1);
    let reserve_0 = storage::pool_reserve_0(&pool);
    let reserve_1 = storage::pool_reserve_1(&pool);
    errors::zero_amount(amount_0_out > 0 || amount_1_out > 0);
    errors::more_than_reserve(amount_0_out < reserve_0 && amount_1_out < reserve_1);

    let pool_addr = storage::pool_address(&pool);
    if (amount_0_out > 0) {
        assets_system::do_transfer(ds, asset_0, pool_addr, to, amount_0_out);
    };
    if (amount_1_out > 0) {
        assets_system::do_transfer(ds, asset_1, pool_addr, to, amount_1_out);
    };

    let balance_0 = assets_system::balance_of(ds, asset_0, pool_addr);
    let balance_1 = assets_system::balance_of(ds, asset_1, pool_addr);
    let amount_0_in = if (balance_0 > reserve_0 - amount_0_out) {
        balance_0 - (reserve_0 - amount_0_out)
    } else {
        0
    };
    let amount_1_in = if (balance_1 > reserve_1 - amount_1_out) {
        balance_1 - (reserve_1 - amount_1_out)
    } else {
        0
    };
    errors::zero_amount(amount_0_in > 0 || amount_1_in > 0);

    let cfg = storage::get_config(ds);
    let swap_fee = storage::config_swap_fee_bps(&cfg);
    let bal_0_adj = dubhe_math::safe_mul(balance_0, FEE_DENOMINATOR)
        - dubhe_math::safe_mul(amount_0_in, swap_fee);
    let bal_1_adj = dubhe_math::safe_mul(balance_1, FEE_DENOMINATOR)
        - dubhe_math::safe_mul(amount_1_in, swap_fee);
    errors::constant_product_invariant(
        dubhe_math::safe_mul(bal_0_adj, bal_1_adj)
            >= dubhe_math::safe_mul(
                dubhe_math::safe_mul(reserve_0, reserve_1),
                FEE_DENOMINATOR * FEE_DENOMINATOR,
            ),
    );

    storage::set_pool_reserves(&mut pool, balance_0, balance_1);
    storage::set_asset_pool(ds, asset_0, asset_1, pool);

    if (amount_0_in > 0) {
        events::emit_swap_executed(sender, asset_0, asset_1, amount_0_in, amount_1_out, to);
    } else {
        events::emit_swap_executed(sender, asset_1, asset_0, amount_1_in, amount_0_out, to);
    };
}

// ─── Read-only AMM math & views ──────────────────────────────────────────────

public fun quote(amount: u256, reserve_a: u256, reserve_b: u256): u256 {
    errors::zero_amount(amount > 0);
    errors::zero_reserves(reserve_a > 0 && reserve_b > 0);
    dubhe_math::safe_mul_div(amount, reserve_b, reserve_a)
}

public fun get_reserves(ds: &DappStorage, asset_a: address, asset_b: address): (u256, u256) {
    let (asset_0, asset_1) = sort_assets(asset_a, asset_b);
    errors::pool_not_found(storage::has_asset_pool(ds, asset_0, asset_1));
    let pool: AssetPool = storage::get_asset_pool(ds, asset_0, asset_1);
    let r0 = storage::pool_reserve_0(&pool);
    let r1 = storage::pool_reserve_1(&pool);
    if (asset_0 == asset_a) { (r0, r1) } else { (r1, r0) }
}

public fun pool_lp_asset(ds: &DappStorage, asset_a: address, asset_b: address): address {
    let (asset_0, asset_1) = sort_assets(asset_a, asset_b);
    errors::pool_not_found(storage::has_asset_pool(ds, asset_0, asset_1));
    let pool = storage::get_asset_pool(ds, asset_0, asset_1);
    storage::pool_lp_asset_id(&pool)
}

public fun get_amount_out(
    ds: &DappStorage,
    amount_in: u256,
    reserve_in: u256,
    reserve_out: u256,
): u256 {
    errors::zero_reserves(amount_in > 0 && reserve_in > 0 && reserve_out > 0);
    let cfg = storage::get_config(ds);
    let swap_fee = storage::config_swap_fee_bps(&cfg);
    let amount_in_with_fee = dubhe_math::safe_mul(amount_in, FEE_DENOMINATOR - swap_fee);
    let numerator = dubhe_math::safe_mul(amount_in_with_fee, reserve_out);
    let denominator = dubhe_math::safe_mul(reserve_in, FEE_DENOMINATOR) + amount_in_with_fee;
    dubhe_math::safe_div(numerator, denominator)
}

public fun get_amount_in(
    ds: &DappStorage,
    amount_out: u256,
    reserve_in: u256,
    reserve_out: u256,
): u256 {
    errors::zero_reserves(amount_out > 0 && reserve_in > 0 && reserve_out > 0);
    errors::more_than_reserve(amount_out < reserve_out);
    let cfg = storage::get_config(ds);
    let swap_fee = storage::config_swap_fee_bps(&cfg);
    let numerator = dubhe_math::safe_mul(
        dubhe_math::safe_mul(reserve_in, amount_out),
        FEE_DENOMINATOR,
    );
    let denominator = dubhe_math::safe_mul(reserve_out - amount_out, FEE_DENOMINATOR - swap_fee);
    dubhe_math::safe_div(numerator, denominator) + 1
}

public fun get_amounts_out(
    ds: &DappStorage,
    amount_in: u256,
    path: vector<address>,
): vector<u256> {
    let cfg = storage::get_config(ds);
    errors::invalid_swap_path(
        path.length() >= 2 && path.length() <= storage::config_max_swap_path_len(&cfg),
    );
    let mut amounts = vector[amount_in];
    let mut i = 0;
    while (i < path.length() - 1) {
        let (reserve_in, reserve_out) = get_reserves(ds, path[i], path[i + 1]);
        let next = get_amount_out(ds, amounts[i], reserve_in, reserve_out);
        amounts.push_back(next);
        i = i + 1;
    };
    amounts
}

public fun get_amounts_in(
    ds: &DappStorage,
    amount_out: u256,
    path: vector<address>,
): vector<u256> {
    let cfg = storage::get_config(ds);
    errors::invalid_swap_path(
        path.length() >= 2 && path.length() <= storage::config_max_swap_path_len(&cfg),
    );
    let mut amounts = vector[amount_out];
    let mut i = path.length() - 1;
    while (i > 0) {
        let (reserve_in, reserve_out) = get_reserves(ds, path[i - 1], path[i]);
        let current = amounts[amounts.length() - 1];
        let prev = get_amount_in(ds, current, reserve_in, reserve_out);
        amounts.push_back(prev);
        i = i - 1;
    };
    amounts.reverse();
    amounts
}
