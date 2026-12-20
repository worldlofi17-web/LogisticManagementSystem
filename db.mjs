import pg from "pg";
import fs from "node:fs";
const url = new URL(process.env.DATABASE_MIGRATION_URL.trim());
url.search = "";
export const db = new pg.Pool({
  connectionString: url.href,
  ssl: {
    rejectUnauthorized: true,
    ca: fs.readFileSync(new URL("./supabase-ca.crt", import.meta.url), "utf8"),
  },
  connectionTimeoutMillis: 12000,
  max: 6,
});
db.on("error", (e) => console.error(e.code));
