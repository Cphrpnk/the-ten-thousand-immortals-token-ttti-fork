import Int "mo:core/Int";
import Result "mo:core/Result";
import Text "mo:core/Text";
import Time "mo:core/Time";
import Timer "mo:core/Timer";
import List "mo:core/List";
import OutCall "mo:caffeineai-http-outcalls/outcall";
import Fx "../types/fx";

module {
  // Source: https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml (GET, XML, ~1.5 KB).
  // Cube elements carry currency and rate (units per EUR); EUR itself is implicit (1.0).
  let ECB_URL : Text = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml";
  // Body ~1.5 KB (probed 2026-11-17); 10 000 bytes covers headers and growth.
  let MAX_RESPONSE_BYTES : Nat64 = 10_000;
  let SCALE : Nat = 100_000_000;
  let REFRESH_INTERVAL_SECONDS : Nat = 3_600;
  let FIRST_READ_DELAY_SECONDS : Nat = 10;

  // The 12 supported currencies, in the fixed order of the public view.
  let CODES : [Text] = ["USD", "EUR", "GBP", "CAD", "AUD", "CHF", "JPY", "CNY", "INR", "BRL", "MXN", "KRW"];

  func isQuote(c : Char) : Bool = c == '\'' or c == '\"';

  // The text between the opening quote at the start of `rest` and the next quote.
  func quoted(rest : Text) : Text {
    var out = "";
    var first = true;
    for (c in rest.chars()) {
      if (first) {
        first := false;
      } else if (isQuote(c)) {
        return out;
      } else {
        out #= c.toText();
      };
    };
    out;
  };

  func isSupported(code : Text) : Bool {
    code != "EUR" and CODES.contains(code);
  };

  // The publication date and the (code, rate text) pairs of the supported
  // currencies found in an ECB file (or in its reduced form).
  func extract(raw : Text) : (?Text, [(Text, Text)]) {
    var date : ?Text = null;
    let timeParts = raw.split(#text "time=");
    ignore timeParts.next();
    switch (timeParts.next()) {
      case (?rest) {
        let candidate = quoted(rest);
        if (isDate(candidate)) { date := ?candidate };
      };
      case null {};
    };
    let found = List.empty<(Text, Text)>();
    let parts = raw.split(#text "currency=");
    ignore parts.next();
    for (part in parts) {
      let code = quoted(part);
      if (isSupported(code)) {
        let rateParts = part.split(#text "rate=");
        ignore rateParts.next();
        switch (rateParts.next()) {
          case (?rest) {
            let rate = quoted(rest);
            if (rate != "") { found.add((code, rate)) };
          };
          case null {};
        };
      };
    };
    (date, found.toArray());
  };

  // "YYYY-MM-DD" with digits and dashes only.
  func isDate(text : Text) : Bool {
    if (text.size() != 10) { return false };
    var i = 0;
    for (c in text.chars()) {
      let code = c.toNat32().toNat();
      let isDigit = code >= 48 and code <= 57;
      if (i == 4 or i == 7) {
        if (c != '-') { return false };
      } else if (not isDigit) {
        return false;
      };
      i += 1;
    };
    true;
  };

  // A strictly positive decimal number into units of 10^-8, truncating digits
  // beyond the 8th decimal. Anything else is null.
  func parseRateE8(text : Text) : ?Nat {
    var whole = 0;
    var frac = 0;
    var fracDigits = 0;
    var digits = 0;
    var seenDot = false;
    for (c in text.chars()) {
      let code = c.toNat32().toNat();
      if (code >= 48 and code <= 57) {
        let value : Int = code - 48;
        let d = value.toNat();
        if (seenDot) {
          if (fracDigits < 8) {
            frac := frac * 10 + d;
            fracDigits += 1;
          };
        } else {
          whole := whole * 10 + d;
        };
        digits += 1;
      } else if (c == '.' and not seenDot) {
        seenDot := true;
      } else {
        return null;
      };
    };
    if (digits == 0) { return null };
    while (fracDigits < 8) {
      frac := frac * 10;
      fracDigits += 1;
    };
    let result = whole * SCALE + frac;
    if (result == 0) null else ?result;
  };

  // True when the response body is the ECB reference-rate file.
  public func isEcbResponse(response : OutCall.TransformationInput) : Bool {
    switch (response.response.body.decodeUtf8()) {
      case (?text) text.contains(#text "eurofxref");
      case null false;
    };
  };

  // Transform for the ECB outcall: keeps only the publication date and the rates
  // of the supported currencies, so every replica sees an identical response.
  // No headers, no other content. Called from the actor's `transform` query.
  public func transform(input : OutCall.TransformationInput) : OutCall.TransformationOutput {
    let response = input.response;
    if (response.status != 200) {
      return { response with headers = []; body = "".encodeUtf8() };
    };
    let body = switch (response.body.decodeUtf8()) {
      case (?text) {
        let (date, rates) = extract(text);
        switch (date) {
          case (?d) {
            var out = "<Cube time='" # d # "'>";
            for ((code, rate) in rates.values()) {
              out #= "<Cube currency='" # code # "' rate='" # rate # "'/>";
            };
            out # "</Cube>";
          };
          case null "";
        };
      };
      case null "";
    };
    { response with headers = []; body = body.encodeUtf8() };
  };

  // Read-only view of the stored rates for the 12 supported currencies. No outcall.
  public func view(store : Fx.FxStore) : Fx.FxRatesView {
    let rates = List.empty<Fx.FxRateView>();
    for (code in CODES.values()) {
      let stored = store.rates.find(func(r : Fx.FxRate) : Bool = r.code == code);
      rates.add({
        code;
        rateE8 = switch (stored) {
          case (?r) ?r.rateE8;
          case null null;
        };
      });
    };
    {
      rates = rates.toArray();
      ecbDate = store.ecbDate;
      fetchedAt = store.fetchedAt;
      lastAttemptAt = store.lastAttemptAt;
      lastError = store.lastError;
    };
  };

  func fail(store : Fx.FxStore, message : Text) : Result.Result<Fx.FxRatesView, Text> {
    store.lastError := ?message;
    #err(message);
  };

  // GETs the ECB file; #ok carries the publication date and the parsed rates.
  func fetch(transform : OutCall.Transform) : async Result.Result<(Text, [(Text, Nat)]), Text> {
    let response = await OutCall.httpRequest({
      url = ECB_URL;
      method = #get;
      headers = [{ name = "Accept"; value = "application/xml" }];
      body = null;
      maxResponseBytes = MAX_RESPONSE_BYTES;
      transform;
    });
    if (response.status != 200) {
      return #err("HTTP status " # response.status.toText());
    };
    let text = switch (response.body.decodeUtf8()) {
      case (?t) t;
      case null return #err("the ECB response is not valid text");
    };
    let (date, found) = extract(text);
    let d = switch (date) {
      case (?d) d;
      case null return #err("publication date not found in the ECB response");
    };
    let parsed = List.empty<(Text, Nat)>();
    for ((code, rate) in found.values()) {
      switch (parseRateE8(rate)) {
        case (?e8) { parsed.add((code, e8)) };
        case null {};
      };
    };
    if (parsed.size() == 0) {
      return #err("no usable rate found in the ECB response");
    };
    #ok((d, parsed.toArray()));
  };

  // Reads the ECB daily file, updates the store on success (keeps the previous rates
  // on failure and records lastAttemptAt / lastError). Returns the resulting view or the error text.
  public func refresh(store : Fx.FxStore, transform : OutCall.Transform) : async Result.Result<Fx.FxRatesView, Text> {
    store.lastAttemptAt := ?Time.now();
    let outcome : Result.Result<(Text, [(Text, Nat)]), Text> = try {
      await fetch(transform);
    } catch (e) {
      #err("outcall rejected: " # e.message());
    };
    switch (outcome) {
      case (#err(message)) fail(store, message);
      case (#ok((date, received))) {
        // A currency missing from the file keeps its stored value.
        let merged = List.empty<Fx.FxRate>();
        for (code in CODES.values()) {
          if (code == "EUR") {
            merged.add({ code; rateE8 = SCALE });
          } else {
            switch (received.find(func(p : (Text, Nat)) : Bool = p.0 == code)) {
              case (?(_, e8)) { merged.add({ code; rateE8 = e8 }) };
              case null {
                switch (store.rates.find(func(r : Fx.FxRate) : Bool = r.code == code)) {
                  case (?old) { merged.add(old) };
                  case null {};
                };
              };
            };
          };
        };
        store.rates := merged.toArray();
        store.ecbDate := ?date;
        store.fetchedAt := ?Time.now();
        store.lastError := null;
        #ok(view(store));
      };
    };
  };

  // Arms the hourly recurring timer, plus a first check shortly after. Called
  // from main.mo on every install and upgrade. Cycle saving: a check makes the
  // outcall only when the stored ECB date is not the latest expected
  // publication day, so weekends and the hours after a successful read cost
  // nothing. refresh itself (admin) still always reads.
  public func scheduleHourly<system>(store : Fx.FxStore, transform : OutCall.Transform) {
    ignore Timer.setTimer<system>(#seconds FIRST_READ_DELAY_SECONDS, func() : async () { await refreshIfDue(store, transform) });
    ignore Timer.recurringTimer<system>(#seconds REFRESH_INTERVAL_SECONDS, func() : async () { await refreshIfDue(store, transform) });
  };

  func refreshIfDue(store : Fx.FxStore, transform : OutCall.Transform) : async () {
    if (store.ecbDate == ?(expectedEcbDate(Time.now()))) return;
    ignore await refresh(store, transform);
  };

  // The ECB publishes once per business day around 16:00 CET (15:00 UTC in
  // winter, 14:00 UTC in summer). 16:00 UTC is used as a safe cut-off.
  let PUBLISHED_AFTER_SECOND_OF_DAY : Int = 57_600;

  // "YYYY-MM-DD" of the latest publication expected at `now` (ns, UTC): today
  // on a business day after the cut-off, otherwise the previous business day
  // (Friday on Saturday, Sunday and Monday before the cut-off).
  func expectedEcbDate(now : Int) : Text {
    let secs = now / 1_000_000_000;
    let day = secs / 86_400;
    let secOfDay = secs % 86_400;
    let weekday = (day + 4) % 7; // 1970-01-01 was a Thursday; 0 = Sunday, 6 = Saturday
    let latest = if (weekday == 6) day - 1
      else if (weekday == 0) day - 2
      else if (secOfDay >= PUBLISHED_AFTER_SECOND_OF_DAY) day
      else if (weekday == 1) day - 3
      else day - 1;
    civilDate(latest);
  };

  // Days since 1970-01-01 as "YYYY-MM-DD" (proleptic Gregorian calendar).
  func civilDate(days : Int) : Text {
    let z = days + 719_468;
    let era = z / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if (mp < 10) mp + 3 else mp - 9;
    let y = yoe + era * 400 + (if (m <= 2) 1 else 0);
    y.toText() # "-" # pad2(m) # "-" # pad2(d);
  };

  func pad2(n : Int) : Text = if (n < 10) "0" # n.toText() else n.toText();
};
