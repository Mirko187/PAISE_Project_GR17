import { readFile, readdir } from "node:fs/promises";
import { getMigrations } from "better-auth/db/migration";
import { auth, db } from "./config.ts";

const lock = await db.connect();
try {
  await lock.query("SELECT pg_advisory_lock(840173)");
  const { runMigrations } = await getMigrations(auth.options);
  await runMigrations();
  await lock.query("CREATE TABLE IF NOT EXISTS domain_migrations (name text PRIMARY KEY)");
  const directory = new URL("../migrations/", import.meta.url);
  const files = (await readdir(directory)).filter(file => file.endsWith(".sql")).sort();
  for (const file of files) {
    const existing = await lock.query("SELECT 1 FROM domain_migrations WHERE name = $1", [file]);
    if (existing.rowCount) continue;
    const sql = await readFile(new URL(file, directory), "utf8");
    await lock.query("BEGIN");
    try {
      await lock.query(sql);
      await lock.query("INSERT INTO domain_migrations (name) VALUES ($1)", [file]);
      await lock.query("COMMIT");
    } catch (error) {
      await lock.query("ROLLBACK");
      throw error;
    }
    console.log(`Applied ${file}`);
  }
} finally {
  lock.release(true);
  await db.end();
}
