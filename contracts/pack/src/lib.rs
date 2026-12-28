//! StockPacks: pay mock USDC, open a pack, keep the mock tokenized stock inside.
//!
//! Buying and revealing are separate transactions on purpose. If they were one,
//! a buyer could wrap the call and revert whenever the outcome was bad.
#![no_std]
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error,
    token::TokenClient, Address, Env,
};

/// Ledgers after purchase during which only `reveal` works. After that, only
/// `refund` works. 60 ledgers is roughly five minutes.
pub const REFUND_TIMEOUT: u32 = 60;

/// Odds are expressed out of this number.
pub const ODDS_TOTAL: u32 = 10_000;

/// Largest possible payout (Grail): 0.25 mTSLA with 7 decimals.
pub const MAX_PAYOUT: i128 = 2_500_000;

const DAY_IN_LEDGERS: u32 = 17_280;
const TTL_EXTEND_TO: u32 = 30 * DAY_IN_LEDGERS;
const TTL_THRESHOLD: u32 = TTL_EXTEND_TO - DAY_IN_LEDGERS;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    InvalidPrice = 1,
    /// Not enough unreserved stock to cover the largest payout.
    SoldOut = 2,
    PackNotFound = 3,
    /// The pack was already revealed or refunded.
    AlreadySettled = 4,
    /// Too late to reveal: the refund window has opened.
    RevealExpired = 5,
    /// Too early to refund: the pack can still be revealed.
    RefundTooEarly = 6,
}

#[contracttype]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Status {
    Pending = 0,
    Revealed = 1,
    Refunded = 2,
}

#[contracttype]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Tier {
    /// The pack has not been revealed.
    None = 0,
    Dust = 1,
    Common = 2,
    Rare = 3,
    Grail = 4,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Pack {
    pub buyer: Address,
    pub status: Status,
    pub tier: Tier,
    /// mTSLA paid out, in units of 10^-7. Zero until revealed.
    pub amount: i128,
    /// Ledger sequence of the purchase.
    pub bought_at: u32,
}

/// Everything a client needs to show the shop.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Info {
    pub price: i128,
    /// mTSLA not reserved by pending packs.
    pub available: i128,
    pub max_payout: i128,
    pub refund_timeout: u32,
    pub packs_sold: u64,
}

#[contracttype]
enum DataKey {
    Admin,
    Usdc,
    Stock,
    Price,
    /// mTSLA set aside for pending packs.
    Reserved,
    /// Number of packs sold, which is also the last pack ID.
    PacksSold,
    Pack(u64),
}

#[contractevent(topics = ["bought"])]
pub struct Bought {
    #[topic]
    pub buyer: Address,
    pub pack_id: u64,
    pub price: i128,
}

#[contractevent(topics = ["revealed"])]
pub struct Revealed {
    #[topic]
    pub buyer: Address,
    pub pack_id: u64,
    pub tier: Tier,
    pub amount: i128,
}

#[contractevent(topics = ["refunded"])]
pub struct Refunded {
    #[topic]
    pub buyer: Address,
    pub pack_id: u64,
    pub price: i128,
}

/// Map a roll in `0..ODDS_TOTAL` to a tier and its payout.
fn outcome(roll: u32) -> (Tier, i128) {
    match roll {
        0..=5_999 => (Tier::Dust, 50_000),
        6_000..=8_999 => (Tier::Common, 250_000),
        9_000..=9_899 => (Tier::Rare, 750_000),
        _ => (Tier::Grail, MAX_PAYOUT),
    }
}

#[contract]
pub struct PackContract;

#[contractimpl]
impl PackContract {
    pub fn __constructor(env: Env, admin: Address, usdc: Address, stock: Address, price: i128) {
        if price <= 0 {
            panic_with_error!(&env, Error::InvalidPrice);
        }
        let store = env.storage().instance();
        store.set(&DataKey::Admin, &admin);
        store.set(&DataKey::Usdc, &usdc);
        store.set(&DataKey::Stock, &stock);
        store.set(&DataKey::Price, &price);
        store.set(&DataKey::Reserved, &0i128);
        store.set(&DataKey::PacksSold, &0u64);
    }

    /// Take payment and store a pending pack. Fails when the contract could not
    /// cover the largest payout on top of what pending packs may already need.
    pub fn buy_pack(env: Env, buyer: Address) -> Result<u64, Error> {
        buyer.require_auth();
        extend_instance(&env);

        if available(&env) < MAX_PAYOUT {
            return Err(Error::SoldOut);
        }

        let price: i128 = get(&env, &DataKey::Price);
        let pack_id = get::<u64>(&env, &DataKey::PacksSold) + 1;
        env.storage().instance().set(&DataKey::PacksSold, &pack_id);
        add_reserved(&env, MAX_PAYOUT);
        save_pack(
            &env,
            pack_id,
            &Pack {
                buyer: buyer.clone(),
                status: Status::Pending,
                tier: Tier::None,
                amount: 0,
                bought_at: env.ledger().sequence(),
            },
        );

        token(&env, &DataKey::Usdc).transfer(&buyer, env.current_contract_address(), &price);
        Bought {
            buyer,
            pack_id,
            price,
        }
        .publish(&env);
        Ok(pack_id)
    }

    /// Roll the outcome and pay the buyer. Admin only.
    ///
    /// `env.prng()` is demo-grade randomness, not a verifiable VRF.
    pub fn reveal(env: Env, pack_id: u64) -> Result<Pack, Error> {
        get::<Address>(&env, &DataKey::Admin).require_auth();
        extend_instance(&env);

        let mut pack = load_pending(&env, pack_id)?;
        if refund_open(&env, &pack) {
            return Err(Error::RevealExpired);
        }

        let roll: u64 = env.prng().gen_range(0..u64::from(ODDS_TOTAL));
        let (tier, amount) = outcome(roll as u32);
        pack.status = Status::Revealed;
        pack.tier = tier;
        pack.amount = amount;
        save_pack(&env, pack_id, &pack);
        add_reserved(&env, -MAX_PAYOUT);

        token(&env, &DataKey::Stock).transfer(
            &env.current_contract_address(),
            &pack.buyer,
            &amount,
        );
        Revealed {
            buyer: pack.buyer.clone(),
            pack_id,
            tier,
            amount,
        }
        .publish(&env);
        Ok(pack)
    }

    /// Return the payment for a pack that was never revealed. Buyer only.
    pub fn refund(env: Env, pack_id: u64) -> Result<(), Error> {
        let mut pack = load_pending(&env, pack_id)?;
        pack.buyer.require_auth();
        extend_instance(&env);

        if !refund_open(&env, &pack) {
            return Err(Error::RefundTooEarly);
        }

        pack.status = Status::Refunded;
        save_pack(&env, pack_id, &pack);
        add_reserved(&env, -MAX_PAYOUT);

        let price: i128 = get(&env, &DataKey::Price);
        token(&env, &DataKey::Usdc).transfer(&env.current_contract_address(), &pack.buyer, &price);
        Refunded {
            buyer: pack.buyer,
            pack_id,
            price,
        }
        .publish(&env);
        Ok(())
    }

    pub fn get_pack(env: Env, pack_id: u64) -> Result<Pack, Error> {
        load_pack(&env, pack_id)
    }

    pub fn info(env: Env) -> Info {
        Info {
            price: get(&env, &DataKey::Price),
            available: available(&env),
            max_payout: MAX_PAYOUT,
            refund_timeout: REFUND_TIMEOUT,
            packs_sold: get(&env, &DataKey::PacksSold),
        }
    }
}

/// Read a value the constructor always sets.
fn get<T: soroban_sdk::TryFromVal<Env, soroban_sdk::Val>>(env: &Env, key: &DataKey) -> T {
    env.storage().instance().get(key).unwrap()
}

fn token<'a>(env: &'a Env, key: &DataKey) -> TokenClient<'a> {
    TokenClient::new(env, &get(env, key))
}

fn available(env: &Env) -> i128 {
    token(env, &DataKey::Stock).balance(&env.current_contract_address())
        - get::<i128>(env, &DataKey::Reserved)
}

fn add_reserved(env: &Env, delta: i128) {
    let reserved: i128 = get(env, &DataKey::Reserved);
    env.storage()
        .instance()
        .set(&DataKey::Reserved, &(reserved + delta));
}

fn refund_open(env: &Env, pack: &Pack) -> bool {
    env.ledger().sequence() >= pack.bought_at + REFUND_TIMEOUT
}

fn load_pack(env: &Env, pack_id: u64) -> Result<Pack, Error> {
    env.storage()
        .persistent()
        .get(&DataKey::Pack(pack_id))
        .ok_or(Error::PackNotFound)
}

fn load_pending(env: &Env, pack_id: u64) -> Result<Pack, Error> {
    let pack = load_pack(env, pack_id)?;
    if pack.status != Status::Pending {
        return Err(Error::AlreadySettled);
    }
    Ok(pack)
}

fn save_pack(env: &Env, pack_id: u64, pack: &Pack) {
    let key = DataKey::Pack(pack_id);
    let store = env.storage().persistent();
    store.set(&key, pack);
    store.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
}

fn extend_instance(env: &Env) {
    env.storage()
        .instance()
        .extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
}

#[cfg(test)]
mod test;
