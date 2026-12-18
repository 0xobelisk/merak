module merak::errors;

const ENoPermission: u64 = 1;
const EInvalidMetadata: u64 = 2;
const EAssetNotFound: u64 = 3;
const EAssetNotMintable: u64 = 4;
const EAssetNotBurnable: u64 = 5;
const EAssetNotFreezable: u64 = 6;
const EAssetNotTransferable: u64 = 7;
const EAssetFrozen: u64 = 8;
const EAccountFrozen: u64 = 9;
const EAccountBlocked: u64 = 10;
const EBalanceTooLow: u64 = 11;
const EInvalidAddress: u64 = 12;
const EOverflow: u64 = 13;
const EPoolAlreadyExists: u64 = 14;
const EPoolNotFound: u64 = 15;
const ESameAsset: u64 = 16;
const EZeroAmount: u64 = 17;
const EZeroReserves: u64 = 18;
const EZeroLiquidity: u64 = 19;
const EBelowMinAmount: u64 = 20;
const EMoreThanReserve: u64 = 21;
const EInvalidSwapPath: u64 = 22;
const EExceedsMaxIn: u64 = 23;
const EConstantProductInvariant: u64 = 24;
const EInvalidFeeBps: u64 = 25;

public fun no_permission(cond: bool) { assert!(cond, ENoPermission); }
public fun invalid_metadata(cond: bool) { assert!(cond, EInvalidMetadata); }
public fun asset_not_found(cond: bool) { assert!(cond, EAssetNotFound); }
public fun asset_not_mintable(cond: bool) { assert!(cond, EAssetNotMintable); }
public fun asset_not_burnable(cond: bool) { assert!(cond, EAssetNotBurnable); }
public fun asset_not_freezable(cond: bool) { assert!(cond, EAssetNotFreezable); }
public fun asset_not_transferable(cond: bool) { assert!(cond, EAssetNotTransferable); }
public fun asset_frozen(cond: bool) { assert!(cond, EAssetFrozen); }
public fun account_frozen(cond: bool) { assert!(cond, EAccountFrozen); }
public fun account_blocked(cond: bool) { assert!(cond, EAccountBlocked); }
public fun balance_too_low(cond: bool) { assert!(cond, EBalanceTooLow); }
public fun invalid_address(cond: bool) { assert!(cond, EInvalidAddress); }
public fun overflow(cond: bool) { assert!(cond, EOverflow); }
public fun pool_already_exists(cond: bool) { assert!(cond, EPoolAlreadyExists); }
public fun pool_not_found(cond: bool) { assert!(cond, EPoolNotFound); }
public fun same_asset(cond: bool) { assert!(cond, ESameAsset); }
public fun zero_amount(cond: bool) { assert!(cond, EZeroAmount); }
public fun zero_reserves(cond: bool) { assert!(cond, EZeroReserves); }
public fun zero_liquidity(cond: bool) { assert!(cond, EZeroLiquidity); }
public fun below_min_amount(cond: bool) { assert!(cond, EBelowMinAmount); }
public fun more_than_reserve(cond: bool) { assert!(cond, EMoreThanReserve); }
public fun invalid_swap_path(cond: bool) { assert!(cond, EInvalidSwapPath); }
public fun exceeds_max_in(cond: bool) { assert!(cond, EExceedsMaxIn); }
public fun constant_product_invariant(cond: bool) { assert!(cond, EConstantProductInvariant); }
public fun invalid_fee_bps(cond: bool) { assert!(cond, EInvalidFeeBps); }
