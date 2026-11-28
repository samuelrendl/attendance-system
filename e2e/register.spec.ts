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

async function tapAtANewKiosk(page: Page, name: string, pin: string) {
  await page.goto("/admin/kiosks");
  await page.getByRole("textbox", { name: "Kiosk name" }).fill(uniqueName("Front door tablet"));
  await page.getByRole("button", { name: "Activate this device" }).click();
  await expect(page).toHaveURL(/\/kiosk$/);
  await tap(page, name, pin);
}

async function tap(page: Page, name: string, pin: string) {
  await page.getByRole("listbox", { name: "Employees" }).getByRole("option", { name }).click();
  await page.getByLabel("PIN", { exact: true }).fill(pin);
  await page.getByRole("button", { name: "OK" }).click();
  await expect(page.getByRole("status")).toContainText(/Clocked (in|out)/);
}

const registerRow = (page: Page, name: string) =>
  page.getByRole("row").filter({ has: page.getByRole("rowheader", { name }) });

test("the Register shows an Employee's day, opens its Time entries and moves between weeks", async ({
  page,
}) => {
  const name = uniqueName("Ada");
  await logInAsAdmin(page);
  await expect(page.getByRole("heading", { name: "Register", level: 1 })).toBeVisible();
  await addEmployee(page, name, "2468");

  // On site: today's cell ends "now".
  await tapAtANewKiosk(page, name, "2468");
  await page.goto("/admin");
  const onSiteCell = registerRow(page, name).getByRole("button", { name: /\d\d:\d\d–now/ });
  await expect(onSiteCell).toContainText("0h 00m");
  await onSiteCell.click();
  const detail = page.getByRole("dialog");
  await expect(detail).toContainText(name);
  await expect(detail.getByRole("listitem")).toContainText(/\d\d:\d\d – On site/);
  await page.keyboard.press("Escape");

  // Clocked out: the span has both ends, and the Total counts the day.
  await page.goto("/kiosk");
  await tap(page, name, "2468");
  await page.goto("/admin");
  const row = registerRow(page, name);
  const cell = row.getByRole("button", { name: /\d\d:\d\d–\d\d:\d\d/ });
  await expect(cell).toContainText("0h 00m");
  await expect(row.getByRole("cell").last()).toHaveText("0h 00m");
  await cell.click();
  const entry = page.getByRole("dialog").getByRole("listitem");
  await expect(entry).toContainText(/Clock in \d\d:\d\d – Clock out \d\d:\d\d/);
  await expect(entry).toContainText("Duration 0h 00m");
  await page.keyboard.press("Escape");

  // Another week has the active Employee's row, without Time entries.
  await page.getByRole("link", { name: "Next week" }).click();
  await expect(page).toHaveURL(/\/admin\?week=\d{4}-\d\d-\d\d$/);
  await expect(registerRow(page, name)).toBeVisible();
  await expect(registerRow(page, name).getByRole("button")).toHaveCount(0);
  await page.getByRole("link", { name: "This week" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(registerRow(page, name).getByRole("button")).toHaveCount(1);

  // Deactivated: still listed this week, where they have a Time entry, but not next week.
  await page.goto("/admin/employees");
  await page.getByRole("link", { name: new RegExp(`^${name}`) }).click();
  await page.getByRole("button", { name: "Deactivate" }).click();
  await expect(page.getByRole("button", { name: "Reactivate" })).toBeVisible();
  await page.goto("/admin");
  await expect(registerRow(page, name)).toContainText("Deactivated");
  await page.getByRole("link", { name: "Next week" }).click();
  await expect(page).toHaveURL(/\/admin\?week=/);
  await expect(page.getByRole("heading", { name: "Register", level: 1 })).toBeVisible();
  await expect(page.getByRole("rowheader", { name })).toHaveCount(0);
});
