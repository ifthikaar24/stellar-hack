use super::*;
use soroban_sdk::{
    testutils::{
        storage::{Instance as _, Persistent as _},
        Address as _, Events as _, Ledger as _, MockAuth, MockAuthInvoke,
    },
    token::StellarAssetClient,
    vec, IntoVal,
};

const SINGLE_PRICE: i128 = 10 * UNIT;
const PACK_PRICE: i128 = 25 * UNIT;
const START_USDC: i128 = 100 * UNIT;
/// Share prices of the three stocks in mUSDC, as in `shared/stocks.ts`.
const SHARE_PRICES: [i128; 3] = [400, 250, 200];

struct Setup {
    env: Env,
    admin: Address,
    buyer: Address,
    usdc: Address,
    stocks: Vec<Stock>,
    client: PackContractClient<'static>,
}

/// Deploy with enough of every stock for `cards` Grails.
fn setup(cards: i128) -> Setup {
    let env = Env::default();
    env.mock_all_auths();
    let admin = Address::generate(&env);
    let buyer = Address::generate(&env);
    let issuer = Address::generate(&env);
    let new_token = || {
        env.register_stellar_asset_contract_v2(issuer.clone())
            .address()
    };
    let usdc = new_token();
    let mut stocks = vec![&env];
    for price in SHARE_PRICES {
        stocks.push_back(Stock {
            token: new_token(),
            price: price * UNIT,
        });
    }
    let id = env.register(
        PackContract,
        (&admin, &usdc, &stocks, SINGLE_PRICE, PACK_PRICE),
    );
    StellarAssetClient::new(&env, &usdc).mint(&buyer, &START_USDC);
    for stock in stocks.iter() {
        StellarAssetClient::new(&env, &stock.token)
            .mint(&id, &(cards * stock.amount_for(MAX_VALUE)));
    }
    let client = PackContractClient::new(&env, &id);
    Setup {
        env,
        admin,
        buyer,
        usdc,
        stocks,
        client,
    }
}

impl Setup {
    fn usdc_of(&self, who: &Address) -> i128 {
        TokenClient::new(&self.env, &self.usdc).balance(who)
    }
    /// The buyer's balance of each stock.
    fn stocks_of_buyer(&self) -> [i128; 3] {
        [0, 1, 2].map(|index| {
            TokenClient::new(&self.env, &self.stocks.get_unchecked(index).token)
                .balance(&self.buyer)
        })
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
fn buy_takes_payment_and_reserves_every_card() {
    let s = setup(4);
    let id = s.client.buy_pack(&s.buyer, &Product::Pack);
    let events = s.env.events().all();
    assert_eq!(
        events.filter_by_contract(&s.client.address).events().len(),
        1
    );

    assert_eq!(id, 1);
    assert_eq!(s.usdc_of(&s.buyer), START_USDC - PACK_PRICE);
    assert_eq!(s.usdc_of(&s.client.address), PACK_PRICE);
    let pack = s.client.get_pack(&id);
    assert_eq!(pack.buyer, s.buyer);
    assert_eq!(pack.paid, PACK_PRICE);
    assert_eq!(pack.status, Status::Pending);
    assert!(pack.cards.is_empty());
    let info = s.client.info();
    assert_eq!(info.cards_available, 1);
    assert_eq!(info.packs_sold, 1);

    // One card is left, so a single still sells and a pack does not.
    assert_eq!(
        s.client.try_buy_pack(&s.buyer, &Product::Pack),
        Err(Ok(Error::SoldOut))
    );
    s.client.buy_pack(&s.buyer, &Product::Single);
    assert_eq!(s.usdc_of(&s.buyer), START_USDC - PACK_PRICE - SINGLE_PRICE);
}

#[test]
fn single_holds_one_card() {
    let s = setup(2);
    let id = s.client.buy_pack(&s.buyer, &Product::Single);
    let pack = s.client.reveal(&id);

    assert_eq!(pack.status, Status::Revealed);
    assert_eq!(pack, s.client.get_pack(&id));
    assert_eq!(pack.cards.len(), 1);
    let card = pack.cards.get_unchecked(0);
    assert_ne!(card.tier, Tier::None);
    let mut expected = [0; 3];
    expected[card.stock as usize] = card.amount;
    assert_eq!(s.stocks_of_buyer(), expected);
}

#[test]
fn packs_hold_two_or_three_cards_and_pay_exactly_what_they_show() {
    let s = setup(1_000);
    StellarAssetClient::new(&s.env, &s.usdc).mint(&s.buyer, &(200 * PACK_PRICE));
    let mut with_three = 0;
    let mut stocks_seen = [0; 3];
    let mut expected = [0; 3];
    for _ in 0..100 {
        let id = s.client.buy_pack(&s.buyer, &Product::Pack);
        let cards = s.client.reveal(&id).cards;
        assert_eq!(cards.len(), 3);
        for (slot, card) in cards.iter().enumerate() {
            if card.tier == Tier::None {
                assert_eq!((slot, card.amount), (2, 0));
                continue;
            }
            with_three += u32::from(slot == 2);
            stocks_seen[card.stock as usize] += 1;
            expected[card.stock as usize] += card.amount;
        }
    }
    assert_eq!(s.stocks_of_buyer(), expected);
    assert!((25..=75).contains(&with_three), "{with_three} of 100");
    assert!(
        stocks_seen.iter().all(|&count| count > 40),
        "{stocks_seen:?}"
    );
}

#[test]
fn reveal_transfers_every_stock_whatever_the_outcome() {
    let s = setup(1);
    let id = s.client.buy_pack(&s.buyer, &Product::Single);
    s.client.reveal(&id);
    let events = s.env.events().all();
    for stock in s.stocks.iter() {
        assert_eq!(events.filter_by_contract(&stock.token).events().len(), 1);
    }
}

#[test]
fn double_reveal_fails() {
    let s = setup(2);
    let id = s.client.buy_pack(&s.buyer, &Product::Single);
    let first = s.client.reveal(&id);
    assert_eq!(s.client.try_reveal(&id), Err(Ok(Error::AlreadySettled)));
    assert_eq!(
        s.stocks_of_buyer().iter().sum::<i128>(),
        first.cards.get_unchecked(0).amount
    );
}

#[test]
fn only_admin_can_reveal() {
    let s = setup(1);
    let id = s.client.buy_pack(&s.buyer, &Product::Single);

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
    assert!(s.client.try_buy_pack(&s.buyer, &Product::Single).is_err());
    assert_eq!(s.usdc_of(&s.buyer), START_USDC);
}

#[test]
fn buy_fails_when_every_card_is_reserved() {
    let s = setup(1);
    let id = s.client.buy_pack(&s.buyer, &Product::Single);
    assert_eq!(
        s.client.try_buy_pack(&s.buyer, &Product::Single),
        Err(Ok(Error::SoldOut))
    );
    assert_eq!(s.usdc_of(&s.buyer), START_USDC - SINGLE_PRICE);

    // A refund frees the reservation, so buying works again.
    s.advance(REFUND_TIMEOUT);
    s.client.refund(&id);
    assert_eq!(s.client.buy_pack(&s.buyer, &Product::Single), 2);
}

#[test]
fn buy_fails_without_enough_usdc() {
    let s = setup(1);
    let poor = Address::generate(&s.env);
    assert!(s.client.try_buy_pack(&poor, &Product::Single).is_err());
    let info = s.client.info();
    assert_eq!(info.packs_sold, 0);
    assert_eq!(info.cards_available, 1);
}

#[test]
fn refund_returns_payment_after_timeout() {
    let s = setup(1);
    let id = s.client.buy_pack(&s.buyer, &Product::Single);

    s.advance(REFUND_TIMEOUT - 1);
    assert_eq!(s.client.try_refund(&id), Err(Ok(Error::RefundTooEarly)));

    s.advance(1);
    s.client.refund(&id);
    assert_eq!(s.usdc_of(&s.buyer), START_USDC);
    assert_eq!(s.client.get_pack(&id).status, Status::Refunded);
    assert_eq!(s.client.info().cards_available, 1);
    assert_eq!(s.client.try_refund(&id), Err(Ok(Error::AlreadySettled)));
}

#[test]
fn only_buyer_can_refund() {
    let s = setup(1);
    let id = s.client.buy_pack(&s.buyer, &Product::Single);
    s.advance(REFUND_TIMEOUT);

    s.only_auth(&s.admin, "refund", id);
    assert!(s.client.try_refund(&id).is_err());

    s.only_auth(&s.buyer, "refund", id);
    s.client.refund(&id);
}

#[test]
fn reveal_works_on_last_ledger_before_timeout() {
    let s = setup(1);
    let id = s.client.buy_pack(&s.buyer, &Product::Single);
    s.advance(REFUND_TIMEOUT - 1);
    assert_eq!(s.client.reveal(&id).status, Status::Revealed);
}

#[test]
fn reveal_after_timeout_fails_then_refund_works() {
    let s = setup(1);
    let id = s.client.buy_pack(&s.buyer, &Product::Single);
    s.advance(REFUND_TIMEOUT);
    assert_eq!(s.client.try_reveal(&id), Err(Ok(Error::RevealExpired)));
    s.client.refund(&id);
    assert_eq!(s.client.try_reveal(&id), Err(Ok(Error::AlreadySettled)));
    assert_eq!(s.stocks_of_buyer(), [0; 3]);
}

#[test]
fn refund_after_reveal_fails() {
    let s = setup(1);
    let id = s.client.buy_pack(&s.buyer, &Product::Single);
    s.client.reveal(&id);
    s.advance(REFUND_TIMEOUT);
    assert_eq!(s.client.try_refund(&id), Err(Ok(Error::AlreadySettled)));
    assert_eq!(s.usdc_of(&s.buyer), START_USDC - SINGLE_PRICE);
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
    let id = s.client.buy_pack(&s.buyer, &Product::Single);
    s.env.as_contract(&s.client.address, || {
        assert!(s.env.storage().instance().get_ttl() >= TTL_THRESHOLD);
        assert!(s.env.storage().persistent().get_ttl(&DataKey::Pack(id)) >= TTL_THRESHOLD);
    });
}

#[test]
fn scarcest_stock_limits_sales() {
    let s = setup(5);
    let scarce = s.stocks.get_unchecked(1);
    TokenClient::new(&s.env, &scarce.token).transfer(&s.client.address, &s.buyer, &1);
    assert_eq!(s.client.info().cards_available, 4);
}

#[test]
fn odds_and_expected_value_match_the_published_table() {
    let mut counts = [0u32; 5];
    let mut total = 0i128;
    for roll in 0..ODDS_TOTAL {
        let (tier, value) = outcome(roll);
        assert!(value <= MAX_VALUE);
        counts[tier as usize] += 1;
        total += value;
    }
    assert_eq!(counts, [0, 6_000, 3_000, 900, 100]);
    // 7.9 mUSDC per card.
    assert_eq!(total / i128::from(ODDS_TOTAL), 79 * UNIT / 10);
}

#[test]
fn every_payout_is_worth_exactly_its_tier_value() {
    let s = setup(0);
    for stock in s.stocks.iter() {
        for roll in [0, 6_000, 9_000, 9_900] {
            let (_, value) = outcome(roll);
            assert_eq!(stock.amount_for(value) * stock.price / UNIT, value);
        }
    }
}
