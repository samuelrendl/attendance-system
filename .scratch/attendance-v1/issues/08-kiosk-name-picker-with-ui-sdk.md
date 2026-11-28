# 08: Kiosk name picker with UI SDK

Part of: Spec: Attendance system v1 (`.scratch/attendance-v1/spec.md`)

**What to build:** Replace the Kiosk's plain name list with a picker built with UI SDK, as ADR-0002 decides. It's composed from the listbox, typeahead and roving-focus behaviours, and styled with shadcn tokens. The picker:

- shows a grid of active Employees
- filters the grid as you type the first letters of a name
- works with arrow keys and with touch
- shows a status dot on each name for whether that Employee is On site

UI SDK is used nowhere else in the app. If UI SDK can't do the job, fall back to shadcn's Command and note why on this ticket.

**Blocked by:** 05 (Clock in and out at the Kiosk)

**Status:** ready-for-agent

- [x] The Kiosk shows active Employees as a grid, each with an On site status dot
- [x] Typing filters the grid by name
- [x] Arrow keys move focus through the grid and Enter selects; touch selects with one tap
- [x] Selecting a name leads to the PIN step as before
- [x] UI SDK (`@ui-sdk/react`, `@ui-sdk/core`) is used only in this picker
- [x] The existing Kiosk Playwright E2E still passes

## Comments

**2026-11-27 (agent):** Built with UI SDK; no fallback to shadcn Command was needed. `@ui-sdk/core` and `@ui-sdk/react` are pinned at exactly `0.1.0-beta.17`, and `globals.css` declares `@layer ui-sdk;` above Tailwind. The behaviour is a custom primitive in `src/app/kiosk/name-picker.ts`. It's rendered by `NameList` in `name-list.tsx`, which keeps the same props, so `KioskTap` and the PIN step didn't change. `PickedEmployee` is still exported from `name-list.tsx`.
- How it's composed. `createListbox` runs in data mode (`items` + `query` + a custom `filter`) and does the filtering only. It matches the start of the name or of any word in it, ignoring case and accents, so "gr" and "hop" both find "Grace Hopper" but "ace" doesn't. `createRovingFocus` with `spatialMove()` gives the grid one tab stop and moves focus with the arrows by on-screen position. Past the grid's edge an arrow stays put instead of scrolling the page. Home and End are also handled.
- Combining the two behaviours. Their combination on the same options isn't documented, so I made sure they never share an element. The options bind only to roving focus. `createListbox` is never given the elements, so it can't move focus or set `tabindex`.
- `createTypeahead`. ADR-0002 names it, but it isn't used. Its jump-to-match behaviour is replaced by type-to-filter. A letter typed on a name (`isTypeaheadKey`) goes into the visible search field and carries on there. ArrowDown in the field moves focus into the grid.
- Roles and selection. Roles are `listbox` and `option`. Each option is a `<button>`, so a click, one tap, Enter or Space picks it. Nothing stays selected (`aria-selected="false"`), so tapping the same name after cancelling the PIN step still works.
- On site. The status dot is filled for On site and an empty ring otherwise, with a legend above the grid. An On site option's accessible name ends in ", on site". The empty filter shows "No one matches" outside the listbox.
- UI SDK quirks for later. Options are copied into state with `sync`, because the React adapter only calls `setOptions` in a layout effect, and render reads state through its preview. A slot prop of kind `"key"` crashes custom primitives (it needs `api.internal.keyOf`), so use `"string"`.
- Tests. `src/app/kiosk/name-picker.test.ts` covers filtering through the headless primitive. `e2e/kiosk-picker.spec.ts` covers type-to-filter (field and grid), arrows plus Enter leading to the PIN step, the status dot, and one tap on a touch screen (`hasTouch`). In `e2e/kiosk-tap.spec.ts`, names are now found as `listbox` > `option` instead of `list` > `button`. Later Kiosk tests should look names up the same way.
- Not verified. I didn't try it on a real tablet's on-screen keyboard. I checked `next dev` for UI SDK dev warnings and saw none.
