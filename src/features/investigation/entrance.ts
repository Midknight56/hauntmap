import { entranceOf, sortEntrance } from "../../analysis";
import type { ImportRecord, Investigation } from "../../contracts/types";

// The panel data of the public entrance of a wing (spec public-entrance). Nothing here has a rule of its own: the entrance file
// and the two lists come from `entranceOf` and `sortEntrance` of src/analysis, the same functions the audit tool of
// packages/hauntmap-mcp calls. No preset is applied.

export interface WingEntrance {
  /** The module ID of the index file of the wing. */
  entry: string;
  /** Imports from outside the wing to a file of the wing other than the entrance, by caller, line and column. */
  around: ImportRecord[];
  /** Imports from outside the wing to the entrance, by caller, line and column. */
  use: ImportRecord[];
}

/** The entrance data of `wing`, or null when the wing has no index file or is the `(root)` wing of top level files. */
export function wingEntrance(investigation: Investigation, wing: string): WingEntrance | null {
  if (wing === "(root)") return null;
  const entry = entranceOf(
    investigation.modules.map((m) => m.id),
    wing,
  );
  if (entry === null) return null;
  const { bypasses, viaEntry } = sortEntrance(investigation.imports, entry);
  return { entry, around: bypasses, use: viaEntry };
}

/** A path inside the wing, without the wing folder: `env.ts` for `src/config/env.ts` in `src/config`. */
export function insideWing(wing: string, moduleId: string): string {
  return moduleId.startsWith(`${wing}/`) ? moduleId.slice(wing.length + 1) : moduleId;
}

/** The text of one row: the caller file and line, then the target file inside the wing. */
export function entranceRowText(wing: string, record: Pick<ImportRecord, "from" | "line" | "to">): string {
  return `${record.from}:${record.line} imports ${insideWing(wing, record.to ?? "")}`;
}
