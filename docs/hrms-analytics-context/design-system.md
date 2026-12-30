# Design system

What the app already uses. New screens must look like part of it. Values come from `app/globals.css` and the existing pages; the parts marked **New** are proposals for charts.

## 1. Colours

### Base

| Name in code | Hex | Used for |
|---|---|---|
| `ink` | `#0a2735` | Text, headings, sidebar, active tab |
| `ink-soft` | `#16384a` | Hover on dark areas |
| `brand` | `#3a5a8c` | Buttons, links, active items, focus ring |
| `brand-dark` | `#2e4a75` | Hover on buttons |
| `brand-light` | `#9db8e0` | Accents on dark areas only |
| `brand-tint` | `#e8eef7` | Icon tiles, selected rows |
| `page` | `#f4f6f8` | Page background, empty track of a bar |
| `line` | `#e5e7eb` | Borders and dividers |
| `muted` | `#4b5563` | Secondary text |
| white | `#ffffff` | Cards |

### States

Always with an icon or words, never colour alone.

| Meaning | Background | Text | Bar or dot |
|---|---|---|---|
| Good, present, done | emerald-50 `#ecfdf5` | emerald-800 `#006045` | emerald-500 `#00bc7d` |
| Needs attention, waiting | amber-50 `#fffbeb` | amber-800 `#973c00` | amber-500 `#fe9a00` |
| Problem, absent, error | red-50 `#fef2f2` | red-700 `#c10007` | red-500 `#fb2c36` |
| On leave | violet-50 `#f5f3ff` | violet-700 `#7008e7` | violet-500 `#8e51ff` |
| Work from home | sky-50 `#f0f9ff` | sky-700 `#0069a8` | sky-500 `#00a6f4` |
| Neutral, not decided | `page` | `muted` | gray-400 `#99a1af` |

### Chart colours (New)

**Groups without an order**, such as leave types. Always in this order, never repeated:

| # | Hex | Name |
|---|---|---|
| 1 | `#3a6fb5` | Blue, close to the brand |
| 2 | `#d97706` | Orange |
| 3 | `#0f9f8f` | Teal |
| 4 | `#8b5cf6` | Violet |
| 5 | `#e0527a` | Pink |
| 6 | `#6b9b1e` | Green |
| Other | `#99a1af` | Grey, for "Other" and "Not recorded" |

These six were tested on white with a script: neighbours stay apart for people with colour blindness and for full colour vision, and each has at least 3:1 contrast. **Do not change one without testing the set again.** The brand colour `#3a5a8c` itself is too grey to be told apart in a chart, so slot 1 is a little stronger.

**Amounts**, such as a heatmap, from low to high: `#e8eef7`, `#c9d8ee`, `#9db8e0`, `#6b86b3`, `#3a5a8c`, `#2e4a75`. The app already uses these shades for departments.

**One series only** (headcount, attendance): `#3a5a8c`.

**Forecast:** see [chart-visualization-guidelines.md](chart-visualization-guidelines.md#6-forecast-charts).

## 2. Type

Font: **Plus Jakarta Sans** for everything. Numbers in cards and tables use figures of equal width (`tabular-nums`).

| Use | Size and weight |
|---|---|
| Page title | 20 px on phones, 24 px from 640 px, semibold |
| Line above or below the title | 13–14 px, `muted` |
| Card title | 15 px semibold |
| Large figure in a card | 28 px semibold, tight line height |
| Body, table cells | 14 px |
| Labels, buttons | 13–14 px, medium or semibold |
| Small notes, chart axes | 12 px, `muted` |
| Smallest allowed | 11 px, only for sidebar group names and badges |

## 3. Spacing and layout

- Base step 4 px. Between cards 20 px; inside a card 16 px on phones, 20 px from 640 px.
- Page sides: 16 px on phones, 24 px from 640 px, 32 px from 1024 px.
- Content is at most 1920 px wide.
- Sidebar: 240 px, and 288 px on very large screens. A slide-out menu below 1024 px. Top bar: 56 px.
- **Card rows:** 2 per row on phones, 4 per row from 1280 px.
- **Chart grid:** 1 column, then 2 from 1024 px, or 3 from 1280 px with a wide card taking two.

### Screen widths

| Name | From | Typical |
|---|---|---|
| (none) | 0 | Phone, design at 390 px |
| `sm` | 640 px | Large phone |
| `md` | 768 px | Tablet, design at 820 px |
| `lg` | 1024 px | Laptop. The sidebar is always visible |
| `xl` | 1280 px | Desktop, design at 1440 px |
| `3xl` | 1800 px | Large monitor |

## 4. Shapes

| Item | Value |
|---|---|
| Card | White, 1 px `line` border, 16 px corners, **no shadow** |
| Inner box, field, small tile | 12 px corners |
| Buttons, chips, filters | Fully round |
| Shadow | Only for things above the page: menus, dialogs, tooltips |
| Focus | 2 px `brand` outline, 2 px away, on everything that can be used by keyboard |

## 5. Patterns to reuse

**Page header:** a 48 px dark tile with a white icon, the group name in small text, the title, one line of description. Actions on the right, below it on phones.

**Card header:** a 36 px tinted tile with an icon, the title, and on the right a count, a menu or a link, with a thin line below.

**Figure card:** icon tile and label, then the large figure, then one line of explanation. Optionally a thin bar with a percentage. An amber border when it needs attention.

**Buttons:** main is `brand` with white text, 36 px high, fully round. Secondary is white with a `line` border. Dangerous is red. One main button per area.

**Tabs:** a white pill bar where the active tab is `ink` with white text (Employees), or underlined tabs (Performance). Use the **underlined** kind for the analytics screens, because there are up to seven.

**Dialog:** centred, 16 px corners, dark see-through background. **Side panel:** from the right, at most 672 px wide. Use it for details behind a chart.

**Tables:** `line` dividers, 14 px text, numbers aligned right, header in small `muted` text. On phones each row becomes a small card, or the table scrolls sideways inside its card.

**Empty box:** dashed border, icon tile, one short sentence, and a button when there is something to do.

**Loading:** grey blocks with a soft moving light, in the shape of the page, so nothing jumps.

**Messages:** short text next to the button that caused it: green for done, red for a problem.

## 6. Icons

Lucide, line style, 16 to 20 px, 24 px in the page tile.

| For | Icon |
|---|---|
| Analytics | `BarChart2` (used today) |
| Forecasting | `TrendingUp` is used by Performance; propose `LineChart` |
| Workforce, attendance, leave | `Users`, `Timer`, `CalendarOff` |
| Recruitment, payroll, performance | `UserPlus`, `DollarSign`, `TrendingUp` |
| Insight, warning | `Lightbulb`, `AlertTriangle` |
| Export, filters, table view | `Download`, `SlidersHorizontal`, `Table` |

## 7. Motion

Short and calm: 200 ms for menus and panels. Charts may draw once when they first appear, in at most 400 ms, and not again after a filter change. Nothing moves when the person has asked their system for less motion.

## 8. Light and dark

Only light exists. **Do not design a dark mode** for these modules alone. Use the names above rather than fixed values, so that a dark mode can come later.

## 9. Words

Simple English and short sentences. "People", not "resources"; "left", not "terminated". Say what happened and what to do next. Numbers follow the Indian style used in the app (`1,24,000`), and dates follow the person's own setting.
