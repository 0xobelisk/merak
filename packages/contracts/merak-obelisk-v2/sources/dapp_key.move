module merak::dapp_key;

use std::ascii::String;
use std::type_name;
use sui::address;

public struct DappKey has copy, drop {}

public(package) fun new(): DappKey {
    DappKey {}
}

public fun to_string(): String {
    type_name::with_defining_ids<DappKey>().into_string()
}

public fun package_id(): address {
    let package_id_str = type_name::with_defining_ids<DappKey>().address_string();
    address::from_ascii_bytes(package_id_str.as_bytes())
}
