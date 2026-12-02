//! Pure, deterministic integer math and protocol constants for TTI v2.4.
//!
//! Kept 100% free of `ic-cdk` dependencies so formulas can be unit- and
//! property-tested natively (`W0.10`, `W0.12`, `W8.5`).

use tti_types::ProtocolError;

pub const TTI_DECIMALS: u8 = 8;
pub const IS_DECIMALS: u8 = 8;

pub const USD_SCALE: u128 = 100_000_000; // $1.00 in 8-decimal USD
pub const E8S_PER_UNIT: u128 = 100_000_000;
pub const TTI_CAP_E8S: u128 = 10_000 * E8S_PER_UNIT; // 10^12 base units
pub const MIN_MINT_TTI_E8S: u128 = 10_000; // 0.00010000 TTI
pub const TTI_TRANSFER_FEE_E8S: u128 = 100; // 0.00000100 TTI

pub const RESERVE_PER_TTI_USD_E8S: u128 = 10_000 * USD_SCALE;
pub const FEE_BASE_PER_TTI_USD_E8S: u128 = 20_000 * USD_SCALE;
pub const GENESIS_IS_USD_E8S: u128 = 20_000 * USD_SCALE;
pub const POOL_OPEN_SIDE_USD_E8S: u128 = 100 * USD_SCALE;
pub const BATCH_FLOOR_USD_E8S: u128 = USD_SCALE;

pub const MINIMUM_IS_LIQUIDITY: u128 = 1_000;
pub const EPOCH_DURATION_SECS: u64 = 15 * 60;
pub const EPOCH_DURATION_NS: u64 = EPOCH_DURATION_SECS * 1_000_000_000;
pub const FEE_INDEX_SCALE: u128 = 1_000_000_000_000_000_000_000_000; // 10^24

pub const BPS_DENOMINATOR: u128 = 10_000;
pub const SWAP_FEE_BPS: u128 = 30;
pub const LP_FEE_SHARE_BPS: u128 = 7_000; // 70%
pub const CREATOR_FEE_SHARE_BPS: u128 = 2_000; // 20%
pub const PPL_FEE_SHARE_BPS: u128 = 1_000; // 10%
pub const PPL_RATIO_BPS: u128 = 3;

pub const PHASE2_PAYOUT_BPS: u128 = 9_500; // 95% of b
pub const POOL_OPEN_PARITY_BPS: u128 = 50; // +-0.50%
pub const MAX_ZAP_IMPACT_BPS: u128 = 100; // 1.00%
pub const MAX_CONV_SLIPPAGE_BPS: u128 = 150; // 1.50%
pub const MAX_SLICE_IMPACT_BPS: u128 = 100; // 1.00%

pub const STABLE_DEPEG_BPS: u128 = 200; // >2% triggers stablecoin quarantine
pub const VOLATILE_DEPEG_BPS: u128 = 1_500; // >15% triggers volatile quarantine
pub const DENSITY_DROP_BPS: u128 = 3_000; // >30% density drop triggers quarantine

pub const XRC_REFRESH_SECS: u64 = 60;
pub const XRC_MAX_AGE_NS: u64 = 120_000_000_000; // 120s
pub const TWAP_EPOCHS: usize = 4; // 4 closed epochs (1 hour)
pub const DELIST_NOTICE_NS: u64 = 5 * 86_400 * 1_000_000_000; // 5 days

pub const MAX_CORE_POOLS: usize = 16;
pub const MAX_CORE_ASSETS: usize = 8;
pub const MAX_OUT_ZAP_TRANSFERS: usize = 6;

pub const DEFAULT_FEE_BPS: u128 = 300; // 3%
pub const REVIVAL_GRACE_EPOCHS: u64 = 96; // 24h
pub const REVIVAL_SLOPE_EPOCHS: u64 = 3_200; // 3%/day -> +100%
pub const REVIVAL_MAX_EPOCHS: u64 = 3_296; // 34d 8h

pub const ORIGINATION_MAX_LTV_BPS: u128 = 8_000;
pub const YELLOW_ZONE_LTV_BPS: u128 = 8_700;
pub const SEIZURE_LTV_BPS: u128 = 9_000;
pub const LENDING_CAP_R_EFF_BPS: u128 = 6_500;
pub const AGGREGATE_CAP_R_EFF_BPS: u128 = 8_000;

/// Full 128x128 -> 256-bit multiplication `(hi, lo)`.
pub fn mul_wide_u128(a: u128, b: u128) -> (u128, u128) {
    let a_lo = a & 0xFFFF_FFFF_FFFF_FFFF;
    let a_hi = a >> 64;
    let b_lo = b & 0xFFFF_FFFF_FFFF_FFFF;
    let b_hi = b >> 64;

    let p0 = a_lo * b_lo;
    let p1 = a_lo * b_hi;
    let p2 = a_hi * b_lo;
    let p3 = a_hi * b_hi;

    let mid = (p0 >> 64) + (p1 & 0xFFFF_FFFF_FFFF_FFFF) + (p2 & 0xFFFF_FFFF_FFFF_FFFF);
    let lo = (p0 & 0xFFFF_FFFF_FFFF_FFFF) | ((mid & 0xFFFF_FFFF_FFFF_FFFF) << 64);
    let hi = p3 + (p1 >> 64) + (p2 >> 64) + (mid >> 64);
    (hi, lo)
}

/// Exact division of a 256-bit unsigned integer `(hi, lo)` by `denom: u128`.
/// Returns `(quotient, remainder)`, or `Overflow` if quotient > `u128::MAX`.
pub fn div_u256_by_u128(hi: u128, lo: u128, denom: u128) -> Result<(u128, u128), ProtocolError> {
    if denom == 0 {
        return Err(ProtocolError::InvalidInput("division by zero".into()));
    }
    if hi >= denom {
        return Err(ProtocolError::Overflow(
            "256-bit division quotient exceeds u128::MAX".into(),
        ));
    }
    if hi == 0 {
        return Ok((lo / denom, lo % denom));
    }
    let mut rem = hi;
    let mut q = 0u128;
    for i in (0..128).rev() {
        let top_bit = (rem >> 127) != 0;
        let next_bit = (lo >> i) & 1;
        rem = (rem << 1) | next_bit;
        if top_bit || rem >= denom {
            rem = rem.wrapping_sub(denom);
            q |= 1u128 << i;
        }
    }
    Ok((q, rem))
}

/// Integer square root (`floor(sqrt(x))`) over `u128` via Newton's method.
pub fn floor_sqrt_u128(x: u128) -> u128 {
    if x < 2 {
        return x;
    }
    let mut z = 1u128 << ((128 - x.leading_zeros()).div_ceil(2));
    loop {
        let next = (z + x / z) >> 1;
        if next >= z {
            return z;
        }
        z = next;
    }
}

/// Checked `ceil(num / denom)`.
pub fn ceil_div_u128(num: u128, denom: u128) -> Result<u128, ProtocolError> {
    if denom == 0 {
        return Err(ProtocolError::InvalidInput("division by zero".into()));
    }
    if num == 0 {
        return Ok(0);
    }
    Ok((num - 1) / denom + 1)
}

/// Checked 256-bit intermediate `floor(a * b / denom)`.
pub fn mul_div_floor(a: u128, b: u128, denom: u128) -> Result<u128, ProtocolError> {
    if denom == 0 {
        return Err(ProtocolError::InvalidInput("division by zero".into()));
    }
    if a == 0 || b == 0 {
        return Ok(0);
    }
    let (hi, lo) = mul_wide_u128(a, b);
    let (q, _) = div_u256_by_u128(hi, lo, denom)?;
    Ok(q)
}

/// Checked 256-bit intermediate `ceil(a * b / denom)`.
pub fn mul_div_ceil(a: u128, b: u128, denom: u128) -> Result<u128, ProtocolError> {
    if denom == 0 {
        return Err(ProtocolError::InvalidInput("division by zero".into()));
    }
    if a == 0 || b == 0 {
        return Ok(0);
    }
    let (hi, lo) = mul_wide_u128(a, b);
    let (q, rem) = div_u256_by_u128(hi, lo, denom)?;
    if rem > 0 {
        q.checked_add(1)
            .ok_or_else(|| ProtocolError::Overflow("mul_div_ceil overflow".into()))
    } else {
        Ok(q)
    }
}

pub fn pow10_u128(exp: u8) -> Result<u128, ProtocolError> {
    10u128
        .checked_pow(exp as u32)
        .ok_or_else(|| ProtocolError::Overflow(format!("10^{exp} overflows u128")))
}

/// Converts token base units (with `decimals`) into 8-decimal USD using `price_usd_e8s` (floor).
pub fn token_to_usd_floor(
    amount: u128,
    decimals: u8,
    price_usd_e8s: u128,
) -> Result<u128, ProtocolError> {
    if amount == 0 || price_usd_e8s == 0 {
        return Ok(0);
    }
    let unit = pow10_u128(decimals)?;
    mul_div_floor(amount, price_usd_e8s, unit)
}

/// Converts token base units (with `decimals`) into 8-decimal USD using `price_usd_e8s` (ceil).
pub fn token_to_usd_ceil(
    amount: u128,
    decimals: u8,
    price_usd_e8s: u128,
) -> Result<u128, ProtocolError> {
    if amount == 0 || price_usd_e8s == 0 {
        return Ok(0);
    }
    let unit = pow10_u128(decimals)?;
    mul_div_ceil(amount, price_usd_e8s, unit)
}

/// Converts 8-decimal USD into token base units (`floor`).
pub fn usd_to_token_floor(
    usd_e8s: u128,
    decimals: u8,
    price_usd_e8s: u128,
) -> Result<u128, ProtocolError> {
    if price_usd_e8s == 0 {
        return Err(ProtocolError::OracleStaleOrUnavailable(
            "zero USD price".into(),
        ));
    }
    let unit = pow10_u128(decimals)?;
    mul_div_floor(usd_e8s, unit, price_usd_e8s)
}

/// Converts 8-decimal USD into token base units (`ceil`).
pub fn usd_to_token_ceil(
    usd_e8s: u128,
    decimals: u8,
    price_usd_e8s: u128,
) -> Result<u128, ProtocolError> {
    if price_usd_e8s == 0 {
        return Err(ProtocolError::OracleStaleOrUnavailable(
            "zero USD price".into(),
        ));
    }
    let unit = pow10_u128(decimals)?;
    mul_div_ceil(usd_e8s, unit, price_usd_e8s)
}

/// Absolute difference in bps relative to `max(a, b)` (or `b` if parity vs oracle).
pub fn abs_diff_bps(a: u128, b: u128) -> Result<u128, ProtocolError> {
    if a == 0 && b == 0 {
        return Ok(0);
    }
    let denom = a.max(b);
    let diff = a.abs_diff(b);
    mul_div_ceil(diff, BPS_DENOMINATOR, denom)
}

/// Absolute deviation in bps against a reference `ref_val`.
pub fn deviation_bps(val: u128, ref_val: u128) -> Result<u128, ProtocolError> {
    if ref_val == 0 {
        return Err(ProtocolError::InvalidInput("zero reference value".into()));
    }
    let diff = val.abs_diff(ref_val);
    mul_div_ceil(diff, BPS_DENOMINATOR, ref_val)
}

/// Creator margin in 8-decimal USD (`§16.1`):
/// `gross = ceil(base * 100 / 99)`, `margin = gross - base` where `base = $20,000 * q`.
pub fn creator_margin_usd_e8s(q_e8s: u128) -> Result<u128, ProtocolError> {
    let base = mul_div_floor(FEE_BASE_PER_TTI_USD_E8S, q_e8s, E8S_PER_UNIT)?;
    let gross = mul_div_ceil(base, 100, 99)?;
    gross
        .checked_sub(base)
        .ok_or_else(|| ProtocolError::Overflow("creator_margin underflow".into()))
}

/// Swap fee split (`§16.1`): 70% LPs (+ remainders), 20% creator (floor), 10% PPL (floor).
pub fn split_swap_fee(fee: u128) -> (u128, u128, u128) {
    let to_creator = fee * CREATOR_FEE_SHARE_BPS / BPS_DENOMINATOR;
    let to_ppl = fee * PPL_FEE_SHARE_BPS / BPS_DENOMINATOR;
    let to_lps = fee.saturating_sub(to_creator).saturating_sub(to_ppl);
    (to_lps, to_creator, to_ppl)
}

/// Checked constant-product `exact_in` swap output with 30 bps fee (`I-10`, `§16.1`).
/// Uses `ceil` rounding for `fee` in the protocol's favor (§14.1, §16.1 line 1051).
/// Returns `(amount_out, total_fee)`.
pub fn constant_product_exact_in(
    amount_in: u128,
    reserve_in: u128,
    reserve_out: u128,
) -> Result<(u128, u128), ProtocolError> {
    if amount_in == 0 || reserve_in == 0 || reserve_out == 0 {
        return Err(ProtocolError::InvalidInput(
            "swap input and reserves must be non-zero".into(),
        ));
    }
    let fee = mul_div_ceil(amount_in, SWAP_FEE_BPS, BPS_DENOMINATOR)?;
    let net_in = amount_in
        .checked_sub(fee)
        .ok_or_else(|| ProtocolError::Overflow("fee exceeds amount_in".into()))?;
    if net_in == 0 {
        return Ok((0, fee));
    }
    let denominator = reserve_in
        .checked_add(net_in)
        .ok_or_else(|| ProtocolError::Overflow("swap denominator overflow".into()))?;
    let amount_out = mul_div_floor(net_in, reserve_out, denominator)?;
    Ok((amount_out, fee))
}

/// Checked constant-product `exact_out` swap input with 30 bps fee (`I-10`, `§14.1`).
/// Uses ceiling rounding on both `net_in` and `amount_in` so `k' >= k` and protocol never under-collects.
/// Returns `(amount_in_gross, total_fee)`.
pub fn constant_product_exact_out(
    amount_out: u128,
    reserve_in: u128,
    reserve_out: u128,
) -> Result<(u128, u128), ProtocolError> {
    if amount_out == 0 || reserve_in == 0 || reserve_out == 0 {
        return Err(ProtocolError::InvalidInput(
            "swap output and reserves must be non-zero".into(),
        ));
    }
    if amount_out >= reserve_out {
        return Err(ProtocolError::InsufficientEscrowBalance {
            required: amount_out.into(),
            available: reserve_out.into(),
        });
    }
    let remaining_out = reserve_out - amount_out;
    let net_in = mul_div_ceil(reserve_in, amount_out, remaining_out)?;
    let amount_in = mul_div_ceil(net_in, BPS_DENOMINATOR, BPS_DENOMINATOR - SWAP_FEE_BPS)?;
    let fee = amount_in
        .checked_sub(net_in)
        .ok_or_else(|| ProtocolError::Overflow("exact_out fee underflow".into()))?;
    Ok((amount_in, fee))
}

/// Price impact in bps of adding `net_in` into `reserve_in` on a constant-product curve:
/// spot price moves from `r_in / r_out` to `(r_in + net_in)^2 / (r_in * r_out)`.
/// Linear / exact spot-move impact is `net_in / (reserve_in + net_in)` in bps (ceil).
pub fn constant_product_impact_bps(
    amount_in: u128,
    reserve_in: u128,
) -> Result<u128, ProtocolError> {
    if reserve_in == 0 {
        return Err(ProtocolError::InvalidInput("zero reserve_in".into()));
    }
    if amount_in == 0 {
        return Ok(0);
    }
    let denom = reserve_in
        .checked_add(amount_in)
        .ok_or_else(|| ProtocolError::Overflow("impact denom overflow".into()))?;
    mul_div_ceil(amount_in, BPS_DENOMINATOR, denom)
}

/// Maximum `amount_in` whose impact `amount_in / (reserve_in + amount_in) <= max_impact_bps / 10_000`.
pub fn max_input_for_impact_bps(
    reserve_in: u128,
    max_impact_bps: u128,
) -> Result<u128, ProtocolError> {
    if max_impact_bps >= BPS_DENOMINATOR {
        return Ok(u128::MAX);
    }
    if max_impact_bps == 0 || reserve_in == 0 {
        return Ok(0);
    }
    mul_div_floor(reserve_in, max_impact_bps, BPS_DENOMINATOR - max_impact_bps)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn constants_match_spec() {
        assert_eq!(TTI_CAP_E8S, 1_000_000_000_000);
        assert_eq!(MIN_MINT_TTI_E8S, 10_000);
        assert_eq!(TTI_TRANSFER_FEE_E8S, 100);
        assert_eq!(
            LP_FEE_SHARE_BPS + CREATOR_FEE_SHARE_BPS + PPL_FEE_SHARE_BPS,
            BPS_DENOMINATOR
        );
    }

    #[test]
    fn sqrt_exact_and_floor() {
        assert_eq!(floor_sqrt_u128(0), 0);
        assert_eq!(floor_sqrt_u128(1), 1);
        assert_eq!(floor_sqrt_u128(15), 3);
        assert_eq!(floor_sqrt_u128(16), 4);
        assert_eq!(floor_sqrt_u128(100_000_000), 10_000);
    }

    #[test]
    fn wide_mul_div_handles_18_decimals_and_scale() {
        // 1,000 ckETH (10^21) * SCALE (10^24) / 10^18 = 10^27
        let a = 1_000_000_000_000_000_000_000u128; // 10^21
        let out = mul_div_floor(a, FEE_INDEX_SCALE, 1_000_000_000_000_000_000u128).unwrap();
        assert_eq!(out, 1_000 * FEE_INDEX_SCALE);

        // Ceil rounds up remainder
        let c = mul_div_ceil(10, 1, 3).unwrap();
        assert_eq!(c, 4);
        assert_eq!(mul_div_ceil(9, 1, 3).unwrap(), 3);
    }

    #[test]
    fn creator_margin_matches_spec_walkthrough() {
        // 1 TTI -> $202.02020203
        assert_eq!(
            creator_margin_usd_e8s(E8S_PER_UNIT).unwrap(),
            20_202_020_203
        );
        // 0.0001 TTI -> $0.02020203
        assert_eq!(creator_margin_usd_e8s(MIN_MINT_TTI_E8S).unwrap(), 2_020_203);
    }

    #[test]
    fn swap_exact_in_and_out_preserve_k() {
        let (out, fee) = constant_product_exact_in(10_000, 1_000_000, 1_000_000).unwrap();
        assert_eq!(fee, 30);
        assert_eq!(out, (9_970u128 * 1_000_000) / (1_000_000 + 9_970));

        // Exact out
        let (in_gross, out_fee) = constant_product_exact_out(out, 1_000_000, 1_000_000).unwrap();
        let net_in = in_gross - out_fee;
        let k_before = 1_000_000u128 * 1_000_000u128;
        let k_after = (1_000_000u128 + net_in) * (1_000_000u128 - out);
        assert!(k_after >= k_before);
    }

    #[test]
    fn split_fee_remainders_go_to_lps() {
        let (lps, creator, ppl) = split_swap_fee(33);
        assert_eq!(creator, 6);
        assert_eq!(ppl, 3);
        assert_eq!(lps, 24);
        assert_eq!(lps + creator + ppl, 33);
    }
}
