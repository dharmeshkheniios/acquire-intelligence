# Acquire Intelligence

Standalone Next.js + TypeScript + React + Tailwind acquisition research application for Australia. Not affiliated with Retreevo; no ChatGPT runtime is required.

## Local development
Node 22 or newer.
```bash
npm ci
npm run dev
npm run test
npm run typecheck
npm run build
```
The app runs in **explicit local development mode** when Firebase web configuration is absent. It keeps local data in this browser and labels that state. The ten existing NSW properties are manually researched **15 December 2026 snapshots**, not a live listing feed. No real offer/contact is made.

## Firebase deployment
Project: `acquire-intelligence-c1f07`. Use Firebase Hosting on Spark. Register a web app, enable Email/Password authentication, provision Firestore in a suitable region, then copy the four public Firebase web config values to `.env.local` (see `.env.example`). Never commit a service-account private key or OAuth token. Firebase client config is public metadata, but access must be enforced by security rules.

```bash
npx firebase-tools login
npx firebase-tools use acquire-intelligence-c1f07
npm run deploy
```
The deployment script checks configuration, builds the static export and deploys Hosting plus the deny-by-default Firestore rules. No billing upgrade, Cloud Functions or paid APIs are required. Use an authorized account and confirm project identity before deploy. Firestore rules isolate records to authenticated user UID; this is an initial single-user-per-workspace design. For production, further security and integration testing is mandatory. No cross-device concurrent edit resolution; per-module documents use last write wins. Firestore aggregate attachments capped at 650 KB; switch to object storage only with approved plan.

## Features
- Existing discovery, watchlist, property details, deal analysis, acquisitions, contacts, documents and performance.
- **Investment intelligence**: compare up to six deals, choose 3 strategies (resale, buy/hold, renovate/rent), model fixed and percentage costs, break-even and maximum offer, loan amortisation and pre-tax cash flow, evidence and user-reviewed comparable median, user-entered dated due diligence, downloadable self-contained HTML report.
- Independent evidence includes publicly reported estimates for 30 Leura Road and 96 Durham Street. These are **current-value estimates**, not after-renovation values.
- No automated valuation, zoning checks, official tax calculations, or licensed listing feed yet. Source/license authorization must precede automated ingestion. All financial calculations are decision-support scenarios.
- CI runs numerical tests, TypeScript checking and production build.

## Private API sandbox

The [Firebase Functions sandbox](functions/README.md) provides authenticated address search, property details and resale or rental feasibility using the fictional demo fixtures. Import its [OpenAPI contract](functions/openapi.yaml) to test an integration.
