import { useId, useMemo, useState, type ReactElement } from "react";
import { changedImportsOf } from "./routeChanges";
import { Excerpt } from "./SelectedChange";
import type { CompareState, CompareStore } from "./store";

interface RouteProps {
  walk: string[];
  /** `removed`: a closed loop, whose changed imports were removed from the earlier version. `added`: an opened loop, whose changed imports were added in the newer version. */
  kind: "removed" | "added";
  compare: CompareState;
  cs: CompareStore;
}

/** One route as a button. Enter or Space shows the changed imports behind it, each as its own button, with its source from the version it belongs to. */
function Route({ walk, kind, compare, cs }: RouteProps): ReactElement {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const snapshot = (kind === "removed" ? compare.before : compare.after) as NonNullable<CompareState["before"]>;
  const changed = kind === "removed" ? (compare.result?.removedRelations ?? []) : (compare.result?.addedRelations ?? []);
  const imports = useMemo(() => changedImportsOf(walk, changed, snapshot), [walk, changed, snapshot]);
  const side = kind === "removed" ? "Earlier" : "Newer";
  return (
    <li>
      <button type="button" aria-expanded={open} aria-controls={open ? panelId : undefined} onClick={() => setOpen(!open)}>
        {walk.join(" \u2192 ")}
      </button>
      {open ? (
        <div id={panelId} className="compare-route-changes">
          {imports.length === 0 ? (
            <p>No changed import on this route.</p>
          ) : (
            <ul aria-label="Changed imports on this route">
              {imports.map((change) => (
                <li key={change.record.occurrenceId}>
                  <button type="button" onClick={() => cs.actions.selectChange({ kind: "relation", id: change.relation.relationId })}>
                    {`${side} ${change.record.from} line ${change.record.line} imports ${change.record.specifier}`}
                  </button>
                  <Excerpt snapshot={snapshot} record={change.record} />
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </li>
  );
}

/** The loops that closed or opened, each route a control that shows the changed imports behind it. */
export function RouteList({ title, walks, kind, compare, cs }: { title: string; walks: string[][] } & Omit<RouteProps, "walk">): ReactElement | null {
  if (walks.length === 0) return null;
  const heading = `${title} (${walks.length})`;
  return (
    <>
      <h3>{heading}</h3>
      <ul aria-label={heading}>
        {walks.map((walk) => (
          <Route key={walk.join("\u0000")} walk={walk} kind={kind} compare={compare} cs={cs} />
        ))}
      </ul>
    </>
  );
}