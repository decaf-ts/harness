# Proposals

- **P1 minimal and local:** restyle the existing `changes` component and keep the bottom preview. Smallest diff; cannot give the inline list of diffs, side by side per file or line comments without growing a 985-line component. Rejected: does not meet the screenshots.
- **P2 at the boundary (chosen):** new child components composed by `changes`; the existing diff component gains an embedded mode; missing data and actions become routes of the git plugin; cross-plugin needs become two small core contracts. Reuses folds, colours, redaction and rendered views; medium blast radius, testable per component.
- **P3 structural:** a new shared diff-review panel in core, used by git and gen-ui. Removes duplication only if a second consumer wants the same panel; none does. Rejected: larger diff and a wider public API.
