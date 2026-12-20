import { db } from "./db.mjs";
import { z } from "zod";
const [org, plan, seats, expiry] = process.argv.slice(2);
try {
  if (!org)
    console.table(
      (
        await db.query(
          "select o.id,o.name,l.plan,l.seats,l.until_date from zeram.org o left join zeram.license l on o.id=l.org where not o.demo",
        )
      ).rows,
    );
  else {
    const args = [
      z.uuid().parse(org),
      z.string().trim().min(1).max(60).parse(plan),
      z.coerce.number().int().positive().parse(seats),
      z.iso.date().parse(expiry),
    ];
    await db.query(
      "insert into zeram.license values($1,$2,$3,$4) on conflict(org) do update set plan=excluded.plan,seats=excluded.seats,until_date=excluded.until_date",
      args,
    );
    console.log("Updated", ...args);
  }
} finally {
  await db.end();
}
