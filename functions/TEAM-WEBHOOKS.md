# Team access and webhooks

## Team access

Open **Teams & integrations**. Create a team, then select it with the workspace picker. Its research portfolio and edits are shared with its members. Your personal workspace remains accessible from the same picker.

| Role | Shared records | Members and webhooks |
| --- | --- | --- |
| Owner | Read and edit | Manage every non-owner member and webhooks. |
| Admin | Read and edit | Manage editors and viewers, and manage webhooks. |
| Editor | Read and edit | View own workspace role. |
| Viewer | Read | View own workspace role. |

The invitation code can be redeemed once by the exact verified Firebase email and expires in seven days. Send the code privately to that person. A removed member loses future reads and writes. The owner role cannot be granted or removed through the membership controls. Shared sections reject stale revisions when concurrent edits overlap. Wait for the editor’s change to finish saving before closing a browser tab.

## Register and verify a receiver

1. Register a public HTTPS URL on port 443 in **Teams & integrations → Webhooks**. Use a DNS hostname with a public IPv4 address. Use a fixed path without query parameters. Acquire does not follow redirects.
2. Copy the generated signing secret and store it in the receiver's secret manager. The secret is displayed once. To rotate it, disable the old integration and register a replacement.
3. Handle a verification GET. Read `X-Acquire-Challenge` and respond 2xx with `X-Acquire-Proof` equal to the lowercase hex HMAC-SHA256 of `verify.<challenge>` using the signing secret as a UTF-8 string.
4. Click **Verify receiver**, then **Send test event**. The destination only receives workspace events after the verification succeeds.

The [Node helpers](../scripts/acquire-webhook.mjs) provide both the verification response and signature validation. The receiver must handle the complete raw POST body before parsing JSON.

## Event contract

| Header | Meaning |
| --- | --- |
| `X-Acquire-Event` | `workspace.updated` or `webhook.test` |
| `X-Acquire-Event-Id` | Stable event ID across repeated deliveries |
| `X-Acquire-Timestamp` | UTC Unix seconds for this delivery |
| `X-Acquire-Signature` | `v1=<hex HMAC-SHA256>` over `<timestamp>.<raw body>` |

The body contains `id`, `event`, `teamId`, `time` and `data`. Workspace changes carry the section `module` and its new `version`. Test events have empty `data`. Contact details, property values, document contents, and personal workspace records are excluded.

Validate the signature and timestamp before acting. Use a persistent unique key on `teamId + event.id` for idempotency. A 2xx response acknowledges an event. Timeout and network errors, HTTP 408, 425, 429, and 5xx are retried up to five total attempts. HTTP redirects and other 4xx responses are terminal. Deliveries are at least once and can arrive out of order. Check section versions if order matters. Recent statuses are available in the team interface. Delivery records are kept for 14 days after a terminal result.

**Run Firebase delivery test** sends a signed event to Acquire's own test receiver. It deliberately returns 503 once and then HTTP 204 when the same event is retried. It does not send outside the project and does not use workspace records.
