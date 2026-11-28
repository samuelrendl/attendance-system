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

async function activateThisDevice(page: Page) {
  await page.goto("/admin/kiosks");
  await page.getByRole("textbox", { name: "Kiosk name" }).fill(uniqueName("Side door tablet"));
  await page.getByRole("button", { name: "Activate this device" }).click();
  await expect(page).toHaveURL(/\/kiosk$/);
}

async function enterPin(page: Page, pin: string) {
  await page.getByLabel("PIN", { exact: true }).fill(pin);
  await page.getByRole("button", { name: "OK" }).click();
}

const pickName = (page: Page, name: string) =>
  page.getByRole("listbox", { name: "Employees" }).getByRole("option", { name }).click();

const confirmation = (page: Page) => page.getByRole("status");

test("5 wrong PINs lock an Employee out until the Admin clears it", async ({ page }) => {
  const name = uniqueName("Linus");
  await logInAsAdmin(page);
  await addEmployee(page, name, "4826");
  await activateThisDevice(page);

  await pickName(page, name);
  for (let i = 0; i < 4; i++) {
    await enterPin(page, "0000");
    await expect(page.getByText("Wrong PIN. Try again.")).toBeVisible();
    // The message is replaced on every try; wait for the field to clear.
    await expect(page.getByLabel("PIN", { exact: true })).toHaveValue("");
  }
  await enterPin(page, "0000");
  const lockedOut = page.getByText(/Too many wrong PINs\. You're locked out until \d\d:\d\d\./);
  await expect(lockedOut).toBeVisible();

  // Even the right PIN is refused now.
  await enterPin(page, "4826");
  await expect(lockedOut).toBeVisible();
  await expect(confirmation(page)).toHaveCount(0);

  // The Admin sees the lockout on the Employees screen and clears it.
  await page.goto("/admin/employees");
  const row = page.getByRole("listitem").filter({ hasText: name });
  await expect(row).toContainText(/Locked out after too many wrong PINs, until \d\d:\d\d/);
  await page.getByRole("button", { name: `Clear lockout for ${name}` }).click();
  await expect(row).not.toContainText("Locked out");

  await page.goto("/kiosk");
  await pickName(page, name);
  await enterPin(page, "4826");
  await expect(confirmation(page)).toContainText("Clocked in");

  // Clock out again, so nobody is left On site for other tests.
  await page.getByRole("button", { name: "Done" }).click();
  await pickName(page, name);
  await enterPin(page, "4826");
  await expect(confirmation(page)).toContainText("Clocked out");
});
