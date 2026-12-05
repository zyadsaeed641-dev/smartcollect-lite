# SmartCollect AI demonstration

## Two-minute script

- **0:00–0:20.** Open `/welcome`. Introduce freelancers and small teams who need to track overdue invoices and prepare respectful follow-ups. Point out the synthetic-data label.
- **0:20–0:45.** Switch from Dashboard to Priorities in the public demo. Show GBP and USD independently. Explain why North Studio is listed first using its due date and remaining balance.
- **0:45–1:10.** Open Copilot. Ask “What should we do today?” Switch to the authenticated synthetic staging workspace and show that the same workflow reads workspace records with links to invoices and clients.
- **1:10–1:40.** Choose an overdue invoice. Generate a professional English reminder, edit the draft, and show its source label. Demonstrate the draft handoff and explicit sent confirmation without contacting a real customer. Describe model inference as live only after confirming it with the authorized provider.
- **1:40–2:00.** Return to the dashboard. Summarize exact per-currency balances, explainable priorities and reviewer-controlled reminders. Share the demo URL and invite feedback.

## Real-user session

- Obtain consent before recording the session or storing notes. Use synthetic invoices and a test account.
- Ask the participant to sign up, locate an overdue invoice, explain a recommendation, find the largest client balance in one currency, and prepare a reminder.
- Record completion without hints, errors and requested help. Have the participant describe how they would work today and what would stop them using this flow.
- End by offering a deletion request and clear retention period for the notes. Keep email, recipient details, full messages and credentials out of any shared recording.

## Feedback template

- Participant code and consent scope
- Task attempted and device
- Outcome and observed friction
- What the participant expected
- Optional quote, with explicit sharing permission
- Follow-up action and owner

## Submission checklist

- Verify the organizer’s eligibility rules, permitted pre-existing code and submission time zone.
- Use the exact release SHA and record GitHub checks, demo routes and test-account setup.
- Verify the public demo from a clean browser on desktop and mobile. Use synthetic records for the authenticated recording.
- Document provider mode, production verification gates, dependencies, and any incomplete or optional features.
- Record and check the two-minute video, review public metadata, and submit only approved materials.

## Development timeline

- **November 2026.** Existing ledger, Supabase RLS/Auth, onboarding, invoice and client management, CSV import, multi-currency dashboard, manual follow-up branch, directory pagination and Auth fixes.
- **December 2026, initial iteration.** Auth integration and multilingual reminder composer, constrained server-side provider adapter, usage limits and WhatsApp handoff in #27.
- **December 2026, product iteration.** Scoped Copilot, recommendation rules, public product/demo routes, a separately reviewed payment-history ledger, release runbook, and verified integration of earlier pagination changes. This timeline records development and does not establish eligibility or real-user testing.
