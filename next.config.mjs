// Preview-only branch. Netlify builds may not use a hosted ledger.
const demoOnly = process.env.NETLIFY === "true" || process.env.SMARTCOLLECT_DEMO_ONLY === "1";
const config = {
  env: { NEXT_PUBLIC_SMARTCOLLECT_DEMO_ONLY: demoOnly ? "1" : "0" },
};

export default config;
