import {
  createListbox,
  createRovingFocus,
  definePrimitive,
  isTypeaheadKey,
  spatialMove,
} from "@ui-sdk/core";
import type { KioskEmployee } from "@/attendance";

// The Kiosk's name picker, the one place UI SDK is used (ADR-0002).
// `createListbox` filters the names by what was typed (as data, so it never
// touches focus), and `createRovingFocus` gives the grid one tab stop and
// moves focus with the arrows by where the names sit on screen.

/** Lower case without accents, so "zoe" finds "Zoë". */
function fold(text: string) {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase();
}

/**
 * Whether typed letters start the name or any word of it, so both
 * "gr" and "hop" find "Grace Hopper", but "ace" doesn't.
 */
function nameStartsWith(item: { label: string }, query: string) {
  const name = fold(item.label);
  const typed = fold(query.trim());
  return name.startsWith(typed) || name.split(/[\s-]+/).some((word) => word.startsWith(typed));
}

const arrows = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);
const spatial = spatialMove();

/** Arrows go to the nearest name that way; past the grid's edge they stay put rather than scroll the page. */
const moveInGrid: typeof spatial = (event, context) =>
  spatial(event, context) ??
  (arrows.has(event.key) && !event.altKey && !event.ctrlKey && !event.metaKey
    ? context.from.key
    : undefined);

/** The Employee picked on the name step: all the PIN step and confirmation need. */
export type PickedEmployee = { id: string; name: string };

type NamePickerOptions = {
  /** The active Employees, in the order to show them. */
  employees?: KioskEmployee[];
  /** What was typed to find a name. The page owns it, so its search field can show it. */
  query?: string;
  onPick?: (employee: PickedEmployee) => void;
  /** A letter typed while a name has focus, for the page to add to `query`. */
  onType?: (key: string) => void;
};

export const namePicker = definePrimitive({
  name: "name-picker",
  options: { employees: "value", query: "string", onPick: "callback", onType: "callback" },
  // The options are copied into state so that rendering reads the newest ones.
  state: (options: NamePickerOptions) => ({
    employees: options.employees ?? [],
    query: options.query ?? "",
    focused: null as string | null,
    highlighted: null as string | null,
  }),
  sync: (options) => ({ employees: options.employees ?? [], query: options.query ?? "" }),
  api: (context) => {
    const roving = createRovingFocus(context, { slot: "option", key: "focused", move: moveInGrid });
    const listbox = createListbox(context, {
      key: "highlighted",
      items: () => context.store.get().employees.map((e) => ({ value: e.id, label: e.name })),
      query: () => context.store.get().query,
      filter: () => nameStartsWith,
    });

    function shown(): KioskEmployee[] {
      const byId = new Map(context.store.get().employees.map((e) => [e.id, e]));
      return listbox.items().flatMap((item) => {
        const employee = typeof item === "object" && "value" in item ? byId.get(item.value) : undefined;
        return employee ? [employee] : [];
      });
    }

    return {
      roving,
      listbox,
      /** The Employees whose names match what was typed. */
      shown,
      pick(id: string) {
        const employee = context.store.get().employees.find((e) => e.id === id);
        if (employee) context.options().onPick?.({ id: employee.id, name: employee.name });
      },
      /** Moves focus into the grid, e.g. from the search field. */
      enter: () => roving.focus(),
      keydown(event: KeyboardEvent, el: HTMLElement) {
        // Typing a name filters, rather than jumping to a match.
        if (isTypeaheadKey(event) && event.key !== " ") {
          event.preventDefault();
          context.options().onType?.(event.key);
          return;
        }
        roving.keydown(event, el);
      },
    };
  },
  slots: (slot) => ({
    root: slot<object, { shown: KioskEmployee[] }>({
      role: "listbox",
      keys: { none: "Each name handles the arrow keys, Home, End and typing." },
      state: (_state, { api }) => ({ shown: api.shown() }),
    }),
    option: slot<{ value: string }>({
      role: "option",
      focus: "roving",
      // The Employee's id. ("key" props need internals only UI SDK's own components have.)
      props: { value: "string" },
      attrs: (state, part) => ({
        type: "button",
        tabindex: part.api.roving.tabIndex(state, part),
        // Picking a name moves on to the PIN step, so none stays selected.
        "aria-selected": "false",
      }),
      // A click, a tap, Enter or Space on the button.
      press: ({ api, key }) => api.pick(key),
      on: {
        keydown: (event, { el, api }) => {
          if (el) api.keydown(event as KeyboardEvent, el);
        },
      },
      bind: (el, part) => part.api.roving.bind(el, part),
    }),
    empty: slot({
      present: (_state, { api }) => api.listbox.count() === 0,
    }),
  }),
});
