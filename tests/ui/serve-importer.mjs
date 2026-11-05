// Isolated, loopback-only component browser harness. Uses the real components,
// calculations and CSS, replacing ONLY server actions and Next navigation with explicit
// fixtures. No app route, Auth bypass, credentials or database is introduced.
import { createRequire } from "node:module";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";

const require = createRequire(import.meta.url);
const { webpack } = require("next/dist/compiled/webpack/webpack");
const root = fileURLToPath(new URL("../../", import.meta.url));
const output = await mkdtemp(resolve(tmpdir(), "smartcollect-csv-ux-"));
const compiler = webpack({
  mode: "production",
  optimization: { minimize: false },
  context: root,
  entry: {
    importer: resolve(root, "tests/ui/fixtures/importer.tsx"),
    dashboard: resolve(root, "tests/ui/fixtures/dashboard.tsx"),
  },
  output: { path: output, filename: "[name].js" },
  resolve: {
    extensions: [".tsx", ".ts", ".js"],
    alias: {
      "@/lib/workspace/import-actions$": resolve(root, "tests/ui/fixtures/actions.ts"),
      "next/link$": resolve(root, "tests/ui/fixtures/link.tsx"),
      "@": resolve(root, "src"),
    },
  },
  module: { rules: [{ test: /\.tsx?$/, exclude: /node_modules/, use: resolve(root, "tests/ui/typescript-loader.mjs") }] },
});
try {
  await new Promise((yes, no) => compiler.run((error, stats) => {
    if (error || stats.hasErrors()) no(error ?? new Error(stats.toString({ all: false, errors: true })));
    else yes();
  }));
} finally {
  await new Promise((done) => compiler.close(done));
}
const cssFile = resolve(root, "src/app/globals.css");
const css = await postcss([tailwind({ base: root })]).process(await readFile(cssFile, "utf8"), { from: cssFile });
const script = await readFile(resolve(output, "importer.js"));
const dashboard = await readFile(resolve(output, "dashboard.js"));
const template = await readFile(resolve(root, "public/smartcollect-invoice-template.csv"));
const server = createServer((request, response) => {
  const path = new URL(request.url, "http://127.0.0.1:3200").pathname;
  const resources = {
    "/importer.js": ["text/javascript", script],
    "/dashboard.js": ["text/javascript", dashboard],
    "/styles.css": ["text/css", css.css],
    "/smartcollect-invoice-template.csv": ["text/csv", template],
    "/invoices/import": ["text/html", '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>CSV import UI fixture</title><link rel="stylesheet" href="/styles.css"></head><body><div id="root"></div><script src="/importer.js"></script></body></html>'],
    "/invoices": ["text/html", '<!doctype html><html lang="en"><title>Fixture invoice list</title><main><h1>Fixture invoice list</h1></main></html>'],
    "/dashboard": ["text/html", '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Dashboard UI fixture</title><link rel="stylesheet" href="/styles.css"></head><body><div id="root"></div><script src="/dashboard.js"></script></body></html>'],
    "/dashboard-away": ["text/html", '<!doctype html><html lang="en"><title>Navigation fixture</title><main><h1>Navigation fixture</h1><a href="/dashboard">Back to dashboard</a></main></html>'],
  };
  const resource = resources[path];
  response.writeHead(resource ? 200 : 404, { "Content-Type": resource?.[0] ?? "text/plain" });
  response.end(resource?.[1] ?? "Not found");
});
server.listen(3200, "127.0.0.1", () => console.log("Component UI fixtures ready on loopback (no database)."));
async function close() {
  server.close();
  await rm(output, { recursive: true, force: true });
  process.exit(0);
}
process.on("SIGTERM", close);
process.on("SIGINT", close);
