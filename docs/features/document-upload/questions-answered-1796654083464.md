# Questions — document-upload

- Stage: fe (fe-implementer)
- Asked: 2026-12-07T14:32:24.743Z
- Context: docs/features/document-upload/fe-changes.md

## Question

T-43 / FR-47 (P0) requires axe to report no violation with the category list open, but react-aria-components 1.23.0 / react-aria 3.54.0 (latest) ComboBox calls ariaHideOutside([input, popover]) without inert while the list is open, so the header, navigation, skip link and the rest of the form get aria-hidden='true' while still focusable; axe reports aria-hidden-focus (WCAG 4.1.2). There is no option to change this; the only workarounds are hacks (data-react-aria-top-layer on page regions, a MutationObserver that sets inert) or replacing the combobox with a modal searchable Select (popover uses inert) for both the category and vendor pickers. Decide: (a) accept this library behaviour for the open-list state (the list closes on blur/Escape and the page is then fully exposed and passes axe, which a test proves), or (b) rebuild both pickers as a modal Select with an in-popover search field.

## Answers

<!-- Write your answers below, then run: npm run feature -- document-upload --resume -->

(b). Rebuild both the category picker and the vendor picker as a modal react-aria-components `Select` whose popover holds a search field (react-aria-components `Autocomplete` with a `SearchField` and the list inside the `Popover`), so the rest of the page is `inert` while the list is open and axe reports no violation in the open, filtered, empty-result and error states, as FR-47 requires. Keep every other FR-47 criterion: the two-level tree with the subcategory shown with its parent, a labelled and keyboard operable control, a debounced and cancelled search input, either level selectable, the user's own categories, and no horizontal scroll at 320px. Remove the ComboBox-based `combo-box-field` shared component if nothing uses it any more (no dead code), and update the e2e tests of both pickers. No hacks: no `data-react-aria-top-layer` on page regions, no MutationObserver setting `inert`, and no axe rule exclusions.
