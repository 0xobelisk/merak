#[allow(lint(share_owned))]
module merak::genesis;

use dubhe::dapp_service::DappHub;
use dubhe::dapp_system;
use merak::dapp_key;
use merak::storage;
use std::ascii::string;
use sui::clock::Clock;

const DEFAULT_SWAP_FEE_BPS: u256 = 30; // 0.30%
const DEFAULT_MAX_SWAP_PATH_LEN: u64 = 5;

public entry fun run(dapp_hub: &mut DappHub, clock: &Clock, ctx: &mut TxContext) {
    let mut ds = dapp_system::create_dapp(
        dapp_key::new(),
        dapp_hub,
        string(b"merak"),
        string(b"Merak Protocol v2.0.0 - Assets & DEX on Obelisk PQ Chain"),
        1,
        clock,
        ctx,
    );

    storage::set_config(
        &mut ds,
        0,
        DEFAULT_SWAP_FEE_BPS,
        DEFAULT_MAX_SWAP_PATH_LEN,
        @0x0,
        ctx.sender(),
    );

    transfer::public_share_object(ds);
}
