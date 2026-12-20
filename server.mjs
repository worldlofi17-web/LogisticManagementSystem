import express from "express";
import { readFileSync } from "node:fs";
import helmet from "helmet";
import { allMenus, menuSelection, authorize, visibleData } from "./access.mjs";
import { driverPhone, separateDriver, publicDriver } from "./driver.mjs";
import { rateLimit } from "express-rate-limit";
import {
  randomUUID as id,
  randomBytes,
  scrypt,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";
import { db } from "./db.mjs";
// The hosted database is already provisioned. Keep DDL and cleanup out of cold starts.
if (!process.env.VERCEL)
  await db.query(`
create schema if not exists zeram;
revoke all on schema zeram from public;
create table if not exists zeram.org(id uuid primary key,name text not null,data jsonb not null,version int default 0,demo boolean default false,created timestamptz default now());
create table if not exists zeram.member(id uuid primary key,org uuid references zeram.org on delete cascade,name text,email text unique,hash text,role text,parent uuid,active boolean default true);
create table if not exists zeram.session(token text primary key,member uuid references zeram.member on delete cascade,expires timestamptz);
create table if not exists zeram.proof(org uuid references zeram.org on delete cascade,job uuid,body bytea not null,kind text not null,primary key(org,job));
create table if not exists zeram.tracking(token text primary key,org uuid references zeram.org on delete cascade,job uuid,expires timestamptz,unique(org,job));
create table if not exists zeram.license(org uuid primary key references zeram.org on delete cascade,plan text,seats int check(seats>0),until_date date);
delete from zeram.session where expires<now();
delete from zeram.org where demo and created<now()-interval '1 day';`);
const app = express();
if (process.env.VERCEL) app.set("trust proxy", 1);
app.use(
  helmet({
    strictTransportSecurity: false,
    contentSecurityPolicy: {
      directives: { "upgrade-insecure-requests": null },
    },
  }),
  express.json({ limit: "3mb" }),
);
if (!process.env.VERCEL) app.use(express.static("public"));
// Express on Vercel runs separately from the public static directory.
app.get("/", (q, r) =>
  r
    .type("html")
    .send(readFileSync(new URL("./public/index.html", import.meta.url))),
);
app.get("/icons.js", (q, r) =>
  r
    .type("js")
    .send(
      readFileSync(
        new URL(
          "./node_modules/lucide/dist/umd/lucide.min.js",
          import.meta.url,
        ),
      ),
    ),
);
app.get("/font.woff2", (q, r) =>
  r
    .type("woff2")
    .send(
      readFileSync(
        new URL(
          "./node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
          import.meta.url,
        ),
      ),
    ),
);
const hash = (t) => createHash("sha256").update(t).digest("hex");
const derive = async (p, s) =>
  (await promisify(scrypt)(p, s, 64)).toString("hex");
const str = z.string().trim().min(1).max(180),
  email = z.string().trim().email().max(254).toLowerCase(),
  password = z.string().min(10).max(128);
const amount = z.coerce.number().positive().max(1e9).multipleOf(0.01);
const date = z.iso.date();
const today = (n = 0) =>
  new Date(Date.now() + 19800000 + n * 86400000).toISOString().slice(0, 10);
const fail = (message, status = 400) => {
  throw Object.assign(new Error(message), { status });
};
const blank = () => ({
  jobs: [],
  payments: [],
  tickets: [],
  expenses: [],
  log: [],
  alerts: true,
});
function demo() {
  let d = blank(),
    cities = [
      "Mumbai",
      "Delhi",
      "Pune",
      "Jaipur",
      "Surat",
      "Bengaluru",
      "Hyderabad",
      "Chennai",
    ],
    names = [
      "Orbit Textiles",
      "Apex Retail",
      "Nova Electronics",
      "Meridian Steel",
      "Indus Foods",
    ];
  for (let i = 0; i < 64; i++) {
    let j = {
      id: id(),
      number: 1001 + i,
      customer: names[i % 5],
      origin: cities[i % 8],
      destination: cities[(i + 3) % 8],
      vehicle: "MH 04 Z " + (2401 + i),
      driver: "Driver " + ((i % 8) + 1),
      driverPhone: "000000000" + ((i % 8) + 1),
      dispatched: i >= 3 ? today(-Math.floor(i / 2) + 1) : undefined,
      delivered: i >= 12 ? today(-Math.floor(i / 2) + 4) : undefined,
      due: today(i < 12 ? (i % 5) - 1 : -Math.floor(i / 2) + 4),
      created: today(-Math.floor(i / 2)),
      status: i < 3 ? "Booked" : i < 12 ? "In transit" : "Delivered",
      freight: 8500 + ((i * 310) % 14000),
      tax: 5,
      gstin: "",
      eway: "",
      pod: "",
    };
    d.jobs.push(j);
    if (i % 3)
      d.payments.push({
        job: j.id,
        amount: j.freight,
        date: j.created,
        reference: "Sample " + i,
      });
  }
  return d;
}
const limit = rateLimit({ windowMs: 600000, limit: 30 });
app.use("/api", (q, r, next) => {
  r.set("Cache-Control", "no-store");
  if (q.get("x-zeram") !== "1") return r.sendStatus(403);
  next();
});
app.use(["/api/login", "/api/register", "/api/demo"], limit);
app.post(
  "/api/track",
  rateLimit({ windowMs: 60000, limit: 90 }),
  async (q, r) => {
    const { rows } = await db.query(
      "select o.data->'jobs' jobs,t.job from zeram.tracking t join zeram.org o on t.org=o.id where token=$1 and expires>now()",
      [hash(String(q.body.token))],
    );
    const j = rows[0]?.jobs.find((x) => x.id === rows[0].job);
    if (!j)
      return r
        .status(404)
        .json({ error: "Tracking link expired or unavailable" });
    const {
      number,
      origin,
      destination,
      due,
      status,
      checkpoint,
      updated,
      delivered,
    } = j;
    r.json({
      ...publicDriver(j),
      created: j.created,
      dispatched: j.dispatched,
      number,
      origin,
      destination,
      due,
      status,
      checkpoint,
      updated,
      delivered,
    });
  },
);
app.post("/api/:action", async (q, r) => {
  const a = q.params.action,
    b = q.body,
    t = hash(q.headers.cookie?.match(/(?:^|; )zr=([a-f0-9]+)/)?.[1] || "");
  const c = await db.connect(),
    query = async (sql, ...args) => (await c.query(sql, args)).rows;
  try {
    await query("begin");
    const done = async (x = {}) => {
      await query("commit");
      r.json(x);
    };
    async function add(org, role, parent, info) {
      const uid = id();
      await query(
        "insert into zeram.member(id,org,name,email,hash,role,parent) values($1,$2,$3,$4,$5,$6,$7)",
        uid,
        org,
        str.parse(info.name),
        email.parse(info.email),
        await derive(password.parse(info.password), uid),
        role,
        parent,
      );
      return uid;
    }
    if (["register", "login", "demo"].includes(a)) {
      let uid;
      if (a === "login") {
        const [u] = await query(
          "select * from zeram.member where email=$1 and active",
          email.parse(b.email),
        );
        const key = await derive(password.parse(b.password), u?.id || id());
        if (!u || !timingSafeEqual(Buffer.from(key), Buffer.from(u.hash)))
          fail("Invalid credentials", 401);
        uid = u.id;
      } else {
        let sample = a === "demo",
          org = id();
        await query(
          "insert into zeram.org(id,name,data,demo) values($1,$2,$3,$4)",
          org,
          sample ? "Northstar Logistics" : str.parse(b.company),
          sample ? demo() : blank(),
          sample,
        );
        uid = await add(
          org,
          "Admin",
          null,
          sample
            ? {
                name: "Aarav Shah",
                email: org + "@demo.invalid",
                password: id(),
              }
            : b,
        );
      }
      const raw = randomBytes(32).toString("hex");
      await query(
        "insert into zeram.session values($1,$2,now()+interval '12 hours')",
        hash(raw),
        uid,
      );
      r.cookie("zr", raw, {
        httpOnly: true,
        sameSite: "strict",
        secure: q.secure || process.env.NODE_ENV === "production",
        maxAge: 43200000,
      });
      return await done();
    }
    if (a === "logout") {
      await query("delete from zeram.session where token=$1", t);
      r.clearCookie("zr");
      return await done();
    }
    const [m] = await query(
      "select m.id,m.org,m.role,m.name from zeram.member m join zeram.session s on s.member=m.id where token=$1 and expires>now() and active",
      t,
    );
    if (!m) fail("Sign in again", 401);
    const home = m.org;
    const admin = m.role === "Admin";
    const [owner] = admin
      ? await query(
          "select id from zeram.org where id=$1 and not demo and data->>'platformAdmin'=$2",
          home,
          m.id,
        )
      : [];
    const companies = owner
      ? await query(
          "select id,name from zeram.org where id=$1 or (not demo and data->>'managedBy'=$2) order by name,id",
          home,
          m.id,
        )
      : [];
    if (b.workspace && b.workspace !== home) {
      if (!owner || !companies.some((x) => x.id === b.workspace))
        fail("Company access denied", 403);
      m.org = b.workspace;
    }
    const [o] = await query(
      "select * from zeram.org where id=$1 for update",
      m.org,
    );
    if (!o || (m.org !== home && o.data.managedBy !== m.id))
      fail("Company access denied", 403);
    const d = o.data,
      lead = admin || m.role === "Manager",
      finance = lead || m.role === "Accountant",
      ops = lead || m.role === "Operator";
    d.customers ??= [];
    d.fleet ??= [];
    d.cancelled ??= [];
    d.profile ??= {};
    d.menuGrants ??= {};
    const menus = admin ? allMenus : (d.menuGrants[m.id] ?? allMenus);
    authorize(a, menus, fail);
    const [license] = await query(
      "select plan,seats,to_char(until_date,'YYYY-MM-DD') as expiry from zeram.license where org=$1",
      m.org,
    );
    const expired = license && license.expiry < today();
    if (a === "state") {
      d.jobs.forEach(separateDriver);
      d.fleet.forEach(separateDriver);
      let team = menus.includes(9)
        ? await query(
            "select id,name,email,parent,role,active from zeram.member where org=$1 and ($2 or parent=$3 or id=$3) order by name",
            m.org,
            admin,
            m.id,
          )
        : [];
      if (admin)
        team = team.map((u) => ({
          ...u,
          menus: d.menuGrants[u.id] ?? allMenus,
        }));
      return await done({
        ...o,
        data: visibleData(d, menus),
        menus,
        companies,
        home,
        team,
        m,
        finance,
        ops,
        lead,
        license,
        expired: !!expired,
      });
    }
    if (b.version !== o.version)
      fail("Workspace changed. Refresh and try again.", 409);
    const j = d.jobs.find((x) => x.id === b.id);
    let detail = "";
    if (a === "download" && j) {
      const [file] = await query(
        "select body,kind from zeram.proof where org=$1 and job=$2",
        m.org,
        j.id,
      );
      if (!file) fail("Proof unavailable");
      return await done({
        body: Buffer.from(file.body).toString("base64"),
        kind: file.kind,
      });
    }
    if (expired && !["password", "revoke"].includes(a))
      fail("Plan expired. Contact Zeram to renew.", 403);
    if (license && (a === "member" || a === "toggle")) {
      const [n] = await query(
        "select count(*) as count from zeram.member where org=$1 and active and id<>$2",
        m.org,
        a === "member" ? null : b.id,
      );
      if (a === "member") {
        const [total] = await query(
          "select count(*) as count from zeram.member where org=$1 and active",
          m.org,
        );
        if (+total.count >= license.seats) fail("Plan seat limit reached");
      } else if (+n.count >= license.seats) fail("Plan seat limit reached");
    }
    if (a === "onboard" && owner) {
      const name = str.parse(b.company),
        org = id();
      if (companies.some((x) => x.name.toLowerCase() === name.toLowerCase()))
        fail("A company with this name already exists");
      const data = {
        ...blank(),
        managedBy: m.id,
        profile: { address: str.parse(b.address), phone: str.parse(b.phone) },
      };
      data.log.push({
        name: m.name,
        action: "onboard",
        detail: name,
        time: new Date().toISOString(),
      });
      await query(
        "insert into zeram.org(id,name,data) values($1,$2,$3)",
        org,
        name,
        data,
      );
      detail = name;
      r.locals.result = { workspace: org };
    } else if (a === "permissions" && admin && !o.demo) {
      const [target] = await query(
        "select id,name from zeram.member where org=$1 and id=$2 and role<>'Admin'",
        m.org,
        b.id,
      );
      if (!target) fail("Account unavailable", 403);
      const selected = menuSelection(b.menus, menus, fail);
      d.menuGrants[target.id] = selected;
      detail = target.name + " · " + selected.length + " menus";
    } else if (a === "profile" && admin) {
      d.profile = z
        .object({
          address: str,
          phone: str,
          gstin: z
            .string()
            .trim()
            .toUpperCase()
            .regex(/^([A-Z0-9]{15})?$/),
          bank: z.string().trim().max(180),
        })
        .parse(b);
      await query(
        "update zeram.org set name=$1 where id=$2",
        str.parse(b.company),
        m.org,
      );
    } else if (a === "password" && !o.demo) {
      const [u] = await query(
        "select hash from zeram.member where id=$1",
        m.id,
      );
      if ((await derive(password.parse(b.current), m.id)) !== u.hash)
        fail("Incorrect current password");
      await query(
        "update zeram.member set hash=$1 where id=$2",
        await derive(password.parse(b.password), m.id),
        m.id,
      );
      await query(
        "delete from zeram.session where member=$1 and token<>$2",
        m.id,
        t,
      );
    } else if (
      (a === "customer" && (ops || finance)) ||
      (a === "vehicle" && ops)
    ) {
      const customer = a === "customer",
        list = customer ? d.customers : d.fleet;
      const record = z
        .object(
          customer
            ? {
                name: str,
                contact: str,
                address: str,
                gstin: z
                  .string()
                  .trim()
                  .toUpperCase()
                  .regex(/^([A-Z0-9]{15})?$/),
              }
            : { name: str, driver: str, driverPhone, kind: str, renewal: date },
        )
        .parse(b);
      if (
        list.some(
          (x) =>
            x.name.toLowerCase() === record.name.toLowerCase() && x.id !== b.id,
        )
      )
        fail("Already registered");
      if (b.id) {
        const old = list.find((x) => x.id === b.id);
        if (!old) fail("Unknown record");
        Object.assign(old, record);
      } else list.unshift({ ...record, id: id() });
      detail = record.name;
    } else if (a === "checkpoint" && ops && j?.status === "In transit") {
      j.checkpoint = str.parse(b.checkpoint);
      j.updated = new Date().toISOString();
      detail = j.checkpoint;
    } else if (a === "share" && ops && j) {
      separateDriver(j);
      j.shareDriverPhone = b.includePhone === true && !!j.driverPhone;
      const token = randomBytes(32).toString("hex");
      await query(
        "insert into zeram.tracking values($1,$2,$3,now()+interval '7 days') on conflict(org,job) do update set token=excluded.token,expires=excluded.expires",
        hash(token),
        m.org,
        j.id,
      );
      j.shared = new Date(Date.now() + 604800000).toISOString();
      r.locals.result = { token };
    } else if (a === "revoke" && ops && j) {
      await query(
        "delete from zeram.tracking where org=$1 and job=$2",
        m.org,
        j.id,
      );
      delete j.shared;
      delete j.shareDriverPhone;
    } else if (a === "cancel" && lead && j?.status === "Booked") {
      if (
        d.payments.some((p) => p.job === j.id) ||
        d.expenses.some((p) => p.job === j.id)
      )
        fail("Financial entries exist");
      d.cancelled.unshift({
        ...j,
        reason: str.parse(b.reason),
        cancelled: today(),
      });
      d.jobs = d.jobs.filter((x) => x.id !== j.id);
      await query(
        "delete from zeram.tracking where org=$1 and job=$2",
        m.org,
        j.id,
      );
      detail = b.reason;
    } else if (a === "proof" && ops && j?.status === "Delivered") {
      const bytes = Buffer.from(z.string().base64().parse(b.body), "base64");
      const hex = bytes.subarray(0, 8).toString("hex");
      const kind = hex.startsWith("255044462d")
        ? "pdf"
        : hex.startsWith("ffd8ff")
          ? "jpg"
          : hex === "89504e470d0a1a0a"
            ? "png"
            : null;
      if (!kind || bytes.length > 2097152)
        fail("Use PDF, JPEG or PNG up to 2 MB");
      if (j.proof) fail("Proof already attached");
      await query(
        "insert into zeram.proof values($1,$2,$3,$4)",
        m.org,
        j.id,
        bytes,
        kind,
      );
      j.proof = kind;
    } else if (a === "member" && lead && !o.demo) {
      const selected = menuSelection(b.menus, menus, fail);
      const memberId = await add(
        m.org,
        z
          .enum(
            admin
              ? ["Manager", "Operator", "Viewer", "Accountant"]
              : ["Operator", "Viewer", "Accountant"],
          )
          .parse(b.role),
        m.id,
        b,
      );
      d.menuGrants[memberId] = selected;
      detail = b.name;
    } else if (a === "toggle" && lead && b.id !== m.id) {
      if (
        !(
          await query(
            "update zeram.member set active=not active where org=$1 and id=$2 and ($3 or parent=$4) returning id",
            m.org,
            b.id,
            admin,
            m.id,
          )
        ).length
      )
        fail("Access denied", 403);
      await query("delete from zeram.session where member=$1", b.id);
      detail = b.id;
    } else if (
      (a === "book" || (a === "edit" && j?.status === "Booked")) &&
      ops
    ) {
      let job = z
        .object({
          customer: str,
          origin: str,
          destination: str,
          vehicle: str,
          driver: str,
          driverPhone,
          cargo: z.string().trim().max(180).default(""),
          due: date,
          freight: amount,
          tax: z.coerce.number().min(0).max(100).multipleOf(0.01),
        })
        .parse(b);
      if (job.origin.toLowerCase() === job.destination.toLowerCase())
        fail("Choose different cities");
      const customer = d.customers.find((x) => x.name === job.customer);
      if (a === "edit") {
        if (d.payments.some((p) => p.job === j.id))
          fail("Paid bookings are locked");
        if (j.customer !== job.customer) {
          j.gstin = customer?.gstin || "";
          j.eway = "";
        }
        if (j.driver !== job.driver || j.driverPhone !== job.driverPhone)
          delete j.shareDriverPhone;
        Object.assign(j, job, { address: customer?.address || "" });
      } else {
        const number = 1001 + d.jobs.length + d.cancelled.length;
        detail = "ZR-" + number;
        d.jobs.unshift({
          ...job,
          id: id(),
          number,
          address: customer?.address || "",
          created: today(),
          status: "Booked",
          gstin: customer?.gstin || "",
          eway: "",
          pod: "",
        });
      }
    } else if (a === "advance" && ops && j && j.status !== "Delivered") {
      if (j.status === "Booked") {
        const norm = (x) => x.toUpperCase().replace(/[^A-Z0-9]/g, "");
        if (
          d.jobs.some(
            (x) =>
              x.status === "In transit" && norm(x.vehicle) === norm(j.vehicle),
          )
        )
          fail("Vehicle already in transit");
        j.status = "In transit";
        j.dispatched = today();
      } else {
        j.pod = str.parse(b.pod);
        j.status = "Delivered";
        j.delivered = today();
      }
      detail = j.status;
    } else if (a === "docs" && finance && j) {
      j.gstin = z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^([A-Z0-9]{15})?$/)
        .parse(b.gstin);
      j.eway = z
        .string()
        .trim()
        .regex(/^(\d{12})?$/)
        .parse(b.eway);
    } else if (a === "pay" && finance && j) {
      if (
        d.payments.some(
          (x) => x.job === j.id && x.reference === str.parse(b.reference),
        )
      )
        fail("Reference already used on this shipment");
      const n = Math.round(amount.parse(b.amount) * 100);
      if (
        n +
          d.payments
            .filter((p) => p.job === j.id)
            .reduce((s, p) => s + Math.round(p.amount * 100), 0) >
        Math.round(j.freight * (100 + j.tax))
      )
        fail("Amount exceeds balance");
      d.payments.unshift({
        job: j.id,
        amount: n / 100,
        date: today(),
        reference: str.parse(b.reference),
      });
      detail = "INR " + n / 100;
    } else if (a === "expense" && finance)
      d.expenses.unshift({
        job: j?.id || null,
        amount: amount.parse(b.amount),
        date: today(),
        description: str.parse(b.description),
      });
    else if (a === "ticket" && m.role !== "Viewer")
      d.tickets.unshift({
        id: id(),
        name: m.name,
        subject: str.parse(b.subject),
        date: today(),
      });
    else if (a === "resolve" && lead) {
      const ticket = d.tickets.find((x) => x.id === b.id);
      if (!ticket) fail("Unknown ticket");
      ticket.reply = str.parse(b.reply);
    } else if (a === "alerts" && lead) d.alerts = !d.alerts;
    else fail("Action unavailable", 403);
    d.log.unshift({
      name: m.name,
      action: a,
      detail: (j ? "ZR-" + j.number + " " : "") + detail,
      time: new Date().toISOString(),
    });
    await query(
      "update zeram.org set data=$1,version=version+1 where id=$2",
      d,
      m.org,
    );
    await done(r.locals.result);
  } catch (e) {
    await query("rollback");
    if (e instanceof z.ZodError)
      return r.status(400).json({
        error:
          "Check " +
          (e.issues[0].path.join(".") || "input") +
          " • " +
          e.issues[0].message,
      });
    if (e.code === "23505")
      return r.status(409).json({ error: "Email already registered" });
    if (!e.status) console.error(e.code);
    r.status(e.status || 500).json({
      error: e.status ? e.message : "Database request failed",
    });
  } finally {
    c.release();
  }
});
export default app;
export const server = process.env.VERCEL
  ? null
  : app.listen(process.env.PORT || 4173, "127.0.0.1", () =>
      console.log("Zeram ready"),
    );
