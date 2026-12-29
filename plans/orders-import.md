# Plan: Orders Import from Schwab Trader API (Individual)

## Goal

Add order import to the `Stocks` project: a running set of orders in a new `Orders` tab, synced from the Individual Trader API (`GET /trader/v1/accounts/{hash}/orders`).

## Confirmed API facts (verified against Schwab Individual Trader API mirrors)

- **Search**: `GET /trader/v1/accounts/{hash}/orders` with `fromEnteredAt` and `toEnteredAt` **required** (confirmed against official Schwab docs); `statuses` optional; `maxResults` optional with default 3000 (per official docs — the 5000 figure seen in a third-party mirror is not authoritative). Omit `maxResults` and rely on the default; a 30-day window will never approach 3000 orders.
- **Window cap**: `to - from <= 1 year` (confirmed); no limit on how far back dates may go. Unlike transactions, always pass explicit bounds — mirror the pattern in `Schwab.getDividends()` rather than relying on any server default.
- **Per-order fetch**: `GET /trader/v1/accounts/{hash}/orders/{orderId}` — confirms the user's assumption that orders can be checked individually by ID.
- **Statuses** (query filter takes a single status): `WORKING`, `ACCEPTED`, `FILLED`, `CANCELED`, `REJECTED`, `EXPIRED`, `PENDING_*`, `QUEUED`, etc. Note: fills are reported as `FILLED`, not `EXECUTED`.
- **Throttling**: get-order requests are unthrottled; only POST/PUT/DELETE order placement is rate-limited. Per-ID re-checks are therefore cheap.

## Design decisions (agreed with user)

1. **Running set keyed by `orderId`** — upsert semantics: insert new orders, update existing rows whose status/fill data changed. No trim-then-append (orders have stable IDs, unlike transactions).
2. **Rolling window** of entered-date range, default ~30 days, tunable via script property (e.g. `orders_window_days`).
3. **Stale open-order re-checks**: any sheet row with an open status (`WORKING`, `ACCEPTED`, `PENDING_*`, `QUEUED`, etc.) whose entered date falls _outside_ the fetched window is re-fetched individually by orderId to refresh status. This catches GTC orders that age out of the window.
4. **Orders tab columns**: OrderId, EnteredDate, Status, Symbol, AssetType, Instruction (Buy/Sell), OrderType, Quantity, LimitPrice/StopPrice, Duration, FillPrice, FillDate, LastUpdated.

## Import flow

```mermaid
flowchart TD
    A[importOrders] --> B{Orders tab exists?}
    B -->|no| C[create tab with header row]
    B -->|yes| D[read existing rows into orderId map]
    C --> D
    D --> E[query orders: fromEnteredAt = now - window days]
    E --> F[upsert each fetched order by orderId]
    F --> G{stale open rows outside window?}
    G -->|yes| H[fetch each by orderId, refresh row]
    G -->|no| I[sort by EnteredDate, write back]
    H --> I
```

## Files to change

- [`Stocks/Schwab.js`](Stocks/Schwab.js): add `Schwab.getOrders(startDate)` (windowed search) and `Schwab.getOrderById_(orderId)` (per-order fetch). Both route through [`Schwab.callTraderApi_()`](Stocks/Schwab.js:147) so 401/reset/re-auth behavior is inherited.
- [`Stocks/Code.js`](Stocks/Code.js): add `importOrders()` (upsert logic, tab creation, sorting), wire into `onOpen()` menu and `importAll()`.
- `plans/orders-import.md`: this document.

## Response shape (confirmed from official Schwab docs example 200 + full schema expansion)

Field mapping for the Orders tab (one row per order; flatten multi-leg strategies to the primary leg or join symbols):

| Column                 | Source field(s)                                                                                                                                                           |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OrderId                | `orderId` — official schema says `integer($int64)`; normalize with `String()` as the sheet key                                                                            |
| EnteredDate            | `enteredTime` (ISO 8601)                                                                                                                                                  |
| Status                 | `status` (+ `statusDescription` optional)                                                                                                                                 |
| Symbol                 | `orderLegCollection[].instrument.symbol`                                                                                                                                  |
| AssetType              | `instrument.assetType` — confirmed REQUIRED on all AccountsInstrument union members (full schema expansion). `orderLegType`/`instrument.type` only as defensive fallback. |
| Instruction            | `orderLegCollection[].instruction` (BUY/SELL/...)                                                                                                                         |
| OrderType              | `orderType`                                                                                                                                                               |
| Quantity               | `quantity` (also track `filledQuantity`/`remainingQuantity` for partial fills)                                                                                            |
| LimitPrice / StopPrice | `price` / `stopPrice`                                                                                                                                                     |
| Duration               | `duration`                                                                                                                                                                |
| FillPrice              | `orderActivityCollection[]` where `executionType == "FILL"` → `executionLegs[].price`                                                                                     |
| FillDate               | same activity → `executionLegs[].time`                                                                                                                                    |
| LastUpdated            | import timestamp (local)                                                                                                                                                  |

Open statuses (for stale re-check pass) — everything in the status enum EXCEPT terminal ones:

- Terminal: `FILLED`, `CANCELED`, `REJECTED`, `EXPIRED`, `REPLACED`
- Open/working: `AWAITING_PARENT_ORDER`, `AWAITING_CONDITION`, `AWAITING_STOP_CONDITION`, `AWAITING_MANUAL_REVIEW`, `ACCEPTED`, `AWAITING_UR_OUT`, `PENDING_ACTIVATION`, `QUEUED`, `WORKING`, `PENDING_CANCEL`, `PENDING_REPLACE`, `NEW`, `AWAITING_RELEASE_TIME`, `PENDING_ACKNOWLEDGEMENT`, `PENDING_RECALL`, `UNKNOWN`

Note: `duration` enum is richer than third-party schemas show — includes `IMMEDIATE_OR_CANCEL`, `END_OF_WEEK`, `END_OF_MONTH`, `NEXT_END_OF_MONTH`, `UNKNOWN`. Store as-is.

Instrument union (full schema expansion): all five members (CashEquivalent, Equity, FixedIncome, MutualFund, Option) share `assetType*` (required), `cusip`, `symbol`, `description`, `instrumentId`, `netChange`. Member-specific extras: CashEquivalent has `type` (SWEEP_VEHICLE/SAVINGS/MONEY_MARKET_FUND); FixedIncome has `maturityDate`/`factor`/`variableRate`; Option has `putCall`, `optionMultiplier`, `underlyingSymbol`, `optionDeliverables`, `type` (VANILLA/BINARY/BARRIER). Symbol column reads `instrument.symbol` uniformly.

## Open items to confirm during implementation

- Whether `statuses` param accepts comma-separated values (docs show single status); if not, the windowed query simply returns all statuses and filtering happens locally.
- Window default (30 days) and script property name — confirm with user before finalizing.
- Multi-leg strategies (`complexOrderStrategyType != NONE`): confirm whether to flatten to primary leg or concatenate symbols in the row.

## Resolved

- `fromEnteredAt`/`toEnteredAt` are required params for `/orders`; max range 1 year — confirmed against official Schwab documentation.
- `maxResults` default is 3000 (official docs); omit the param and rely on default.
- Order JSON field names confirmed: `enteredTime`, `orderId`, `status`, `orderLegCollection[].instrument.symbol`, `orderActivityCollection[]` for fills.
- apis.io schema cross-check: consistent with official example on core fields; discrepancies noted — `orderId` typed string vs numeric (normalize with `String()`), `instrument.assetType` present in schema but absent in example (use fallback chain), schema omits price/stopPrice/orderActivityCollection which the example confirms.

## Verification

- `npx eslint .` from workspace root.
- Manual: run Orders (API) import against live account; confirm upsert, sorting, and stale re-check behavior.
