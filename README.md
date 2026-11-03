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
npm run typecheck
npm run build
npm start
```

Open the development server on port 3000. The dashboard includes derived invoice totals, working search and status filters, an invoice details dialog, and a filtered empty state. The sidebar links to invoice, follow-up, client and read-only settings pages. Follow-ups are informational; no messages are sent. The dashboard uses a fixed demo reporting date of 3 November 2026.

## Structure

- `src/app`: App Router pages, layout and responsive theme
- `src/components`: sidebar, invoice table, status badge, summary card and empty state
- `src/lib/data.ts`: typed mock invoices, GBP formatting and totals

To check the empty state, search for a client that does not exist. Check navigation and invoice dialogs with a keyboard, and narrow the viewport to verify the mobile navigation and horizontally scrolling table.

## Pull request checks

GitHub Actions runs `npm ci`, lint, TypeScript checking and a production build on every pull request using Node.js 24. Type checking generates Next.js route types before running `tsc`, so it works before the first build. The workflow uses read-only repository permissions and cancels superseded runs for the same PR.

Keyboard checks: use the first Tab stop to skip to the main content. Focus the invoice table and use the arrow keys to scroll its columns on narrow screens. Open invoice details, verify focus stays in the dialog, then press Escape and confirm focus returns to the invoice button. Search result counts are announced as filters change. At 320px width, controls stack and navigation wraps; at short desktop heights, the sidebar scrolls independently.
