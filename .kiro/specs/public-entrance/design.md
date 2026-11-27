# Design: public-entrance

## Where the rule lives

Today the rule is inline in `auditPublicEntryTool` (`packages/hauntmap-mcp/src/tools.ts`): a record counts when it is local, its importer is outside the folder of the entry and its target is inside; the target equal to the entry goes to `viaEntry`, any other to `bypasses`; both lists sort by caller, line, column. The folder test is `id.startsWith(folder + "/")`, and an entry with no slash makes every file inside.

New file `src/analysis/graph/publicEntry.ts`, no DOM and no import from `src/scene`, `src/features` or `src/components` (`tests/analysis-boundary.test.ts`):

```
export function entranceOf(moduleIds: Iterable<string>, folder: string): string | null
export function sortEntrance<T extends EntranceRecord>(records: readonly T[], entry: string): { bypasses: T[]; viaEntry: T[] }
```

`entranceOf` returns `${folder}/${file}` for the first of the four index files that is a module ID. `sortEntrance` is the loop of the audit, generic over the record so that the tool keeps its five field rows and the panel keeps the whole `ImportRecord` (it needs `relationId` and `occurrenceId`). Both are exported by `src/analysis/index.ts`, the one export file. The four file names become the exported constant `INDEX_FILES` of `src/analysis/parser/resolve.ts`, read by both the resolver and `entranceOf`.

`auditPublicEntryTool` keeps its checks and its result type and calls `sortEntrance` for the loop. The tool imports from `../../../src/analysis/index`, which `tests/kiro/package-boundary.test.ts` allows.

## The panel

`src/features/investigation/entrance.ts` has `wingEntrance(investigation, wing)`. It returns null for `(root)` or a wing without entrance, otherwise `{ entry, around, use }` with `ImportRecord` lists from `sortEntrance`. The folder is the wing, which is the directory part of the module ID. No preset is applied (3.1).

`WingCard` in `src/components/Inspector.tsx` renders `<Entrance>` (new file `src/components/Entrance.tsx`) after the actions. `Entrance` holds one `useState` for the open flag and is keyed by the wing so that a new wing starts closed. A row calls `selectRelation(store, record)` of `src/components/selecting.ts`, the same call the Evidence view makes. Source then opens in the relation card, as for any import.

Markup: `section[aria-labelledby]` with `h3 Entrance`, a line `Entrance file: index.ts`, the note of 3.1, a toggle button when rows are over 6, then two `h4` group headings, each followed by a `ul` named by its heading when rows are shown. Styles are a few rules in `src/styles/app.css` next to the inspector rules, using existing tokens only: row `margin` 12 px, `h4` at 16 px.

Rows count: groups together hold more than 6 rows. With the manor, `src/config` has 7 rows, so the rows start hidden. This is the reading of "more than 6" that the task gives for the whole section, and the first thing a reader sees is the two counts.

## Files this change touches, and whose folders they are

The change crosses three specs' folders, because the task asks for one shared rule and one panel: `src/analysis/**` (analysis-core), `packages/hauntmap-mcp/src/tools.ts` (kiro-integration) and `src/components/**`, `src/features/investigation/**`, `src/styles/**`, `tests/ui/**`, `tests/e2e/**` (investigation-ui). The task names each of them. No ownership entry is edited. The run reports this in its log row.

## Limits

The audit is a statement about static imports of one snapshot. A go around row is not a defect. Type-only and dynamic literal imports count as rows, as in the audit. Folders are matched by path text, not by package settings or `exports`.
