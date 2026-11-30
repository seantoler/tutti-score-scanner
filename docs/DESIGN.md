# Design: the scanner uses Tutti Studio's design system

The scanner looks and behaves exactly like Tutti Studio, so it can become a module there without a redesign.

## Where the rules come from

| What | Master copy | The scanner's copy |
| --- | --- | --- |
| Colors, spacing, sizes, fonts (CSS variables) | tutti-studio `static/css/site.css`, "Design values" | `app/css/tutti-design.css`, made by `npm run sync-design` |
| Light, dark and system themes | site.css "Themes", the `#theme-marker` element | the same marker in `app/index.html`, set by `app/js/theme.js` |
| Buttons, chips, cards, toasts, question dialogs, the switch, form fields | site.css (sections and rules listed in `tools/sync-design.mjs`) | `app/css/tutti-design.css` |
| Fonts: Besley 600 for titles, Libre Franklin for everything else | tutti-studio `static/fonts/` | `app/fonts/`, copied unchanged with their licenses |
| Sun and moon icons (Lucide) | tutti-studio `templates/icons/` | `app/icons/` |
| Why each rule is the way it is | tutti-studio `docs/DECISIONS.md` | (read it there) |
| Screen layouts | Doop canvas "Tutti Score Scanner" | built only once a frame is approved |

`tutti-design.css` is never edited by hand. When Tutti Studio's look changes, run `npm run sync-design` (with tutti-studio checked out beside this folder) and commit the result; `npm run check-design` says whether the copy still matches.

## The rules the scanner follows (from Tutti Studio)

- **Three kinds of button** (DECISIONS.md "Three kinds of button"): **filled** (a plain `<button>`) for the one main action in an area; **outlined** (`.button-quiet`, `.chip`) for what opens a menu, holds a choice or starts work; **bare** (`.button-link`, icons, menu items, tabs) for navigation and icons. One filled button per area. A delete's main button is red (`.danger-button`). Round shapes mean "this starts something"; everything else has the 4px radius.
- **Questions** (DECISIONS.md "Questions before a change"): every "Are you sure?" uses the one question dialog. The action button comes first, Cancel last and outlined, with the keyboard on Cancel; on a phone they stack full width. Escape and Cancel close it; a click outside does nothing. The keyboard goes back to the button that opened it.
- **Messages** (DECISIONS.md "Messages in the top bar" and "The message card", step 1.71): every message is a row in one card that floats over the page and never moves it, at the window's foot on a phone. The card is the paper's surface with a 1px edge: no shadow and no colored stripe. Each row starts with a small sign (✓, ⓘ, or a red ! for an error). Successes fade after 5 seconds; information and errors stay until their muted ×. At most three rows. The scanner never puts a message as a line inside the page.
- **Theme** (DECISIONS.md "Theme picker"): Light, Dark or System; the sun or moon button shows the other theme at once.
- **Colors:** text is at least 4.5:1 on every ground. The "review" amber (`--color-review-mark`) is for small signs only, never words.
- **Touch:** anything pressed is at least 44px on a touch screen (`--tap-target`).
- **Words:** American English; plain words; a button names what it does ("Save PDF", not "OK").
- **Styling** (Tutti Studio CLAUDE.md "Styling"): only Tutti's CSS variables; a new size or color becomes a variable first (in `app/css/scanner.css`); no `style=""`; JavaScript never sets a color or a fixed size. Every scanner rule sits inside `.score-scanner`, so it can't change a Tutti page around it.

## Doop's token names and Tutti Studio's

The Doop canvas "Tutti 1.53 layouts" names its tokens differently (`--color-felt`, `--color-paper`…). Code always uses Tutti Studio's names. They match like this; the one difference is brass in the light theme, where Tutti Studio darkened Doop's `#8a6a1c` to `#6b5216` so brass words reach 4.5:1 (step 1.21).

| Doop | Tutti Studio (code) |
| --- | --- |
| `--color-paper` | `--color-background` |
| `--color-sheet` | `--color-surface` |
| `--color-binding` | `--color-bar` |
| `--color-ink` | `--color-text` |
| `--color-pencil` | `--color-text-muted` |
| `--color-bar-pencil` | `--color-bar-text-muted` |
| `--color-staff-line` | `--color-border` |
| `--color-faint-line` | `--color-divider` |
| `--color-outline-b` | `--color-control-border` |
| `--color-hover` | `--color-hover` |
| `--color-felt` / `--color-on-felt` / `--color-felt-tint` | `--color-accent` / `--color-accent-text` / `--color-accent-tint` |
| `--color-brass` / `--color-brass-tint` | `--color-brass` (darker in light) / `--color-brass-tint` |
| `--color-red-pencil` / `--color-red-pencil-fill` / `--color-on-red` | `--color-error` / `--color-record-fill` / `--color-on-record` |
| `--color-review-mark` | `--color-review-mark` |
| `--font-ui` | `--font-body` |
| `--font-title` | `--font-title` |
