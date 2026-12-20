import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { createHash, randomUUID } from "node:crypto";
import { chromium } from "playwright";

process.env.PORT = "0";
let server, browser;
try {
  ({ server } = await import("./local-demo.mjs"));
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
    driverPhone: "+91 00000 00000",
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
  await page.click("[data-a=range][data-id=reset]");
  assert.match(await csv(page, "Simple"), /Cedar Customer/);
  await nav(page, 0);
  const chart = page.locator(".donut > div");
  await chart.scrollIntoViewIfNeeded();
  const box = await chart.boundingBox();
  await page.mouse.click(box.x + box.width - 5, box.y + box.height / 2);
  assert.equal(await page.inputValue("#filter"), "Delivered");
  await nav(page, 0);
  await page.selectOption("#basis", "delivered");
  await page.click("[data-a=range][data-id=today]");
  assert.equal(
    await page.locator(".metricLink[data-id=Delivered] strong").innerText(),
    "1",
  );
  await page.click(".metricLink[data-id=Delivered]");
  assert.equal(await page.inputValue("#filter"), "Delivered");
  assert.equal(await page.locator("tbody tr").count(), 1);
  await page.selectOption("#basis", "due");
  await page.click("[data-a=range][data-id=today]");
  assert.equal(await page.locator("tbody tr").count(), 0);
  await page.click("[data-a=range][data-id=reset]");
  await nav(page, 0);
  await page.click('.shortcuts [data-id="14"]');
  await page.selectOption("#customerFilter", { label: job.customer });
  assert.equal(await page.locator(".stats strong").last().innerText(), "₹800");
  assert.match(await csv(page, "Ledger"), /test receipt/);
  await page.fill("[name=from]", "2098-01-01");
  await page.fill("[name=to]", "2099-01-01");
  await page.click("[data-a=range][data-id=apply]");
  assert.equal(await page.locator(".stats strong").first().innerText(), "₹800");
  assert.equal(await page.locator("tbody tr").count(), 0);
  await nav(page, 12);
  assert.doesNotMatch(await csv(page, "Simple"), /Cedar Customer/);
  assert.equal(await page.locator("tbody tr").count(), 0);
  await page.click("[data-a=range][data-id=reset]");
  console.log(
    "PASS overview filters, date range, simple CSV and opening/closing ledger",
  );
  await nav(page, 1);
  await page.click("[data-a=repeat]");
  assert.equal(await page.inputValue("[name=driverPhone]"), job.driverPhone);
  await click("close");
  const { token } = await change(page, "share", { id });
  const publicTrip = await post(page, "track", { token });
  assert.equal(publicTrip.driver, job.driver);
  assert.equal(publicTrip.driverPhone, undefined);
  assert.equal(publicTrip.freight, undefined);
  await page.reload();
  await detail(page);
  await page.check("#includePhone");
  await page.click("dialog [data-a=share]");
  const link = await page.inputValue("#url");
  await click("close");
  const customerPage = await browser.newPage({
    viewport: { width: 390, height: 780 },
  });
  await customerPage.goto(link);
  await customerPage.getByText(job.driver, { exact: true }).waitFor();
  assert.equal(
    await customerPage.locator(".call").getAttribute("href"),
    "tel:+910000000000",
  );
  assert(
    await customerPage.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await customerPage.getByText("Timeline").click();
  assert.equal(await customerPage.locator("#history .reached").count(), 3);
  await change(page, "revoke", { id });
  await post(page, "track", { token: link.split("/").at(-1) }, 404);
  await customerPage.close();
  console.log(
    "PASS separate driver phone, opt-in, mobile tracking tabs and link revocation",
  );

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
  // Simulate the one-time owner grant only on this test database.
  const { db } = await import("./testing-db.mjs");
  const root = await state(page);
  await change(page, "onboard", { company: "Forbidden" }, 403);
  await db.query(
    "update zeram.org set data=data||jsonb_build_object('platformAdmin',$1::text) where id=$2",
    [root.m.id, root.id],
  );
  await page.reload();
  await nav(page, 15);
  await click("onboard");
  await page.fill("dialog [name=company]", "Maple Freight");
  await page.fill("dialog [name=address]", "QA depot");
  await page.fill("dialog [name=phone]", "0000000000");
  await page.click("dialog form button");
  await page.locator("aside .company").getByText("Maple Freight").waitFor();
  const company = (await state(page)).companies.find(
    (x) => x.name === "Maple Freight",
  );
  const managed = async () => post(page, "state", { workspace: company.id });
  assert.equal((await managed()).data.jobs.length, 0);
  await post(second, "state", { workspace: company.id }, 403);
  await post(manager, "state", { workspace: company.id }, 403);
  const staff = { ...credentials("Manager"), email: "manager@maple.example" };
  await click("member");
  for (const key of ["name", "email", "password"])
    await page.fill("dialog [name=" + key + "]", staff[key]);
  await page.selectOption("dialog [name=role]", "Manager");
  await page.click("[data-a=checkMenus][data-id=none]");
  for (const n of [1, 9])
    await page.check('dialog [name=menus][value="' + n + '"]');
  await page.click("dialog form button.primary");
  await page.getByText(staff.email).waitFor();
  const staffPage = await browser.newPage({ baseURL });
  await post(staffPage, "login", staff);
  await staffPage.goto("/");
  await staffPage.waitForSelector("nav [data-id='1']");
  assert.deepEqual(
    await staffPage
      .locator("nav button")
      .evaluateAll((els) => els.map((e) => e.dataset.id)),
    ["1", "9"],
  );
  await change(staffPage, "book", job);
  await change(
    staffPage,
    "expense",
    { description: "Denied", amount: 10 },
    403,
  );
  await change(
    staffPage,
    "member",
    { ...credentials("Viewer"), menus: [4] },
    403,
  );
  await change(staffPage, "member", {
    ...credentials("Viewer"),
    email: "viewer@maple.example",
    menus: [1],
  });
  await post(staffPage, "state", { workspace: root.id }, 403);
  await change(staffPage, "onboard", { company: "Forbidden" }, 403);
  await click("refresh");
  await page.getByText("viewer@maple.example").waitFor();
  const target = (await managed()).team.find((x) => x.email === staff.email);
  await page.click('[data-a=permissions][data-id="' + target.id + '"]');
  await page.click("[data-a=checkMenus][data-id=none]");
  await page.check('dialog [name=menus][value="7"]');
  await page.click("dialog form button.primary");
  await page.locator("dialog").waitFor({ state: "hidden" });
  await change(staffPage, "book", job, 403);
  const locked = await state(staffPage);
  assert.deepEqual(locked.menus, [7]);
  assert.deepEqual(locked.team, []);
  assert.deepEqual(locked.data.jobs, []);
  await staffPage.reload();
  await staffPage
    .getByRole("heading", { name: "Communications & Support" })
    .waitFor();
  await nav(page, 15);
  await page.click('[data-a=workspace][data-id="' + root.id + '"]');
  await page.locator("aside .company").getByText(admin.company).waitFor();
  assert.equal((await state(page)).data.jobs.length, 1);
  console.log(
    "PASS owner onboarding, switch, per-user menus, manager delegation, live session restrictions and tenant isolation",
  );
} finally {
  await browser?.close();
  server?.close();
}
