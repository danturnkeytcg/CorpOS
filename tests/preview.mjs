import { tmpdir } from "node:os";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
const url = process.env.PREVIEW_URL || "http://127.0.0.1:3000";
const run = Date.now();
async function open(email, link = url, width = 1280) {
  const p = await browser.newPage({ viewport: { width, height: 860 } });
  p.setDefaultTimeout(30000);
  p.on("pageerror", (e) => console.log(e.message));
  await p.goto(link);
  await p.getByText(/Local preview/).waitFor();
  await p.getByLabel("Work email").fill(email);
  await p.getByText("Continue", { exact: true }).click();
  return p;
}
try {
  const owner = await open("alex+" + run + "@example.test");
  await owner.getByLabel("Company name").fill("Studio North");
  await owner.getByText("Create company", { exact: true }).click();
  await owner.getByLabel("Task name").fill("Private draft");
  await owner.getByText("Add task").click();
  await owner.getByText("Private draft").waitFor();
  await owner.getByLabel("Task name").fill("Team planning");
  await owner.getByLabel("Visibility").selectOption("company");
  await owner.getByText("Add task").click();
  await owner.getByText("Team planning").waitFor();
  await owner.screenshot({
    path: (process.env.CI ? tmpdir() : "/private/tmp") + "/corpos-home.png",
  });
  await owner.getByText("Import data", { exact: true }).click();
  await owner.getByText("Sales overview", { exact: true }).click();
  await owner.getByText("Save report").click();
  await owner.getByText("Daily totals by group").waitFor();
  await owner.getByRole("button", { name: "Home" }).click();
  await owner.getByText("Follow up", { exact: true }).click();
  await owner.getByText(/Review Sample/).waitFor();
  await owner.getByText("All reports", { exact: true }).click();
  await owner.getByText("New report").click();
  await owner.locator("input[type=file]").setInputFiles({
    name: "demo.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "Date,Region,Revenue\n2026-12-05,East,40\n2026-12-06,East,70",
    ),
  });
  await owner.getByLabel("Who can see this?").selectOption("company");
  await owner.getByText("Save report").click();
  await owner.getByText("Daily totals by group").waitFor();
  await owner.getByText("All reports", { exact: false }).click();
  await owner.getByLabel("Move earlier").last().click();
  await owner
    .locator(".reportTitle")
    .first()
    .filter({ hasText: /Sample/ })
    .waitFor();
  await owner.getByRole("button", { name: "Home" }).click();
  assert(
    await owner
      .locator(".trend")
      .first()
      .evaluate((el) => el.clientWidth > 200),
  );
  await owner.screenshot({
    path: (process.env.CI ? tmpdir() : "/private/tmp") + "/corpos-reports.png",
    fullPage: true,
  });
  await owner.getByLabel("Dismiss until next import").click();
  await owner
    .locator(".signal")
    .filter({ hasText: /Sample/ })
    .waitFor();
  await owner.reload();
  await owner
    .locator(".signal")
    .filter({ hasText: /Sample/ })
    .waitFor();
  await owner.locator(".reportTitle").filter({ hasText: /demo/ }).click();
  await owner.getByText("Replace data").click();
  await owner.locator("input[type=file]").setInputFiles({
    name: "demo.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "Date,Region,Revenue\n2026-12-05,East,40\n2026-12-06,East,70",
    ),
  });
  await owner.getByText("Replace snapshot").click();
  await owner.getByText("Daily totals by group").waitFor();
  assert.equal(await owner.getByText(/Snapshot .*2 rows/).count(), 1);
  await owner.getByRole("button", { name: "Home" }).click();
  await owner.getByRole("button", { name: "Pages" }).click();
  await owner.getByText("Use sales analysis").click();
  await owner.getByLabel("Dashboard name").fill("Regional sales");
  await owner
    .getByLabel("Report source")
    .first()
    .selectOption({ label: "demo" });
  await owner.getByLabel("Move block up").nth(2).click();
  await owner.getByText("Save dashboard").click();
  await owner.getByText("Edit dashboard").waitFor();
  await owner.reload();
  await owner.getByRole("button", { name: "Pages" }).click();
  await owner.getByText("Regional sales").waitFor();
  await owner.getByText("demo", { exact: true }).waitFor();
  await owner.screenshot({
    path: (process.env.CI ? tmpdir() : "/private/tmp") + "/corpos-pages.png",
    fullPage: true,
  });
  await owner.getByText("Edit dashboard").click();
  await owner.getByText("Add block").click();
  await owner.getByLabel("Block type").last().selectOption("Text note");
  await owner.getByLabel("Note", { exact: true }).fill("Check monthly returns");
  await owner.getByText("Save dashboard").click();
  await owner.getByText("Edit dashboard").waitFor();
  await owner.getByText("Check monthly returns").waitFor();
  await owner.getByRole("button", { name: "Team", exact: true }).click();
  await owner
    .getByLabel("Employee email", { exact: true })
    .fill("other@outside.test");
  await owner.getByText("Create invite").click();
  await owner
    .getByRole("alert")
    .getByText(/ending in/)
    .waitFor();
  const email = "sam+" + run + "@example.test";
  await owner.getByLabel("Employee email", { exact: true }).fill(email);
  await owner.getByText("Create invite").click();
  const link = decodeURIComponent(await owner.locator("a").getAttribute("href"))
    .split(": ")
    .at(-1);
  assert(link.startsWith(url + "/?invite="));
  const wrong = await open("wrong" + run + "@example.test", link);
  await wrong.getByText("Accept invitation").click();
  await wrong
    .getByRole("alert")
    .getByText(/different email/)
    .waitFor();
  const employee = await open(email, url, 375);
  await employee.getByText("Accept invitation").click();
  await employee.locator(".reportTitle").filter({ hasText: /demo/ }).waitFor();
  assert.equal(await employee.getByText(/Sample · Net sales/).count(), 0);
  await employee.getByText("Shared", { exact: true }).click();
  await employee.getByText("Team planning").waitFor();
  assert.equal(await employee.getByText("Private draft").count(), 0);
  assert.equal(await employee.getByText("Invite employees").count(), 0);
  assert(
    await employee.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await employee.screenshot({
    path: (process.env.CI ? tmpdir() : "/private/tmp") + "/corpos-small.png",
    fullPage: true,
  });
  await employee.getByRole("button", { name: "Pages" }).click();
  await employee.getByText("Use sales analysis").waitFor();
  assert.equal(await employee.getByText("Regional sales").count(), 0);
  await employee.goto(link);
  await employee.getByText("Accept invitation").click();
  await employee
    .getByRole("alert")
    .getByText(/expired/)
    .waitFor();
  await owner.reload();
  await owner.getByText("2 members", { exact: false }).waitFor();
  console.log(
    "Owner, wrong account, invited viewer, privacy, mobile width and replay passed",
  );
} catch (e) {
  for (const c of browser.contexts())
    console.log((await c.pages()[0].locator("body").innerText()).slice(0, 500));
  throw e;
} finally {
  await browser.close();
}
