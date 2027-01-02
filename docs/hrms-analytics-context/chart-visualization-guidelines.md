# Chart guidelines

For the designer and the developer. Colours are in [design-system.md](design-system.md#chart-colours-new).

## 1. Choosing the chart

| The question | Chart | Not |
|---|---|---|
| How much is it now? | Figure card | A chart with one bar |
| How does it change over time? | Line. Area for one series that starts at 0 | Bars for more than 24 periods |
| Two counts per month | Grouped bars | Two axes |
| Which department is highest? | Horizontal bars, sorted | A donut with 10 slices |
| How is a whole split, up to 6 parts? | Donut with the numbers next to it | A 3D or exploded pie |
| How is a whole split over time? | Stacked bars | Many donuts |
| How are values spread? | Histogram with sensible steps | A line |
| Is there a pattern by weekday? | Heatmap | 7 lines |
| How many are at each stage? | Funnel-style horizontal bars | A funnel shape, where the area misleads |
| What is likely next? | Line with a range | A line without a range |

**Pie charts:** the brief asks for pies in four places. Use the donut of the *Reports* page for all of them, so there is one style. The total stands in the middle, and name, number and percentage in a list next to it. When close values matter or there are more than 6 parts, use sorted bars.

**Never:** two different scales on one chart, 3D, colour used only as decoration, or a cut-off axis for bars.

## 2. Size

| | Phone | From 1024 px |
|---|---|---|
| Normal chart area | 220 px high | 280 px high |
| Main forecast chart | 280 px | 380 px |
| Donut | 144 px across | 160 px across |
| Horizontal bars | 32 px per row; at most 10 rows, then "Show all" | 32 px per row |
| Heatmap cell | At least 24 × 24 px, scrolls sideways | At least 28 × 28 px |

## 3. Parts of a chart card

1. Icon, title, and a menu with *View as table* and *Download CSV*.
2. One line that says what is counted and for when: "People present ÷ people expected · 1–30 Dec".
3. A legend, only for two or more series, above the plot, in the same order as the data.
4. The plot.
5. A note when something limits it: "Uses each person's current department."

### Axes, lines and labels

- Bars and areas start at 0. Lines may start higher; then the lowest value is written on the axis. Attendance % uses 0–100, or a narrower range with a note.
- At most 5 light horizontal lines and no vertical ones. Text is 12 px `muted`.
- 4 to 8 dates on the axis, never slanted: "Jan", "Feb" or "5 Jan".
- Units are in the title line, not on every label.
- Write a value directly on a mark only for the last point, the highest bar, or when there are 6 bars or fewer.
- Text is never in the colour of its series; a coloured dot next to it carries the link.

### Marks

- Lines 2 px, straight between points. **Do not smooth them:** a curve suggests values that were not measured.
- Bars at most 40 px wide, 4 px round corners at the end only, 2 px of white between touching parts.
- A missing day is a **gap** in the line, not 0. Weekends and holidays are left out of daily attendance.

## 4. Behaviour

| Action | What happens |
|---|---|
| Hover over a line chart | A thin vertical line and one tooltip with every series at that date |
| Hover over a bar, slice or cell | Tooltip; the other marks fade a little |
| Touch | The first tap shows the tooltip with a button when there is something to open |
| Keyboard | Tab goes to the chart, arrow keys move between points, Enter opens |
| Click a legend item | Shows or hides that series. The last one cannot be hidden |

**Tooltip:** white, thin border, soft shadow, 12 px. The date or group in bold, then name and value. Shares show both numbers: "88% · 211 of 240 people".

**Colours stay with their thing.** If "Sick leave" is orange, it is orange on every screen, also after a filter removes the other types.

## 5. Loading, empty and error

| State | Looks like |
|---|---|
| First load | A grey block in the shape of the chart, inside the card with its real title |
| Filter changed | The old chart at half strength, with a thin moving line at the top of the card |
| No data for this filter | Icon, "No leave in this period", and "Clear filters" |
| Group too small | "Hidden: fewer than 10 people. This protects their privacy." |
| No previous period | The figure without a change, never "+100%" |
| Not available yet | "This needs recruitment data, which the HRMS does not have yet." |
| Error | "This chart could not be loaded." and "Try again". The other cards keep working |
| Data is old | "Last updated yesterday, 02:10" in amber |

## 6. Forecast charts

Past and future must be told apart without colour.

| Part | Style |
|---|---|
| Actual | Solid line, 2 px, `#0a2735` (ink) |
| Forecast | Dashed line (6 px on, 4 px off), 2 px, `#3a6fb5` |
| 80% range | Filled `#3a6fb5` at 20% strength, no outline |
| 95% range | Filled `#3a6fb5` at 9% strength, no outline |
| Where the forecast starts | Thin vertical grey line named "Forecast starts", with the date |
| Forecast area | A very light `page` background from that line on |
| Already planned (joining dates, approved leave) | Small hollow diamonds on the forecast line |
| Your scenario | Dashed line with long steps (12 px on, 6 px off), 2 px, `#d97706`, named at its end |
| Earlier forecast, when comparing with actual | Thin dotted grey line |

- The forecast line begins at the last actual point, so there is no gap.
- Names stand at the end of the lines: *Actual*, *Forecast*, *Your scenario*.
- The legend includes the range: "Likely range (8 of 10 cases)" and "Wider range (19 of 20 cases)".
- The tooltip gives a sentence: "April 2027 · about 219 people · likely between 212 and 226".
- Show at least as much past as future.
- Rounded numbers: people as whole numbers, percentages without decimals.
- With *Low* accuracy, an amber line above the chart says so. The range is never hidden to make it look better.
- A scenario never has a range, because it is not a prediction.

## 7. Accessibility

- Every chart has *View as table* with the same numbers.
- Every chart has a short description for screen readers: "Line chart. Headcount rose from 180 in January to 214 in December 2026."
- Contrast: 4.5:1 for text and 3:1 for lines and bars against the background.
- Never colour alone: also names, dashes, order or icons. Check each chart in grey.
- Touch areas are at least 44 px, also when the mark is smaller.
- New results after a filter change are announced politely: "Updated. 214 people."

## 8. Check before a chart is done

1. Can someone read the main message in five seconds?
2. Does the figure match the same figure elsewhere in the app?
3. Is it clear who is counted, and for when?
4. Does it work with 1, 6 and 40 departments, with long names, and with zeros?
5. Does it work at 390 px, by keyboard, and in grey?
6. Have all states in section 5 been designed?
