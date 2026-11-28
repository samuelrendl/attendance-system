import { expect, test, type Page } from "@playwright/test";
import { logInAsAdmin } from "./admin";

// Tests share one database, so each tags its Employees with a unique word,
// and filters the picker by that tag to see only its own.
const uniqueTag = () => Math.random().toString(36).slice(2, 8);

async function addEmployee(page: Page, name: string, pin: string) {
  await page.goto("/admin/employees");
  await page.getByLabel("Name", { exact: true }).filter({ visible: true }).fill(name);
  await page.getByLabel("PIN", { exact: true }).filter({ visible: true }).fill(pin);
  await page.getByRole("button", { name: "Add Employee" }).click();
  await expect(page.getByText(`Added ${name}.`)).toBeVisible();
}

async function activateThisDevice(page: Page) {
  await page.goto("/admin/kiosks");
  await page.getByRole("textbox", { name: "Kiosk name" }).fill(`Picker tablet ${uniqueTag()}`);
  await page.getByRole("button", { name: "Activate this device" }).click();
  await expect(page).toHaveURL(/\/kiosk$/);
}

const employees = (page: Page) => page.getByRole("listbox", { name: "Employees" });
const search = (page: Page) => page.getByRole("searchbox", { name: "Find your name" });

async function enterPin(page: Page, pin: string) {
  await page.getByLabel("PIN", { exact: true }).fill(pin);
  await page.getByRole("button", { name: "OK" }).click();
}

test("typing filters the names, and the arrow keys and Enter pick one", async ({ page }) => {
  const tag = uniqueTag();
  const ada = `Ada ${tag}`;
  const bea = `Bea ${tag}`;
  await logInAsAdmin(page);
  await addEmployee(page, ada, "1111");
  await addEmployee(page, bea, "2222");
  await activateThisDevice(page);

  await search(page).fill(tag);
  await expect(employees(page).getByRole("option")).toHaveCount(2);
  await search(page).fill(`b${tag}`);
  await expect(employees(page).getByRole("option")).toHaveCount(0);
  await expect(page.getByText("No one matches")).toBeVisible();

  // Typing while a name has focus filters too: the letters go to the search field.
  await search(page).fill(tag);
  await search(page).press("ArrowDown");
  await expect(employees(page).getByRole("option", { name: ada })).toBeFocused();
  await search(page).fill("");
  await employees(page).getByRole("option", { name: ada }).focus();
  await page.keyboard.type(`bea ${tag}`);
  await expect(search(page)).toBeFocused();
  await expect(search(page)).toHaveValue(`bea ${tag}`);
  await expect(employees(page).getByRole("option")).toHaveCount(1);

  // The arrows move through the grid: right to the next name, left back again.
  await search(page).fill(tag);
  await search(page).press("ArrowDown");
  await expect(employees(page).getByRole("option", { name: ada })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(employees(page).getByRole("option", { name: bea })).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(employees(page).getByRole("option", { name: ada })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");

  await expect(page.getByRole("heading", { name: bea })).toBeVisible();
  await enterPin(page, "2222");
  await expect(page.getByRole("status")).toContainText("Clocked in");

  // Back on the names, Bea shows as On site and Ada doesn't.
  await page.getByRole("button", { name: "Done" }).click();
  await search(page).fill(tag);
  await expect(employees(page).getByRole("option", { name: bea })).toHaveAccessibleName(
    `${bea}, on site`,
  );
  await expect(employees(page).getByRole("option", { name: ada })).toHaveAccessibleName(ada);

  // Clock out again, so nobody is left On site for other tests.
  await employees(page).getByRole("option", { name: bea }).click();
  await enterPin(page, "2222");
  await expect(page.getByRole("status")).toContainText("Clocked out");
});

test.describe("on a touch screen", () => {
  test.use({ hasTouch: true });

  test("one tap on a name leads to the PIN step", async ({ page }) => {
    const name = `Cy ${uniqueTag()}`;
    await logInAsAdmin(page);
    await addEmployee(page, name, "3333");
    await activateThisDevice(page);

    await employees(page).getByRole("option", { name }).tap();

    await expect(page.getByRole("heading", { name })).toBeVisible();
    await expect(page.getByLabel("PIN", { exact: true })).toBeFocused();
  });
});
