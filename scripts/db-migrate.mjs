// Applies db/migrations/*.sql in name order, once each, to DATABASE_URL.
// Usage: pnpm db:migrate   (reads .env.local when present). Runs before `next build` on Vercel.
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { neon } from "@neondatabase/serverless";

const url = process.env.DATABASE_URL;
if (!url) {
  // Local builds and e2e have no database (Neon's variables are sensitive and can't be pulled):
  // skip, and the app falls back to #log= links. On Vercel the build has DATABASE_URL.
  console.warn("db:migrate: DATABASE_URL is not set, skipping migrations.");
  process.exit(0);
}
const sql = neon(url);
const dir = join(import.meta.dirname, "..", "db", "migrations");

await sql.query(
  "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
);
const done = new Set((await sql.query("SELECT name FROM schema_migrations")).map((r) => r.name));
for (const name of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort()) {
  if (done.has(name)) continue;
  const text = await readFile(join(dir, name), "utf8");
  // The HTTP driver runs one statement per query: split on ";" at line ends.
  const statements = text
    .split(/;\s*$/m)
    .map((s) => s.replace(/^\s*--.*$/gm, "").trim())
    .filter(Boolean);
  await sql.transaction([
    ...statements.map((s) => sql.query(s)),
    sql.query("INSERT INTO schema_migrations (name) VALUES ($1)", [name]),
  ]);
  console.log(`applied ${name}`);
}
console.log("migrations up to date");
