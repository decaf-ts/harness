# Office document tools fixture inputs

Deterministic, tiny inputs used by the office plugin exit tests. They are valid
enough to be read as OOXML/PDF streams; the exit tests inject a fake
`OfficeSandboxRunner`, so the native engine never has to parse them.

| File | Family | Purpose |
|:--|:--|:--|
| `sample.docx` | text / Word | render + convert to `pdf`/`docx`/`odt`/`txt` |
| `sample.xlsx` | spreadsheet / Excel | render by sheet/range, convert to `pdf`/`xlsx`/`ods`/`csv`, recalculate to `xlsx`/`ods` |
| `sample.pptx` | presentation / PowerPoint | render + convert to `pdf`/`pptx`/`odp` |
| `sample.pdf` | pdf | render with the `poppler`/`libreoffice` selection rules |

Fixture contract for a fake runner:

- `render` → return `{ kind: "images", images: [{ png, width, height, page }],
  pageCount, dpi, missingFonts: [], renderer }`; PNG bytes must be at least a
  24-byte PNG signature + IHDR so dimensions can be read.
- `convert` → return `{ kind: "file", data, format, missingFonts: [] }`.
- `recalculate` → return `{ kind: "file", data, format, pageCount?, missingFonts: [] }`.

Do not add real Office documents here; keep this directory small and
license-clean.
