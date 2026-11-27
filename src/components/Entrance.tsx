import { useId, useState, type ReactElement } from "react";
import type { ImportRecord } from "../contracts/types";
import { entranceRowText, insideWing, type WingEntrance } from "../features/investigation/entrance";
import type { InvestigationStore } from "../features/investigation/store";
import { relationTip, selectRelation } from "./selecting";

/** More rows than this in the two groups together are hidden behind a button. */
export const ENTRANCE_ROWS_SHOWN = 6;

interface GroupProps {
  title: string;
  wing: string;
  rows: ImportRecord[];
  shown: boolean;
  store: InvestigationStore;
}

function Group({ title, wing, rows, shown, store }: GroupProps): ReactElement {
  const id = useId();
  const heading = `${title} (${rows.length})`;
  return (
    <>
      <h4 id={id}>{heading}</h4>
      {shown && rows.length > 0 ? (
        <ul aria-labelledby={id}>
          {rows.map((r) => (
            <li key={r.occurrenceId}>
              <button type="button" {...relationTip(r)} onClick={() => selectRelation(store, r)}>
                {entranceRowText(wing, r)}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

/**
 * The public entrance of the selected wing: which imports from outside use its index file and which go around it. Each row
 * opens the source line of that import through the relation card. The component is keyed by the wing, so a new wing starts closed.
 */
export function Entrance({ store, wing, data }: { store: InvestigationStore; wing: string; data: WingEntrance }): ReactElement {
  const headingId = useId();
  const rowsId = useId();
  const [open, setOpen] = useState(false);
  const total = data.around.length + data.use.length;
  const folded = total > ENTRANCE_ROWS_SHOWN;
  const shown = !folded || open;
  return (
    <section className="entrance" aria-labelledby={headingId}>
      <h3 id={headingId}>Entrance</h3>
      <p>{`Entrance file: ${insideWing(wing, data.entry)}`}</p>
      <p>Counts every local import, whatever the preset.</p>
      {folded ? (
        <button type="button" aria-expanded={open} aria-controls={rowsId} onClick={() => setOpen(!open)}>
          {`${open ? "Hide" : "Show"} the ${total} imports`}
        </button>
      ) : null}
      <div id={rowsId}>
        <Group title="Go around the entrance" wing={wing} rows={data.around} shown={shown} store={store} />
        <Group title="Use the entrance" wing={wing} rows={data.use} shown={shown} store={store} />
      </div>
    </section>
  );
}
