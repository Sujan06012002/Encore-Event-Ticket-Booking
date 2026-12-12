import { chromium } from "playwright";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { createApp } from "./app";
import { seed } from "./seed";
import express from "express";
import assert from "node:assert/strict";
const dir = mkdtempSync(tmpdir() + "/smoke-");
const { app, db, account } = createApp(dir + "/smoke.db");
seed(db);
account({ email: "admin@example.org", password: "test-pass" }, "admin");
app.use(express.static("dist"));
const server = app.listen(0, "127.0.0.1");
try {
  const browser = await chromium.launch({ executablePath: process.env.CHROME });
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    p.setDefaultTimeout(4000);
    p.on("pageerror", console.error);
    const addr = server.address() as { port: number };
    await p.goto("http://127.0.0.1:" + addr.port);
    const click = (name: string) =>
      p.getByRole("button", { name, exact: true }).first().click();
    const shot = async (name: string) => {
      await p.evaluate(() => document.fonts.ready.then(() => true));
      await p.screenshot({ path: "screenshots/" + name + ".png" });
    };
    const login = async (email: string, label: string) => {
      await p.getByLabel("Email").fill(email);
      await p.getByLabel("Password").fill("test-pass");
      await click(label);
      await p.getByText("Midnight Frequencies").first().waitFor();
    };
    await click("Sign up");
    await login("fan@example.org", "Create account");
    await shot("events");
    await p.getByPlaceholder("Search events").fill("Midnight");
    await click("Search");
    await p.getByText("1 event").waitFor();
    await click("Book");
    await click("More tickets");
    await click("Confirm booking");
    await p.getByText("2 tickets").waitFor();
    await shot("bookings");
    await click("Cancel booking");
    await click("Yes, cancel");
    await p.getByText("cancelled", { exact: true }).waitFor();
    await click("Sign out");
    await login("admin@example.org", "Sign in");
    await click("Edit");
    await p
      .getByLabel("Event name", { exact: true })
      .fill("Morning Frequencies");
    await click("Save event");
    await p.getByText("Morning Frequencies").waitFor();
    await click("Add seats");
    await click("Update seats");
    await p.locator("dialog").waitFor({ state: "hidden" });
    await click("New event");
    await shot("admin");
    await click("Close");
    await p.setViewportSize({ width: 390, height: 844 });
    await shot("mobile");
    assert.ok(
      await p.evaluate(() => document.documentElement.scrollWidth <= 390),
    );
    console.log(
      "PASS registration, search, booking, cancellation, admin login, edit, add seats, mobile width",
    );
  } finally {
    await browser.close();
  }
} finally {
  server.close();
  db.close();
  rmSync(dir, { recursive: true });
}
