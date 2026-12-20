# Zeram logistics

Use Node 24, npm and PostgreSQL. Run commands from this directory. Keep DATABASE_MIGRATION_URL in .env and the matching CA in supabase-ca.crt. db.mjs sets TLS verification explicitly. Keep credentials out of source control. For a fresh installation run npm ci, then npm start. Open http://127.0.0.1:4173.

Startup creates missing objects in the zeram schema. Sessions last 12 hours. Startup also clears expired sessions and sample workspaces older than a day. Demo data is temporary. Use Create a company workspace for real accounts. The first user becomes admin. Managers can add operators, accountants and viewers. Members share company financial visibility. Disable access through Team & Access. Change passwords through Company & account.

## Daily workflow

1. Set the company address, payment instructions and optional GSTIN. Register customers and vehicles. Select saved names during booking to copy contact details. Previous bookings keep snapshots. Directory totals match names, so renaming an entry can split historical totals.
2. Book a shipment, then open its ZR number to edit, cancel, dispatch or share tracking. A paid booking cannot be edited. Cancellations keep the number in Reports. Vehicle conflicts are checked at dispatch.
3. Use Checkpoint to share progress. Keep updates free of personal data. The latest tracking link lasts seven days or until revoked. Local links only work on the host machine. A publicly reachable HTTPS deployment is needed for remote recipients.
4. Confirm delivery with recipient details. Attach a single PDF, JPEG or PNG up to 2 MiB. Treat uploaded files as untrusted.
5. Record receipts with distinct references. Add expenses from a shipment to include them in its margin. Finance expenses are general. GST figures use the entered percentage. Printed freight statements and exports are working records. Government filing, payment processing and reconciliation are separate.
6. Reports filters CSV files by date in IST. Summary cards cover all records.

## Manual subscription management

Only the server operator with database access runs these commands. Run npm run plan to list non-demo workspace IDs. To activate or renew use npm run plan -- WORKSPACE_UUID Business 15 2027-12-31 with the actual ID, plan, active seat count and last valid IST date. Existing companies without an assigned plan have unlimited access. Expired plans retain read access, password changes and link revocation. Lowering the limit leaves existing users active. There is no automatic charge.

## Verification and launch

Run npm test with the server running and Edge installed. Tests create and remove a temporary company in the configured database. Use a staging database for repeated runs.

Before hosting, rotate the shared database credential, provision a restricted runtime role and separate migration privileges, configure HTTPS with NODE_ENV=production, review signup and plan defaults, and enable backups, monitoring and malware scanning. The server binds to loopback. Workspace operations currently lock and rewrite a single JSON document per company. Split out high-volume records and load-test before large deployments. External GPS, messaging, payment and GST services require provider setup.
