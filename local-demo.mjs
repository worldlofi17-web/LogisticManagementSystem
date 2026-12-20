import { registerHooks } from "node:module";
import assert from "node:assert/strict";

// Never load .env or give the database pool a connection string.
delete process.env.DATABASE_MIGRATION_URL;
delete process.env.VERCEL;
process.env.NODE_ENV = "test";
const realDB = new URL("./db.mjs", import.meta.url).href;
const memoryDB = new URL("./testing-db.mjs", import.meta.url).href;
let isolated = false;
registerHooks({
  resolve(specifier, context, next) {
    const resolved = next(specifier, context);
    if (resolved.url !== realDB) return resolved;
    isolated = true;
    return { url: memoryDB, shortCircuit: true };
  },
});
export const { server } = await import("./server.mjs");
assert(isolated, "Expected an in-memory database");
