import { describe, expect, test } from "vitest";
import { namePicker } from "./name-picker";

const employees = [
  { id: "e1", name: "Ada Lovelace", onSite: false },
  { id: "e2", name: "Grace Hopper", onSite: true },
  { id: "e3", name: "Linus Torvalds", onSite: false },
  { id: "e4", name: "Zoë García", onSite: false },
];

function shownFor(query: string) {
  const picker = namePicker({ id: "picker", employees, query });
  return picker.api.shown().map((employee) => employee.name);
}

describe("the Kiosk name picker", () => {
  test("shows every active Employee before anything is typed", () => {
    expect(shownFor("")).toEqual(["Ada Lovelace", "Grace Hopper", "Linus Torvalds", "Zoë García"]);
  });

  test("narrows to names whose first letters match what was typed", () => {
    expect(shownFor("gr")).toEqual(["Grace Hopper"]);
  });

  test("matches the start of any part of the name, like the surname", () => {
    expect(shownFor("tor")).toEqual(["Linus Torvalds"]);
    expect(shownFor("Grace H")).toEqual(["Grace Hopper"]);
  });

  test("ignores case and accents", () => {
    expect(shownFor("GARC")).toEqual(["Zoë García"]);
    expect(shownFor("zoe")).toEqual(["Zoë García"]);
  });

  test("doesn't match letters in the middle of a name", () => {
    expect(shownFor("ace")).toEqual([]);
  });

  test("shows no one when nothing matches", () => {
    expect(shownFor("q")).toEqual([]);
  });
});
