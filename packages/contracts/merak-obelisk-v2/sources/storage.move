module merak::storage;

use dubhe::dapp_service::DappStorage;
use dubhe::dapp_system;
use merak::dapp_key::{Self, DappKey};
use sui::address;
use sui::bcs::{Self, to_bytes};
use sui::hash;

const TABLE_CONFIG: vector<u8> = b"merak_config";
const TABLE_ASSET_METADATA: vector<u8> = b"asset_metadata";
const TABLE_ASSET_INDEX: vector<u8> = b"asset_index";
const TABLE_ASSET_SUPPLY: vector<u8> = b"asset_supply";
const TABLE_ASSET_ACCOUNT: vector<u8> = b"asset_account";
const TABLE_ASSET_POOL: vector<u8> = b"asset_pool";

const OFFCHAIN: bool = false;

public fun asset_status_liquid(): u8 { 0 }
public fun asset_status_frozen(): u8 { 1 }

public fun account_status_liquid(): u8 { 0 }
public fun account_status_frozen(): u8 { 1 }
public fun account_status_blocked(): u8 { 2 }

public fun asset_type_standard(): u8 { 0 }
public fun asset_type_lp(): u8 { 1 }
public fun asset_type_soulbound(): u8 { 2 }

public struct MerakConfig has copy, drop, store {
    next_asset_id: u256,
    swap_fee_bps: u256,
    max_swap_path_len: u64,
    fee_to: address,
    admin: address,
}

public struct AssetMetadata has copy, drop, store {
    name: vector<u8>,
    symbol: vector<u8>,
    description: vector<u8>,
    decimals: u8,
    icon_url: vector<u8>,
    owner: address,
    status: u8,
    is_mintable: bool,
    is_burnable: bool,
    is_freezable: bool,
    is_transferable: bool,
    asset_type: u8,
}

public struct AssetPool has copy, drop, store {
    pool_address: address,
    lp_asset_id: address,
    reserve_0: u256,
    reserve_1: u256,
    k_last: u256,
}

// ─── Getters ─────────────────────────────────────────────────────────────────

public fun config_next_asset_id(c: &MerakConfig): u256 { c.next_asset_id }
public fun config_swap_fee_bps(c: &MerakConfig): u256 { c.swap_fee_bps }
public fun config_max_swap_path_len(c: &MerakConfig): u64 { c.max_swap_path_len }
public fun config_fee_to(c: &MerakConfig): address { c.fee_to }
public fun config_admin(c: &MerakConfig): address { c.admin }

public fun meta_name(m: &AssetMetadata): vector<u8> { m.name }
public fun meta_symbol(m: &AssetMetadata): vector<u8> { m.symbol }
public fun meta_description(m: &AssetMetadata): vector<u8> { m.description }
public fun meta_decimals(m: &AssetMetadata): u8 { m.decimals }
public fun meta_icon_url(m: &AssetMetadata): vector<u8> { m.icon_url }
public fun meta_owner(m: &AssetMetadata): address { m.owner }
public fun meta_status(m: &AssetMetadata): u8 { m.status }
public fun meta_is_mintable(m: &AssetMetadata): bool { m.is_mintable }
public fun meta_is_burnable(m: &AssetMetadata): bool { m.is_burnable }
public fun meta_is_freezable(m: &AssetMetadata): bool { m.is_freezable }
public fun meta_is_transferable(m: &AssetMetadata): bool { m.is_transferable }
public fun meta_asset_type(m: &AssetMetadata): u8 { m.asset_type }

public fun pool_address(p: &AssetPool): address { p.pool_address }
public fun pool_lp_asset_id(p: &AssetPool): address { p.lp_asset_id }
public fun pool_reserve_0(p: &AssetPool): u256 { p.reserve_0 }
public fun pool_reserve_1(p: &AssetPool): u256 { p.reserve_1 }
public fun pool_k_last(p: &AssetPool): u256 { p.k_last }

public(package) fun get_asset_pool_init(pool_address: address, lp_asset_id: address): AssetPool {
    AssetPool { pool_address, lp_asset_id, reserve_0: 0, reserve_1: 0, k_last: 0 }
}

public(package) fun set_pool_reserves(p: &mut AssetPool, r0: u256, r1: u256) {
    p.reserve_0 = r0;
    p.reserve_1 = r1;
}

public(package) fun set_pool_k_last(p: &mut AssetPool, k_last: u256) {
    p.k_last = k_last;
}

// ─── Deterministic Entity IDs ────────────────────────────────────────────────

public fun asset_to_entity_id(symbol: &vector<u8>, index: u256): address {
    let mut raw = b"merak:asset:";
    raw.append(*symbol);
    raw.append(to_bytes(&index));
    address::from_bytes(hash::blake2b256(&raw))
}

// ─── Config Table ────────────────────────────────────────────────────────────

fun config_key(): vector<vector<u8>> {
    vector[TABLE_CONFIG]
}

public fun get_config(ds: &DappStorage): MerakConfig {
    let key = config_key();
    let mut b1 = bcs::new(dapp_system::get_global_field<DappKey>(ds, key, b"next_asset_id"));
    let next_asset_id = b1.peel_u256();
    let mut b2 = bcs::new(dapp_system::get_global_field<DappKey>(ds, key, b"swap_fee_bps"));
    let swap_fee_bps = b2.peel_u256();
    let mut b3 = bcs::new(dapp_system::get_global_field<DappKey>(ds, key, b"max_swap_path_len"));
    let max_swap_path_len = b3.peel_u64();
    let mut b4 = bcs::new(dapp_system::get_global_field<DappKey>(ds, key, b"fee_to"));
    let fee_to = b4.peel_address();
    let mut b5 = bcs::new(dapp_system::get_global_field<DappKey>(ds, key, b"admin"));
    let admin = b5.peel_address();
    MerakConfig { next_asset_id, swap_fee_bps, max_swap_path_len, fee_to, admin }
}

public(package) fun set_config(
    ds: &mut DappStorage,
    next_asset_id: u256,
    swap_fee_bps: u256,
    max_swap_path_len: u64,
    fee_to: address,
    admin: address,
) {
    let field_names = vector[
        b"next_asset_id",
        b"swap_fee_bps",
        b"max_swap_path_len",
        b"fee_to",
        b"admin",
    ];
    let values = vector[
        to_bytes(&next_asset_id),
        to_bytes(&swap_fee_bps),
        to_bytes(&max_swap_path_len),
        to_bytes(&fee_to),
        to_bytes(&admin),
    ];
    dapp_system::set_global_record<DappKey>(
        dapp_key::new(),
        ds,
        config_key(),
        field_names,
        values,
        OFFCHAIN,
    );
}

// ─── Asset Index Table ───────────────────────────────────────────────────────

fun asset_index_key(index: u256): vector<vector<u8>> {
    vector[TABLE_ASSET_INDEX, to_bytes(&index)]
}

public fun has_asset_index(ds: &DappStorage, index: u256): bool {
    dapp_system::has_global_record<DappKey>(ds, asset_index_key(index))
}

public fun get_asset_id_at(ds: &DappStorage, index: u256): address {
    let mut b = bcs::new(dapp_system::get_global_field<DappKey>(ds, asset_index_key(index), b"asset_id"));
    b.peel_address()
}

public(package) fun set_asset_index(ds: &mut DappStorage, index: u256, asset_id: address) {
    dapp_system::set_global_record<DappKey>(
        dapp_key::new(),
        ds,
        asset_index_key(index),
        vector[b"asset_id"],
        vector[to_bytes(&asset_id)],
        OFFCHAIN,
    );
}

// ─── Asset Metadata Table ────────────────────────────────────────────────────

fun asset_metadata_key(asset_id: address): vector<vector<u8>> {
    vector[TABLE_ASSET_METADATA, to_bytes(&asset_id)]
}

public fun has_asset_metadata(ds: &DappStorage, asset_id: address): bool {
    dapp_system::has_global_record<DappKey>(ds, asset_metadata_key(asset_id))
}

public fun get_asset_metadata(ds: &DappStorage, asset_id: address): AssetMetadata {
    let key = asset_metadata_key(asset_id);
    let mut b1 = bcs::new(dapp_system::get_global_field<DappKey>(ds, key, b"name"));
    let name = b1.peel_vec_u8();
    let mut b2 = bcs::new(dapp_system::get_global_field<DappKey>(ds, key, b"symbol"));
    let symbol = b2.peel_vec_u8();
    let mut b3 = bcs::new(dapp_system::get_global_field<DappKey>(ds, key, b"description"));
    let description = b3.peel_vec_u8();
    let mut b4 = bcs::new(dapp_system::get_global_field<DappKey>(ds, key, b"decimals"));
    let decimals = b4.peel_u8();
    let mut b5 = bcs::new(dapp_system::get_global_field<DappKey>(ds, key, b"icon_url"));
    let icon_url = b5.peel_vec_u8();
    let mut b6 = bcs::new(dapp_system::get_global_field<DappKey>(ds, key, b"owner"));
    let owner = b6.peel_address();
    let mut b7 = bcs::new(dapp_system::get_global_field<DappKey>(ds, key, b"status"));
    let status = b7.peel_u8();
    let mut b8 = bcs::new(dapp_system::get_global_field<DappKey>(ds, key, b"is_mintable"));
    let is_mintable = b8.peel_bool();
    let mut b9 = bcs::new(dapp_system::get_global_field<DappKey>(ds, key, b"is_burnable"));
    let is_burnable = b9.peel_bool();
    let mut b10 = bcs::new(dapp_system::get_global_field<DappKey>(ds, key, b"is_freezable"));
    let is_freezable = b10.peel_bool();
    let mut b11 = bcs::new(dapp_system::get_global_field<DappKey>(ds, key, b"is_transferable"));
    let is_transferable = b11.peel_bool();
    let mut b12 = bcs::new(dapp_system::get_global_field<DappKey>(ds, key, b"asset_type"));
    let asset_type = b12.peel_u8();
    AssetMetadata {
        name,
        symbol,
        description,
        decimals,
        icon_url,
        owner,
        status,
        is_mintable,
        is_burnable,
        is_freezable,
        is_transferable,
        asset_type,
    }
}

public(package) fun set_asset_metadata(
    ds: &mut DappStorage,
    asset_id: address,
    name: vector<u8>,
    symbol: vector<u8>,
    description: vector<u8>,
    decimals: u8,
    icon_url: vector<u8>,
    owner: address,
    status: u8,
    is_mintable: bool,
    is_burnable: bool,
    is_freezable: bool,
    is_transferable: bool,
    asset_type: u8,
) {
    let field_names = vector[
        b"name",
        b"symbol",
        b"description",
        b"decimals",
        b"icon_url",
        b"owner",
        b"status",
        b"is_mintable",
        b"is_burnable",
        b"is_freezable",
        b"is_transferable",
        b"asset_type",
    ];
    let values = vector[
        to_bytes(&name),
        to_bytes(&symbol),
        to_bytes(&description),
        to_bytes(&decimals),
        to_bytes(&icon_url),
        to_bytes(&owner),
        to_bytes(&status),
        to_bytes(&is_mintable),
        to_bytes(&is_burnable),
        to_bytes(&is_freezable),
        to_bytes(&is_transferable),
        to_bytes(&asset_type),
    ];
    dapp_system::set_global_record<DappKey>(
        dapp_key::new(),
        ds,
        asset_metadata_key(asset_id),
        field_names,
        values,
        OFFCHAIN,
    );
}

// ─── Asset Supply Table ──────────────────────────────────────────────────────

fun asset_supply_key(asset_id: address): vector<vector<u8>> {
    vector[TABLE_ASSET_SUPPLY, to_bytes(&asset_id)]
}

public fun get_asset_supply(ds: &DappStorage, asset_id: address): (u256, u64) {
    let key = asset_supply_key(asset_id);
    let mut b1 = bcs::new(dapp_system::get_global_field<DappKey>(ds, key, b"supply"));
    let supply = b1.peel_u256();
    let mut b2 = bcs::new(dapp_system::get_global_field<DappKey>(ds, key, b"holders"));
    let holders = b2.peel_u64();
    (supply, holders)
}

public(package) fun set_asset_supply(
    ds: &mut DappStorage,
    asset_id: address,
    supply: u256,
    holders: u64,
) {
    dapp_system::set_global_record<DappKey>(
        dapp_key::new(),
        ds,
        asset_supply_key(asset_id),
        vector[b"supply", b"holders"],
        vector[to_bytes(&supply), to_bytes(&holders)],
        OFFCHAIN,
    );
}

// ─── Asset Account Table ─────────────────────────────────────────────────────

fun asset_account_key(asset_id: address, account: address): vector<vector<u8>> {
    vector[TABLE_ASSET_ACCOUNT, to_bytes(&asset_id), to_bytes(&account)]
}

public fun has_asset_account(ds: &DappStorage, asset_id: address, account: address): bool {
    dapp_system::has_global_record<DappKey>(ds, asset_account_key(asset_id, account))
}

public fun get_asset_account(ds: &DappStorage, asset_id: address, account: address): (u256, u8) {
    let key = asset_account_key(asset_id, account);
    let mut b1 = bcs::new(dapp_system::get_global_field<DappKey>(ds, key, b"balance"));
    let balance = b1.peel_u256();
    let mut b2 = bcs::new(dapp_system::get_global_field<DappKey>(ds, key, b"status"));
    let status = b2.peel_u8();
    (balance, status)
}

public(package) fun set_asset_account(
    ds: &mut DappStorage,
    asset_id: address,
    account: address,
    balance: u256,
    status: u8,
) {
    dapp_system::set_global_record<DappKey>(
        dapp_key::new(),
        ds,
        asset_account_key(asset_id, account),
        vector[b"balance", b"status"],
        vector[to_bytes(&balance), to_bytes(&status)],
        OFFCHAIN,
    );
}

public(package) fun delete_asset_account(ds: &mut DappStorage, asset_id: address, account: address) {
    dapp_system::delete_global_record<DappKey>(
        dapp_key::new(),
        ds,
        asset_account_key(asset_id, account),
        vector[b"balance", b"status"],
    );
}

// ─── Asset Pool Table ────────────────────────────────────────────────────────

fun asset_pool_key(asset_0: address, asset_1: address): vector<vector<u8>> {
    vector[TABLE_ASSET_POOL, to_bytes(&asset_0), to_bytes(&asset_1)]
}

public fun has_asset_pool(ds: &DappStorage, asset_0: address, asset_1: address): bool {
    dapp_system::has_global_record<DappKey>(ds, asset_pool_key(asset_0, asset_1))
}

public fun get_asset_pool(ds: &DappStorage, asset_0: address, asset_1: address): AssetPool {
    let key = asset_pool_key(asset_0, asset_1);
    let mut b1 = bcs::new(dapp_system::get_global_field<DappKey>(ds, key, b"pool_address"));
    let pool_address = b1.peel_address();
    let mut b2 = bcs::new(dapp_system::get_global_field<DappKey>(ds, key, b"lp_asset_id"));
    let lp_asset_id = b2.peel_address();
    let mut b3 = bcs::new(dapp_system::get_global_field<DappKey>(ds, key, b"reserve_0"));
    let reserve_0 = b3.peel_u256();
    let mut b4 = bcs::new(dapp_system::get_global_field<DappKey>(ds, key, b"reserve_1"));
    let reserve_1 = b4.peel_u256();
    let mut b5 = bcs::new(dapp_system::get_global_field<DappKey>(ds, key, b"k_last"));
    let k_last = b5.peel_u256();
    AssetPool { pool_address, lp_asset_id, reserve_0, reserve_1, k_last }
}

public(package) fun set_asset_pool(
    ds: &mut DappStorage,
    asset_0: address,
    asset_1: address,
    pool: AssetPool,
) {
    dapp_system::set_global_record<DappKey>(
        dapp_key::new(),
        ds,
        asset_pool_key(asset_0, asset_1),
        vector[b"pool_address", b"lp_asset_id", b"reserve_0", b"reserve_1", b"k_last"],
        vector[
            to_bytes(&pool.pool_address),
            to_bytes(&pool.lp_asset_id),
            to_bytes(&pool.reserve_0),
            to_bytes(&pool.reserve_1),
            to_bytes(&pool.k_last),
        ],
        OFFCHAIN,
    );
}
