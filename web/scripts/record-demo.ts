/**
 * Records the end-to-end demo video.
 *
 *   pnpm demo              (server running on :3000)
 *   pnpm record:demo       → demo-video/concierge-demo.webm
 *
 * Resets the local database, runs its own robot simulator (stop any other
 * `pnpm sim:demo` first), and drives the /stage page: staff screens on the
 * left, the guest's phone on the right, captions along the bottom.
 */
import { execSync, spawn } from "node:child_process";
import { mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import path from "node:path";
import { chromium, type FrameLocator, type Page } from "@playwright/test";

const BASE = process.env.DEMO_URL ?? "http://localhost:3000";
const OUT = path.resolve("demo-video");
const ADMIN = { email: "admin@palmgrove.test", password: "demo-password-1" }; // local seed only
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let stepNo = 0;
async function caption(page: Page, text: string, holdMs = 2500) {
  stepNo += 1;
  await page.evaluate(([n, t]) => {
    document.getElementById("step")!.textContent = n;
    document.getElementById("caption")!.textContent = t;
  }, [String(stepNo).padStart(2, "0"), text]);
  console.log(`${stepNo}. ${text}`);
  await sleep(holdMs);
}

async function show(page: Page, frameId: "staff" | "guest", url: string) {
  await page.evaluate(([id, u]) => { (document.getElementById(id) as HTMLIFrameElement).src = u; }, [frameId, url]);
  await sleep(1800);
}

async function typeSlowly(frame: FrameLocator, label: string | RegExp, text: string) {
  const field = frame.getByLabel(label);
  await field.click();
  await field.pressSequentially(text, { delay: 90 });
}

async function main() {
  console.log("Resetting demo data…");
  execSync("pnpm exec supabase db reset", { stdio: "ignore" });

  const sim = spawn("pnpm", ["exec", "tsx", "--env-file=.env.local", "scripts/robot-sim.ts", "--demo"], { stdio: ["pipe", "inherit", "inherit"] });
  const simSay = (cmd: string) => sim.stdin.write(`${cmd}\n`);
  await sleep(4000);

  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", headless: true });
  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    recordVideo: { dir: OUT, size: { width: 1920, height: 1080 } },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  await page.goto(`${BASE}/stage`);
  const staff = page.frameLocator("#staff");
  const guest = page.frameLocator("#guest");

  try {
    // ---------------------------------------------------------------- staff sign-in
    await caption(page, "Concierge — hotel room requests, delivered by robot", 3500);
    await caption(page, "Front desk staff sign in", 800);
    await typeSlowly(staff, "Email", ADMIN.email);
    await staff.getByLabel("Password").fill(ADMIN.password);
    await staff.getByRole("button", { name: "Sign in" }).click();
    await staff.getByText("Live requests").first().waitFor();
    await sleep(1500);

    // ---------------------------------------------------------------- check-in
    await show(page, "staff", "/desk");
    await caption(page, "Check-in: pick the room, enter the guest's name", 800);
    await staff.getByLabel("Room").selectOption({ label: "204" });
    await typeSlowly(staff, "Guest last name", "Okonkwo");
    await staff.getByRole("button", { name: "Create stay and QR" }).click();
    await staff.getByText("Guest PIN").waitFor();
    await caption(page, "A one-time QR code and a 4-digit PIN — nothing to install", 4000);
    const guestUrl = await staff.locator("a[href*='/g/']").getAttribute("href");
    const pin = (await staff.locator("p.font-serif.text-6xl").textContent())?.trim() ?? "";

    // ---------------------------------------------------------------- guest
    await caption(page, "The guest scans the QR on mobile data or Wi-Fi", 500);
    await show(page, "guest", new URL(guestUrl!).pathname);
    await typeSlowly(guest, "PIN or last name", pin);
    await guest.getByRole("button", { name: "Continue" }).click();
    await guest.getByRole("tab", { name: "Menu" }).waitFor();
    await caption(page, "The hotel's own menu, priced in naira", 2500);
    await guest.getByRole("button", { name: "Add Fresh towels" }).click();
    await sleep(700);
    await guest.getByRole("link", { name: "Drinks" }).click();
    await sleep(900);
    await guest.getByRole("button", { name: "Add Chapman" }).click();
    await sleep(700);
    await guest.getByRole("button", { name: "Add one more Chapman" }).click();
    await sleep(900);
    await guest.getByRole("button", { name: /Review/ }).click();
    await sleep(1200);
    await typeSlowly(guest, "Note for the team (optional)", "Extra ice please");
    await caption(page, "One tap to send the request", 1200);
    await guest.getByRole("button", { name: "Send request" }).click();
    await sleep(2500);

    // ---------------------------------------------------------------- dashboard + dispatch
    await show(page, "staff", "/dashboard");
    await caption(page, "It lands on the staff dashboard instantly — oldest first, with a wait timer", 3500);
    await staff.getByRole("button", { name: "Accept" }).click();
    await caption(page, "Staff accept it and choose a runner: a person or a robot", 2500);
    await staff.getByRole("button", { name: /Robot Ada/ }).click();
    await sleep(1500);
    await caption(page, "The order is loaded into Ada's compartment, then dispatched", 1500);
    await staff.getByRole("button", { name: "Loaded — dispatch" }).click();
    await caption(page, "Ada drives to Room 204 — down the corridor, waits for the lift, rides to floor 2", 6000);
    await caption(page, "Staff watch her in the fleet panel; the guest watches on their phone", 0);
    await guest.getByText("Your robot has arrived").waitFor({ timeout: 90_000 });

    // ---------------------------------------------------------------- arrival
    await caption(page, "Ada is at the door. Only the guest sees the PIN that opens her", 5000);
    await guest.getByRole("button", { name: "I've collected my items" }).click();
    await caption(page, "Collected. Ada heads back to her dock to charge", 4000);

    // ---------------------------------------------------------------- theft
    await caption(page, "Theft protection. First: Bisi loses Wi-Fi — lifts and dead spots happen", 500);
    simSay("offline Bisi");
    await staff.getByText("Robot offline").first().waitFor({ timeout: 60_000 });
    await caption(page, "Losing Wi-Fi alone is never treated as theft — just an 'offline' alert", 4500);
    await caption(page, "Now someone carries Ada out of the hotel", 500);
    simSay("theft Ada");
    await staff.getByText("Theft alert — a robot has been locked").waitFor({ timeout: 60_000 });
    await caption(page, "Moving with no command + outside the hotel = THEFT. Ada locks herself and staff are alerted", 5000);
    await caption(page, "Her GPS tracker keeps reporting her position on a map", 3500);
    await staff.getByRole("button", { name: "Robot recovered — unlock" }).click();
    simSay("heal Bisi");
    await caption(page, "Once she's recovered, an admin unlocks her and she drives home", 4000);

    // ---------------------------------------------------------------- admin
    await show(page, "staff", "/admin/menu");
    await caption(page, "Hotel admins run the menu themselves — no developer needed", 1500);
    await staff.getByRole("button", { name: "Mark Zobo sold out" }).click();
    await caption(page, "Mark an item sold out and it disappears from guests' menus", 3000);
    await show(page, "staff", "/admin/rooms");
    await caption(page, "Rooms are imported from a spreadsheet — a new hotel is set up in minutes", 3500);

    // ---------------------------------------------------------------- checkout
    await show(page, "staff", "/desk");
    await caption(page, "At checkout, front desk ends the stay", 1000);
    await staff.getByRole("button", { name: "Check out" }).first().click();
    await sleep(800);
    await staff.getByRole("button", { name: "Confirm checkout" }).click();
    await sleep(1500);
    await show(page, "guest", "/stay");
    await caption(page, "The guest's saved link stops working immediately", 4000);
    await caption(page, "Concierge — every room, answered in minutes", 4000);
  } finally {
    await context.close();
    await browser.close();
    sim.kill();
  }

  const file = readdirSync(OUT).find((f) => f.endsWith(".webm"));
  if (file) {
    renameSync(path.join(OUT, file), path.join(OUT, "concierge-demo.webm"));
    console.log(`\nSaved ${path.join(OUT, "concierge-demo.webm")}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
