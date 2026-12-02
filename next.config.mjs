// Isolation for this preview-only branch; never merge it into a production branch.
const netlify = process.env.NETLIFY === "true";
const expectedSite = "e5e73599-e80f-4cac-bcd6-e25239208ed0";
const id = process.env.REVIEW_ID ?? "";
const origin = /^\d+$/.test(id) ? `https://deploy-preview-${id}--coruscating-horse-c17790.netlify.app` : "";
if (netlify && (process.env.CONTEXT !== "deploy-preview" || process.env.SITE_ID !== expectedSite ||
  !origin || process.env.DEPLOY_PRIME_URL?.replace(/\/$/, "") !== origin)) {
  throw new Error("SmartCollect staging can only build on its designated Netlify Deploy Preview.");
}
const config = netlify ? {
  env: {
    NEXT_PUBLIC_SMARTCOLLECT_STAGE_ORIGIN: origin,
    NEXT_PUBLIC_SUPABASE_URL: "https://zyuzdcbhwdieslpsyfak.supabase.co",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_M2KWNAb0rGoQCIg6jBRHpw_dd8uwQWg",
  },
} : {};
export default config;
