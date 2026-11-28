import { expect, test, type Page } from "@playwright/test";
import { logInAsAdmin } from "./admin";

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

/** Activates this device as a Kiosk, then clocks the Employee in. */
async function clockIn(page: Page, name: string, pin: string) {
  await page.goto("/admin/kiosks");
  await page.getByRole("textbox", { name: "Kiosk name" }).fill(uniqueName("Front door tablet"));
  await page.getByRole("button", { name: "Activate this device" }).click();
  await expect(page).toHaveURL(/\/kiosk$/);
  await page.getByRole("listbox", { name: "Employees" }).getByRole("option", { name }).click();
  await page.getByLabel("PIN", { exact: true }).fill(pin);
  await page.getByRole("button", { name: "OK" }).click();
  await expect(page.getByRole("status")).toContainText("Clocked in");
}

/**
 * Sets the Add form to 09:00–17:00 on the day before the one it was opened
 * for, so the times are never in the future, whatever time the test runs.
 * (Opened for today, the form itself ends at now.)
 */
async function workedTheDayBefore(page: Page) {
  const clockIn = page.getByLabel("Clock in", { exact: true });
  const [day] = dayBefore(await clockIn.inputValue()).split("T");
  await clockIn.fill(`${day}T09:00`);
  await page.getByLabel("Clock out", { exact: true }).fill(`${day}T17:00`);
}

/** A `datetime-local` value ("2026-11-23T09:00") one calendar day earlier. */
function dayBefore(value: string): string {
  const [date, time] = value.split("T");
  const [year, month, day] = date.split("-").map(Number);
  return `${new Date(Date.UTC(year, month - 1, day - 1)).toISOString().slice(0, 10)}T${time}`;
}

const registerRow = (page: Page, name: string) =>
  page.getByRole("row").filter({ has: page.getByRole("rowheader", { name }) });

test("the Admin voids a bogus Clock in and adds the day's real Time entry from the Register", async ({
  page,
}) => {
  const name = uniqueName("Tom");
  await logInAsAdmin(page);
  await addEmployee(page, name, "8642");
  await clockIn(page, name, "8642");

  // Void the bogus Clock in from its cell.
  await page.goto("/admin");
  await registerRow(page, name).getByRole("button", { name: /\d\d:\d\d–now/ }).click();
  await page.getByRole("dialog").getByRole("link", { name: /^Void the Time entry from / }).click();
  await page.getByLabel("Reason for voiding").fill("Tapped on the way out; never clocked in");
  await page.getByRole("button", { name: "Void Time entry" }).click();
  await expect(page.getByText("This Time entry is Voided")).toBeVisible();
  const history = page.getByRole("list", { name: "Correction history" });
  await expect(history).toContainText("Voided");
  await expect(history).toContainText("Tapped on the way out; never clocked in");

  // The cell no longer counts it, but still lists it, marked Voided, with no Correct button.
  await page.getByRole("link", { name: "← Register for that week" }).click();
  await expect(registerRow(page, name).getByRole("cell").last()).toHaveText("0h 00m");
  await registerRow(page, name).getByRole("button", { name: /Voided/ }).click();
  const detail = page.getByRole("dialog");
  await expect(
    detail.getByRole("listitem").getByTitle("Voided: Tapped on the way out; never clocked in"),
  ).toBeVisible();
  await expect(detail.getByRole("link", { name: /^Correct the Time entry/ })).toHaveCount(0);

  // Add the real Time entry: 09:00–17:00, the day before, as 17:00 today may
  // still be to come.
  await detail.getByRole("link", { name: "Add a Time entry" }).click();
  await expect(page.getByRole("heading", { name: "Add a Time entry" })).toBeVisible();
  await workedTheDayBefore(page);
  await page.getByLabel("Reason", { exact: true }).fill("Forgot to clock in");
  await page.getByRole("button", { name: "Add Time entry" }).click();
  await expect(page.getByRole("heading", { name: "Correct a Time entry" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Correction history" })).toContainText("Added");

  await page.getByRole("link", { name: "← Register for that week" }).click();
  const cell = registerRow(page, name).getByRole("button", { name: /09:00–17:00/ });
  await expect(cell).toContainText("8h 00m");
  await expect(cell.getByTitle("Corrected: Forgot to clock in")).toBeVisible();
  await expect(registerRow(page, name).getByRole("cell").last()).toHaveText("8h 00m");
});

test("the Timesheet and an empty Register cell link to adding a Time entry", async ({ page }) => {
  const name = uniqueName("Grace");
  await logInAsAdmin(page);
  await addEmployee(page, name, "1357");

  await page.goto("/admin");
  await registerRow(page, name)
    .getByRole("link", { name: new RegExp(`^Add a Time entry: ${name}, `) })
    .first()
    .click();
  await expect(page.getByRole("heading", { name: "Add a Time entry" })).toBeVisible();

  await page.getByRole("link", { name: `← ${name}'s Timesheet` }).click();
  await expect(page.getByRole("heading", { name: `Timesheet: ${name}`, level: 1 })).toBeVisible();
  await page.getByRole("link", { name: "Add a Time entry" }).click();
  await workedTheDayBefore(page);
  await page.getByLabel("Reason", { exact: true }).fill("Worked from the other site");
  await page.getByRole("button", { name: "Add Time entry" }).click();
  await expect(page.getByRole("heading", { name: "Correct a Time entry" })).toBeVisible();

  await page.getByRole("link", { name: `← ${name}'s Timesheet` }).click();
  const timesheet = page.getByRole("region", { name: /^Time entries, / });
  await expect(timesheet.getByRole("listitem")).toContainText("Clock in 09:00 – Clock out 17:00");
  await expect(timesheet.getByRole("definition")).toHaveText("8h 00m");
});
