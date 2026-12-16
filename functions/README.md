# Private Firebase API sandbox

The sandbox is a Firebase HTTPS function with a versioned API. Import [openapi.yaml](openapi.yaml) into an API client, or use the requests below. Send the bearer token from a trusted backend or an API testing tool.

## Research API v2

From a trusted Node.js backend, import the [Acquire client](../scripts/acquire-client.mjs). Supply the hosted base URL, application bearer token and a callback that mints a fresh Google identity token. Keep both credentials on the server.

Partner websites can pass the approved research JSON from their own backend to `renderResearch(element, record, { brand })` for an embeddable report. Render only fields covered by the partner's data rights. The widget renders the property address, indicative range, asking guide and direct sale sources.

| Method | Path | Result |
| --- | --- | --- |
| GET | `/v2/addresses/search?q=30+Leura+Road+Orange` | Official NSW address, coordinates and canonical ID. Full numbered addresses are supported. |
| GET | `/v2/properties/AU-01` | Listing facts and asking guide where known, dated source-linked sales, and a screening range where evidence supports one. |
| GET | `/v2/properties/AU-01/planning` | NSW zoning, EPI heritage, bushfire and flood layer checks at the address point. Unavailable layers are identified. |
| GET | `/v2/opportunities?suburb=Orange&budget=700000` | Filter and rank the published listing snapshot by asking guide. |
| POST | `/v2/feasibility/stress` | Base and downside resale scenarios. |
| POST | `/v2/feasibility/development` | Development or subdivision financial screening. |

The sales release covers a curated Orange and Bathurst sample. The indicative range uses nearby recorded sales with matching bedrooms and bathrooms and similar land area. The API returns `null` when fewer than three records pass the close-match rules. Gemini reviews that evidence through the assessment endpoint. Planning results describe the address point. Confirm parcel boundaries and restrictions with the relevant council.

To prepare a rights-cleared sales release, run `node --experimental-strip-types scripts/validate-sales-release.mjs release.json` from the repository root. Supply `asOf` (YYYY-MM-DD), `provider`, `rightsReference` and `sales`. Each sale uses `id` (unique numeric string), `address`, `city`, `price` (AUD), `month` (e.g. Jun 2026), `url`, `beds`, `baths`, `land` (square metres or null), `lat` and `lng`. The validated output can be written by the project operator to `researchSales/current` in Firestore. This collection has no client write access. Confirm that the agreement covers in-app display, derived pricing and API use before publishing. The bundled research snapshot is used when there is no operator release.

## Existing integration routes

| Method | Path | Result |
| --- | --- | --- |
| GET | `/v1/properties/search?q=30%20Leura%20Road%2C%20Orange` | Researched address matches and stable IDs. Search also accepts suburb, state and postcode. Pass `limit` to cap results and `catalog=demo` to search the synthetic catalogue. |
| GET | `/v1/properties/AU-01` | 30 Leura Road's listing facts, sources, pricing assumptions and applicable postcode benchmarks. |
| POST | `/v1/properties/AU-01/assessment` | Gemini's review of pricing evidence, confidence and due diligence based on the researched property snapshot. |
| POST | `/v1/feasibility` | Resale or rental calculation, effective inputs, input provenance and postcode market context. |
| GET | `/v1/market/benchmarks?postcode=2800` | Published postcode sale and rental benchmarks, quartiles, sample counts, reporting periods and source links. Omit `postcode` for all three areas. |

## Call the hosted sandbox

The hosted function is at [sandbox-zgwwwrb4wq-ts.a.run.app](https://sandbox-zgwwwrb4wq-ts.a.run.app). It requires a Google identity with Cloud Run Invoker permission on the sandbox and the application bearer token from [Secret Manager](https://console.cloud.google.com/security/secret-manager/secret/ACQUIRE_SANDBOX_TOKEN/versions?project=acquire-intelligence-c1f07).

For developer testing with an authorized Google account in the Google Cloud CLI:

```powershell
$base = 'https://sandbox-zgwwwrb4wq-ts.a.run.app'
$identityToken = gcloud auth print-identity-token
$token = firebase functions:secrets:access ACQUIRE_SANDBOX_TOKEN --project acquire-intelligence-c1f07
$headers = @{
  'X-Serverless-Authorization' = "Bearer $identityToken"
  Authorization = "Bearer $token"
}
$match = Invoke-RestMethod "$base/v1/properties/search?q=30%20Leura%20Road%2C%20Orange" -Headers $headers
$id = $match.data.results[0].id
Invoke-RestMethod "$base/v1/properties/$id" -Headers $headers
$model = @{ propertyId = $id; strategy = "resale" } | ConvertTo-Json
Invoke-RestMethod "$base/v1/feasibility" -Method Post -Headers $headers -ContentType application/json -Body $model
Invoke-RestMethod "$base/v1/properties/$id/assessment" -Method Post -Headers $headers
```

For the smoke test, set `ACQUIRE_SANDBOX_URL` to the base URL, `ACQUIRE_GOOGLE_ID_TOKEN` to the Google ID token, and `ACQUIRE_SANDBOX_TOKEN` to the sandbox token. For an automated integration, use a Google identity authorized for the sandbox and mint an ID token whose audience is the hosted base URL. [Google Cloud invocation authentication](https://docs.cloud.google.com/functions/docs/securing/authenticating)

## Run the Firebase emulator

From the repository root with Node 22 and the Firebase CLI:

```powershell
npm ci --prefix functions
npm run --prefix functions build
if (Test-Path functions/.secret.local) { throw 'Reuse your existing emulator token.' }
$env:ACQUIRE_SANDBOX_TOKEN = node -p "require('node:crypto').randomBytes(32).toString('base64url')"
"ACQUIRE_SANDBOX_TOKEN=$env:ACQUIRE_SANDBOX_TOKEN" | Set-Content functions/.secret.local
firebase emulators:start --only functions --project demo-acquire-intelligence
```

In a second PowerShell session at the repository root, read the local token and try the routes:

```powershell
$base = 'http://127.0.0.1:5001/demo-acquire-intelligence/australia-southeast1/sandbox'
$token = (Get-Content functions/.secret.local -Raw).Trim() -replace '^ACQUIRE_SANDBOX_TOKEN=', ''
$headers = @{ Authorization = "Bearer $token" }
Invoke-RestMethod "$base/v1/properties/search?q=30%20Leura%20Road%2C%20Orange" -Headers $headers
Invoke-RestMethod "$base/v1/properties/AU-01" -Headers $headers
Invoke-RestMethod "$base/v1/market/benchmarks?postcode=2800" -Headers $headers
Invoke-RestMethod "$base/v1/feasibility" -Headers $headers -Method Post -ContentType application/json -Body '{"propertyId":"AU-01","strategy":"resale","assumptions":{"sale":652500}}'
```

For a repeatable check, set `$env:ACQUIRE_SANDBOX_TOKEN = $token` and run
`node functions/smoke-test.mjs`. Set `ACQUIRE_SANDBOX_URL` to run it against a hosted function.

For `AU-01`, the researched resale scenario gives projected profit of A$138,273 at the A$725,000 sale reference. The A$652,500 downside gives A$65,773. For a real-property rental model, supply `weeklyRent` and `acquisitionCosts`. For example, `{"propertyId":"AU-01","strategy":"rental","assumptions":{"weeklyRent":580,"acquisitionCosts":19642}}` uses the postcode rent median as a caller-selected scenario input and A$19,642 for assumed duty and closing costs.

Expect `401` for missing or invalid credentials, `404` for an unknown property or unsupported benchmark postcode, and `422` for invalid or missing scenario inputs. An address search with no matches returns an empty list and `200`.

## Where the prices come from

The API defaults to the same [manually researched NSW listing catalogue](../app/data.ts) that ships with the website. It also reads the accompanying [pricing evidence](../app/lib/evidence.ts). These are dated snapshots for the covered listings. User workspace edits and address records outside the catalogue are outside this API's coverage. Existing demo IDs still work, and inputs for those IDs come from [the demo fixtures](../app/lib/demo-workspace.ts).

Property details and feasibility return `priceEvidence` for researched listings. The listing amount is an advertised guide. The entered resale reference is a broad-area sales reference used for modelling. The evidence list retains the dates, links and descriptions for recorded price observations. The calculation labels each effective input as `research_snapshot`, `model_default`, `sandbox_default` for demo inputs, or `caller` for overrides.

A private operator function checks the [NSW Department of Communities and Justice report](https://dcj.nsw.gov.au/about-us/families-and-communities-statistics/housing-rent-and-sales/rent-and-sales-report.html) when an authorized operator requests an update. It discovers the sale and rent editions independently, verifies the government Postcode worksheets, and writes Orange (2800), Bathurst (2795) and Dubbo (2830) into one Firestore snapshot. Sale amounts in the worksheets are converted from thousands of dollars. The benchmark source is [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

The website subscribes to that snapshot and the private API reads it on each benchmark request. The last valid release is retained when a download fails or a workbook changes unexpectedly. The verified [bundled release](../app/lib/market-benchmarks.seed.ts) is used when Firestore is unavailable. It has a null check timestamp.

The **Refresh benchmarks** button on Overview is enabled only for the approved, verified Firebase operator sign-in. It submits one request to Firestore. **Last checked** is the last successful source check. **Last refreshed** is when the data displayed in Acquire was last published. Reloading the website and reading the API only retrieves published data.

For a user-requested check and update, an authorized project operator can run this in Google Cloud Shell:

```bash
invoke_url="$(gcloud functions describe refreshNswBenchmarksOnRequest \
  --gen2 --region=australia-southeast1 --project=acquire-intelligence-c1f07 \
  --format='value(serviceConfig.uri)')"
if [ -n "$invoke_url" ]; then
  curl --fail-with-body --request POST \
    --header "Authorization: Bearer $(gcloud auth print-identity-token)" \
    "$invoke_url"
fi
```

The update function uses its own Cloud Run IAM authorization. Website reloads and sandbox requests read the published snapshot.

`GET /v1/market/benchmarks` marks its data as `government_aggregate` and includes `meta.checkedAt` and `meta.refreshedAt`. The headline `sale` series is for non-strata transactions, and `rent` is for three-bedroom houses. Use the period shown in each series. The `salesByTitle` and `rentsByDwelling` arrays include only groups with a published median. A null count means NSW published the figure without the exact count for a small sample.

Property details and feasibility include `marketBenchmark` and `matchedRentBenchmark`. A rent match requires the same postcode, dwelling type and bedroom group. A missing match returns null. Market figures are comparison points for the area. To use a published rent median in a calculation, pass it explicitly as `assumptions.weeklyRent`.

The dashboard's normal research portfolio contains manually recorded NSW listing snapshots and editable assumptions. Its evidence register keeps reported sales and published current-value estimates as separate categories. An explicitly selected comparable median or estimate can be copied into a sale scenario. Firebase Authentication identifies users and Firestore stores their workspace edits.

## Gemini property assessment

Open a researched property on the website and choose **Assess with Gemini**, or send the private assessment request above. The website callable requires a verified Firebase sign-in. Both routes send the same published property facts, evidence amounts and market aggregates to Gemini. The model receives no workspace notes, contacts, documents, account identifiers, exact street address or links. The returned source links and evidence confidence come from Acquire's own records. The review describes price support, evidence gaps and checks to make before relying on a scenario. It cannot supply an independent valuation.

The Firebase functions use Application Default Credentials to access the Vertex AI pay-as-you-go endpoint with `gemini-3.5-flash`. Enable `aiplatform.googleapis.com` in the Firebase project and give the function runtime identity `aiplatform.endpoints.predict`. Firebase stores a shared assessment for each property and reuses it until its inputs or model configuration change. The private route returns `409` while an assessment is running and `503` when Gemini is unavailable. Assessment requests read the published NSW snapshot and leave benchmark refresh under operator control. [Gemini model documentation](https://docs.cloud.google.com/gemini/platform/models/gemini/3-5-flash)

Resale profit is assumed sale price minus purchase, renovation, fixed costs, purchase percentage costs and selling percentage costs. ROI is profit divided by total cost. The rental calculation takes assumed weekly rent, subtracts vacancy and operating expenses, then subtracts interest-only or amortised debt service. These calculations describe scenarios from their inputs.

## Deploy to Firebase

A hosted Cloud Function needs a Firebase project on Blaze. Use the existing project after billing is enabled, set a dedicated 32-character-or-longer random base64url token in Secret Manager, and deploy the sandbox codebase:

```powershell
firebase functions:secrets:set ACQUIRE_SANDBOX_TOKEN --project acquire-intelligence-c1f07
firebase deploy --only functions:sandbox --project acquire-intelligence-c1f07
```

Use the HTTPS base URL printed by Firebase for partner requests. Provision a fresh token for the hosted function and keep it in your server-side secret store.
