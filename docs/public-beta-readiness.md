# Public beta release review

Candidate based on main a0abd66 and the preserved stack #14 fa000b1 → #27 5b18b3d → #28 0501f25 → #29 d4f30f0. Review the final patch above #29 in the public beta candidate PR. The four base PRs were checked individually for their GitHub head, ancestry, conflicts and changed files. The candidate combines their history without any write to main, hosted Supabase or Netlify.

## Findings addressed

- The previous payment trigger could create an itemized settlement from an invoice edit. For an invoice with payment history, subsequent amounts now require the dated, row-locked payment RPC. Changing an issue date past a recorded payment is rejected. The existing Mark as Paid action already uses the RPC. Legacy balances and non-itemized status behavior are preserved.
- The payment form now restores a pending amount and date from the original tab after reload, scoped to the signed-in user and company. Ambiguous lookup errors retain the same request ID. The database checks replay identity before applying invoice version and balance checks.
- Financial amounts remain integer minor units. The payment event and invoice balance commit in a single transaction. RLS scopes history and the RPC separately authorizes company membership. Locked invoice versions reject stale concurrent writes.
- Copilot chooses from the same seven read-only views. It extracts fixed multilingual topic labels on the application server and sends only those labels. No question text, identifiers, names or invoice records leave the application. The model can select only a label among those extracted. Questions with a single matching label are routed locally without reserving or consuming provider quota. Links resolve through the existing authenticated data layer. The public demo stays synthetic.
- The reminder model returns paragraph IDs only. The application renders invoice facts locally and never sends or records a reminder through the model. Template and local interpretation paths remain available with no key, on HTTP 429, timeout and rejected output.

## Merge and deploy

After owner approval, merge the existing PRs in order using merge commits. Before each merge, confirm the head SHA, clean merge state, approval and successful CI. Retarget the next stacked PR to main after its base lands and check its resulting diff. Merge the final candidate after #29. If the host deploys automatically for changes to main, disable automatic production publishing or hold the final merge until the owner has explicitly authorized deployment and migrations. First deploy the exact candidate SHA on a private Netlify staging site and isolated Supabase project. Review and exercise staging before promoting a production deployment.

### Ordered Supabase migrations

Compare hosted `supabase_migrations.schema_migrations` and live object definitions, grants, RLS, functions and trigger ownership in the selected project. Record timestamps already present and verify actual SQL equivalence. Historical manual execution can leave objects without a migration ledger entry. Stop and reconcile discrepancies on a staging copy. Do not rerun old SQL or mark migrations applied based on a timestamp alone. See [manual follow-up reconciliation](manual-follow-up-deployment.md).

1. `20261103000100_company_invoice_schema.sql`
2. `20261103000200_tenant_access_policies.sql`
3. `20261104000100_atomic_invoice_creation.sql`
4. `20261105000100_manual_follow_up_messages.sql`
5. `20261202000100_reminder_allowance.sql`
6. `20261202000200_invoice_payment_history.sql`
7. `20261202000300_free_inference_allowance.sql`
8. `20261202000400_protect_itemized_payment_dates.sql`

Owner action. Verify a restorable backup in an isolated project, record the restore point and rollback window, and check the app schema, grants and representative ledger data after restore. Rehearse ordered missing migrations on a copy and review affected roles, schemas, privileges and checksums. Schedule the approved production window. Apply only reconciled, missing migrations in order, then smoke test with two ordinary test companies. For rollback, disable inference first and redeploy the last compatible app build (at least #29 for the dated payments and trigger). Preserve append-only history and additive tables. In a data incident, pause writes, preserve the current snapshot, and reconcile post-backup customer changes before an explicitly approved restore.

### Auth and hosting checklist

- Owner in Netlify, set `SITE_URL` to the exact canonical HTTPS origin (separately for staging and production). Set the corresponding `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Rebuild when public settings change. Confirm external visitors can open the intended site and explicitly protect staging.
- Owner in Supabase Authentication → URL Configuration, set the same Site URL and allow exactly `<origin>/auth/confirm` and `<origin>/auth/recovery`. Preserve required, explicitly approved staging origins. Keep confirmation enabled.
- Owner in Supabase Authentication → Email templates, install the versioned [confirmation](../supabase/templates/confirmation.html) and [recovery](../supabase/templates/recovery.html) templates. They use a token hash and route confirmation through an explicit user action. Exclude tokens, proofs and query strings from diagnostics and analytics.
- Owner in Supabase Authentication → Email → SMTP settings, choose an approved verified sender, add the provider's SPF/DKIM records, validate DMARC, then set host, TLS port, username/password, sender address/name and appropriate send limits. Test from an operator-controlled external mailbox and verify provider delivery events, spam/bounces and Auth 429 responses.
- Smoke test a new signup and resend, confirmation in a separate browser, password recovery, company onboarding, an isolated second company, CSV/invoice creation, concurrently recorded partial payments, deterministic totals and all reminder handoffs. Use synthetic recipients and drafts in staging. Keep evidence free of tokens, real customer details and credentials.

## Zero-cost inference

The initial approved application profile targets Groq Cloud Chat Completions and explicitly pins `openai/gpt-oss-20b`. Groq's [official SDK](https://github.com/groq/groq-typescript/blob/c0f7d7dea69659edb64486f4a53aea9ae541d957/src/resources/chat/completions.ts) documents that model's low reasoning setting, hidden reasoning output, JSON object mode and `max_completion_tokens`. The adapter uses those parameters, validates JSON locally and refuses redirects. The public [Groq Free Plan limits](https://console.groq.com/docs/rate-limits) list this model at 30 requests/minute, 1,000 requests/day, 8,000 tokens/minute and 200,000 tokens/day (checked 2 December 2026). These are published defaults, not proof of access for this organization. Check the account-level limits and [data policy](https://console.groq.com/docs/your-data) before enabling it; account entitlements, billing settings and commercial/privacy terms were not verified. No authorized inference key was present. Retain template/local mode until the owner verifies those gates.

1. Owner in Groq Console, verify the organization is Free, billing and automatic paid fallback are unavailable, and the selected model is enabled with sufficient request and token limits. Verify the data-control, retention and commercial-use terms and create a dedicated free-only key. Do not share keys between staging, production or different projects using independent quotas. If the model lacks a verified free entitlement, leave the flag blank.
2. Set the following server runtime variables in private Netlify environment settings and separately in Codex Cloud Settings → Environments for local staging. Limit Netlify values to the intended deploy context and Functions runtime. Never paste a key into a chat, a build log, a repository file or a `NEXT_PUBLIC_` variable. In Codex, use the environment secret binding for `REMINDER_AI_KEY` with destination `api.groq.com`; allow the corresponding hostname in the network settings if the environment uses an allowlist. Confirm both the managed proxy and the actual function runtime can reach it.

   | Variable | Value |
   | --- | --- |
   | `REMINDER_AI_FREE_TIER` | `groq`, after confirming the account gates |
   | `REMINDER_AI_ENDPOINT` | `https://api.groq.com/openai/v1/chat/completions` |
   | `REMINDER_AI_MODEL` | `openai/gpt-oss-20b` |
   | `REMINDER_AI_KEY` | Dedicated secret, entered in the provider/runtime settings |

3. The app shares a Postgres reservation across both features. It admits one attempt per rolling 65 seconds across the installation and at most 48 per UTC day, 16 per company and six per user. Messages are bounded at 1,024 bytes plus chat framing and Groq completion is capped at 384 tokens including reasoning. Verify account headroom for at least 48 requests/day and 2,048 tokens/minute. Failed provider attempts count towards quota. The app makes no automatic retries or provider swaps.
4. With a confirmed free-only key and an authorized operator, run `node scripts/smoke-free-inference.mjs --confirm-free` once. This standalone request is synthetic and uses a separate single call outside the app database reservation. Confirm the provider dashboard records the request without cost. Then generate a synthetic reminder and interpret a synthetic multi-topic Copilot question in staging (for example, “Which clients have the largest outstanding balances?”), respecting cooldown. Verify the AI-assisted label and structured result, and remove the flag or key to confirm local/template mode. The regression suite simulates transport success, failures and rate limits.
5. ILMU remains an opt-in profile `ilmu-funded` for the documented compatible endpoint and two allowlisted model IDs. Confirm deployed inference credits, privacy and rate limits separately, then verify model-specific request parameters in a synthetic smoke test. Coding credits alone do not establish entitlement. See the [YTL integration source](https://github.com/frogasia/openclaw-plugin-ilmu/blob/main/src/models.ts).

## Accounting and release decision

The ledger is append-only. There is no reversal operation, and editing an itemized invoice cannot erase or rewrite recorded payments. Legacy amounts are identified as opening balances rather than fabricated transactions. The payment UI lists the latest 100 events. Dates run from issue date through today (UTC); pre-issue deposits are outside this workflow. Same-key retries and same-version races are protected, but an intentionally repeated entry from a fresh invoice version can still represent another valid payment. Users must check history before starting a new attempt in another browser.

A synthetic hackathon demo and an invited pilot with test records are suitable once staging checks pass. Before an unrestricted beta where customers rely on the ledger for real balances, require an auditable correction workflow or an explicitly approved operational correction procedure. A reversal should append a linked event with actor, reason and timestamp, recalculate under the invoice lock, and prevent double reversal. Until that workflow exists, report a mistaken record to support with the invoice and request identifiers and preserve the history. Do not edit ledger rows or balances manually.

The real-user and submission checklists are in the [hackathon guide](hackathon-demo.md). Record the exact reviewed SHA, production verification evidence if obtained, owner approval, privacy/terms review, synthetic versus live AI evidence and rollback owner. The local development team can run the documented suites and prepare PRs. The owner controls billing eligibility, hosted secrets, external mail, migration approval and promotion.
