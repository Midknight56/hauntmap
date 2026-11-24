import { includesRelation } from "../../analysis/graph/presets";
import type { ImportRecord, RelationRef } from "../../contracts/types";
import type { Snapshot } from "./sources";

/** One import statement behind a loop route: the changed relation it belongs to, the statement itself, and the step of the route it lies on. */
export interface ChangedImport {
  relation: RelationRef;
  record: ImportRecord;
  step: number;
}

/**
 * The changed imports behind a route of a closed or an opened loop. `walk` is the route as the comparison gives it, closed at its first
 * module. `changed` is the removed relations for a closed route and the added relations for an opened one, and `snapshot` is the version
 * that holds them (the earlier one for removed relations, the newer one for added). A step of the route that no changed relation covers
 * gives nothing, and so does a relation that the default preset does not follow, such as a type only import. Several statements of one
 * relation each give their own entry, by line and column. Pure.
 */
export function changedImportsOf(walk: readonly string[], changed: readonly RelationRef[], snapshot: Snapshot): ChangedImport[] {
  const out: ChangedImport[] = [];
  for (let step = 0; step + 1 < walk.length; step++) {
    for (const relation of changed) {
      if (relation.from !== walk[step] || relation.to !== walk[step + 1] || !includesRelation("static-value", relation)) continue;
      const records = snapshot.investigation.imports.filter((r) => r.relationId === relation.relationId).sort((a, b) => a.line - b.line || a.column - b.column);
      for (const record of records) out.push({ relation, record, step });
    }
  }
  return out;
}