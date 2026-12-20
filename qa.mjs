import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { createHash, randomUUID } from "node:crypto";
import { chromium } from "playwright";

// Never load .env or give the database pool a connection string.
delete process.env.DATABASE_MIGRATION_URL;
process.env.NODE_ENV = "test";
process.env.PORT = "0";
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
let server, browser;
try {
  ({ server } = await import("./server.mjs"));
  assert(isolated, "Expected an in-memory database");
  if (!server.listening) await once(server, "listening");
  const baseURL = "http://127.0.0.1:" + server.address().port;
  browser = await chromium.launch({ channel: "msedge" });
  const page = await browser.newPage({ baseURL });
  page.setDefaultTimeout(9000);
  const admin = {
    company: "Cedar Freight QA",
    name: "Admin QA",
    email: "admin@cedar.example",
    password: randomUUID(),
  };
  const job = {
    customer: "Cedar Customer",
    origin: "Delhi",
    destination: "Pune",
    vehicle: "QA-100",
    driver: "QA Driver",
    freight: 1000,
    tax: 5,
    due: "2030-02-01",
  };
  const profile = {
    company: admin.company,
    address: "42 Cedar Street",
    phone: "5550100",
    gstin: "27ABCDE1234F1Z5",
    bank: "",
  };
  async function post(p, action, data = {}, status = 200) {
    const res = await p.request.post("/api/" + action, {
      headers: { "X-Zeram": "1" },
      data,
    });
    const result = await res.json();
    assert.equal(
      res.status(),
      status,
      action + " " + (result.error || res.status()),
    );
    return result;
  }
  const state = (p) => post(p, "state");
  async function change(p, a, b = {}, status = 200) {
    const { version } = await state(p);
    return post(p, a, { ...b, version }, status);
  }
  async function deliver(p, booking) {
    await change(p, "book", booking);
    const { id } = (await state(p)).data.jobs[0];
    await change(p, "advance", { id });
    await change(p, "advance", { id, pod: "Signed QA" });
    await change(p, "pay", { id, amount: 250, reference: "test receipt" });
    return id;
  }
  await post(page, "register", admin);
  await post(page, "logout");
  await post(page, "login", admin);
  await change(page, "profile", profile);
  const id = await deliver(page, job);
  const click = (a) =>
    page
      .locator('[data-a="' + a + '"]')
      .first()
      .click();
  const detail = async (p) => p.locator("[data-a=detail]").first().click();
  await page.goto("/");
  await detail(page);
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  );
  await page.locator("dialog [data-a=proof]").click();
  await page
    .locator("dialog input[type=file]")
    .setInputFiles({ name: "signed.png", mimeType: "image/png", buffer: png });
  await page.locator("dialog form button").click();
  await page.locator("dialog").waitFor({ state: "hidden" });
  await page.reload();
  await detail(page);
  const pod = page.locator("dialog [data-a=download]");
  await pod.waitFor();
  console.log(
    "PASS signup, sign-in, ZR-1001 delivered, POD attached after reload",
  );
  const pdf = await page.pdf({ format: "A4", printBackground: true });
  if (process.env.QA_PDF === "1") writeFileSync("qa-statement.pdf", pdf);
  const output = execFileSync(
    "python",
    [
      "-c",
      `import fitz,sys,json
doc=fitz.open(stream=sys.stdin.buffer.read(),filetype='pdf')
for p in doc:
 for w in p.get_text('words'):
  if w[4].strip():
   assert min(p.get_pixmap(clip=fitz.Rect(*w[:4]),colorspace=fitz.csGRAY).samples)<220,w[4]
print(json.dumps([dict(text=p.get_text(),inside=all(p.rect.contains(fitz.Rect(*w[:4])) for w in p.get_text('words'))) for p in doc]))`,
    ],
    { input: pdf },
  );
  const pages = JSON.parse(output);
  assert.equal(pages.length, 1);
  assert(pages[0].inside);
  const text = pages[0].text.replace(/\s+/g, " ");
  for (const field of [
    "ZR-1001",
    admin.company,
    profile.address,
    profile.phone,
    profile.gstin,
    "GST 5% ₹50",
    "Total ₹1,050",
    "Paid ₹250",
    "Balance ₹800",
  ])
    assert(text.includes(field), field);
  assert.doesNotMatch(
    text,
    /Overview|Fleet & Drivers|Activity log|Sign out|Trip ledger|New shipment/,
  );
  console.log(
    "PASS one A4 PDF, company, ZR-1001, GST 50, total 1050, paid 250, balance 800, no sidebar; all word bounds on page",
  );
  await page.evaluate(() => {
    const original = URL.createObjectURL;
    window.blobs = [];
    URL.createObjectURL = function (blob) {
      window.blobs.push(blob.type);
      return original.call(URL, blob);
    };
  });
  const [file] = await Promise.all([
    page.waitForEvent("download", { timeout: 4000 }).catch(() => null),
    pod.click(),
  ]);
  const mime = await page.evaluate(() => window.blobs.at(-1));
  const actual = file && readFileSync(await file.path());
  const digest = (x) => createHash("sha256").update(x).digest("hex");
  console.log(
    "POD",
    file?.suggestedFilename(),
    mime,
    actual?.length,
    "bytes",
    actual && digest(actual),
    "expected",
    digest(png),
    "toast",
    await page.locator("#toast").textContent(),
  );
  assert(file, "Browser did not receive a download");
  assert.equal(file.suggestedFilename(), "POD-1001.png");
  assert.equal(mime, "image/png");
  assert.deepEqual(actual, png);
  await page.route(
    "**/api/download",
    (r) => r.fulfill({ status: 503, json: { error: "Unavailable" } }),
    { times: 1 },
  );
  await pod.click();
  await page.getByText(/Refresh the workspace and retry.*ZR-1001/).waitFor();
  await click("close");
  const nav = (p, n) => p.locator('nav [data-id="' + n + '"]').click();
  for (const name of ["Refresh workspace", "View delay alerts"])
    await page.getByRole("button", { name }).waitFor();
  await page.setViewportSize({ width: 390, height: 750 });
  await page.getByRole("button", { name: "Toggle navigation" }).waitFor();
  await page.setViewportSize({ width: 1280, height: 800 });
  console.log("PASS error guidance and header labels");
  const reason = "Synthetic reschedule";
  await change(page, "book", job);
  const cancelled = (await state(page)).data.jobs[0];
  await change(page, "cancel", { id: cancelled.id, reason });
  await page.reload();
  await nav(page, 10);
  assert.match(
    await page.locator("main").innerText(),
    /ZR-1002 Synthetic reschedule/,
  );
  await nav(page, 12);
  async function csv(p, type) {
    const [event] = await Promise.all([
      p.waitForEvent("download"),
      p.locator('[data-a=export][data-id="' + type + '"]').click(),
    ]);
    return readFileSync(await event.path(), "utf8");
  }
  assert.match(await csv(page, "Cancelled"), /ZR-1002","Synthetic reschedule/);
  await page.fill("[name=from]", "2099-01-01");
  await page.fill("[name=to]", "2098-01-01");
  await page.locator("[data-a=export][data-id=Shipments]").click();
  await page.getByText("Choose a valid date range").waitFor();
  console.log("PASS cancellation log and CSV; invalid report range");

  const second = await browser.newPage({ baseURL });
  await post(second, "register", {
    ...admin,
    company: "Birch Logistics",
    email: "admin@birch.example",
  });
  const otherJob = { ...job, customer: "Birch Customer", vehicle: "QA-200" };
  const otherId = await deliver(second, otherJob);
  const otherPng = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 2;
    canvas.getContext("2d").fillRect(0, 0, 2, 2);
    return canvas.toDataURL().split(",")[1];
  });
  await change(second, "proof", { id: otherId, body: otherPng });
  async function views(p, own, foreign, ownId, foreignId, expected) {
    const info = await state(p);
    assert.deepEqual(
      info.data.jobs.map((x) => x.id),
      [ownId],
    );
    assert(!JSON.stringify(info).includes(foreign.customer));
    await p.goto("/");
    await nav(p, 1);
    const shipments = await p.locator("main").innerText();
    assert(
      shipments.includes(own.customer) && !shipments.includes(foreign.customer),
    );
    await detail(p);
    const [proof] = await Promise.all([
      p.waitForEvent("download"),
      p.locator("dialog [data-a=download]").click(),
    ]);
    assert.equal(readFileSync(await proof.path()).toString("base64"), expected);
    await p.locator("dialog [data-a=close]").click();
    await nav(p, 12);
    const report = await p.locator("main").innerText();
    assert(report.includes(own.vehicle) && !report.includes(foreign.vehicle));
    const rows = await csv(p, "Shipments");
    assert(rows.includes(own.customer) && !rows.includes(foreign.customer));
    await change(p, "download", { id: foreignId }, 403);
    await change(
      p,
      "pay",
      { id: foreignId, amount: 1, reference: "not allowed" },
      403,
    );
    console.log(
      "PASS",
      info.name,
      info.m.role,
      "shipment, report, CSV and POD isolation",
    );
  }
  await views(second, otherJob, job, otherId, id, otherPng);
  await views(page, job, otherJob, id, otherId, png.toString("base64"));
  const credentials = (role) => ({
    name: role + " QA",
    email: role.toLowerCase() + "@cedar.example",
    role,
    password: randomUUID(),
  });
  const people = {};
  async function member(owner, role) {
    const user = credentials(role);
    await change(owner, "member", user);
    const p = await browser.newPage({ baseURL });
    await post(p, "login", user);
    people[role] = { p, user, id: (await state(p)).m.id };
    return p;
  }
  const manager = await member(page, "Manager");
  await member(manager, "Operator");
  await member(page, "Accountant");
  await member(manager, "Viewer");
  await change(manager, "member", credentials("Manager"), 400);
  await change(manager, "toggle", { id: people.Accountant.id }, 403);
  await change(page, "toggle", { id: (await state(second)).m.id }, 403);
  for (const [role, ops, finance, lead] of [
    ["Admin", true, true, true],
    ["Manager", true, true, true],
    ["Operator", true, false, false],
    ["Accountant", false, true, false],
    ["Viewer", false, false, false],
  ]) {
    const p = role === "Admin" ? page : people[role].p;
    if (p !== page)
      await views(p, job, otherJob, id, otherId, png.toString("base64"));
    const info = await state(p);
    assert.deepEqual([info.ops, info.finance, info.lead], [ops, finance, lead]);
    assert.equal(info.team.length, role === "Admin" ? 5 : lead ? 3 : 1);
    await nav(p, 1);
    assert.equal(await p.locator("[data-a=book]").count(), Number(ops));
    await detail(p);
    assert.equal(
      await p.locator("dialog [data-a=pay]").count(),
      Number(finance),
    );
    if (role === "Viewer")
      assert.equal(
        await p
          .locator(
            "dialog [data-a]:not([data-a=close],[data-a=print],[data-a=download])",
          )
          .count(),
        0,
      );
    await p.locator("dialog [data-a=close]").click();
    await nav(p, 9);
    assert.equal(await p.locator("[data-a=member]").count(), Number(lead));
    await change(p, "profile", profile, role === "Admin" ? 200 : 403);
    await change(p, "alerts", {}, lead ? 200 : 403);
    await change(
      p,
      "expense",
      { amount: 5, description: "QA" },
      finance ? 200 : 403,
    );
    await change(
      p,
      "pay",
      { id, amount: 1, reference: role },
      finance ? 200 : 403,
    );
    await change(p, "ticket", { subject: "QA" }, role === "Viewer" ? 403 : 200);
    if (!lead) await change(p, "member", credentials("Operator"), 403);
    await change(p, "book", job, ops ? 200 : 403);
    if (ops) {
      const created = (await state(p)).data.jobs.find((x) => x.id !== id);
      await change(
        p,
        "cancel",
        { id: created.id, reason: "Role QA" },
        lead ? 200 : 403,
      );
      if (!lead)
        await change(page, "cancel", { id: created.id, reason: "Cleanup" });
    } else {
      await change(p, "proof", { id, body: otherPng }, 403);
      await change(p, "share", { id }, 403);
    }
    console.log("PASS", role, "UI controls and API permissions");
  }
  const viewer = people.Viewer;
  await change(manager, "toggle", { id: viewer.id });
  await post(viewer.p, "state", {}, 401);
  await post(viewer.p, "download", { id }, 401);
  await post(viewer.p, "login", viewer.user, 401);
  console.log(
    "PASS disabled Viewer session revoked, POD denied and sign-in rejected",
  );
} finally {
  await browser?.close();
  server?.close();
}
