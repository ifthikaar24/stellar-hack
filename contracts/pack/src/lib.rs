//! StockPacks: pay mock USDC, open a pack, keep the mock tokenized stocks inside.
//!
//! Buying and revealing are separate transactions on purpose. If they were one,
//! a buyer could wrap the call and revert whenever the outcome was bad.
//!
//! A transaction must declare the ledger entries it touches before it runs, and
//! the simulation that works them out draws different random numbers. So `reveal`
//! does the same reads, writes and transfers whatever the outcome is.
#![no_std]
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error,
    token::TokenClient, Address, Env, Vec,
};

/// Ledgers after purchase during which only `reveal` works. After that, only
/// `refund` works. 60 ledgers is roughly five minutes.
pub const REFUND_TIMEOUT: u32 = 60;

/// Odds are expressed out of this number.
pub const ODDS_TOTAL: u32 = 10_000;

/// One whole token. Stellar assets have 7 decimals.
pub const UNIT: i128 = 10_000_000;

/// Value of the best card (Grail), in units of 10^-7 mUSDC.
pub const MAX_VALUE: i128 = 100 * UNIT;

const DAY_IN_LEDGERS: u32 = 17_280;
const TTL_EXTEND_TO: u32 = 30 * DAY_IN_LEDGERS;
const TTL_THRESHOLD: u32 = TTL_EXTEND_TO - DAY_IN_LEDGERS;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    /// A price is not positive, or there are no stocks.
    InvalidSetup = 1,
    /// Not enough unreserved stock to cover the largest payouts.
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
    /// No card. The third slot of a pack that held only two.
    None = 0,
    Dust = 1,
    Common = 2,
    Rare = 3,
    Grail = 4,
}

/// What a buyer can choose.
#[contracttype]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Product {
    /// One card.
    Single = 0,
    /// Two or three cards, equally likely.
    Pack = 1,
}

impl Product {
    /// The most cards this can hold.
    fn slots(self) -> u32 {
        match self {
            Product::Single => 1,
            Product::Pack => 3,
        }
    }
}

/// A stock that cards can hold.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Stock {
    pub token: Address,
    /// Fixed demo price of one share, in units of 10^-7 mUSDC.
    pub price: i128,
}

impl Stock {
    fn amount_for(&self, value: i128) -> i128 {
        value * UNIT / self.price
    }
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Card {
    /// Index into `Info::stocks`.
    pub stock: u32,
    pub tier: Tier,
    /// Shares paid out, in units of 10^-7.
    pub amount: i128,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Pack {
    pub buyer: Address,
    pub product: Product,
    /// mUSDC paid, in units of 10^-7. Returned by a refund.
    pub paid: i128,
    pub status: Status,
    /// Empty until revealed. A pack then always has three slots, and the last
    /// one has `Tier::None` when the pack held two cards.
    pub cards: Vec<Card>,
    /// Ledger sequence of the purchase.
    pub bought_at: u32,
}

/// Everything a client needs to show the shop.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Info {
    pub single_price: i128,
    pub pack_price: i128,
    pub stocks: Vec<Stock>,
    /// Cards the contract can still sell with every payout covered.
    pub cards_available: u32,
    pub refund_timeout: u32,
    pub packs_sold: u64,
}

#[contracttype]
enum DataKey {
    Admin,
    Usdc,
    Stocks,
    SinglePrice,
    PackPrice,
    /// Cards that pending packs may still pay out.
    ReservedCards,
    /// Number of packs sold, which is also the last pack ID.
    PacksSold,
    Pack(u64),
}

#[contractevent(topics = ["bought"])]
pub struct Bought {
    #[topic]
    pub buyer: Address,
    pub pack_id: u64,
    pub product: Product,
    pub paid: i128,
}

#[contractevent(topics = ["revealed"])]
pub struct Revealed {
    #[topic]
    pub buyer: Address,
    pub pack_id: u64,
    pub cards: Vec<Card>,
}

#[contractevent(topics = ["refunded"])]
pub struct Refunded {
    #[topic]
    pub buyer: Address,
    pub pack_id: u64,
    pub paid: i128,
}

/// Map a roll in `0..ODDS_TOTAL` to a tier and its value in mUSDC units.
fn outcome(roll: u32) -> (Tier, i128) {
    match roll {
        0..=5_999 => (Tier::Dust, 2 * UNIT),
        6_000..=8_999 => (Tier::Common, 10 * UNIT),
        9_000..=9_899 => (Tier::Rare, 30 * UNIT),
        _ => (Tier::Grail, MAX_VALUE),
    }
}

#[contract]
pub struct PackContract;

#[contractimpl]
impl PackContract {
    pub fn __constructor(
        env: Env,
        admin: Address,
        usdc: Address,
        stocks: Vec<Stock>,
        single_price: i128,
        pack_price: i128,
    ) {
        let prices_valid = single_price > 0 && pack_price > 0 && stocks.iter().all(|s| s.price > 0);
        if stocks.is_empty() || !prices_valid {
            panic_with_error!(&env, Error::InvalidSetup);
        }
        let store = env.storage().instance();
        store.set(&DataKey::Admin, &admin);
        store.set(&DataKey::Usdc, &usdc);
        store.set(&DataKey::Stocks, &stocks);
        store.set(&DataKey::SinglePrice, &single_price);
        store.set(&DataKey::PackPrice, &pack_price);
        store.set(&DataKey::ReservedCards, &0u32);
        store.set(&DataKey::PacksSold, &0u64);
    }

    /// Take payment and store a pending pack. Fails when the contract could not
    /// cover the largest payouts on top of what pending packs may already need.
    pub fn buy_pack(env: Env, buyer: Address, product: Product) -> Result<u64, Error> {
        buyer.require_auth();
        extend_instance(&env);

        if cards_available(&env) < product.slots() {
            return Err(Error::SoldOut);
        }
        reserve(&env, product);

        let paid: i128 = get(
            &env,
            &match product {
                Product::Single => DataKey::SinglePrice,
                Product::Pack => DataKey::PackPrice,
            },
        );
        let pack_id = get::<u64>(&env, &DataKey::PacksSold) + 1;
        env.storage().instance().set(&DataKey::PacksSold, &pack_id);
        save_pack(
            &env,
            pack_id,
            &Pack {
                buyer: buyer.clone(),
                product,
                paid,
                status: Status::Pending,
                cards: Vec::new(&env),
                bought_at: env.ledger().sequence(),
            },
        );

        usdc(&env).transfer(&buyer, env.current_contract_address(), &paid);
        Bought {
            buyer,
            pack_id,
            product,
            paid,
        }
        .publish(&env);
        Ok(pack_id)
    }

    /// Draw the cards and pay the buyer. Admin only.
    ///
    /// `env.prng()` is demo-grade randomness, not a verifiable VRF.
    pub fn reveal(env: Env, pack_id: u64) -> Result<Pack, Error> {
        get::<Address>(&env, &DataKey::Admin).require_auth();
        extend_instance(&env);

        let mut pack = load_pending(&env, pack_id)?;
        if refund_open(&env, &pack) {
            return Err(Error::RevealExpired);
        }

        let stocks: Vec<Stock> = get(&env, &DataKey::Stocks);
        pack.cards = draw(&env, pack.product, &stocks);
        pack.status = Status::Revealed;
        save_pack(&env, pack_id, &pack);
        release(&env, pack.product);

        // Every stock is transferred, even an amount of zero. See the module docs.
        for (index, stock) in stocks.iter().enumerate() {
            let total: i128 = pack
                .cards
                .iter()
                .filter(|card| card.stock == index as u32)
                .map(|card| card.amount)
                .sum();
            TokenClient::new(&env, &stock.token).transfer(
                &env.current_contract_address(),
                &pack.buyer,
                &total,
            );
        }
        Revealed {
            buyer: pack.buyer.clone(),
            pack_id,
            cards: pack.cards.clone(),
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
        release(&env, pack.product);

        usdc(&env).transfer(&env.current_contract_address(), &pack.buyer, &pack.paid);
        Refunded {
            buyer: pack.buyer,
            pack_id,
            paid: pack.paid,
        }
        .publish(&env);
        Ok(())
    }

    pub fn get_pack(env: Env, pack_id: u64) -> Result<Pack, Error> {
        load_pack(&env, pack_id)
    }

    pub fn info(env: Env) -> Info {
        Info {
            single_price: get(&env, &DataKey::SinglePrice),
            pack_price: get(&env, &DataKey::PackPrice),
            stocks: get(&env, &DataKey::Stocks),
            cards_available: cards_available(&env),
            refund_timeout: REFUND_TIMEOUT,
            packs_sold: get(&env, &DataKey::PacksSold),
        }
    }
}

/// Fill every slot of a product. Each card's stock and tier are independent.
fn draw(env: &Env, product: Product, stocks: &Vec<Stock>) -> Vec<Card> {
    let random = env.prng();
    let roll = |bound: u32| random.gen_range::<u64>(0..u64::from(bound)) as u32;

    let third_card = roll(2) == 1;
    let mut cards = Vec::new(env);
    for slot in 0..product.slots() {
        let stock = roll(stocks.len());
        let (tier, value) = outcome(roll(ODDS_TOTAL));
        cards.push_back(if slot < 2 || third_card {
            Card {
                stock,
                tier,
                amount: stocks.get_unchecked(stock).amount_for(value),
            }
        } else {
            Card {
                stock: 0,
                tier: Tier::None,
                amount: 0,
            }
        });
    }
    cards
}

/// Read a value the constructor always sets.
fn get<T: soroban_sdk::TryFromVal<Env, soroban_sdk::Val>>(env: &Env, key: &DataKey) -> T {
    env.storage().instance().get(key).unwrap()
}

fn usdc(env: &Env) -> TokenClient<'_> {
    TokenClient::new(env, &get(env, &DataKey::Usdc))
}

/// How many more cards could all be Grails of the scarcest stock.
fn cards_available(env: &Env) -> u32 {
    let covered = get::<Vec<Stock>>(env, &DataKey::Stocks)
        .iter()
        .map(|stock| {
            let balance =
                TokenClient::new(env, &stock.token).balance(&env.current_contract_address());
            u32::try_from(balance / stock.amount_for(MAX_VALUE)).unwrap_or(u32::MAX)
        })
        .min()
        .unwrap_or(0);
    covered.saturating_sub(get(env, &DataKey::ReservedCards))
}

fn reserve(env: &Env, product: Product) {
    let reserved: u32 = get(env, &DataKey::ReservedCards);
    env.storage()
        .instance()
        .set(&DataKey::ReservedCards, &(reserved + product.slots()));
}

fn release(env: &Env, product: Product) {
    let reserved: u32 = get(env, &DataKey::ReservedCards);
    env.storage()
        .instance()
        .set(&DataKey::ReservedCards, &(reserved - product.slots()));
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
