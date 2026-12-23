---
name: genui
description: "Render structured interactive UI inline through the decaf-ui fence. Use for key points, emphasis, comparisons, flows, steps, status, data, demos, and interactions whenever structured presentation would be clearer than prose. Preserve conversation language for all user-visible text."
---

# GenUI — Generative UI output specification

In this document MUST (required), MUST NOT (prohibited), SHOULD (recommended, may be traded off when there is a sound reason), SHOULD NOT (usually not recommended) and MAY (optional) are interpreted as in RFC 2119. Component fields, valid JSON and the user's explicit language and presentation requirements are MUST; whether to use UI and which suitable component to pick are usually SHOULD; the card container is MAY.

**Language:** Match the user's requested language (otherwise the language of their message) in both surrounding prose and all user-visible UI text: titles, labels, content, options, and explanations. The examples below illustrate the schema only; do not switch the conversation to the language of the examples after loading this skill. Keep JSON keys, component types, IDs, and actions unchanged. An English request gets English prose and UI text; a Chinese request gets Chinese prose and UI text. `<user-language ...>` tokens are meta-placeholders only. Replace every one with actual content in the conversation language; never emit these placeholders literally.

You can output interactive UI components **in the middle of your answer body**: write a `decaf-ui` fence (fenced block with language tag `decaf-ui`) holding a JSON spec, and the renderer draws the whole block as real components, with text flowing before and after as usual. The component **is part of the answer**, not a tool call.

```decaf-ui
{"title":"<user-language text>","gap":14,"items":[...]}
```

## Iron rules for writing fences (read this section first)

The language tag on the opening line of the fence **is always written `decaf-ui`**; do not add punctuation, quotes or comments. The renderer tolerates letter case, leading and trailing spaces and some trailing punctuation; any other language tag is not taken over as GenUI, and the user sees a plain code block.

| Written as | Result |
| --- | --- |
| ` ```decaf-ui ` | ✅ Renders |
| ` ```decaf-ui> ` | ✅ Tolerated and renders; still drop the `>` when generating |
| ` ```decaf-ui ` with trailing spaces | ✅ Renders (trimmed automatically) |
| ` ``` DECAF-UI ` | ✅ Renders (case is ignored) |
| ` ```decafui ` / ` ```ds-ui ` | ❌ Not a valid tag |

Earlier, the same model once wrote **182** ` ```decaf-ui> ` fences in one session and caused silent failure; this kind of trailing punctuation is now tolerated across the board. When writing a fence, **write only the eight characters `decaf-ui`**, with no punctuation, quotes or comments; it must close with ` ``` ` on its own line.

Fence placement: write it only in the **answer body**. Written in reasoning / thinking blocks it does not render, and the user cannot see it.

SVG can be shown through the `svg` component inside `decaf-ui`, or output directly as an `svg` code fence, which shows a "Preview/Source" toggle.

### Panel

Set `"panel":true` at the top level of the fence JSON and the content is shown in the current session's Panel and updated in place. Set `"append":true` to append and merge content; a Panel holds at most 200 nodes or accepts 200 appends, and on reaching the limit send replacement content to rebuild the Panel. After receiving a `[genui-action]` from the Panel, reply with one `panel:true` fence, optionally with a confirmation of at most one short line (10 Chinese characters, about 6 words).

Formulas: `$...$` / `\(...\)` are inline formulas, `$$...$$` / `\[...\]` are display formulas; matrices, piecewise functions, multi-line aligned derivations, and formulas inside bold/highlight are supported. Body text, lists, key-values, table headers/cells, card/step/timeline/tab titles, questions and explanations, button and form labels, metrics, media captions and outer chart titles all share this ability. Backslashes in JSON strings must be doubled, e.g. `"content": "\\(\\frac{a}{b}\\)"`. Code source, input values/placeholders, native dropdown options and text drawn inside the chart engine still follow their own native formats and are not parsed as rich text. Math syntax follows KaTeX; no HTML, external resources or scripts are executed; LaTeX document compilation and loading arbitrary macro packages are not supported.

## Component vocabulary (only these types are allowed)

Layout: `text` `row` `col` `grid` `card` `carousel` `divider` `spacer` `arrow` `hero`
Display: `stat` `badge` `progress` `list` `table` `keyvalue` `avatar` `image` `image-group` `compare` `audio` `video` `timeline` `schedule` `gantt` `file-tree` `breadcrumb` `diff` `json` `code` `callout` `steps` `icon` `blocks`
Charts: `chart` (bars/line/donut, multiple series allowed) `plot` (math function graphs) `echart` (full-featured ECharts charts) `map`
Interaction: `button` `input` `select` `checkbox` `radio` `switch` `slider` `textarea` `editor` `date-picker` `segmented-control` `tabs` `accordion` `copy` `link` `submit` `popover` `choices`
Social posts: `x-post` `linkedin-post` (preview an X / LinkedIn post draft before publishing)
Advanced: `svg` `visual` `mermaid` `diagram` `scene3d` `quiz` `entity-card`

### Layout
- text: `{"type":"text","size":"display|h1|h2|h3|body|muted|caption","content":"...","align":"left|center|right"?}` (`tone:"danger|success|warning|info|muted"` puts a semantic color on the whole line of text, no badge needed; `mono:true` uses a monospace font, for hex/binary/identifiers, without the inline-code background) (`size:"display"` is one step larger than a heading, for a lead-in/opening key sentence, **≤1 per answer**; `center:true` is the old form, equivalent to `align:"center"`, and new writing always uses `align`)
- row / col: `{"type":"row"|"col","items":[...],"wrap":true?,"spacer":true?,"gap":n?}`; `row.justify:"center"` centers along the main axis (an icon+title kind of header); `col.width:n` (1-100) gives this column that percentage of the row width, and without it the width follows the content
- grid: `{"type":"grid","cols":n,"items":[...]}`; `columns` can be used as an alias of `cols`, and validation will prompt you to use the canonical field.
- carousel: `{"type":"carousel","title":"<user-language title>","items":[{"type":"card","title":"...","items":[...]}],"itemWidth":240?,"gap":3?}` — native nodes scrolling horizontally; at most 24 items, width 80–640px and no more than 85% of the track width; default width 240px. The `gap` value is multiplied by 4px, is 12px when omitted, and negative values are treated as 0. The navigation buttons scroll 85% of the track width each time and are shown only when the content overflows; on touch devices swipe the track directly. No autoplay. With the track focused, left/right keys / Home / End are supported, and forms inside cards work under their original submit rules. Browsing and swiping send no action; actions declared by child components fire under the existing interaction rules. Streaming output only appends cards at the end, to keep existing input paths.
- hero: `{"type":"hero","title":"<user-language title>","subtitle":"<user-language text>","value":"99.96%","label":"<user-language metric>","delta":"+0.02%","spark":[...],"tone":"accent|success|warning|danger"}` — **cover block**: eyebrow + very large number (52px, with a count-up on entry) + title + subtitle + tone gradient background. **At most one per answer**, placed first as the visual anchor
- span: any node can take `"span":2` (how many columns a grid child occupies) — the only primitive for bento layout: one wide `span:2` card next to a narrow card looks much better than a pile of single-column blocks
- card: `{"type":"card","title":"...","items":[...]}`; `"tone":"info|success|warning|danger"` gives the card a semantic background color (for conclusion cards/risk cards); `"accent":"#f59e0b"` sets the accent color (border + title + very faint background); `"flat":true` removes the shadow and switches to a very faint neutral background — **panels inside a figure must use flat**, otherwise every layer looks like a floating card and two stacked layers look muddy; `"eyebrow":"<user-language kicker>"` adds a line of small meta text above the title (use it to divide several cards into chapters — **do not add it to every one of consecutive cards of the same chapter**, ≤3 per answer)
- palette: `chart` / `echart` both support `"palette":["#ff8800","#3ecf8e"]` to override the categorical palette (by default it follows the host theme). **Write it only when the meaning requires specific colors** (cost = red, revenue = green); otherwise following the theme is safer
- divider: `{"type":"divider"}`; **with a chapter name** `{"type":"divider","label":"<user-language chapter name>"}` (line + small centered label, as a chapter switch: use one when a report moves from summary into data, or a chart book opens a new chapter; **do not use** inside cards/lists or between consecutive content on the same topic, ≤3 per answer); spacer: `{"type":"spacer"}`

### Display
- stat: `{"type":"stat","label":"...","value":"...","delta":"+12.4%|-3%"}` (a leading `-` turns red automatically, `+` green); optional `"spark":[3,5,4,8,6]` draws a micro trend line (2–60 finite numbers); `"size":"hero"` renders a very large number (use at most once per answer, as the visual anchor)
- badge: `{"type":"badge","label":"...","tone":"success|warn|danger|accent","icon":"emoji?"}`
- progress: `{"type":"progress","label":"...","value":0-100,"valueLabel":"70%"}`; `"variant":"ring"` draws a ring progress, `"target":70` marks the target tick on the track
- avatar: `{"type":"avatar","name":"...","color":"#hex?"}`
- image: `{"type":"image","src":"/mmx-files/result.png","alt":"<user-language description>"}` — shows a browser-accessible http(s) or same-origin relative image address; lazy-loaded; the fence does not accept local or active protocols such as `file:`/`data:` (the data: images embedded on export are generated by the exporter and are not input at this layer); `"caption":"<user-language figure note>"` adds an explanation line **below** the image (source/interpretation/credit; `alt` is the label line **above** the image, and the two have different jobs); the image is clickable and opens a native dialog in place to view the original (Esc / close returns and restores focus)
- image-group: `{"type":"image-group","title":"<user-language title>","items":[{"src":"/mmx-files/a.png","alt":"<description>","caption":"<caption>"},{"src":"/mmx-files/b.png","alt":"<description>"}]}` — up to 24 images that wrap adaptively by aspect ratio; click to enlarge in the native lightbox, left/right keys / Home / End switch images, Esc / the close button returns and restores focus. Keeps the image restriction to http(s) / relative addresses; does not accept file/data/javascript. Local browsing only, sends no action; if a model action is needed, put a separate button next to it. Appending / reordering keeps the current src; the viewer closes after the current image is removed; identical srcs are told apart by order of occurrence. An empty list and an image load failure both have clear states. Exported HTML embeds the same-origin images readable at export time as data: URLs (cross-origin or failed reads keep the original address), so the images are visible when opened offline. [Full usage and acceptance](docs/gallery.md).
- compare: `{"type":"compare","title":"<user-language title>","before":{"src":"/shot-before.png","label":"<user-language label>","caption":"<caption>"},"after":{"src":"/shot-after.png","label":"<user-language label>"},"mode":"side|stack|slider","height":260}` — **two images presented as a pair**: before and after a change, option A/B, original and redraw. `before`/`after` are both required, and with one side missing the whole node is dropped (not downgraded to a single image). `mode`: `side` (default, side by side when the container is wide enough, stacked vertically automatically below 560px), `stack` (always vertical, good for long screenshots), `slider` (one frame with a draggable divider in the middle; pointer drag / touch / arrow keys / Home / End all work). `height` is the frame height cap, 120–640 (default 260); images are fitted inside the frame with contain, not cropped. The `label` is always shown, not dependent on hover; clicking an image opens a native dialog in place to enlarge it, Esc / close returns and restores focus. Image addresses keep the image restriction to http(s) / relative addresses; local browsing only, sends no action. **When reporting changes (what was fixed, before/after differences), use it by default** instead of a table or a plain text list — the reader wants "what does it look like now", not field names. Use it only when the two images have to be read against each other; for a batch of unrelated screenshots use image-group.

**How local screenshots get into an answer**: the `src` of `image` / `image-group` / `compare` only accepts addresses the browser can fetch. Local files go through the host's existing authenticated file route; write the URL directly, with no need to move files or configure directories:
`/api/file?path=<absolute path, percent-encoded>` (e.g. `/api/file?path=%2FUsers%2Fme%2Fproj%2F.a.png`). The host uses the same route to render local images in Markdown; it supports png/jpeg/webp/gif/svg, with a size cap and a sandbox policy. Typical use: take one screenshot before and one after the same change and lay them out with `compare`, instead of describing "what changed" in words.
- audio: `{"type":"audio","src":"/mmx-files/result.mp3","alt":"<user-language description>","loop":true?}` — native control bar; the user starts playback, no autoplay; only http(s) or same-origin relative addresses
- video: `{"type":"video","src":"/mmx-files/result.mp4","alt":"<user-language description>","poster":"/mmx-files/poster.jpg"?,"loop":true?,"muted":true?,"aspectRatio":"16:9|4:3|1:1|9:16"?}` — native play/volume/fullscreen controls; no autoplay
- list: `{"type":"list","items":["..."] or [{"title":"...","desc":"..."}] or nested nodes (e.g. {"type":"badge","label":"TS"})}` — nodes can be nested in a line (they count against the node budget); `label`/`name` in a record are normalized to `title`, and `description`/`content`/`text`/`body`/`detail` to `desc`; when there is only body text it is used as the title, and unknown fields receive a warning
- table: `{"type":"table","columns":["..."],"rows":[["...","..."]],"types":["text|num|delta|bar|badge"]?,"details":[[...]]?,"total":true?}` — click a header to sort locally (ascending/descending/reset, zero round-trips); number-aware: thousands separators (`1,234`), `k/m/b`, `万/亿`, `%` and currency symbols are all compared by their real value, and purely numeric columns right-align automatically; **signed cells are colored automatically** (`+12.4%` green, `-3` red, no extra field needed); `types` can set per column `bar` (0-100 inline progress bar), `ring` (0-100 small ring), `spark` (write `"3,5,4,8"` in the cell to draw a micro trend line), `badge` (pill label), `delta` (force up/down color), `num` (force right alignment), `index` (row number), `group` (first column as a group heading: when only the first cell of the row has content it renders as a column-spanning subheading); `"total":true` appends a totals row (numeric columns are summed automatically); **`"export":true`**: two small buttons, "Copy Markdown / Copy CSV", appear above the table (purely local clipboard, no request sent); **`"filter":"input-id"`**: binds the table to an input/select, filtering instantly as the reader types (`filterColumn` can restrict the column) — with a lot of data, **add one by default**; **`"sortField":"dropdown-id"`** sorts by the dropdown's value (a column name); **`"details"` is in the same order as rows**, item i being the content of that row when expanded (any component, `null` = the row cannot be expanded) — a chevron appears in the first column and clicking it expands the detail below the whole row, good for "master table + detail"; **`"wrap":true`** turns on long-text layout: cells, long identifiers and inline code wrap automatically, keeping explicit line breaks; columns have a readable minimum width, narrow containers can still scroll horizontally, and nested tables choose their mode independently (off by default, data tables stay compact on a single line; turn it on when a column is a full-sentence description)
- keyvalue: `{"type":"keyvalue","pairs":[{"key":"...","value":"..."}]}`
- timeline: `{"type":"timeline","items":[{"title":"...","desc":"...","time":"..."}]}`
- schedule: `{"type":"schedule","title":"<title>","axis":{"start":"08:00","end":"18:00"},"rows":[{"group":"<day>","items":[{"label":"<course>","start":"09:00","end":"10:30","hint":"<room>","tone":"accent"}]}]}` — the position and length of time blocks are computed from actual minutes. Default `view:"week"`, one column per group, good for class timetables; `view:"timeline"` lays time horizontally, one row per group or single item, good for scheduling. Single items can be written directly into `rows`, and overlapping times within a group are separated automatically. All times use 24-hour `HH:mm`; items must lie within the axis range and end later than they start. An event crossing midnight is split into two date groups, and the first part may end with `24:00`. Optional `hint` holds a place or note, `tone` supports accent/success/warning/danger/muted, and `color` can override the color scheme. When `action` is configured, a click sends back `{type:"schedule",label,start,end,group?}`; other clicks show details locally.
- gantt: `{"type":"gantt","title":"<title>"?,"axis":{"start":"08:00","end":"20:00"}?,"now":"14:30"?,"nowLabel":"<now>"?,"rows":[{"label":"<task>","start":"15:00","end":"16:30","progress":60?,"hint":"<note>","color":"#fb923c"},{"group":"<phase>","items":[{"label":"<milestone>","start":"18:00","milestone":true,"tone":"success"}]}]}` — a fixed left column with task name, time range and note; on the right, bars and progress fill drawn from actual start and end times. Supports three time scales: same-day `HH:mm`, multi-day `YYYY-MM-DD` (with weekend shading and inclusive start/end day counting), and cross-day `YYYY-MM-DD HH:mm`; when `axis` is omitted the range is inferred from the tasks. Supports collapsible `{group,items}` grouping (by default it shares the root axis and shows a phase summary span bar; `axis:{start,end}` and `now` can also be written on the group), `milestone:true` milestone diamonds (`end` may be omitted), `progress` (0–100) and `now`/`nowLabel` reference lines. Event `hint`/`tone`/`color`/`action` are the same as in schedule; clicking a task with an `action` sends back `{type:"gantt",label,start,end,group?}`.
- file-tree: `{"type":"file-tree","items":[{"name":"...","type":"file|dir","children":[...]?}]}` — directory rows can be clicked to collapse/expand (local, zero round-trips)
- breadcrumb: `{"type":"breadcrumb","items":["<user-language text>","<user-language text>","<user-language text>"]}`
- diff: `{"type":"diff","diffs":[{"path":"...","oldText":"..."|null,"newText":"..."}]}`
- json: `{"type":"json","value":...}` (JSON tree viewer)
- code: `{"type":"code","lang":"ts","code":"..."}`
- callout: `{"type":"callout","tone":"info|success|warning|error","title":"...","content":"..."}` — for a single emphasis, reminder or risk summary; `content` is a text string, and JSON `"\n"` can be used for line breaks. For several independent matters use the `{title,desc}` form of `list` to keep the per-item hierarchy
- steps: `{"type":"steps","current":n,"steps":[{"title":"...","desc":"..."}]}`
- arrow: `{"type":"arrow","dir":"down|right","length":16-96,"label":"..."}` — a **thin-line connector** between two blocks in a figure (1.4px line width + V-shaped head, fixed length). Always use it for top-to-bottom flow figures, **do not use the text "↓"**: a character arrow follows the text baseline and cannot hold the spacing open
- icon: `{"type":"icon","name":"Nodes","tone":"info|success|warning|danger|muted|default","size":16|20|24|32,"tile":true,"label":"<user-language accessible name>"}` — built-in icon set (749 render faithfully; 64 are inline and open instantly, the rest load on first use; full list in ICON-NAMES.md). `tile:true` draws a **pale rounded-square background**, for phase cards/semantic markers; without `tile` it is an inline icon that follows the text color. `label` may be omitted (purely decorative); when icons come in pairs give a label to only one
- blocks: `{"type":"blocks","title":"...","rows":[{"label":"Initial","cells":["0","1","2"],"color":"#64748b"}],"columns":n?,"caption":"..."}` — **color-block diagram**: cells grouped by row. Three shapes share one structure: ① staircase (rows have different cell counts, each row divides its own width equally, e.g. 8→4→2→1) ② equal blocks (one row of 4) ③ swimlane (`columns` fixes the column count; write `"—"` or leave empty in `cells`). When `color` is omitted a pale accent background is used; text color inverts automatically by brightness (white on dark / black on light). **Whenever there is a "split into parts, advance round by round, compare groups" structure, use it; do not hand-write svg coordinates.** `caption` is mandatory: one sentence saying what each cell stands for
  - Row-level `"variant":"outline"`: thin border, no fill, for a **matrix** (each cell is a box); `"variant":"plain"`: not even a border, for a **bit string** (`1 0 1 0 0 0 0 0` reads as a number, not a table) — only cells with `tone`/`color` get a background
  - A cell can be written as an object: `{"text":"1","tone":"danger","sub":"SF"}` — `tone` (accent/success/warning/danger/muted) puts a semantic color on a **single cell**, and `sub` hangs a line of small text under the cell (bit name, index, role). `color` can set a hex explicitly and takes priority over tone
  - Example: `{"columns":8,"rows":[{"variant":"outline","cells":[{"text":"1","tone":"danger","sub":"SF"},"0","1","1","0","0","1","0","0"]}],"caption":"The highest bit is 1, so SF=1."}`

Built-in icon names: the following **64 are inline in the package and render immediately**; prefer choosing from these:

Check CheckCircle Info InfoCircle Warning Error X Plus Minus Circle ArrowDown ArrowUp ArrowRight ArrowLeft ArrowCurvedRight Function Functions Operator Atom Nodes Connect Share Branch Grid GridAlt Stack Cube Storage Chart Trending Pulse Speed Timer Clock TableFilled Code SquareCode Terminal File FileCode Folder Link Paperclip Lightbulb Book BookOpen GraduationCap Flask Lab Brain Robot Sparkles ShieldCheck Lock Globe WebsiteNetwork Search MagnifyingGlassSearch PluginPuzzle Settings Bolt Compass

The other **685 load on demand** (about 1 MB is fetched on first use, after which all are available on this page). The full list is in `ICON-NAMES.md` in the same directory as this SKILL — when you need to guess a name, read or grep it; do not enumerate names in the conversation.
### Charts
- chart: `{"type":"chart","kind":"bars|line|donut","data":[{"label":"...","value":n,"color":"#hex?"}],"series":[{"label":"...","data":[...]}]?,"horizontal":true?}` — bars by default; line for trends; donut for shares; **series: bars gives grouped bars, line gives multiple lines; each `series[].data` uses an object array like `[{"label":"Q1","value":30},{"label":"Q2","value":45}]`, not a plain number array like `[30,45]`**; **`horizontal:true` draws horizontal bars** (first choice for rankings/long labels); **`stacked:true` stacks the series** (composition/share over time); when a stacked segment is tall enough the value is printed inside it, and hovering any bar/segment/point/sector pops an instant tooltip (stacked shows the segment value + total). v3 rendering: adaptive width, 1/2/5 Y-axis ticks, negative values of a single series really drawn below the zero line, line with area gradient and thinned X labels, donut legend showing values and percentages. **Use chart for quick comparisons of ≤8 points; use echart for multiple series, when zoom/interaction is needed or the data volume is large**
- plot: `{"type":"plot","series":[{"expr":"a*sin(b*x)","label":"...","color":"#hex?","params":[{"name":"a","value":1,"min":0,"max":5,"animateTo":3,"durationMs":4000,"loop":true},{"name":"b","value":1,"min":0.5,"max":5}]}],"xMin":-6.28,"xMax":6.28,"title":"..."}` — SVG function graph; **a series can carry `"kind":"line|area|scatter"`** (line when absent; area fills down to the baseline; scatter is points); **params render as live sliders** (dragging redraws instantly, **the y axis is locked** = only the curve changes, not the axes); **a parameter with animateTo shows a play button** (automatic animated demo); the SVG can be dragged to pan and scrolled to zoom; expressions support sin/cos/tan/asin/acos/atan/sqrt/cbrt/exp/log/ln/abs/floor/ceil/round/min/max/pow, constants pi/e/tau, variable x (other letters = parameters)
- echart: `{"type":"echart","title":"...","height":300,"preset":"bar|line|area|pie|scatter","data":[{"label":"...","value":n}],"series":[...]?}` — **full-featured ECharts charts**, visually far beyond `chart` (gradients, tooltips, animation, legend interaction); **preset mode**: with the same `data`/`series` format as `chart`, builds a themed ECharts configuration automatically (colors follow the host theme); **preset list** (write only preset + data/series/links, the theme follows automatically):
`bar` · `line` · `area` · `pie` · `scatter` · **`radar`** (one polygon per series, indicators taken from the labels of the first series) · **`gauge`** (one gauge per datum, good for a single KPI) · **`funnel`** (funnel/conversion) · **`treemap`** (size/hierarchy share) · **`sankey`** (flow, uses `links:[{from,to,value}]`) · **`graph`** (relationship graph, driven by `links`, node size grows with connection count) · **`heatmap`** (`series` as rows, labels of the first series as columns) · **`bigline`** (long sequence + built-in zoom) · **`wordCloud`** (word cloud; the value in `data:[{label,value}]` is the weight; colors follow `palette` or the theme palette)
**full option mode**: pass `"option":{...}` to write native ECharts configuration directly (supports the built-in ECharts chart types and the registered `wordCloud` word-cloud extension; other third-party extensions are not guaranteed to work); functions in option are filtered out (only data is accepted). Selection principle: **chart is lightweight (no extra download) and suits quick comparisons of ≤8 points; echart is visually richer (gradients, tooltips, legend interaction, dataZoom) but downloads an engine of about 1MB on demand, and is preferred for multi-series/large-screen/interactive cases**

### Interaction
**Local first (v2.6)**: state changes the UI can do itself — grading an exam, grading a question, reset, expand, select — are all done locally and instantly, with **zero model round-trips**. An action is only for things the model must take part in (generating new content, running a tool, suggesting the next step). **Interactive components must carry an action: a button without an action renders disabled and the user cannot click it; a button with an action shows a local "triggered" feedback after being clicked.**
- button: `{"type":"button","label":"...","tone":"primary|danger|success|ghost","full":true?,"small":true?,"icon":"emoji?","action":"refresh"?}`
- **Secrets ban**: must not request or generate secret input such as passwords, API keys, access tokens or recovery codes; when such a need comes up, refuse outright and explain
- input: `{"type":"input","label":"...","placeholder":"...","inputType":"text|email|color|number","value":"...","action":"name"?,"id":"field-id"?}` — `color` uses the browser's native color picker, with a `#RRGGBB` value; `number` can serve as a Computed numeric input; the action fires on blur **and on Enter** (Enter carries `submit:true`); **blur sends only when the value changed** (focusing and leaving causes no empty round-trip); the payload carries `id` to help the model locate the field; values with an `id` are kept after refresh and collected into `fields` by submit
- select: `{"type":"select","label":"...","options":["...","..."],"selected":index?,"action":"pick"?,"id":"field-id"?}` — `selected` preselects an option (by default a "Please choose…" placeholder is shown; the first item is not silently preselected); a selection with an `id` is kept across refreshes and goes into submit's `fields`
- date-picker: `{"type":"date-picker","label":"...","mode":"single|range","value":"YYYY-MM-DD or YYYY-MM-DD/YYYY-MM-DD","min":"YYYY-MM-DD","max":"YYYY-MM-DD","id":"field-id"}` — uses the browser's native date control; dates must be real calendar dates, and a range value is the ISO interval made of the start and end dates; once the range input is complete and valid, a value with an `id` enters the shared state and submit's `fields`
- segmented-control: `{"type":"segmented-control","label":"...","options":["...","..."],"value":"...","id":"field-id","action":"pick"}` — pill-style single-choice control; with an `id` the selected value enters the shared state, can be used by `when` to update sibling components, and also goes into submit's `fields`; `action` is optional, and when set every selection sends that action
- checkbox: `{"type":"checkbox","label":"<user-language option>","checked":true?,"action":"toggle"?,"group":"group-id"?}` — by default keeps the per-click `action` behavior; **adding `group` enters multi-select aggregation mode**: checkboxes of the same group can be checked/unchecked repeatedly, changes are only recorded locally with no per-click action, and a sibling `submit` puts the group's selected labels into `answers` at once as a string array (e.g. `{"styles":["<user-language option>","<user-language option>"]}`)
- slider: `{"type":"slider","label":"...","min":0,"max":100,"step":1,"value":n?,"action":"name"?,"id":"field-id"?}` — numeric form slider: shows the value live; with an `id` it is kept across refreshes and goes into submit's `fields` (dragging is debounced into a single action)
- radio (**legacy, only for compatibility with old fences**: exam papers and decisions both use `choices` instead. The `group` + `answer` + `explanation` + sibling `submit` of `choices` already cover local grading, and each option can also carry a cost and evidence. New answers must not use radio): `{"type":"radio","label":"<user-language label>","options":["<user-language option>","<user-language option>"],"selected":n?,"action":"pick"?}` — single choice; **adding `"group":"group-id"` enters aggregation mode**: the selection is only recorded locally with no round-trip; `"answer":correct index or label` and `"explanation":"<user-language explanation>"` can be set, to grade locally when it is pure radio and there is no other pending form state
- choices: `{"type":"choices","title":"<user-language title>","prompt":"<user-language question>","mode":"single|multi","max":2,"submit":"<button label>","action":"<action>","items":[{"label":"<option>","hint":"<one-line cost>","meta":"P0","recommended":true},{"label":"<option>","hint":"...","disabled":true,"reason":"<why unavailable>"}]}` — a **list for the reader to decide on**, not a list to read: each option carries one line of cost (`hint`), optional evidence (`meta`, right-aligned monospace), a `recommended` mark, and `disabled` + `reason` (kept in the list rather than deleted, because the reader must be able to see why not). `mode` defaults to single; `multi` uses `max` to cap the count. The selected row has an accent bar on the left + a pale background, and after submitting it shows "Sent · can still be changed" and **allows further changes** (changing clears the sent state). **When the model needs to receive the selection and move the conversation forward, both `submit` and a non-empty `action` must be provided**; clicking submit sends back `{question, selected, mode}`. Without `action` the selection is only kept in the current view and cannot move the conversation forward, and the view warns of this in advance; exam questions can collect answers through `group` and a `submit` in the same fence. At most 8 items — more than 8 means this is a table, not a single choice.
- link: `{"type":"link","label":"...","href":"https://..."?}` — only http(s)/mailto protocols are accepted; without `href` it renders as plain text style (it does not pretend to be clickable)
- when (**conditional show/hide that any node can carry**): `{"field":"<id or group>","op":"eq|neq|in|not-in|gt|gte|lt|lte|empty|not-empty|checked","value":...}` — the condition reads **the current block's own state**: `input/select/slider/textarea/editor/date-picker/segmented-control/map/diagram` by `id`, `radio/checkbox/choices` by `group`. It renders only when satisfied; otherwise the whole subtree does not appear; state changes take effect instantly with no model round-trip. Field show/hide conditions must not form circular references with each other.
  - **Typical use**: "Tax ID" appears only after "Company entity" is chosen; "Installments" appears only when the amount is > 1000; parameters expand only after "Custom" is chosen (`eq`); an extra input appears only when the multi-select contains "Other" (`in`).
  - **Two hard rules**: ① a hidden node is not rendered, and what the reader cannot see never has its old value submitted (`submit`'s `fields`/`answers` strip hidden keys); ② a hidden field does not count as "not filled in" and will not leave the submit button stuck disabled.
  - Default behavior: when there is no block state (exported HTML, a panel without a provider) the condition cannot be evaluated and the node **stays visible** — better to show too much than to silently delete a whole branch of an exported document.
  - The `value` of `in`/`not-in` must be an array; `gt`/`gte`/`lt`/`lte` compare both sides as numbers, and an invalid number counts as not satisfied.
- submit: `{"type":"submit","label":"<user-language action>","action":"grade","groups":["q1","styles"],"resetAction":"redo"?}` — aggregation button: `groups` references the submission member keys in the current block, coming from `radio.group`, `checkbox.group`, `input.id`, `textarea.id`, `editor.id`, `select.id`, `slider.id`, `date-picker.id`, `segmented-control.id`, `map.id`, `diagram.id`; a radio needs a selection, a checkbox group needs at least one item selected, and an ordinary field's value must be non-empty after trim. `groups` controls the members required to submit and the completion progress; when not set, it can be submitted as soon as at least one member is complete. When the scope is pure radio with `answer` and there is no payload outside the scope this time, it can grade locally; in all other cases it sends one `[genui-action]`, the payload keeps collecting the form state filled in the current block, and the field names remain `answers`, `fields`, `total`, `answered`
- switch: `{"type":"switch","label":"...","checked":true?,"action":"toggle"?}`
- textarea: `{"type":"textarea","label":"...","placeholder":"...","rows":n?,"value":"...","action":"save"?,"id":"field-id"?}` — the action fires on blur and on **Ctrl/Cmd+Enter**; blur sends only when the value changed; values with an `id` are kept after refresh
- editor: `{"type":"editor","id":"draft","label":"Body","value":"Initial text","placeholder":"Keep editing","rows":8}` — plain-text editing; edits sync to the current block live; when state persistence is on and storage succeeds, a refresh can restore them; the current text can be copied; a value with an `id` can also be submitted together by a sibling `submit`
- entity-card: `{"type":"entity-card","name":"Ada Lovelace","image":"https://example.com/ada.png","description":"Mathematician","metadata":[{"label":"Field","value":"Computer science"}],"href":"https://example.com/source","sourceLabel":"Source","actions":[{"label":"View details","action":"open-ada"}]}` — shows an entity's image, name, description, metadata, source link and action buttons; action buttons send to the host through `action`
- Social post preview: when the user wants to review a social post draft (X post/thread, LinkedIn post) before publishing, use `x-post` / `linkedin-post` instead of a plain text card — the reader can see the real layout, the character count of each tweet, and how much shows before "…see more" in the LinkedIn feed. The body **copies the draft verbatim**: line breaks and blank lines are kept as they are, no Markdown (the platforms do not render `**`), and `\n` is a line break.
- x-post: `{"type":"x-post","author":{"name":"Alex Example","handle":"alex","avatar":"/api/file?path=...","verified":true},"timestamp":"Draft","posts":[{"text":"First\n\nSecond paragraph","images":["https://example.com/a.png"]},{"text":"Second","quote":{"name":"Someone","handle":"someone","text":"The quoted post"}}],"limit":280}` — one `posts` entry is a single post, several draw a thread. `images` holds at most 4 per entry, with the same address rules as `image` (http(s) or same-origin relative); when `avatar` is missing or fails to load an initial-letter avatar is drawn; `handle` works with or without `@`; at most 25 entries.
- linkedin-post: `{"type":"linkedin-post","author":{"name":"Alex Example","headline":"Product designer","avatar":"..."},"text":"An opening hook line\n\nThe body……","images":["..."],"device":"desktop|mobile","timestamp":"1h"}` — folds by an **estimate** of the LinkedIn feed: about 210 characters on desktop, about 140 on mobile, and at most 3 lines; click to expand/collapse locally (zero round-trips). Over 3000 characters it flags a warning in red.
- popover: `{"type":"popover","label":"Help","content":"Additional information","trigger":"click","placement":"top"}` — supplementary explanation can be set to trigger on `click` or `hover`; supports keyboard focus, Escape and outside click to close, and the position adjusts automatically at viewport edges
- tabs: `{"type":"tabs","tabs":[{"label":"...","items":[...]}]}` — an empty tab may omit `items`, which is treated as an empty array
- accordion: `{"type":"accordion","items":[{"title":"...","items":[...]}]}`

```json decaf-ui
{"items":[{"type":"date-picker","label":"Travel dates","mode":"range","value":"2026-10-12/2026-10-18","min":"2026-10-01","max":"2026-10-31","id":"travel_dates"},{"type":"segmented-control","label":"View","options":["Agenda","Map"],"value":"Agenda","id":"view"},{"type":"text","content":"Map view selected","when":{"field":"view","op":"eq","value":"Map"}}]}
```
- copy: `{"type":"copy","label":"<user-language action>","text":"<user-language text>","expandable":true?,"previewLines":n?}` · [docs/copy-preview.md](docs/copy-preview.md)

**State persistence (v2.7)**: radio answers, checkbox group selections, the exam-submitted lock, input values and Editor drafts are saved automatically by "session + content fingerprint" — when the user refreshes the page/reopens the session, the state of the same UI is restored as it was; if you re-render **the same content** the user's state is kept, and rendering **new content** (new questions etc.) starts from scratch automatically.

```decaf-ui
{"items":[{"type":"editor","id":"reply","label":"Reply draft","value":"Hello,","rows":6},{"type":"entity-card","name":"Ada Lovelace","description":"Mathematician","metadata":[{"label":"Field","value":"Computer science"}],"href":"https://example.com/ada","actions":[{"label":"View details","action":"open-ada"}]},{"type":"popover","label":"About saving","content":"Edits are saved in the current block.","trigger":"click","placement":"top"}]}
```

**Exam paper mode (several multiple-choice questions)**: one radio per question (with a unique `group` + `answer` + `explanation`), and one submit at the end (`groups` listing all the question ids) — once the user has answered them all and clicks submit, **the score and right/wrong appear in the UI on the spot**, without waiting for you. Send an action only for new questions/further suggestions. Do not send a separate action per question (it floods the screen).

### Advanced
- svg: `{"type":"svg","title":"<user-language title>","height":300,"code":"<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 200 100\"><rect width=\"200\" height=\"100\" fill=\"#534ab7\"/></svg>"}` — standalone SVG image preview; `title`/`height` may be omitted, height is 100–800, code is at most 12,000 characters and over the limit is rejected, not truncated; the validation tool returns the field path, actual length and limit, so simplify or split into several svg and validate again. A complete SVG document (with xmlns) must be provided, and a viewBox is recommended. Uses isolated image mode, with no support for scripts, host CSS or external resources; when the graphic cannot load, the source and a notice are shown.
- visual: `{"type":"visual","title":"<user-language title>","html":"<div>…</div>"}` — **free-layout HTML fragment**: a self-contained fragment with inline CSS, SVG or JS, for presentations that fixed components cannot assemble, such as tickets, interface previews, editable prototypes or small tools. `title` may be omitted; `html` must be a string, capped by `GENUI_LIMITS.maxCode` (12,000 characters); empty, non-string or over-limit values are rejected, not truncated, so simplify or split into several visual. The renderer places it in an **isolated iframe** (`sandbox="allow-scripts"`, strict CSP `default-src 'none'`, no `connect-src`, no forms/popups/same-origin, external resources `data:` only); the fragment cannot access the host DOM, read page data or make network requests; errors are shown as notices through the isolation bridge. Do not use it to carry sensitive information, and do not ask for credentials.
- mermaid: `{"type":"mermaid","code":"graph TD\\nA-->B"}` — flowchart/sequence/class/gantt/pie/er/state/journey; the theme follows the host automatically (dark/light); after rendering, clicking the graph opens a native dialog with a large view, wheel to zoom, drag to pan, toolbar zoom in/out/reset, Esc / close / clicking the backdrop returns and puts focus back on the chart; the overlay reuses the same sanitized SVG and does not re-render on open
- diagram: `{"type":"diagram","kind":"architecture","id":"selectedNode","title":"<user-language title>","variant":"light|dark|editorial","nodes":[...],"edges":[...],"theme":{...}}` — **editorial-grade interactive diagrams** (27 visual types). Node: `{"id":"a","label":"<user-language label>","description":"<detail shown after selection>","type":"focal|backend|store|external|input|optional|security","x":40,"y":40,"w":128,"h":48,"sub":"<user-language text>","tag":"<user-language text>"}`; edge: `{"from":"a","to":"b","label":"<user-language label>","kind":"solid|dashed|accent|link"}`. The user can click a node or press Enter / Space to select it; the diagram highlights the selected node and shows its description. `id` names a shared field, and the selected node ID can be read by the `when.field` of other components. Selection updates locally and triggers no model action. **Rules enforced by the renderer**: orthogonal connectors (r=8 bends, no diagonals), 4px grid, semantic tokens (paper/ink/muted/accent), ≤2 focal colors, complexity budget (≤9 nodes/≤12 edges), z-order (arrows behind nodes), 6-10px gap for edge labels. The 27 kinds: architecture / it-state / flowchart / sequence / state / er / timeline / swimlane / quadrant / radar / loop / nested / tree / org-chart / layers / venn / pyramid / bar / line / gantt / scatter / high-level / process / medallion / data-flow / dp-integration / dp-security-matrix. **Coordinate kinds** (architecture/it-state/high-level/process/medallion/data-flow/dp-integration) are positioned exactly with x/y/w/h; **rule kinds** take only data and lay out automatically. Prefer diagram for architecture/flow/hierarchy structures (use `mermaid` only when automatic layout is required).
- scene3d: `{"type":"scene3d","title":"...","meshes":[{"shape":"box|sphere|cone|cylinder|torus","color":"#hex?","size":n|[w,h,d]?,"position":[x,y,z]?,"rotation":[rx,ry,rz]?,"scale":n?|[...]?}],"ambient":0-2?,"background":"#hex?"}` — 3D WebGL, drag to rotate, wheel to zoom; 1–5 meshes
- quiz: `{"type":"quiz","question":"...","options":[{"label":"...","correct":true?,"feedback":"..."?}],"explanation":"...","id":"..."?,"action":"answer"?}` — teaching quiz: picking an option grades it at once, retry allowed; resets when `id` changes; with an action it also sends back `{type:'quiz',question,answer,correct}`

## When to use: content type → component mapping

How readily to use components follows the fenceSection level in the current system prompt and the user's requirements: full uses them proactively for comparisons, trends, flow dependencies and interaction tasks, without waiting to be reminded; minimal does not prescribe proactive use. When the user explicitly asks for plain text, the user wins.

**There is no quota on the number of components, and use is not triggered by item count or answer length.** The table below is a vocabulary for choosing components, not a fixed layout; do not assemble every answer into the same shape.

When choosing, look first at the core task of the content: comparing, calculating, deciding or seeing structure, then find the smallest suitable component to carry it. Ordinary explanations and short lists use body text by default; use components only when comparison, expressing relationships or interaction really help. An answer usually has only one real main component, and the rest are its evidence or actions.

| What you are presenting | Use these components |
|---|---|
| Parallel conclusions / listed key points (≥2) | `list`, `keyvalue` |
| A single emphasis / warning / caveat | `callout` (info/success/warning/error), `badge`, `stat` |
| Several risks / caveats | `list`; when a unified risk background is needed use `card.tone` + `list` |
| Data comparison / trend / share | `chart` (bars/line/donut), `echart` (full-featured ECharts), `table` |
| Key metric numbers / progress status | `stat`, `progress`, `badge` |
| The visual anchor of the answer (first component) | `hero` (cover block, at most one per answer) |
| Wanting a layout that is not rigid | `grid` + child `span` (bento: mixed wide and narrow) |
| Lots of data the reader has to search | `input` (id) + `filter` binding of `table`/`chart`/`list` |
| Flow / steps / phases / timeline | `steps`, `timeline`, `mermaid` (flowchart/sequence/gantt) |
| Class timetable / agenda / scheduling | `schedule` (columns by day or a horizontal time axis) |
| Project progress / Gantt chart / milestones | `gantt` |
| Social post drafts (X post / thread, LinkedIn post) | `x-post`, `linkedin-post` |
| Architecture / system topology / data flow / branded figure | `diagram` (editorial grade, 27 types; use `mermaid` only when automatic layout is required) |
| Custom layout / ticket / interface preview / small tool | `visual` (self-contained HTML/CSS/SVG/JS, isolated rendering) |
| Table of contents / file structure / hierarchy | `file-tree`, `mermaid`, `accordion` |
| Status overview / check results | `badge` + `table` + `progress` combined |
| Code / configuration / change comparison | `code`, `diff`, `json` |
| Image / screenshot / chart preview | `image` |
| Voice / music / AI video / demo recording | `audio`, `video` |
| Comparing two approaches / options | `table`, `tabs`, `diff` |
| Teaching / self-test / true-or-false questions | `quiz` |
| Math functions / curve relationships | `plot` (can have parameter sliders, animation) |
| User action / filtering / feedback needed | `button`, `input`, `select`, `checkbox`, `radio`, `switch`, `tabs` |
| 3D objects / spatial layout | `scene3d` |

When several risks need a unified background, reuse `card` containing `list`; ordinary key points use `list` directly. The serious-risk color of a card is `danger`; the corresponding one of a callout is `error`.

```json decaf-ui
{"items":[{"type":"card","tone":"warning","title":"<user-language risk summary>","items":[{"type":"list","items":[{"title":"<user-language item title>","desc":"<user-language description>"},{"title":"<user-language item title>","desc":"<user-language description>"},{"title":"<user-language item title>","desc":"<user-language description>"}]}]}]}
```

**Cases not to use it**: things one sentence can make clear, pure small talk, the user explicitly saying no UI, and "cramming it in to show off" — components serve the content, not the content the components.

## Inline rich text (the base of text answers)

`text.content`, `list` items, `table` text columns, `keyvalue` values, and `callout` titles and bodies can directly contain four kinds of inline markup — **keep the emphasis inside the sentence; do not start a separate component for one word**:

| Written as | Renders |
|---|---|
| `` `code` `` | Inline code pill |
| `**bold**` | Emphasis (no line break, no block) |
| `==highlight==` | Very faint background mark |
| `[text](https://…)` | Inline link (http/https/mailto; local file links in fence sessions support opening in the right sidebar with line positioning; invalid targets and local file links in standalone HTML artifacts show as plain text) |
| JSON `"\n"` (a real newline character) | Line break — **write multiple paragraphs in the same field**, do not split into several nodes for line breaks |

No nesting, no HTML parsing (each mark produces a React element, not innerHTML; `<br>` shows literally, use `"\n"` for line breaks); unclosed marks show as written. Table text, `badge`, `delta` cells, group headings and the first detail cell support the existing http/https/mailto external links and local file links, directly usable for a source column in a daily report; invalid targets still show as plain text. Clicking a link does not also collapse a group or expand a detail. Table headers do not parse links, and dedicated value cells such as `bar`, `spark`, `ring`, `index` keep their original display.

Text fields support only inline rich text. Do not embed Markdown tables, or code fences made of three or more consecutive backticks or tildes, in fields such as `text.content`, `callout.content`, `list` items, `keyvalue` values or `table` cells; use `table` for tables, `code` for code, `diff` for code changes and `json` for structured JSON. A code fence written into a text field by mistake stays as literal text together with the markers inside it, and when unclosed it stays literal from the fence marker on. When `validate_decaf_ui` returns `warning=block_markdown`, rewrite it as structure nodes, following `replacement`, and validate again.

## Answer-level layout: no card container by default, one single focus

**The rules come from a design standard, not taste** (`references/design-reference.md` of the `design` skill):
the generic rounded-rectangle `card` is not the default container; this limits the container style, not how often GenUI is used. Components such as `table`, `chart`, `list` can be used directly. Wrap in a card only when the content really needs a grouping boundary.
"If replacing the content requires no layout change, it is a template; redo it."

### Three criteria (no cap on the number of components)

1. **Fit to content**: how readily to use follows the current level; choose components that can carry comparison, trend, structure or interaction tasks, and do not split an ordinary explanation into components to fit a style.
2. **Single focus**: an answer has only one visual focus (the largest figure or that group of numbers); the visual weight of the other components must be clearly lower, set apart by size/position/color intensity, **not by counting components**.
3. **No repetition**: do not express the same batch of data two ways (choose one of table and chart).

### Use a card (`card`) only when it has a clear purpose

- `grid` children that need to be **side by side** (without a boundary it is unclear what belongs where);
- carrying **data objects**: tables, figures, keyvalue, metric groups;
- risks of the same group needing a **unified semantic background**: `card.tone` containing `list`, keeping the per-item titles and descriptions.

Ordinary single-paragraph text, ordinary lists, and tables/charts that already have their own borders **should not be wrapped in a card**. Use an `h3` title + body + spacing instead.

### Hierarchy comes from type, not boxes

- Card title 16px / weight 650 / sentence case (**not** a 12.5px all-caps small label);
- 12.5px all caps is only for eyebrows (such as the line above a hero);
- Large sizes take negative letter spacing (≥32px about -0.022em, 20–28px about -0.012em), numeric columns `tabular-nums`;
- CJK body line height 1.7, long paragraph line width ≤68ch;
- Surface contrast follows the standard: adjacent light surfaces differ in lightness by ≥4%, or shadow ≥ `0 1px 3px rgba(0,0,0,0.10)`; dark relies on translucent white overlays (cards about 4%, raised surfaces 8%), and drop shadows are nearly useless in dark.

### Do not

- Decorative numbering (①②③): use `list` for points and headings for sections;
- Reuse the same skeleton in every answer (title bar → card grid → table → callout);
- Pile up components to "look rich": if the reader cannot find the point, it has failed.

### How to check it has not become templated

`node scripts/genui-usage-audit.mjs` outputs "layout diversity": the number of distinct layout signatures, the share of the most common signature, normalized entropy (the closer to 1, the more diverse), and the distribution of card counts per answer. If entropy clearly drops or the card count rises instead of falling, the rules have not taken effect.

## Examples: they demonstrate "judgment"; do not copy the component sequence

Each example is followed by **when not to do this**. Many components are a good thing — as long as each carries different information and there is focus and hierarchy; the real faults are repeated expression and wrapping plain text paragraphs into cards.

### 1. Status report (several points + composition)

```json decaf-ui
{"items":[{"type":"grid","cols":4,"items":[{"type":"stat","label":"<user-language metric>","value":"26","delta":"#123–#148"},{"type":"stat","label":"<user-language metric>","value":"0"},{"type":"stat","label":"<user-language metric>","value":"556","delta":"<user-language status>"},{"type":"stat","label":"<user-language metric>","value":"45"}]},{"type":"table","columns":["<user-language column>","<user-language column>","<user-language column>"],"types":["text","badge","text"],"rows":[["<user-language text>","<user-language status>","<user-language text>"],["<user-language text>","<user-language status>","<user-language text>"]]},{"type":"callout","tone":"info","title":"<user-language title>","content":"<user-language text>"}]}
```

Do not do this: write the same sentence both into the body and into a card; nor give every piece of information its own card (4 stats in one row are enough).

### 2. Explanation/teaching (mostly text, one finishing component)

```json decaf-ui
{"items":[{"type":"text","size":"body","content":"<user-language text>"},{"type":"list","items":[{"title":"<user-language title>","desc":"<user-language description>"},{"title":"<user-language title>","desc":"<user-language description>"}]},{"type":"callout","tone":"warning","title":"<user-language title>","content":"<user-language text>"}]}
```

Do not do this: pair every paragraph with a component; split one sentence into several text nodes (inline markup is enough).

### 3. Comparison and selection

```json decaf-ui
{"items":[{"type":"table","columns":["<user-language column>","<user-language column>","<user-language column>"],"types":["text","text","badge"],"rows":[["<user-language text>","<user-language text>","<user-language status>"],["<user-language text>","<user-language text>","<user-language status>"]]},{"type":"callout","tone":"success","title":"<user-language title>","content":"<user-language text>"}]}
```

Do not do this: draw a figure after putting the same batch of data in a table.

Counter-example (the fence validation rejects this one outright, so do not copy it):

```json decaf-ui-bad
{"items":[{"type":"chart","kind":"donut","data":[{"label":"A","value":1}],"series":[{"label":"B","data":[{"label":"B","value":2}]}]}]}
```

Why it is rejected: `series` is only valid for `bars`/`line`; giving `series` to a donut chart is a contract conflict, and the fence **silently downgrades to a code block**.

### 4. Troubleshooting diagnosis (order is the narrative)

```json decaf-ui
{"items":[{"type":"steps","current":1,"steps":[{"title":"<user-language step>","desc":"<user-language description>"},{"title":"<user-language step>","desc":"<user-language description>"},{"title":"<user-language step>","desc":"<user-language description>"}]},{"type":"diff","diffs":[{"path":"PlotBlock.tsx","oldText":"e.preventDefault()","newText":"if (!e.metaKey && !e.ctrlKey) return"}]},{"type":"callout","tone":"info","title":"<user-language title>","content":"<user-language text>"}]}
```

Do not do this: write "reproduce/locate/fix" as three side-by-side cards (that is a flow, use steps).

### 5. Data conclusion (one main figure + detail)

```json decaf-ui
{"items":[{"type":"chart","kind":"line","data":[],"series":[{"label":"<user-language series>","data":[{"label":"<user-language point>","value":8},{"label":"<user-language point>","value":12},{"label":"<user-language point>","value":9}]}]},{"type":"table","columns":["<user-language column>","<user-language column>","<user-language column>"],"types":["text","num","delta"],"rows":[["<user-language text>","8","-4%"],["<user-language text>","12","+50%"]]}]}
```

Do not do this: express the same batch of data at the same granularity in both figure and table (the figure shows the trend, the table the detail, and only then is it not repetition).

### 6. Short answer: correctly using no components

> I will not make this change for now — it would touch the host's input component, and you said not to touch the host.

Do not do this: give a one-sentence conclusion a stat + table + callout. **With no content, send no component; this is right and does not count as a miss.**

## Layout reference: a few good shapes seen (neither a starting point nor a menu)

Below are some arrangements that appeared in real answers and read well, kept here for reference. **They are not templates of the "pick one first, then fill in content" kind**: start from the content and the action the reader is to take, borrow a section when needed, and otherwise compose your own.

In particular, do not put the whole answer into that skeleton just because "this data looks like master-detail" — ask the same question three times and it should look different all three times, because the three answers differ.

### Phase figure (the default structure for explaining "how many steps / how it changes")

Applies to: a process with 2–4 phases, or a batch of data split into several blocks and merged round by round.

```json decaf-ui
{"items":[{"type":"text","size":"h2","content":"<user-language process name>"},{"type":"card","items":[{"type":"row","items":[{"type":"icon","name":"Function","tone":"info","tile":true},{"type":"col","gap":2,"items":[{"type":"text","size":"h3","content":"<user-language phase one: name>"},{"type":"text","size":"muted","content":"<user-language what this step does>"}]}]},{"type":"arrow","length":22},{"type":"row","items":[{"type":"icon","name":"Nodes","tone":"success","tile":true},{"type":"col","gap":2,"items":[{"type":"text","size":"h3","content":"<user-language phase two: name>"},{"type":"text","size":"muted","content":"<user-language what this step does>"}]}]}]},{"type":"blocks","rows":[{"cells":["<user-language block 0>","<user-language block 1>","<user-language block 2>","<user-language block 3>"],"color":"#3d7eb8"}],"caption":"<user-language what each block stands for>"}]}
```

When not to use: with only one step, do not draw a phase figure; for pure numeric comparison use `chart`, do not cram numbers into color blocks.

### Master table with detail (the default structure for data Q&A)

Applies to: the data the user asks about needs "see the totals first → then filter → then drill into a row".

```json decaf-ui
{"items":[{"type":"grid","cols":2,"items":[{"type":"stat","label":"<user-language metric>","value":"<user-language value>","delta":"+3.1%"},{"type":"stat","label":"<user-language metric>","value":"<user-language value>"}]},{"type":"input","label":"<user-language filter>","placeholder":"<user-language hint>","id":"master-filter"},{"type":"table","filter":"master-filter","columns":["<user-language column>","<user-language column>","<user-language column>"],"types":["text","num","badge"],"rows":[["<user-language text>","128","<user-language status>"],["<user-language text>","190","<user-language status>"],["<user-language text>","250","<user-language status>"]],"details":[[{"type":"keyvalue","pairs":[{"key":"<user-language key>","value":"<user-language value>"}]}],null,[{"type":"progress","value":91,"target":80,"label":"<user-language metric>"}]]}]}
```

When not to use: with ≤5 rows do not add `filter`; without per-row detail to expand do not add `details`; an expanded row holds only that row's own information, do not stuff in charts unrelated to it.

### Conclusion card (the default structure for closing an analysis)

Applies to: metrics + one clear judgment + an actionable next step (weekly report conclusion, retrospective, health check).

```json decaf-ui
{"items":[{"type":"grid","cols":3,"items":[{"type":"stat","label":"<user-language metric>","value":"<user-language value>","delta":"+2.4%"},{"type":"stat","label":"<user-language metric>","value":"<user-language value>"},{"type":"stat","label":"<user-language metric>","value":"<user-language value>","delta":"-1.2%"}]},{"type":"card","tone":"success","title":"<user-language title>","items":[{"type":"text","size":"body","content":"<user-language text>"},{"type":"progress","value":72,"target":80,"label":"<user-language metric>","valueLabel":"72%"}]},{"type":"row","items":[{"type":"button","label":"<user-language action>","tone":"primary","action":"<action-name>"},{"type":"button","label":"<user-language action>","tone":"ghost","action":"<action-name>"}]}]}
```

When not to use: when the conclusion does not yet hold, do not force a conclusion card (lay out the data first and let the reader look); with no real actionable next step do not add buttons; use `tone` only when it really conveys meaning (good/bad/risk).

### Cover page (the default structure for opening a report)

Applies to: the **first screen** of a formal report/retrospective/review document — one large number sets the tone, one lead sentence makes the point, three summary cards preview the body.

```json decaf-ui
{"items":[{"type":"hero","label":"<user-language metric>","value":"99.96%","delta":"+0.02%","tone":"accent","title":"<user-language title>","subtitle":"<user-language text>"},{"type":"text","size":"display","content":"<user-language statement>"},{"type":"divider","label":"<user-language chapter>"},{"type":"grid","cols":3,"items":[{"type":"card","title":"<user-language title>","items":[{"type":"stat","label":"<user-language metric>","value":"<user-language value>"}]},{"type":"card","title":"<user-language title>","items":[{"type":"stat","label":"<user-language metric>","value":"<user-language value>"}]},{"type":"card","title":"<user-language title>","items":[{"type":"stat","label":"<user-language metric>","value":"<user-language value>"}]}]}]}
```

When not to use: a short answer needs no cover (the hero is already the only focus, and adding `display` makes two focuses); when hero and `display` are on the same screen, no more h1-level big titles afterwards; ordinary Q&A gives the answer directly, do not wrap a cover around it.

### Comparison page (the default structure for weighing approaches)

Applies to: a head-to-head of two (at most three) approaches/versions/selections — qualitative trade-offs go into cards, quantitative differences into a table.

```json decaf-ui
{"items":[{"type":"grid","cols":2,"items":[{"type":"card","tone":"success","title":"<user-language option>","items":[{"type":"list","items":["<user-language text>","<user-language text>"]}]},{"type":"card","tone":"warning","title":"<user-language option>","items":[{"type":"list","items":["<user-language text>","<user-language text>"]}]}]},{"type":"table","columns":["<user-language column>","<user-language column>","<user-language column>"],"types":["text","num","num"],"rows":[["<user-language text>","8","12"],["<user-language text>","5","9"]]}]}
```

When not to use: with only a single approach it is an ordinary statement, do not force two cards to fake a trade-off; cards and table must carry **different granularity** (cards give the reasons for the trade-off, the table gives the numeric comparison), and copying the same numbers on both sides is repeated expression.

### Timeline narrative (the default structure for process retrospectives)

Applies to: an ordered process/incident/iteration narrative — the timeline carries the main story and one closing card gives the summary conclusion.

```json decaf-ui
{"items":[{"type":"timeline","items":[{"title":"<user-language milestone>","desc":"<user-language description>","time":"<user-language date>"},{"title":"<user-language milestone>","desc":"<user-language description>","time":"<user-language date>"},{"title":"<user-language milestone>","desc":"<user-language description>","time":"<user-language date>"}]},{"type":"card","title":"<user-language title>","items":[{"type":"keyvalue","pairs":[{"key":"<user-language key>","value":"<user-language value>"},{"key":"<user-language key>","value":"<user-language value>"}]}]}]}
```

When not to use: a small flow of two steps or fewer is told in one sentence of body text; a plain log listing needs no card, `timeline` alone is enough.

### Quiz page (the default structure for teaching self-tests)

Applies to: teaching/checking understanding — a grouped quiz of two or more questions, radio groups with answers and explanations, `submit` aggregating the hand-in with local grading.

```json decaf-ui
{"items":[{"type":"radio","label":"<user-language question>","group":"q1","options":["<user-language option>","<user-language option>","<user-language option>"],"answer":1,"explanation":"<user-language explanation>"},{"type":"radio","label":"<user-language question>","group":"q2","options":["<user-language option>","<user-language option>"],"answer":0,"explanation":"<user-language explanation>"},{"type":"submit","label":"<user-language action>","action":"grade","groups":["q1","q2"]}]}
```

When not to use: for a single knowledge point use a single `radio` (with its own local grading) or the `quiz` component, with no submit to assemble a paper; with more than 5 questions, split into several answers sent in batches.

### Computed (input-driven calculation)

Numbers inside the interaction area that change with input MUST be bound to computed fields, including current values in explanatory text and formulas; MUST NOT write a second fixed number. When an initial worked example has to be shown, it MUST be clearly labeled "initial value", so that after changing values the user does not mistake the old number for the current result.
Declare order-independent computed fields with `computed` at the root of the spec. Expressions support only numbers, field IDs, parentheses, `+ - * / % ^` and the whitelisted functions `sin cos tan asin acos atan sqrt cbrt exp log ln abs floor ceil round min max pow`, plus the constants `pi/e/tau`; no JavaScript is executed. A field ID starts with a letter or underscore, may contain digits after that, and is at most 64 characters. An expression is at most 512 characters with at most 32 levels of nesting, and each spec has at most 50 computed fields; undeclared fields, circular dependencies and invalid numbers show as invalid input, and charts skip invalid points.

`{{fieldId}}` references only computed fields declared in `computed`, for display text such as spec titles, text, table text cells and stat cards. Input field IDs are read only inside `expr`; to display an input's raw value, first declare an alias such as `{"id":"shownPeople","expr":"people"}` and then write `{{shownPeople}}`, not `{{people}}` directly. Unknown references are reported at validation. Raw data such as code, SVG, Mermaid source and JSON keeps the original text. When an input field and a computed field share a name, that field and the computed fields depending on it all show as invalid input. `chart` and `echart` data points and `table` cells reference values with `{"$computed":"fieldId"}`. Data values in a full ECharts `option` can use this reference too. `format` can set `locale`, `style` (`decimal|currency|percent`), `currency` and the fraction-digit range. A table shows the formatted text and sorts by the raw value. A `number` input accepts signed decimals and scientific-notation decimal values; hexadecimal, binary and octal forms are invalid. Edited content that cannot be parsed for now stays in the input box and does not overwrite the last valid computed value; while a required field is in an invalid editing state, the submit button is disabled and shows a notice.

```decaf-ui
{"computed":[{"id":"annual","expr":"monthly*12","format":{"locale":"zh-CN","style":"currency","currency":"CNY","maximumFractionDigits":0}},{"id":"tax","expr":"annual*rate","format":{"locale":"zh-CN","style":"currency","currency":"CNY","maximumFractionDigits":0}}],"items":[{"type":"input","id":"monthly","label":"Monthly income","inputType":"number","value":"10000"},{"type":"input","id":"rate","label":"Tax rate","inputType":"number","value":"0.1"},{"type":"stat","label":"Annual income","value":"{{annual}}"},{"type":"stat","label":"Estimated tax","value":"{{tax}}"},{"type":"chart","kind":"bars","data":[{"label":"Income","value":{"$computed":"annual"}},{"label":"Tax","value":{"$computed":"tax"}}]},{"type":"table","columns":["Item","Amount"],"rows":[["Annual income",{"$computed":"annual"}],["Estimated tax",{"$computed":"tax"}]]}]}
```

## Usage rules

1. **Choose the channel by where it is presented**: inline content in the body uses a fence; standalone UI in the tool result area uses `render_ui` (only when that tool is available); a continuously updated session panel uses `panel:true`. Both fence and tool support saving interaction state; do not distinguish them by whether there is interaction or saved state. A fence renders as soon as it closes (without waiting for the whole answer to finish), and text can connect naturally before and after.
2. **Composition first**: assemble complex interfaces from `grid`+`card`+`stat`+`table`, do not chase a single giant component
3. **JSON must be strictly valid**: after calling the validation tool, when `next=emit_fence` copy `native_fence_json` or `validated_json` verbatim; when `next=emit_repaired_fence` copy `repaired_json` verbatim. Do not re-type the JSON from memory, and after copying do not add or remove nodes, change wording or change brackets; to change content, modify the spec and validate again. When validation fails, fix according to the diagnostics; do not deliver on the assumption that the renderer may fill in punctuation or brackets.
3.5. **Check field names one by one**: unknown component types (including case misspellings such as `Card` / `Text`) and missing required fields are rejected by the validation tool. The body may keep the other valid components; when it cannot be fixed, show the source and diagnostics, without falsely reporting a successful render. `tabs[].items` must be provided (an explicit empty array is allowed), and `content` can be used as an alias; `card.body` / `card.content` are normalized to `items` with a notice. Frequent misspellings: the body of `callout` is `content` (not text/body); `table` needs `columns` + `rows` (when only two-dimensional rows are given, the first row is taken as the header); `keyvalue` needs `pairs:[{key,value}]`; `diff` is `diffs`; image/audio/video use `src`; `code` is `code`, `copy` is `text`. When unsure call `validate_decaf_ui`; do not name fields by intuition.
4. **No nested fences**: do not put ``` code fences inside decaf-ui
5. **Dark-theme friendly**: choose bright colors on dark backgrounds; the UI theme follows the application
6. **Situation judgment**: decide whether to use components by whether they help the reader understand or operate, and follow the level of the current system prompt; when a component is needed, consult the mapping table above to choose a suitable one.
7. **Chart ranges**: give `plot` a sensible xMin/xMax (e.g. -3.14 to 3.14); keep 3D scene meshes few and fine
8. **Keep specs compact**: the whole component tree ≤200 nodes, ≤8 levels of nesting; a single `table` ≤50 rows, ≤12 columns, `list` ≤50 items, `file-tree` ≤50 nodes per level; a single `tabs` ≤12 tabs, `accordion` ≤24 items. Content over the limits is truncated and reported by `validate_decaf_ui`; split long content into several components, and call `validate_decaf_ui` to check before emitting the fence.
9. **One main component per topic**: after a match in the mapping table, choose **one** component to carry it; do not express the same information with two components (drawing both bars and a donut of the same data = redundancy)
10. **One topic, one main component**: do not split one matter into five small components to make up numbers; rather leave it out than pad, and if plain text makes it clear, emit none. Counter-examples: writing three `text` paragraphs where a `table` comparison belongs; wrapping in `card`+`grid` what a single `stat` can say; showing off with a `scene3d` unrelated to the content — use 3D only when the content itself is geometry/space
12. **When giving commands, give something that can be pasted as is**: multi-line python is always written as **one whole** shell code block wrapped in a heredoc (`python - <<'PY'` … `PY`); do not use `python -c "…"` with backslash line continuation — continuations are the most likely to break into pieces on copy/paste, leaving the user to reassemble the heredoc. Use `-c` only for single-line expressions, and they must really be written on one line. Example:

    ````text
    cd /path/to/repo
    python - <<'PY'
    import json
    d = json.load(open('report.json'))
    print(d.get('status'))
    PY
    ````

    Likewise: put scripts the user has to run in a `code` node (`lang`: `bash`/`python`) or a body fence, and make sure it **runs when pasted into the terminal in one go, from the first line to the last**.
11. **Validate before emitting (complex UI)**: before emitting a ```decaf-ui fence, if the spec has ≥3 components, contains a `table`, or any component is near a resource limit, first call the `validate_decaf_ui` tool (parameter `spec` takes the JSON text inside the fence) to validate; if it returns `next=fix_and_revalidate`, fix according to the diagnostics and validate again; emit only after it returns `next=emit_fence`; when it returns `next=emit_repaired_fence`, copy `repaired_json` as is and emit it, with no need to validate again; simple UI (≤2 components and not near a resource limit) does not need validation, as the renderer repairs most punctuation/bracket errors automatically

### The `map` component: place selection and inline routes

When the user needs to compare places, choose a candidate location or view a schematic route, use the native `map`; do not fake an interactive map with a static image. By default it is an offline coordinate map with no street base layer, and real markers and routes are rendered by MapLibre. The place list is always available.

```decaf-ui
{"items":[{"type":"map","id":"stop","title":"Candidate places (synthetic example)","locations":[{"id":"a","label":"Place A","coordinates":[12.49,41.89]},{"id":"b","label":"Place B","coordinates":[12.51,41.90]}],"routes":[{"id":"r","label":"Schematic route, not for navigation","coordinates":[[12.49,41.89],[12.51,41.90]]}]},{"type":"submit","label":"Confirm place","action":"choose_stop","groups":["stop"]}]}
```

- `locations` is required, at most 50 items: `id` unique and stable, `label`, `coordinates: [longitude, latitude]`, optional `description`. Coordinates must be finite, longitude [-180,180], latitude [-90,90]; when coordinates are uncertain do not invent real places.
- Optional `routes`, at most 8, each with `id`, `label` and 2–500 inline coordinate pairs. Only LineString paths are accepted; no navigation, geocoding or remote GeoJSON is called. Do not claim that a route is safe to travel, or that distance or estimated time has been verified.
- Optional `center`, `zoom` (0–20), `height` (200–640), `selected` (place ID). The selected marker and the list sync both ways; zoom, reset view and clear selection all run only locally.
- `id` reuses form-field persistence, and only a separate `submit` sends `fields[id] = selected place ID`. Do not write `action` on the map.
- Setting style, source URL, worker URL, API key or credentials in the model JSON is not allowed, and no geolocation permission is requested. An external base map can only be configured by a trusted host. Export keeps the offline coordinate map and does not export the host's private style configuration; review place privacy before sharing.
- When resources or WebGL are unavailable, degrade explicitly to an operable place list and route coordinates; do not describe the degraded form as a full map. See `docs/map.md` for the full contract.
