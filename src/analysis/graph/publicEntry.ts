import { INDEX_FILES } from "../parser/resolve";

// The rule of the public entrance of a folder, shared by the audit tool of packages/hauntmap-mcp and the wing panel of the
// app (spec public-entrance). The entrance of a folder is its index file. An import from outside the folder either goes to
// the entrance (`viaEntry`) or to another file of the folder (`bypasses`). The rule reads resolved local imports only and
// applies no preset: it is a fact about the paths of one snapshot, not a verdict on any import.

/** The fields of an import record that the rule reads. */
export interface EntranceRecord {
  from: string;
  to: string | null;
  resolution: "local" | "external" | "unresolved" | "unsupported";
  line: number;
  column: number;
}

/**
 * The entrance of `folder`: the first of the index files the resolver tries (`INDEX_FILES`) that is a module ID directly in
 * the folder, or null. An empty `folder` (top level files) has no entrance.
 */
export function entranceOf(moduleIds: Iterable<string>, folder: string): string | null {
  if (folder === "") return null;
  const ids = moduleIds instanceof Set ? moduleIds : new Set(moduleIds);
  for (const file of INDEX_FILES) {
    const id = `${folder}/${file}`;
    if (ids.has(id)) return id;
  }
  return null;
}

function compareRows(a: EntranceRecord, b: EntranceRecord): number {
  if (a.from !== b.from) return a.from < b.from ? -1 : 1;
  return a.line - b.line || a.column - b.column;
}

/**
 * Sorts the imports from outside the folder of `entry` into that folder. A target equal to `entry` goes to `viaEntry`, any
 * other target inside the folder to `bypasses`. The folder is matched by whole path segments, so `config-old` is not inside
 * `config`; a file of a nested folder is inside. An entry with no folder makes every file inside, so both lists are empty.
 * Each list is sorted by caller, line and column. The records come back as they went in.
 */
export function sortEntrance<T extends EntranceRecord>(records: readonly T[], entry: string): { bypasses: T[]; viaEntry: T[] } {
  const slash = entry.lastIndexOf("/");
  const inside = (id: string): boolean => (slash < 0 ? true : id.startsWith(entry.slice(0, slash + 1)));
  const bypasses: T[] = [];
  const viaEntry: T[] = [];
  for (const record of records) {
    if (record.resolution !== "local" || record.to === null) continue;
    if (inside(record.from) || !inside(record.to)) continue;
    (record.to === entry ? viaEntry : bypasses).push(record);
  }
  bypasses.sort(compareRows);
  viaEntry.sort(compareRows);
  return { bypasses, viaEntry };
}
