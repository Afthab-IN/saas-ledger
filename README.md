# SaaS + Licence Ledger

Every software subscription a clinic group pays for, printed as one long receipt, with the money it can take back printed in red.

**Live demo:** https://afthab-saas-ledger.vercel.app

Cedarline Health is a fictional outpatient group with 9 clinics and 162 staff. Every tool, vendor, person and figure in the demo is made up, and the data never leaves your browser.

![The statement: $692,693 a year on 35 tools and $84,856 that can come back, beside the annual bill printed as a thermal receipt with four savings ticked and printed in red, and a margin note showing ScribeLeaf's seat usage](docs/screenshots/statement.png)

## The problem

A 162-person clinic group ends up paying for thirty-odd software subscriptions. Each was bought by someone different, on a different card, on a different cycle. Nobody can say what the total is, which seats are empty, which tools do the same job, or which contract quietly auto-renews next week at 8% more.

The cost is real but the risk is worse. A billing team keeps scanned remittance advice in a file-sharing tool nobody signed a Business Associate Agreement with. A clinician connects an AI transcription app to their work account and grants it every file they can open. Neither shows up on any invoice.

This ledger keeps the inventory, does the arithmetic, and says what to do, in plain words, with every number traceable to the record it came from.

## What it does

- **The statement (front door).** The whole year's bill as one thermal receipt: quantity, item, amount, grouped by kind of tool. Under each item, grey lines are savings the ledger found. Tick one and it prints in red, the total re-adds, and an adding-machine display at the bottom of the screen keeps the running figure in view. A margin note beside the receipt shows the selected tool: one mark per seat (used, idle, unassigned), renewal terms, owner, data held, and each saving with its reasoning. Print it, or download the plan as CSV.
- **Savings finder**, five rules, each explained in a sentence:
  - **Unused seats**: paid for, never assigned. Never cuts below the contract's seat floor.
  - **Idle seats**: assigned to people with no sign-in in 30 days, keeping a 5% buffer (at least one seat).
  - **Duplicate tools**: a tool whose every capability is already covered by the tool Cedarline standardised on. Its users move over; spare seats on the standard tool are held for them (and so not also counted as unused), and if there are not enough, the extra seats are netted off the saving.
  - **Plan too big**: a premium tier where nobody has used the premium feature in 90 days.
  - **Billing cycle**: a monthly plan with steady use (75% or more of assigned people active) and an annual discount on offer.
  - **The HIPAA guard**: a duplicate that holds patient data can not be moved onto a tool without a Business Associate Agreement. The saving is shown, marked blocked, and says what has to happen first.
- **Ledger.** The full register on ledger paper, with the money column between red double rules as in an accounts book. Search, filter (with savings, holding patient data, patient data with no BAA, cancelled), sort, export CSV. Each row opens the tool's record: its own receipt slip, the savings on it, and an edit form with plain-English validation. Edits re-run every calculation at once. Add a subscription the same way.
- **Renewals.** The next twelve months as a strip of till roll: one stroke per annual renewal, as tall as the cash it takes, with the notice window drawn in red. Below, renewals grouped into 30, 60 and 90 day bands, with the last day to give notice, which of the 90/60/30 day alerts have gone out and when the next is due, the price after the expected rise, and a Renew / Renegotiate / Cancel decision that is saved. Contracts whose notice window has already closed are flagged. Notice deadlines export as an `.ics` calendar file.
- **Apps nobody bought (shadow IT).** Reads 90 days of seeded OAuth consent events (someone clicking Allow for a third-party app on their work account), drops the 64 events that match tools already on the ledger, and scores the 12 apps left by what they can reach: the strongest permission granted, how many people, whether those people work where mail and files hold patient details, whether the publisher is verified, and whether it keeps access after sign-out. Each app shows its permissions in plain words, who connected it and when, and three decisions: add it to the ledger (it then stops being unlisted), ask IT to revoke (with ticket text), or allow it.
- **Spend.** Cost per employee, the bill split across departments by who holds the seats (with "paid for, not assigned" called out as its own line), a month-by-month cash-out forecast with price rises included and your plan drawn in red, and spend by kind of tool.
- Reset demo data from the footer at any time.

## How it works

```mermaid
flowchart LR
  seed[Seeded ledger<br/>35 tools] --> db[(IndexedDB<br/>Dexie)]
  log[Seeded consent log<br/>148 events] --> shadow
  db --> store[React store]
  store --> savings[savings.ts<br/>find + simulate plan]
  store --> renewals[renewals.ts<br/>dates, bands, alerts]
  store --> spend[spend.ts<br/>allocation, forecast]
  store --> shadow[shadow.ts<br/>match + risk score]
  savings --> ui[Statement, Ledger,<br/>Renewals, Spend, Unlisted]
  renewals --> ui
  spend --> ui
  shadow --> ui
  ui -->|edits, decisions| db
```

A static Vite + React + TypeScript app. All business logic lives in pure modules under `src/domain/` with no React or browser code, so it is unit tested directly. Money is integer cents throughout.

**Why the statement always adds up.** The obvious way to total savings (add up each finding's value) double counts: release 8 unused seats and the idle-seat saving on the same tool is smaller, and an annual discount is worth less after a downgrade. Instead `applyPlan` simulates the ledger with the chosen findings carried out, in a fixed order (retire, unused, idle, downgrade, annual). Each line on the receipt is measured against the plan so far, so the lines telescope: their sum is exactly the bill before minus the bill after. A grey line shows what adding it to the current plan would save. A property test applies 40 random subsets of the 43 seeded findings and checks the sum every time.

**Renewals.** Monthly plans roll forward from their original billing day (so a plan billed on the 31st bills on 30 Nov and then 31 Dec, not 30 Dec). The notice deadline is the renewal date minus the contract's notice days; a contract is locked when it auto-renews and that date has passed.

**Shadow IT score.** Twice the weight of the strongest permission (0 for sign-in, 5 for read and write every file), plus 1 or 2 for reach, plus 3 if mail or file access reaches people in Clinical, Front Desk, Billing or Care Coordination, plus 2 for an unverified publisher, plus 1 for offline access when the app can reach more than a profile. 9 or more is high risk, 5 or more is medium.

**Spend.** Seat costs go to the departments that hold the seats; seats nobody holds go to their own line. Splits use the largest-remainder method so departmental figures always add back to the total to the cent.

### Project layout

```
src/
  domain/          pure logic and its tests
    savings.ts     the five rules, the BAA guard, plan simulation
    renewals.ts    roll-forward, notice dates, 90/60/30 alerts, .ics export
    spend.ts       department allocation, cash-out forecast
    shadow.ts      consent log matching and risk scoring
    edit.ts        form validation for the record editor
    seed.ts        35 subscriptions and the 90-day consent log
  state/           Dexie database and the React store
  components/      receipt, seat strip, savings list, ticker
  views/           Statement, Ledger, Tool, Renewals, Unlisted, Spend
e2e/               Playwright smoke tests and the README screenshots
```

## Framework mapping

| Control                                                                    | What in the ledger evidences it                                                                                                                                                                                                              |
| -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| HIPAA 164.308(b)(1), Business associate contracts                          | Every tool records whether it holds patient data and whether a BAA is signed. Tools with patient data and no BAA are flagged on the ledger and on their record, and the savings finder refuses to move patient data onto a tool without one. |
| HIPAA 164.308(a)(1)(ii)(A), Risk analysis                                  | A maintained inventory of where patient data lives, including apps found in the consent log that were never approved.                                                                                                                        |
| HIPAA 164.308(a)(4), Information access management                         | Idle and unused seat findings; shadow IT apps scored by the access they were granted.                                                                                                                                                        |
| SOC 2 CC9.2, Vendor and business partner risk                              | Owner, contract terms, notice periods, renewal decisions and price rises recorded per vendor.                                                                                                                                                |
| SOC 2 CC6.2 and CC6.3, Granting and removing access                        | Seats assigned to people with no activity in 30 days are reclaimed after a manager confirms.                                                                                                                                                 |
| ISO 27001:2022 A.5.9, Inventory of information and other associated assets | The ledger itself, with owner and data classification per tool.                                                                                                                                                                              |
| ISO 27001:2022 A.5.19 to A.5.23, Supplier relationships and cloud services | Supplier terms and BAA status per tool; unvetted cloud apps surfaced from consent events for a decision.                                                                                                                                     |
| NIST CSF 2.0 ID.AM-02, Inventories of software and services                | Ledger plus discovered apps, exportable as CSV.                                                                                                                                                                                              |

The mapping shows what the tool produces evidence for. It is not a claim that using it makes an organisation compliant.

## Run it locally

You need Node 22 and pnpm (enabled through corepack).

```sh
PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 pnpm install
pnpm dev            # http://localhost:5401
pnpm build && pnpm preview
```

The E2E tests and screenshots use the Google Chrome already installed on your machine (`channel: 'chrome'`), so no browser download is needed.

## Tests

```sh
pnpm lint         # ESLint and Prettier
pnpm typecheck    # strict TypeScript
pnpm test         # 73 Vitest unit tests on the domain layer
pnpm test:e2e     # 24 Playwright tests against the production build
pnpm screenshots  # regenerates docs/screenshots
```

The unit tests cover the rules that would cost real money if they were wrong: seat floors, the idle buffer, spare seats held for movers, the BAA block, the annual discount applying after a downgrade, the telescoping plan total (property tested), month-end roll-forward, the 30/60/90 band edges, notice deadlines, `.ics` escaping and line endings, exact cent allocation, forecast totals, consent matching and risk scoring, CSV formula injection, and form validation.

The E2E tests run against `vite preview`, which serves the same security headers as `vercel.json`, and fail on any console error or Content Security Policy violation. They cover ticking savings and checking the receipt total to the cent, persistence across reloads, the blocked BAA case, printing, ledger filters and sorting, editing and adding records, renewal decisions and calendar export, revoking and adopting unlisted apps, spend, reset, a 404, keyboard focus, and no sideways scroll at 375px on every route.

## Security notes

- **No data leaves the browser.** No server, no API, no analytics, no third-party requests. The ledger and every decision live in IndexedDB on your machine.
- **Strict headers** in `vercel.json`: a Content Security Policy with `script-src 'self'` and `style-src 'self'` (no `unsafe-inline`, no `unsafe-eval`), `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'none'`, `form-action 'none'`, plus HSTS, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, cross-origin opener and resource policies, and a Permissions-Policy that turns off camera, microphone, location, payment, USB, serial and Bluetooth.
- The build inlines nothing (`assetsInlineLimit: 0`) and fonts are self-hosted, so the policy holds without exceptions. An E2E test checks the built HTML for inline scripts and styles.
- CSV exports prefix cells that a spreadsheet would run as a formula.
- CI pins every GitHub Action to a commit SHA and runs with read-only permissions.

See [SECURITY.md](SECURITY.md) to report a problem.

## Built by

Syed Afthab. More work at https://afthab-in.github.io/.
