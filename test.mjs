import { chromium } from "playwright";
import { db } from "./db.mjs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
const browser = await chromium.launch({ channel: "msedge" });
const p = await browser.newPage();
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
p.setDefaultTimeout(10000);
const company = "test-" + randomUUID(),
  password = randomUUID(),
  email = randomUUID() + "@example.com";
try {
  await p.goto("http://127.0.0.1:4173");
  await p.click("[data-a=register]");
  async function submit(values) {
    for (const [k, v] of Object.entries(values))
      await p.fill("[name=" + k + "]", v);
    await p.click("form button");
  }
  await submit({ company, name: "Admin", email, password });
  await p.click("[data-a=book]");
  await submit({
    customer: "Test",
    origin: "Delhi",
    destination: "Pune",
    vehicle: "Test vehicle",
    driver: "Test",
    freight: "1000",
    tax: "5",
  });
  await p.click("[data-a=detail]");
  await p.click("dialog [data-a=advance]");
  await p.waitForSelector("td .p1");
  await p.click("[data-a=detail]");
  await p.click("dialog [data-a=advance]");
  await submit({ pod: "Signed" });
  await p.waitForSelector("td .p2");
  await p.click("[data-a=detail]");
  await p.click("dialog [data-a=pay]");
  await submit({ amount: "250", reference: "Sample" });
  await p.getByText("₹800").first().waitFor();
  for (let i = 1; i <= 10; i++) await p.click('nav [data-id="' + i + '"]');
  await p.setViewportSize({ width: 390, height: 844 });
  await p.click(".mobile");
  await p.click('nav [data-id="0"]');
  assert(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  assert.deepEqual(errors, []);
  console.log("Browser OK");
  await p.setViewportSize({ width: 1440, height: 960 });
  for (const i of [11, 12, 13]) await p.click('nav [data-id="' + i + '"]');
  await p.click("[data-a=profile]");
  await submit({ address: "Mumbai", phone: "1234567890" });
  await p.waitForSelector("dialog", { state: "hidden" });
  await p.click('nav [data-id="11"]');
  await p.click("[data-a=customer]");
  await submit({ name: "Retail", contact: "Raj", address: "Delhi" });
  await p.getByText("Retail", { exact: true }).waitFor();
  await p.click('nav [data-id="2"]');
  await p.click("[data-a=vehicle]");
  await submit({
    name: "ABC123",
    driver: "Raj",
    kind: "Truck",
    renewal: "2030-01-01",
  });
  await p.getByText("ABC123", { exact: true }).waitFor();
  await p.click("[data-a=detail]");
  await p.click("[data-a=expense]");
  await submit({ description: "Diesel", amount: "200" });
  await p.waitForSelector("dialog", { state: "hidden" });
  await p.click("[data-a=detail]");
  await p.click("[data-a=share]");
  await p.waitForSelector("#url");
  const token = (await p.inputValue("#url")).split("/").at(-1);
  const tracked = await post("track", { token });
  assert.equal(tracked.status, "Delivered");
  assert.equal(tracked.driver, "Test");
  assert.equal(tracked.driverPhone, undefined);
  await p.click("[data-a=close]");
  await p.click('nav [data-id="12"]');
  const saved = p.waitForEvent("download");
  await p.click("[data-id=Expenses]");
  assert.match((await saved).suggestedFilename(), /Expenses/);
  assert.deepEqual(errors, []);
  console.log("Directory, fleet, tracking, expense and CSV OK");
  async function post(a, b = {}, expected = 200) {
    let r = await p.request.post("http://127.0.0.1:4173/api/" + a, {
      headers: { "X-Zeram": "1" },
      data: b,
    });
    assert.equal(r.status(), expected, a);
    return r.json();
  }
  const mgr = {
    name: "Manager",
    password,
    email: randomUUID() + "@example.com",
    role: "Manager",
  };
  let state = await post("state");
  const job = state.data.jobs[0].id;
  assert.equal(state.data.expenses[0].job, job);
  const body = (await p.screenshot()).toString("base64");
  await post("proof", { version: state.version, id: job, body });
  state = await post("state");
  assert.equal(
    (await post("download", { version: state.version, id: job })).body,
    body,
  );
  await post("revoke", { version: state.version, id: job });
  await post("track", { token }, 404);
  state = await post("state");
  console.log("Proof and revocation OK");
  await post(
    "pay",
    {
      version: state.version,
      id: state.data.jobs[0].id,
      amount: 900,
      reference: "x",
    },
    400,
  );
  await post("member", { version: state.version, ...mgr });
  await post("login", mgr);
  state = await post("state");
  assert.equal(state.m.role, "Manager");
  const child = {
    ...mgr,
    email: randomUUID() + "@example.com",
    version: state.version,
  };
  await post("member", child, 400);
  await post("member", { ...child, role: "Viewer" });
  await post("login", child);
  state = await post("state");
  await post("book", { version: state.version }, 403);
  console.log("Roles and balance OK");
} catch (e) {
  console.log(
    errors,
    await p
      .locator("#toast")
      .textContent({ timeout: 500 })
      .catch(() => ""),
  );
  throw e;
} finally {
  await browser.close();
  await db.query("delete from zeram.org where name=$1", [company]);
  await db.end();
}
