# Translation of the generated UI skill

Changed: `plugins/gen-ui/skills/genui/SKILL.md`, Chinese to English. Frontmatter untouched (the description was already English).
Sample labels and titles inside examples translated too. No test or server code matches a Chinese phrase of the skill, so no test changed.

Counts, Chinese version / English version (scripted comparison):
- headings 35 / 35, same levels and order; code fences 20 / 20, same languages
- bullets 91 / 91, numbered rules 16 / 16, table lines 40 / 40; per section identical
- JSON fences parsing 18 / 18; 1 does not parse in either (the `[...]` placeholder example)
- links, node type names, JSON keys and standalone numbers: identical

Tests: `tests/unit/plugins/gen-ui` 13 suites, 163 passed; `tests/integration/server/genui-plugin-boot` 1 suite, 2 passed.
Tokens of this run: not available.

Flags:
- DECISION FLAGGED FOR REVIEW: kept `万/亿` (table number suffixes) vs translating them: they are literal values the sorter reads; only Chinese left.
- DECISION FLAGGED FOR REVIEW: "Chinese examples below ... do not switch to Chinese" now reads "The examples below ... do not switch to the language of the examples" vs literal: the examples are English now.
- DECISION FLAGGED FOR REVIEW: kept `zh-CN` and `CNY` in the Computed example vs `en-US`/`USD`: values of the example, not Chinese text.
- DECISION FLAGGED FOR REVIEW: ran the boot integration test, which starts an in-process server on a random port, vs skipping it under "no server": it is a test that reads the skill.

STATUS T: DONE
