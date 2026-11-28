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

async function tap(page: Page, name: string, pin: string) {
  await page.getByRole("listbox", { name: "Employees" }).getByRole("option", { name }).click();
  await page.getByLabel("PIN", { exact: true }).fill(pin);
  await page.getByRole("button", { name: "OK" }).click();
  await expect(page.getByRole("status")).toContainText(/Clocked (in|out)/);
}

// The Timesheet's Time entries and Total. (A Register visited before stays in
// the page, hidden, with its own "Total" heading.)
const timesheetWeek = (page: Page) => page.getByRole("region", { name: /^Time entries, / });

const timesheetTotal = (page: Page) => timesheetWeek(page).getByRole("definition");

const registerRow = (page: Page, name: string) =>
  page.getByRole("row").filter({ has: page.getByRole("rowheader", { name }) });

test("an Employee's name in the Register opens their Timesheet, which moves between weeks", async ({
  page,
}) => {
  const name = uniqueName("Grace");
  await logInAsAdmin(page);
  await addEmployee(page, name, "1357");

  // Clock in and out at a Kiosk: one completed Time entry today.
  await page.goto("/admin/kiosks");
  await page.getByRole("textbox", { name: "Kiosk name" }).fill(uniqueName("Back door tablet"));
  await page.getByRole("button", { name: "Activate this device" }).click();
  await expect(page).toHaveURL(/\/kiosk$/);
  await tap(page, name, "1357");
  await tap(page, name, "1357");

  await page.goto("/admin");
  const registerTotal = await registerRow(page, name).getByRole("cell").last().textContent();
  await registerRow(page, name).getByRole("link", { name, exact: true }).click();

  await expect(page).toHaveURL(/\/admin\/timesheet\/[0-9a-f-]{36}\?week=\d{4}-\d\d-\d\d$/);
  await expect(page.getByRole("heading", { name: `Timesheet: ${name}`, level: 1 })).toBeVisible();
  const entry = timesheetWeek(page).getByRole("listitem");
  await expect(entry).toHaveCount(1);
  await expect(entry).toContainText(
    /^\w{3} \d{1,2} \w{3}, Clock in \d\d:\d\d – Clock out \d\d:\d\dDuration 0h 00mCorrectVoid$/,
  );
  await expect(timesheetTotal(page)).toHaveText(registerTotal!);
  const thisWeek = page.url();

  // Another week has no Time entries; Previous week comes back to this one.
  await page.getByRole("link", { name: "Next week" }).click();
  await expect(timesheetWeek(page).getByText("No Time entries this week.")).toBeVisible();
  await expect(timesheetTotal(page)).toHaveText("0h 00m");
  await page.getByRole("link", { name: "Previous week" }).click();
  await expect(page).toHaveURL(thisWeek);
  await expect(entry).toHaveCount(1);

  // Back to the Register for the same week.
  await page.getByRole("link", { name: "← Register" }).click();
  await expect(page).toHaveURL(/\/admin\?week=\d{4}-\d\d-\d\d$/);
  await expect(registerRow(page, name)).toBeVisible();
});
