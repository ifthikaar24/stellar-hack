use super::*;
use soroban_sdk::{
    testutils::{
        storage::{Instance as _, Persistent as _},
        Address as _, Events as _, Ledger as _, MockAuth, MockAuthInvoke,
    },
    token::StellarAssetClient,
    IntoVal,
};

const PRICE: i128 = 100_000_000;
const START_USDC: i128 = 10 * PRICE;

struct Setup {
    env: Env,
    admin: Address,
    buyer: Address,
    usdc: Address,
    stock: Address,
    client: PackContractClient<'static>,
}

/// Deploy with enough stock for `max_payouts` simultaneous pending packs.
fn setup(max_payouts: i128) -> Setup {
    let env = Env::default();
    env.mock_all_auths();
    let admin = Address::generate(&env);
    let buyer = Address::generate(&env);
    let issuer = Address::generate(&env);
    let usdc = env
        .register_stellar_asset_contract_v2(issuer.clone())
        .address();
    let stock = env.register_stellar_asset_contract_v2(issuer).address();
    let id = env.register(PackContract, (&admin, &usdc, &stock, PRICE));
    StellarAssetClient::new(&env, &usdc).mint(&buyer, &START_USDC);
    StellarAssetClient::new(&env, &stock).mint(&id, &(max_payouts * MAX_PAYOUT));
    let client = PackContractClient::new(&env, &id);
    Setup {
        env,
        admin,
        buyer,
        usdc,
        stock,
        client,
    }
}

impl Setup {
    fn usdc_of(&self, who: &Address) -> i128 {
        TokenClient::new(&self.env, &self.usdc).balance(who)
    }
    fn stock_of(&self, who: &Address) -> i128 {
        TokenClient::new(&self.env, &self.stock).balance(who)
    }
    fn advance(&self, ledgers: u32) {
        self.env.ledger().with_mut(|l| l.sequence_number += ledgers);
    }
    /// Replace the blanket auth mock with a single signature from `who`.
    fn only_auth(&self, who: &Address, fn_name: &str, pack_id: u64) {
        self.env.mock_auths(&[MockAuth {
            address: who,
            invoke: &MockAuthInvoke {
                contract: &self.client.address,
                fn_name,
                args: (pack_id,).into_val(&self.env),
                sub_invokes: &[],
            },
        }]);
    }
}

#[test]
fn buy_takes_payment_and_reserves_max_payout() {
    let s = setup(2);
    let id = s.client.buy_pack(&s.buyer);
    assert_eq!(
        s.env
            .events()
            .all()
            .filter_by_contract(&s.client.address)
            .events()
            .len(),
        1
    );

    assert_eq!(id, 1);
    assert_eq!(s.usdc_of(&s.buyer), START_USDC - PRICE);
    assert_eq!(s.usdc_of(&s.client.address), PRICE);
    let pack = s.client.get_pack(&id);
    assert_eq!(pack.buyer, s.buyer);
    assert_eq!(pack.status, Status::Pending);
    assert_eq!(pack.tier, Tier::None);
    assert_eq!(pack.amount, 0);
    let info = s.client.info();
    assert_eq!(info.available, MAX_PAYOUT);
    assert_eq!(info.packs_sold, 1);
}

#[test]
fn reveal_pays_buyer_and_releases_reservation() {
    let s = setup(2);
    let id = s.client.buy_pack(&s.buyer);
    let pack = s.client.reveal(&id);

    assert_eq!(pack.status, Status::Revealed);
    assert!(pack.amount > 0);
    assert_eq!(pack, s.client.get_pack(&id));
    assert_eq!(s.stock_of(&s.buyer), pack.amount);
    assert_eq!(s.client.info().available, 2 * MAX_PAYOUT - pack.amount);
}

#[test]
fn double_reveal_fails() {
    let s = setup(2);
    let id = s.client.buy_pack(&s.buyer);
    let first = s.client.reveal(&id);
    assert_eq!(s.client.try_reveal(&id), Err(Ok(Error::AlreadySettled)));
    assert_eq!(s.stock_of(&s.buyer), first.amount);
}

#[test]
fn only_admin_can_reveal() {
    let s = setup(1);
    let id = s.client.buy_pack(&s.buyer);

    s.only_auth(&s.buyer, "reveal", id);
    assert!(s.client.try_reveal(&id).is_err());
    assert_eq!(s.client.get_pack(&id).status, Status::Pending);

    s.only_auth(&s.admin, "reveal", id);
    assert_eq!(s.client.reveal(&id).status, Status::Revealed);
}

#[test]
fn buy_requires_buyer_auth() {
    let s = setup(1);
    s.env.mock_auths(&[]);
    assert!(s.client.try_buy_pack(&s.buyer).is_err());
    assert_eq!(s.usdc_of(&s.buyer), START_USDC);
}

#[test]
fn buy_fails_when_unreserved_stock_is_below_max_payout() {
    let s = setup(1);
    let id = s.client.buy_pack(&s.buyer);
    // The stock is still in the contract, but it is all reserved.
    assert_eq!(s.stock_of(&s.client.address), MAX_PAYOUT);
    assert_eq!(s.client.try_buy_pack(&s.buyer), Err(Ok(Error::SoldOut)));
    assert_eq!(s.usdc_of(&s.buyer), START_USDC - PRICE);

    // A refund frees the reservation, so buying works again.
    s.advance(REFUND_TIMEOUT);
    s.client.refund(&id);
    assert_eq!(s.client.buy_pack(&s.buyer), 2);
}

#[test]
fn buy_fails_without_enough_usdc() {
    let s = setup(1);
    let poor = Address::generate(&s.env);
    assert!(s.client.try_buy_pack(&poor).is_err());
    let info = s.client.info();
    assert_eq!(info.packs_sold, 0);
    assert_eq!(info.available, MAX_PAYOUT);
}

#[test]
fn refund_returns_payment_after_timeout() {
    let s = setup(1);
    let id = s.client.buy_pack(&s.buyer);

    s.advance(REFUND_TIMEOUT - 1);
    assert_eq!(s.client.try_refund(&id), Err(Ok(Error::RefundTooEarly)));

    s.advance(1);
    s.client.refund(&id);
    assert_eq!(s.usdc_of(&s.buyer), START_USDC);
    assert_eq!(s.client.get_pack(&id).status, Status::Refunded);
    assert_eq!(s.client.info().available, MAX_PAYOUT);
    assert_eq!(s.client.try_refund(&id), Err(Ok(Error::AlreadySettled)));
}

#[test]
fn only_buyer_can_refund() {
    let s = setup(1);
    let id = s.client.buy_pack(&s.buyer);
    s.advance(REFUND_TIMEOUT);

    s.only_auth(&s.admin, "refund", id);
    assert!(s.client.try_refund(&id).is_err());

    s.only_auth(&s.buyer, "refund", id);
    s.client.refund(&id);
}

#[test]
fn reveal_works_on_last_ledger_before_timeout() {
    let s = setup(1);
    let id = s.client.buy_pack(&s.buyer);
    s.advance(REFUND_TIMEOUT - 1);
    assert_eq!(s.client.reveal(&id).status, Status::Revealed);
}

#[test]
fn reveal_after_timeout_fails_then_refund_works() {
    let s = setup(1);
    let id = s.client.buy_pack(&s.buyer);
    s.advance(REFUND_TIMEOUT);
    assert_eq!(s.client.try_reveal(&id), Err(Ok(Error::RevealExpired)));
    s.client.refund(&id);
    assert_eq!(s.client.try_reveal(&id), Err(Ok(Error::AlreadySettled)));
    assert_eq!(s.stock_of(&s.buyer), 0);
}

#[test]
fn refund_after_reveal_fails() {
    let s = setup(1);
    let id = s.client.buy_pack(&s.buyer);
    s.client.reveal(&id);
    s.advance(REFUND_TIMEOUT);
    assert_eq!(s.client.try_refund(&id), Err(Ok(Error::AlreadySettled)));
    assert_eq!(s.usdc_of(&s.buyer), START_USDC - PRICE);
}

#[test]
fn unknown_pack_is_an_error() {
    let s = setup(1);
    assert_eq!(s.client.try_get_pack(&7), Err(Ok(Error::PackNotFound)));
    assert_eq!(s.client.try_reveal(&7), Err(Ok(Error::PackNotFound)));
    assert_eq!(s.client.try_refund(&7), Err(Ok(Error::PackNotFound)));
}

#[test]
fn storage_ttl_is_extended() {
    let s = setup(1);
    let id = s.client.buy_pack(&s.buyer);
    s.env.as_contract(&s.client.address, || {
        assert!(s.env.storage().instance().get_ttl() >= TTL_THRESHOLD);
        assert!(s.env.storage().persistent().get_ttl(&DataKey::Pack(id)) >= TTL_THRESHOLD);
    });
}

#[test]
fn odds_and_expected_value_match_the_published_table() {
    let mut counts = [0u32; 5];
    let mut total = 0i128;
    for roll in 0..ODDS_TOTAL {
        let (tier, amount) = outcome(roll);
        assert!(amount <= MAX_PAYOUT);
        counts[tier as usize] += 1;
        total += amount;
    }
    assert_eq!(counts, [0, 6_000, 3_000, 900, 100]);
    // 7.9 mUSDC per pack at 400 mUSDC per mTSLA, with 7 decimals.
    assert_eq!(total * 400 / i128::from(ODDS_TOTAL), 79_000_000);
}
