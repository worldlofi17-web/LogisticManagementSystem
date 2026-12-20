import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "msedge" });
const p = await browser.newPage({ viewport: { width: 1280, height: 650 } });
p.setDefaultTimeout(12000);
const errors = [];
p.on("pageerror", (e) => {
  errors.push(e.message);
  console.log(e.message);
});
const click = (x) => p.click(x);
const offset = () => p.locator("aside nav").evaluate((x) => x.scrollTop);
try {
  await p.goto("http://127.0.0.1:4173");
  await click("[data-a=demo]");
  await p.waitForSelector("#tasks");
  await p.locator("aside nav").evaluate((x) => (x.scrollTop = x.scrollHeight));
  const bottom = await offset();
  assert(bottom > 0);
  for (const n of [13, 12, 11, 13]) {
    await click('nav [data-id="' + n + '"]');
    assert.equal(await offset(), bottom);
  }
  console.log("Menu stable", bottom);
  await click('nav [data-id="0"]');
  await click('[data-a=queue][data-id="Unpaid deliveries"]');
  await click("#tasks [data-a=reminder]");
  assert.match(await p.inputValue("#message"), /outstanding balance/);
  await click("[data-a=close]");
  await click("[data-a=repeat]");
  await p.waitForSelector("#quote");
  assert.equal(await p.inputValue("[name=due]"), "");
  assert(await p.inputValue("[name=customer]"));
  await p.fill("[name=freight]", "1000");
  await p.fill("[name=tax]", "5");
  assert.match(await p.innerText("#quote"), /1,050/);
  await p.fill("[name=due]", "2030-12-01");
  await click("dialog form button");
  await p.waitForSelector("dialog", { state: "hidden" });
  await p.keyboard.press("/");
  await p.keyboard.type("ZR-1065");
  await click("#matches button");
  assert.match(await p.innerText("dialog h2"), /1065/);
  await click("[data-a=close]");
  await click(".dash [data-a=book]");
  await p.selectOption("#recent", { index: 1 });
  assert(await p.inputValue("[name=customer]"));
  await click("[data-a=close]");
  console.log("Reminder, repeat booking, totals, search and recent picker OK");
  await p.setViewportSize({ width: 390, height: 650 });
  await click(".mobile");
  await p.locator("nav").evaluate((x) => (x.scrollTop = x.scrollHeight));
  const pos = await offset();
  await click('nav [data-id="13"]');
  await click(".mobile");
  assert.equal(await offset(), pos);
  await click('nav [data-id="0"]');
  assert(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  assert.deepEqual(errors, []);
  console.log("Mobile menu and dashboard OK");
} finally {
  await browser.close();
}
