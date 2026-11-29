import Principal "mo:core/Principal";
import AuctionLib "../src/backend/lib/auction";
import Types "../src/backend/types/auction";

// ENCHÈRE-A: auctions accept only choice #pool (A). A bid stored with #wallet
// (B) before the rule is never served, even at the best price: outcome
// #notServed and its whole deposit returned.

let alice = Principal.fromText("aaaaa-aa");
let bob = Principal.fromText("ryjl3-tyaaa-aaaaa-aaaba-cai");
let ONE : Nat = 100_000_000;
let NS_24H : Int = 86_400_000_000_000;
let RES8 : Nat = 100_000_000_000;

func bid(id : Nat, who : Principal, price : Nat, choice : Types.RemainderChoice) : Types.Bid {
  let required = AuctionLib.depositFormula(price, RES8, ONE);
  {
    id;
    auctionId = 1;
    bidder = who;
    token = #icp;
    quantityE8s = ONE;
    priceB = price;
    requiredDeposit = required;
    deposited = required + 10;
    createdAt = id;
    memo = "TTTI-AB-1";
    block = 1;
    choice;
  };
};

let auction : Types.Auction = { id = 1; openedAt = 1; closesAt = 1 + NS_24H; lotSizeE8s = ONE; blockSale = false; remainderE8s = 0 };
let rates : [Types.ClosingRate] = [{ token = #icp; usdE8 = ?(10 * ONE) }];
let floor = AuctionLib.reserveFrom(?(9_000 * ONE), ?(9_500 * ONE));

// Bob's #wallet bid is far higher than Alice's #pool bid.
let offers = [bid(1, bob, 900_000_000_000, #wallet), bid(2, alice, 120_000_000_000, #pool)];
let r = AuctionLib.computeClosing(auction, offers, floor, rates, 2 + NS_24H);
for (b in r.bids.values()) {
  if (b.id == 1) {
    assert b.outcome == #notServed;
    assert b.servedE8s == 0 and b.servedDeposit == 0;
    assert b.returned == b.deposited;
  } else {
    assert b.outcome == #served and b.servedE8s == ONE;
    assert b.pricePaidB == 120_000_000_000;
  };
};
assert r.auction.servedE8s == ONE;

// Only #wallet bids: nothing is sold, the lot carries over.
let r2 = AuctionLib.computeClosing(auction, [bid(3, bob, 900_000_000_000, #wallet)], floor, rates, 2 + NS_24H);
assert r2.auction.status == #unsold and r2.auction.carriedOverE8s == ONE;
assert r2.bids[0].returned == r2.bids[0].deposited;
