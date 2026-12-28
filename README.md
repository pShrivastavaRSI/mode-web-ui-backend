# MODE load journey (React)

The three-gate load journey (Order intake, Pricing, Carrier offers), plus Loads Status, Create load and Health.
**No data is typed into the screens' code.** Everything comes from JSON files through a small data layer (a DAO),
so moving to a real API later means changing one setting, not the screens.

Phase 1 is read-only: nothing is sent to Haleon or a carrier. Numbers are sample values.

## Run it

```bash
npm install
npm run dev          # http://localhost:5173, reads public/data/*.json
npm test             # 20 tests: business rules, both data adapters, mock API
npm run build        # production build into dist/
```

## Where things live

| Folder | What it is | Knows about React? |
|---|---|---|
| `public/data/*.json` | All data: rules, message templates, loads, carriers, health, the create-load sample | no |
| `src/dao/` | The data layer. One interface, two adapters (JSON files, HTTP API) | no |
| `src/domain/` | Business rules as plain functions (walk-away, spot rate, every dispatcher action, validation) | no |
| `src/hooks/AppContext.jsx` | The only place React calls the DAO. Loads data, applies an action, then saves | yes |
| `src/components/` | Screens. They show what `buildJourneyView()` returns and call actions | yes |

Because `domain` and `dao` have no React in them, they are tested with plain `node --test`.

## Connecting the real API

1. Copy `.env.example` to `.env.local`.
2. Set `VITE_DATA_SOURCE=http` and `VITE_API_BASE_URL=https://your-service`.
3. Authentication: add headers in `src/dao/index.js` (`getHeaders: () => ({ Authorization: 'Bearer …' })`).

Try it before the real service exists: `npm run mock-api` (port 8787) serves the same JSON through the same endpoints.

### Endpoints the service needs (details in `src/dao/contracts.js`)

| Call | Returns |
|---|---|
| `GET /rules`, `/templates`, `/health`, `/create-load-sample` | the matching JSON file's shape |
| `GET /loads` | `{ "loads": [Load] }` |
| `GET /loads/{id}` , `PUT /loads/{id}` | one Load (PUT saves the whole load) |
| `POST /loads` with `{ "input": CreateLoadInput, "rateType": "Contract" or "Spot" }` | `201` Load, or `422` `{ "checks": [...] }` |
| `POST /loads/{id}/reset` | the Load as first created (demo only) |

Create-load input (snake_case, as supplied):
`customer_id, src, dest, pickup_time, delivery_time, weight, price, equipment_group, pickup_facility_id, delivery_facility_id, tender_accepted_utc, stop_count, load_method, as_of_ts, mode`.
`rateType` is **not** in that payload; the form asks for it.

## Load field names (changed from the first prototype)

`acc` → `customerConfirm.status` (`not_sent, waiting, confirmed, declined, follow_up`) · `dhlWin` → `customerConfirm.windowHours` · `dhlAt` → `sentAt` · `skip` → `skipMinutes` ·
`basis` → `rateType` · `cr` → `contractRate` · `market` → `marketRate` · `open` → `openingOffer` · `margin` → `minMarginPct` · `conv` → `convertedToSpot` · `prevRate` → `previousRate` · `why` → `spotReason` ·
`ap` → `approvals` · `freeze` → `freezeHours` · `tnx` → `tnxPosted` · `log` → `history` · `pick/del` → `pickup/delivery` · `notice` → `noticeLabel` · `miles` → `distanceNote` · `via` → `channel`.
Carrier: `counter` → `counterBase` · `cv` → `counterValue` · `st` → `status` · `txt` → `messageText` · `ctxt` → `replyText` · `mc` → `ourCounter` · `rv` → `revisedPrice` · `at` → `offeredAt` · `rev/rc` → `draftKind`.

## Sample values to confirm with MODE (all in `public/data/rules.json`)

- Does Haleon really need to confirm before carriers are offered? The project documents show tenders arriving by EDI and being accepted by MODE with a 90-minute reply target, so the real first step may be "accept the tender". Also `tender_accepted_utc` is 3 seconds before `as_of_ts`: what does Gate 1 approve?
- Who sets the spot price and the 10% markup? Reply window (2 h), freeze (2 h), counter-round limits are placeholders.
- The carrier list is sample; the Coverage agent would supply the real one.
- Distance is not in the create-load input.

## How this was verified

`npm install` was not possible where this was built (no network), so the Vite build and dev server were **not** run.
The domain, both adapters and the mock API are covered by `npm test`. The screens were bundled with esbuild and clicked
through in headless Chromium (contract path, follow-up, freeze expiry, counters, contract→spot, create load, health).
Run `npm install && npm run dev` once to confirm on your machine.
