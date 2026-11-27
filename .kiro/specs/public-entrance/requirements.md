# Requirements: public-entrance

A wing is a folder. Its public entrance is its index file. Imports from outside the wing either use that entrance or go around it to another file of the wing. The public entry audit (`audit_public_entry` in `packages/hauntmap-mcp`) already finds both kinds. The wing panel of the inspector shows a file count and an expand control only. This change shows the audit result in the wing panel. `.kiro/steering/` applies, and `.kiro/specs/url-imports/` is the model for the shape of the change.

Terms. **Entrance of a wing**: the first existing file of `index.ts`, `index.tsx`, `index.js`, `index.jsx` directly in the wing folder, in the order the resolver tries them. **Go around**: a resolved local import from a file outside the folder to a file inside it that is not the entrance. **Use**: a resolved local import from outside to the entrance. A file is inside the folder when its module ID starts with the folder path and a slash, so `src/config-old` is not inside `src/config`, and a file in a nested folder is inside.

## 1. One rule

1.1 The rule that sorts imports into go around and use SHALL be one function in `src/analysis/graph/publicEntry.ts`, exported by `src/analysis/index.ts`. The audit tool of `packages/hauntmap-mcp` and the wing panel SHALL both call it. No second copy of the rule exists in `src/components`, `src/features` or `packages`.
1.2 The function SHALL give the same lists the audit gave before this change, for every input: the same rows, the same order (caller file, then line, then column), the same counts. `tests/kiro/public-entry-audit.test.ts` passes without an edit.
1.3 The names of the four index files SHALL be one constant, shared with the resolver. The resolver result for every specifier is unchanged.

## 2. The wing panel

2.1 WHEN the selected wing has an entrance THE SYSTEM SHALL show a section headed `Entrance` in the wing panel, under the module count and the expand control. A wing with no entrance, and the wing `(root)`, SHALL show nothing new.
2.2 The section SHALL name the entrance file and show two headings with their counts: `Go around the entrance (N)` and `Use the entrance (N)`. For `src/config` in the manor sample the counts are 6 and 1.
2.3 Each row SHALL be a button that names the caller file and line, then the target file as a path inside the wing: `src/payments/gateway.ts:1 imports env.ts`. The rows of a group SHALL be in the order of the rule (1.2).
2.4 WHEN a group has no row THE SYSTEM SHALL show its heading with `(0)` and no list.
2.5 WHEN the two groups hold more than 6 rows in all, THE SYSTEM SHALL show the counts and hide the rows behind a button `Show the N imports`, with `aria-expanded` and `aria-controls`; activating it shows the rows and changes its name to `Hide the N imports`. With 6 rows or fewer the rows are shown and there is no such button. Selecting another wing starts closed again.
2.6 Activating a row SHALL select the relation and the occurrence of that import, in the same way as an occurrence button of the relation card: the inspector then shows the relation card with the source excerpt of that line, or the existing text of the excerpt when the snapshot has no source.

## 3. Limits and look

3.1 The rows count every resolved local import, whatever its syntax, kind or preset, as the audit does. They are a fact about imports of one folder in one snapshot. They are not a statement that an import is wrong or that the folder is well or badly built. The wing panel SHALL say `Counts every local import, whatever the preset.` under the counts.
3.2 Every text is plain, has no dash between words, and is at least 12 px. Controls keep the look, tokens and fonts of the inspector, are at least 44 px tall, are 12 px apart, and at 360 by 640 are at least 16 px inside the screen edge. No new animation or transition.
3.3 Every list is named, every button has an accessible name, no `aria-live` is added, and no text is set as markup. Names of files are text nodes.

## 4. Tests

4.1 `tests/ui/entrance.test.tsx` SHALL check that the panel data of `src/config` in the manor sample are exactly the seven rows of the audit, each found in `public/demo/manor/before/expected.json`, that the wings with no index file give nothing, and the panel itself. `tests/analysis/public-entrance.test.ts` SHALL check the shared rule on hand written paths.
4.2 `tests/e2e/entrance.spec.ts` SHALL open the manor headless, select the wing `src/config`, see the counts 6 and 1, press the row `src/payments/gateway.ts:1` with the keyboard and see line 1 of `src/payments/gateway.ts` open in the source excerpt. It SHALL also check the spacing rules of 3.2 at 360 by 640 and 1920 by 1080.
