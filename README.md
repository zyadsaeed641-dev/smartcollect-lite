# SmartCollect Lite

A responsive invoice dashboard for small UK web design and marketing agencies. Built with Next.js App Router, TypeScript, Tailwind CSS 4 and ESLint. All data is fictional and denominated in GBP; no backend, payments, authentication or email service is connected.

## Development

Use Node.js 20.9+ (verified with Node.js 24) and npm.

```sh
npm ci
npm run dev
```

## Checks and production

```sh
npm run lint
npm run build
npm run typecheck
npm start
```

Open the development server on port 3000. The dashboard includes derived invoice totals, working search and status filters, an invoice details dialog, and a filtered empty state. The sidebar links to invoice, follow-up, client and read-only settings pages. Follow-ups are informational; no messages are sent. The dashboard uses a fixed demo reporting date of 3 November 2026.

## Structure

- `src/app`: App Router pages, layout and responsive theme
- `src/components`: sidebar, invoice table, status badge, summary card and empty state
- `src/lib/data.ts`: typed mock invoices, GBP formatting and totals

To check the empty state, search for a client that does not exist. Check navigation and invoice dialogs with a keyboard, and narrow the viewport to verify the mobile navigation and horizontally scrolling table.
