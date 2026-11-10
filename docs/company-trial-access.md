# Seven-day workspace trial and manual subscriptions

New companies receive seven days from database provisioning. Existing companies
receive seven complete days when the additive migration is deployed. All companies
owned by the same Auth account share its original trial clock; creating another
company cannot reset that deadline. New Auth accounts remain a possible source of
trial abuse: there is no claim that a no-card trial prevents repeat signups.

The database is authoritative. `company_access` permits company-member SELECT
only, and the customer cannot insert, update or delete it. An invoker RPC returns
access derived from database time. The private owner claim and audit tables are
not exposed to customers. Internal trigger functions have an empty search path
and no public EXECUTE permission. Explicit SQL-console/service maintenance roles
are trusted; ordinary API requests are checked even inside the existing owner
membership SECURITY DEFINER RPCs.

After expiry, existing RLS SELECT policies remain intact. Server actions return
read-only feedback and database BEFORE triggers reject writes to companies,
memberships, clients, invoices and follow-up history. The trigger locks the access
row while checking the live database clock. No records are deleted. No payment
collection, recurring charge or automatic paid subscription is added.

Settings includes CSV exports for clients, invoices and follow-up history. The
server selects the authenticated workspace, ignores submitted company selectors,
pages through RLS-protected records, neutralizes spreadsheet formulas in text,
and returns private/no-store downloads. Amounts are labelled in minor units.
Exports above 50,000 records fail explicitly instead of silently truncating.

## Manual activation (trusted SQL console only)

After separately agreeing terms and confirming payment, identify the company
by its UUID and owner before executing a targeted update. Do not put a service
key or an activation endpoint in the application.

```sql
-- Review identity and current access first; replace the placeholder UUID.
select c.id, c.name, c.owner_user_id, a.*
from public.companies c join public.company_access a on a.company_id=c.id
where c.id = '<verified-company-uuid>'::uuid;

-- Use the agreed end date/time; no billing promise is encoded here.
update public.company_access
set paid_until = '<agreed-expiry-with-timezone>'::timestamptz
where company_id = '<verified-company-uuid>'::uuid
returning company_id, paid_until;
```

Every access change is recorded in `private.company_access_audit`. Customers
cannot invoke the trigger function directly or inspect this audit table.

## Rollout

Inspect the hosted project identity and compare the three existing schema
migrations with the checked-in base. Hosted migration timestamps differ, so
apply **only** the new `company_trial_access` migration; never run an unreviewed
`db push`, reset, or reapply the foundation. Require green CI, including real
local Supabase pgTAP and browser tests, before rollout. Apply the additive
database migration before publishing the app that requires its RPC. Verify
existing-company backfill, RLS and permissions after rollout. If app rollout
fails, the previous app continues to work during the new seven-day trial.

This is not a full payment system, pentest or replacement for production backups
and monitoring. Trial accounts retain the same existing Auth and RLS protections.
