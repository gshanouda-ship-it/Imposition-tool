# Design system

Derived from the current build (7.0.2). Use these values for any new screen or component. Where a value is still a mock-up choice, it is marked as such.

## Principles
Operate surface: the operator is completing a job. Scanability, consistency and precision come first. Brand lives in small details (the module colour, the logo mark), not in decoration.

## Modules and their colours
Each module has one accent colour, used for its tab, its tiles in the rail and the focus state of its tools.

| Module | Accent |
|---|---|
| Layout | #2c3036 (charcoal) |
| Data Merge | #c8ad70 (muted gold) |
| Mailings | #94637a (plum) |
| Contour | #4f7d8c (slate teal) |
| Image Studio | #6f5440 (brown) |

Accent colours stay the same in every look. A look changes the surfaces, not the module identity.

## Looks
Set in File > Settings > Appearance. Each look is a set of CSS variables on `body[data-look]`. Classic is the default with no attribute.

| Token | Classic | Soft light | Dark studio | Compact flat |
|---|---|---|---|---|
| Page background (--bg) | current | #f6f7f9 | #14171d | #ffffff |
| Panel (--panel) | current | #ffffff | #1f242d | #ffffff |
| Card (--card) | n/a | #ffffff | #262c37 | transparent |
| Ink (--ink) | current | #1d2330 | #eef1f6 | #111827 |
| Muted text (--mute) | current | #6b7385 | #8d97a8 | #6b7280 |
| Line (--line) | current | #e3e7ee | #303745 | #e5e7eb |
| Soft fill (--soft) | current | #eef1f5 | #2b3240 | #f3f4f6 |
| Header (--head) | module colour | #ffffff | #1b1f27 | #f8f9fa |
| Corner radius (buttons) | 8px | 10px | 10px | 5px |
| Section cards | none | 14px, 1px line, soft shadow | 12px, 1px line | no card, bottom rule only |

Module accents (--mag) are not overridden by any look.

## Typography
System UI stack: `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`.
- Panel headings: 12px, uppercase, letter-spacing 0.06em, muted.
- Body and labels: 13px. Small labels and captions: 11.5px to 12px.
- Buttons: 13px, weight 600 for primary.
- Page titles: 16px to 17px, weight 650.

## Spacing and shape
- Section padding: 14px vertical, 16px to 18px horizontal.
- Gaps inside cards: 10px. Between cards: 10px to 12px.
- Inputs and selects: 32px tall, 7px to 8px radius.
- Segmented controls: 9px to 10px outer radius, 3px inner padding, active segment white with a small shadow.
- Toggles: 34px by 20px, accent when on.

## Layout
Three layouts, set in File > Settings > Layout. All three keep every area: preview canvas, tools, module rail, top bar with module tabs and Export, bottom info bar.

- **Canvas first** (default): preview on the left, tools column on the right, rail on the far right.
- **Module sidebar**: modules as a vertical list on the left. The rail becomes a horizontal tab row across the top of the tools column.
- **Guided steps**: the rail becomes a numbered tab row. One group of tools shows at a time, with Back and Next at the bottom of the tools column.

Image Studio keeps its own layout in all three choices.

## Components
- **Section card**: heading row (title, optional muted hint, chevron), body. Looks decide the card treatment (see Looks).
- **Rail tile**: icon above a label, 10px text. Active tile gets the module accent fill (Soft light, Dark studio) or an accent underline (Compact flat).
- **Primary button**: module accent fill, white text. Secondary: card background with a line border.
- **Segmented control**: for one-of-few choices (Single / Scroll, Step & repeat / N-up).
- **Info bar**: bottom strip, 40px tall. Shows finished pieces, pieces per sheet, copies to print and the sheet size.
- **Settings window**: modal, 680px wide, 14px radius. Layout and Appearance option cards, each with a preview. Cancel, Confirm and live preview.

## Accessibility and input
- Text contrast meets WCAG AA in each look for body text and controls.
- Touch: larger tap targets with `@media (pointer:coarse)`.
- Every control is reachable from the keyboard. Escape closes dialogs and cancels Settings.

## Open items
- Image Studio has not been brought under the look and layout system.
- The floating toolbar from mock-up 1 (canvas first) is not built.
- Font choice is the system stack. A brand typeface has not been chosen.
