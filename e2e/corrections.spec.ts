import { expect, test, type Page } from "@playwright/test";
import { logInAsAdmin, seededAdmin } from "./admin";

// Tests share one database, so each names its Employee and Kiosk uniquely.
function uniqueName(name: string) {
  return `${name} ${Math.random().toString(36).slice(2, 8)}`;
}

async function addEmployee(page: Page, name: string, pin: string) {
  await page.goto("/admin/employees");
  await page.getByLabel("Name", { exact: true }).filter({ visible: true }).fill(name);
  await page.getByLabel("PIN", { exact: true }).filter({ visible: true }).fill(pin);
  await page.getByRole("button", { name: "Add Employee" }).click();
  await expect(page.getByText(`Added ${name}.`)).toBeVisible();
}

/** Activates this device as a Kiosk, then clocks the Employee in and out. */
async function clockInAndOut(page: Page, name: string, pin: string) {
  await page.goto("/admin/kiosks");
  await page.getByRole("textbox", { name: "Kiosk name" }).fill(uniqueName("Front door tablet"));
  await page.getByRole("button", { name: "Activate this device" }).click();
  await expect(page).toHaveURL(/\/kiosk$/);
  for (const outcome of ["Clocked in", "Clocked out"]) {
    await page.getByRole("listbox", { name: "Employees" }).getByRole("option", { name }).click();
    await page.getByLabel("PIN", { exact: true }).fill(pin);
    await page.getByRole("button", { name: "OK" }).click();
    await expect(page.getByRole("status")).toContainText(outcome);
    await page.getByRole("button", { name: "Done" }).click();
  }
}

/** A `datetime-local` value moved by some minutes, e.g. "2026-11-23T09:00" - 60 → "2026-11-23T08:00". */
function moveBy(value: string, minutes: number) {
  return new Date(new Date(`${value}:00Z`).getTime() + minutes * 60_000).toISOString().slice(0, 16);
}

const registerRow = (page: Page, name: string) =>
  page.getByRole("row").filter({ has: page.getByRole("rowheader", { name }) });

test("the Admin corrects a Time entry from the Register with a reason, and the marker shows it", async ({
  page,
}) => {
  const name = uniqueName("Ada");
  const reason = "Arrived an hour before the Kiosk was on";
  await logInAsAdmin(page);
  await addEmployee(page, name, "1357");
  await clockInAndOut(page, name, "1357");

  // Open the day's cell and its Time entry's Correction dialog.
  await page.goto("/admin");
  const cell = registerRow(page, name).getByRole("button", { name: /\d\d:\d\d–\d\d:\d\d/ });
  await expect(cell).toContainText("0h 00m");
  await cell.click();
  await page.getByRole("dialog").getByRole("link", { name: /^Correct the Time entry from / }).click();
  await expect(page.getByRole("heading", { name: "Correct a Time entry" })).toBeVisible();
  await expect(page.getByText("Not corrected yet.")).toBeVisible();

  // A Clock out before the Clock in is refused, with a message.
  const clockIn = page.getByLabel("Clock in", { exact: true });
  const clockOut = page.getByLabel("Clock out", { exact: true });
  const clockedIn = await clockIn.inputValue();
  await clockOut.fill(moveBy(clockedIn, -30));
  await page.getByLabel("Reason", { exact: true }).fill(reason);
  await page.getByRole("button", { name: "Save Correction" }).click();
  await expect(page.getByText("The Clock out must be after the Clock in.")).toBeVisible();
  await expect(page.getByText("Not corrected yet.")).toBeVisible();

  // An hour earlier Clock in, with the reason, is saved and shows in the history.
  await clockIn.fill(moveBy(clockedIn, -60));
  await clockOut.fill(await page.locator('input[name="clockOutWas"]').inputValue());
  await page.getByLabel("Reason", { exact: true }).fill(reason);
  await page.getByRole("button", { name: "Save Correction" }).click();
  await expect(page.getByText("Correction saved.")).toBeVisible();
  const history = page.getByRole("list", { name: "Correction history" });
  await expect(history.getByRole("listitem")).toHaveCount(1);
  await expect(history).toContainText("Times changed");
  await expect(history).toContainText(reason);
  await expect(history).toContainText(seededAdmin.email);

  // Back in the Register, the cell counts the hour and carries the marker with the reason.
  await page.getByRole("link", { name: "← Register for that week" }).click();
  const corrected = registerRow(page, name).getByRole("button", { name: /\d\d:\d\d–\d\d:\d\d/ });
  // The Kiosk keeps seconds, so the corrected entry is an hour and up to a minute.
  await expect(corrected).toContainText(/1h 0[01]m/);
  await expect(corrected.getByTitle(`Corrected: ${reason}`)).toBeVisible();
  await corrected.click();
  const entry = page.getByRole("dialog").getByRole("listitem");
  await expect(entry.getByTitle(`Corrected: ${reason}`)).toBeVisible();
  await expect(entry).toContainText(/Duration 1h 0[01]m/);
});

test("Needs correction is in the admin area", async ({ page }) => {
  await logInAsAdmin(page);
  await page.getByRole("link", { name: "Needs correction" }).click();
  await expect(page.getByRole("heading", { name: "Needs correction", level: 1 })).toBeVisible();
});

test("the Admin corrects a Time entry from the Timesheet, which then shows the marker and the reason", async ({
  page,
}) => {
  const name = uniqueName("Grace");
  const reason = "Started at the other site";
  await logInAsAdmin(page);
  await addEmployee(page, name, "2468");
  await clockInAndOut(page, name, "2468");

  await page.goto("/admin");
  await registerRow(page, name).getByRole("link", { name, exact: true }).click();
  await expect(page.getByRole("heading", { name: `Timesheet: ${name}`, level: 1 })).toBeVisible();
  const timesheet = page.getByRole("region", { name: /^Time entries, / });
  await timesheet.getByRole("link", { name: /^Correct the Time entry from \w{3} \d{1,2} \w{3}, / }).click();

  const clockIn = page.getByLabel("Clock in", { exact: true });
  await clockIn.fill(moveBy(await clockIn.inputValue(), -30));
  await page.getByLabel("Reason", { exact: true }).fill(reason);
  await page.getByRole("button", { name: "Save Correction" }).click();
  await expect(page.getByText("Correction saved.")).toBeVisible();

  await page.getByRole("link", { name: `← ${name}'s Timesheet` }).click();
  const entry = page.getByRole("region", { name: /^Time entries, / }).getByRole("listitem");
  await expect(entry.getByTitle(`Corrected: ${reason}`)).toBeVisible();
  await expect(entry).toContainText(/Duration 0h 3[01]m/);
  await expect(entry).toContainText(`Corrected: ${reason}`);
});
