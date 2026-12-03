// Deploy only to the dedicated competition site; do not merge into the main application.
const netlify = process.env.NETLIFY === "true";
const origin = "https://smartcollect-hackathon.netlify.app";
if (netlify && (process.env.SITE_ID !== "13930039-309d-4501-92c5-10f400cd364d" ||
  process.env.CONTEXT !== "production" || process.env.BRANCH !== "release/hackathon-isolated-site")) {
  throw new Error("SmartCollect competition builds are restricted to the designated isolated Netlify site and branch.");
}
const config = netlify ? {
  env: {
    NEXT_PUBLIC_SMARTCOLLECT_STAGE_ORIGIN: origin,
    NEXT_PUBLIC_SUPABASE_URL: "https://zyuzdcbhwdieslpsyfak.supabase.co",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_M2KWNAb0rGoQCIg6jBRHpw_dd8uwQWg",
  },
} : {};
export default config;
