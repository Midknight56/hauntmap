import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import { openOptions } from "./openOptions";
import type { Investigation, SourceFile } from "../../contracts/types";
import { DialogFrame } from "./DialogFrame";
import { readGraphFile } from "./graphFile";
import { hasDirectoryInput } from "./intake";
import {
  analyzeFailed,
  analyzing,
  BUTTON_ANALYZE,
  BUTTON_BACK,
  BUTTON_CANCEL,
  BUTTON_CLOSE,
  cancelled,
  CHOOSE_FOLDER,
  CHOOSE_FOLDER_NOTE,
  CHOOSE_GRAPH_FILE,
  forgetSaved,
  forgot,
  imported,
  INCLUDE_SOURCE,
  opened,
  openSaved,
  SAVE_BUTTON,
  SAVE_SENTENCE,
  SAVE_UNAVAILABLE,
  saveFailed,
  savedInvalid,
  savedItem,
  savedTwin,
  savedWhen,
  savedListTitle,
  savedMessage,
  excludedDirsLine,
  extensionLine,
  folderLine,
  heading,
  IMPORT_GRAPH_HEADING,
  includedLine,
  includedListTitle,
  moreEntries,
  NO_DIRECTORY_INPUT,
  oversizedLine,
  PRESERVED,
  reading,
  readingStarted,
  REVIEW_SENTENCE,
  secretLine,
  summary,
  skippedEntry,
  skippedLine,
  skippedListTitle,
} from "./messages";
import type { ReadResult } from "./readFiles";
import { capMessage, classify, formatSize, reasonWords, stripRoot, type Candidate, type Review } from "./review";
import { recordKey, recordSize } from "./saved";
import type { IntakePurpose, IntakeResult, IntakeService, SavedRecord } from "./types";

// The screens of the local route: choose, review, reading, analyzing and result.

/** Each list of the review shows this many entries, then how many more there are. */
const LIST_LIMIT = 200;

interface Selection {
  review: Review;
  /** The size of every chosen file by path, for the entries of files over 1 MiB (3.4). */
  sizes: Map<string, number>;
}
type Screen =
  | { name: "choose" }
  | ({ name: "review" } & Selection)
  | ({ name: "reading" | "analyzing"; done: number; total: number } & Selection)
  | { name: "result"; summary: string; investigation: Investigation; files: SourceFile[] };

/** `Analyzed <folder>: ...` (3.5). Relations are counted by relation ID; a failed module is one with `parseStatus: "failed"`. */
export function summaryMessage(folder: string, investigation: Investigation, review: Review, binary: number): string {
  const relations = new Set(investigation.imports.map((record) => record.relationId)).size;
  const failed = investigation.modules.filter((module) => module.parseStatus === "failed").length;
  return summary(folder, investigation.modules.length, relations, investigation.diagnostics.length, review.skipped.length, binary, failed);
}

const errorMessage = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** The chosen files as candidates: paths relative to the folder, and the folder's name. No file is read. */
function candidatesOf(files: File[]): { folder: string; candidates: Candidate[] } {
  let folder = "";
  const candidates: Candidate[] = [];
  for (const file of files) {
    const stripped = stripRoot(file.webkitRelativePath !== "" ? file.webkitRelativePath : file.name);
    if (folder === "" && stripped.folder !== "") folder = stripped.folder;
    if (stripped.path !== "") candidates.push({ path: stripped.path, size: file.size, file });
  }
  return { folder: folder === "" ? "folder" : folder, candidates };
}

function FileList({ title, entries }: { title: string; entries: string[] }) {
  const headingId = useId();
  const more = entries.length - LIST_LIMIT;
  return (
    <div role="region" aria-label={title} tabIndex={0} className="intake-list">
      <h3 id={headingId} className="intake-subheading">
        {title}
      </h3>
      <ul aria-labelledby={headingId} className="intake-mono">
        {entries.slice(0, LIST_LIMIT).map((entry, index) => (
          <li key={index}>{entry}</li>
        ))}
        {more > 0 ? <li className="intake-muted">{moreEntries(more)}</li> : null}
      </ul>
    </div>
  );
}

export function LocalFolderDialog({ service, purpose }: { service: IntakeService; purpose: IntakePurpose }) {
  const { deps } = service;
  const [screen, setScreen] = useState<Screen>({ name: "choose" });
  const folderInputId = useId();
  const folderNoteId = useId();
  const graphHeadingId = useId();
  const capId = useId();
  const graphInputId = useId();
  const savedHeadingId = useId();
  const doc = deps.doc ?? document;
  /** Each Analyze gets a number; Cancel moves it on, so that whatever a cancelled run still delivers is ignored. */
  const run = useRef(0);
  /** Set while a run is in the analysis step, so that Cancel knows which client to stop. */
  const stage = useRef<"reading" | "analyzing" | null>(null);

  // Saved investigations (Requirement 5). `available` is false when there is no store or its first list rejected.
  const [saved, setSaved] = useState<{ available: boolean; records: SavedRecord[] }>({ available: deps.saved !== null, records: [] });
  /** The last refusal, shown as an alert next to what it concerns as well as in the status region (12.3). Cleared by the next action. */
  const [problem, setProblem] = useState<string | null>(null);
  const problemId = useId();
  const [includeSource, setIncludeSource] = useState(false);
  const [saving, setSaving] = useState(false);
  const mounted = useRef(true);
  const openButtons = useRef(new Map<string, HTMLButtonElement>());
  const closeButton = useRef<HTMLButtonElement>(null);
  const graphInput = useRef<HTMLInputElement>(null);
  /** The key of the save whose Open button takes focus once the list has re-rendered, or "" for Close. */
  const focusAfterList = useRef<string | null>(null);

  const refreshSaved = async (): Promise<void> => {
    if (deps.saved === null) return;
    try {
      const records = await deps.saved.list();
      if (mounted.current) setSaved({ available: true, records });
    } catch {
      if (mounted.current) setSaved({ available: false, records: [] });
    }
  };
  useEffect(() => {
    mounted.current = true;
    void refreshSaved();
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    const target = focusAfterList.current;
    if (target === null) return;
    focusAfterList.current = null;
    (target === "" ? closeButton.current : (openButtons.current.get(target) ?? closeButton.current))?.focus();
  }, [saved]);

  const close = (): void => service.close({ ok: false, reason: "cancelled" });

  const onFolderChosen = (event: ChangeEvent<HTMLInputElement>): void => {
    const files = Array.from(event.currentTarget.files ?? []);
    if (files.length === 0) return;
    setProblem(null);
    const { folder, candidates } = candidatesOf(files);
    setScreen({ name: "review", review: classify(folder, candidates, deps.defaults), sizes: new Map(candidates.map((candidate) => [candidate.path, candidate.size])) });
  };

  const openLabel = (): string | null => deps.store.getState().investigation?.sourceLabel ?? null;

  /** Back to the review after a cancel or a failure; the store's six fields are not touched (3.3). */
  const backToReview = (selection: Selection): void => {
    stage.current = null;
    setScreen({ name: "review", ...selection });
  };

  const fail = (error: unknown, selection: Selection): void => {
    const message = analyzeFailed(errorMessage(error));
    if (purpose === "after") {
      service.close({ ok: false, reason: "failed", message });
      return;
    }
    deps.store.actions.setStatus(`${message} ${PRESERVED}`);
    setProblem(`${message} ${PRESERVED}`);
    backToReview(selection);
  };

  const analyze = async (selection: Selection): Promise<void> => {
    const { review, sizes } = selection;
    const { store, analysisClient, defaults } = deps;
    setProblem(null);
    run.current += 1;
    const mine = run.current;
    const current = (): boolean => run.current === mine;
    store.actions.setStatus(readingStarted(review.included.length, review.folder));
    stage.current = "reading";
    setScreen({ name: "reading", ...selection, done: 0, total: review.included.length });

    let read: ReadResult;
    try {
      read = await service.readClient.read(
        review.included.map((candidate) => ({ path: candidate.path, file: candidate.file as File })),
        (done, total) => {
          if (current()) setScreen((s) => (s.name === "reading" ? { ...s, done, total } : s));
        },
        service.getState().readDelayMs,
      );
    } catch (error) {
      if (current()) fail(error, selection);
      return;
    }
    if (!current()) return;

    // A file over 1 MiB goes in as an empty entry, so that the investigation carries the same `oversized` diagnostic as the command line tool.
    const oversized: SourceFile[] = review.skipped.filter((entry) => entry.reason === "oversized").map((entry) => ({ path: entry.path, text: "", bytes: sizes.get(entry.path) ?? 0 }));
    const files = [...read.files, ...oversized];
    stage.current = "analyzing";
    setScreen({ name: "analyzing", ...selection, done: 0, total: files.length });
    let investigation: Investigation;
    try {
      investigation = await analysisClient.analyze({ files, rootLabel: `local:${review.folder}`, options: { ...defaults, preset: store.getState().preset } }, (done, total) => {
        if (current()) setScreen((s) => (s.name === "analyzing" ? { ...s, done, total } : s));
      });
    } catch (error) {
      if (current()) fail(error, selection);
      return;
    }
    if (!current()) return;

    stage.current = null;
    const sourceText = new Map(read.files.map((file) => [file.path, file.text] as const));
    const result = { ok: true as const, investigation, sourceText, label: investigation.sourceLabel };
    if (purpose === "after") {
      service.close(result);
      return;
    }
    const text = summaryMessage(review.folder, investigation, review, read.binary.length);
    store.actions.openInvestigation(investigation, sourceText, openOptions(investigation));
    store.actions.setStatus(text);
    service.resolve(result);
    setIncludeSource(false);
    setScreen({ name: "result", summary: text, investigation, files: read.files });
  };

  /** Settles the dialog with an investigation that already exists: a graph file or a saved record (1.3). */
  const finish = (investigation: Investigation, source: ReadonlyMap<string, string> | null, message: string): void => {
    const result: IntakeResult = { ok: true, investigation, sourceText: source, label: investigation.sourceLabel };
    if (purpose === "open") {
      deps.store.actions.openInvestigation(investigation, source, openOptions(investigation));
      deps.store.actions.setStatus(message);
    }
    service.close(result);
  };

  const onGraphChosen = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (file === undefined) return;
    setProblem(null);
    const outcome = await readGraphFile(file, deps.validate);
    if (!mounted.current) return;
    if (!outcome.ok) {
      if (purpose === "after") service.close({ ok: false, reason: "failed", message: outcome.message });
      else {
        deps.store.actions.setStatus(outcome.message);
        setProblem(outcome.message);
        graphInput.current?.focus();
      }
      return;
    }
    const { investigation, label } = outcome;
    const relations = new Set(investigation.imports.map((record) => record.relationId)).size;
    finish(investigation, null, imported(label, investigation.modules.length, relations));
  };

  const removeRecord = async (target: SavedRecord): Promise<boolean> => {
    if (deps.saved === null) return false;
    const key = recordKey(target);
    const index = saved.records.findIndex((record) => recordKey(record) === key);
    const next = saved.records[index + 1] ?? saved.records[index - 1] ?? null;
    focusAfterList.current = next === null ? "" : recordKey(next);
    try {
      await deps.saved.delete(key);
    } catch {
      focusAfterList.current = null;
      return false;
    }
    await refreshSaved();
    return true;
  };

  const openRecord = async (record: SavedRecord): Promise<void> => {
    const checked = deps.validate(record.investigation);
    if (!checked.ok) {
      if (await removeRecord(record)) deps.store.actions.setStatus(savedInvalid(record.label, checked.errors[0] ?? "unknown error"));
      return;
    }
    const source = record.sourceText === null ? null : new Map(Object.entries(record.sourceText));
    finish(record.investigation, source, opened(record.label));
  };

  const forget = async (record: SavedRecord): Promise<void> => {
    if (await removeRecord(record)) deps.store.actions.setStatus(forgot(record.label));
  };

  const save = async (screen: Extract<Screen, { name: "result" }>): Promise<void> => {
    if (deps.saved === null || !saved.available || saving) return;
    const label = screen.investigation.sourceLabel;
    const record: SavedRecord = {
      savedVersion: 1,
      label,
      savedAt: (deps.now?.() ?? new Date()).toISOString(),
      investigation: screen.investigation,
      sourceText: includeSource ? Object.fromEntries(screen.files.map((file) => [file.path, file.text])) : null,
    };
    setSaving(true);
    try {
      await deps.saved.put(record);
      deps.store.actions.setStatus(savedMessage(label, formatSize(recordSize(record)), includeSource));
      void refreshSaved();
    } catch (error) {
      const name = (error as { name?: unknown } | null)?.name;
      deps.store.actions.setStatus(saveFailed(typeof name === "string" && name !== "" ? name : "Error"));
    } finally {
      if (mounted.current) setSaving(false);
    }
  };

  const cancelWork = (selection: Selection): void => {
    const was = stage.current;
    run.current += 1;
    if (was === "reading") service.readClient.cancel();
    else if (was === "analyzing") deps.analysisClient.cancel();
    deps.store.actions.setStatus(cancelled(openLabel()));
    backToReview(selection);
  };

  let body;
  if (screen.name === "choose") {
    body = (
      <>
        {hasDirectoryInput(doc) ? (
          <div className="intake-field">
            <label htmlFor={folderInputId}>{CHOOSE_FOLDER}</label>
            <input id={folderInputId} type="file" multiple aria-describedby={folderNoteId} {...{ webkitdirectory: "" }} onChange={onFolderChosen} />
            <p id={folderNoteId} className="intake-muted">
              {CHOOSE_FOLDER_NOTE}
            </p>
          </div>
        ) : (
          <p>{NO_DIRECTORY_INPUT}</p>
        )}
        <section aria-labelledby={graphHeadingId} className="intake-section">
          <h3 id={graphHeadingId} className="intake-subheading">
            {IMPORT_GRAPH_HEADING}
          </h3>
          <div className="intake-field">
            <label htmlFor={graphInputId}>{CHOOSE_GRAPH_FILE}</label>
            <input
              ref={graphInput}
              id={graphInputId}
              type="file"
              accept=".json,application/json"
              aria-describedby={problem !== null ? problemId : undefined}
              onChange={(event) => void onGraphChosen(event)}
            />
          </div>
          {problem !== null ? (
            <p id={problemId} className="intake-cap" role="alert">
              {problem}
            </p>
          ) : null}
        </section>
        {saved.available && saved.records.length > 0 ? (
          <section aria-labelledby={savedHeadingId} className="intake-section">
            <h3 id={savedHeadingId} className="intake-subheading">
              {savedListTitle(saved.records.length)}
            </h3>
            <ul aria-labelledby={savedHeadingId} className="intake-saved">
              {saved.records.map((record) => {
                const key = recordKey(record);
                const modules = record.investigation.modules?.length ?? 0;
                const included = record.sourceText !== null;
                // Two saves with one label are told apart by their time as well as their date, in the text and in the button names.
                const twin = saved.records.some((other) => other !== record && other.label === record.label);
                const when = twin ? savedWhen(record.savedAt) : record.savedAt.slice(0, 10);
                return (
                  <li key={key}>
                    <span className="intake-mono">{savedItem(record.label, modules, when, included)}</span>
                    <span className="intake-actions">
                      <button
                        type="button"
                        ref={(el) => {
                          if (el === null) openButtons.current.delete(key);
                          else openButtons.current.set(key, el);
                        }}
                        onClick={() => void openRecord(record)}
                      >
                        {openSaved(record.label) + (twin ? savedTwin(modules, when, included) : "")}
                      </button>
                      <button type="button" onClick={() => void forget(record)}>
                        {forgetSaved(record.label) + (twin ? savedTwin(modules, when, included) : "")}
                      </button>
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}
        <div className="intake-actions">
          <button type="button" ref={closeButton} onClick={close}>
            {BUTTON_CLOSE}
          </button>
        </div>
      </>
    );
  } else if (screen.name === "reading" || screen.name === "analyzing") {
    const selection: Selection = { review: screen.review, sizes: screen.sizes };
    body = (
      <>
        <p className="intake-progress">{screen.name === "reading" ? reading(screen.done, screen.total) : analyzing(screen.done, screen.total)}</p>
        <div className="intake-actions">
          <button type="button" onClick={() => cancelWork(selection)}>
            {BUTTON_CANCEL}
          </button>
        </div>
      </>
    );
  } else if (screen.name === "result") {
    body = (
      <>
        <p>{screen.summary}</p>
        {purpose === "open" ? (
          <>
            <div className="intake-actions">
              <button type="button" aria-disabled={saved.available ? undefined : "true"} aria-describedby={saved.available ? undefined : capId} onClick={() => void save(screen)}>
                {SAVE_BUTTON}
              </button>
              <label className="intake-check">
                <input type="checkbox" checked={includeSource} onChange={(event) => setIncludeSource(event.currentTarget.checked)} />
                {INCLUDE_SOURCE}
              </label>
            </div>
            {saved.available ? null : (
              <p id={capId} className="intake-muted">
                {SAVE_UNAVAILABLE}
              </p>
            )}
            <p className="intake-muted">{SAVE_SENTENCE}</p>
          </>
        ) : null}
        <div className="intake-actions">
          <button type="button" onClick={close}>
            {BUTTON_CLOSE}
          </button>
        </div>
      </>
    );
  } else {
    const { review } = screen;
    const selection: Selection = { review, sizes: screen.sizes };
    const cap = capMessage(review, deps.defaults.maxFiles, deps.defaults.maxTotalBytes, "local");
    const lines = [
      review.counts["excluded-dir"] > 0 ? excludedDirsLine(review.counts["excluded-dir"]) : null,
      review.counts["secret-pattern"] > 0 ? secretLine(review.counts["secret-pattern"]) : null,
      review.counts.extension > 0 ? extensionLine(review.counts.extension) : null,
      review.counts.oversized > 0 ? oversizedLine(review.counts.oversized) : null,
    ].filter((line): line is string => line !== null);
    body = (
      <>
        <p className="intake-mono">{folderLine(review.folder)}</p>
        <p className="intake-mono">{includedLine(review.included.length, formatSize(review.includedBytes))}</p>
        <p className="intake-mono">{skippedLine(review.skipped.length)}</p>
        {lines.length > 0 ? (
          <ul aria-label="Why files were skipped" className="intake-reasons">
            {lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        ) : null}
        <FileList title={includedListTitle(review.included.length)} entries={review.included.map((entry) => entry.path)} />
        <FileList title={skippedListTitle(review.skipped.length)} entries={review.skipped.map((entry) => skippedEntry(entry.path, reasonWords(entry.reason)))} />
        <p className="intake-muted">{REVIEW_SENTENCE}</p>
        {cap !== null ? (
          <p id={capId} className="intake-cap">
            {cap}
          </p>
        ) : null}
        {problem !== null ? (
          <p id={problemId} className="intake-cap" role="alert">
            {problem}
          </p>
        ) : null}
        <div className="intake-actions">
          <button
            type="button"
            className="primary"
            data-autofocus=""
            aria-disabled={cap !== null ? "true" : undefined}
            aria-describedby={cap !== null ? capId : undefined}
            onClick={() => {
              if (cap === null) void analyze(selection);
            }}
          >
            {BUTTON_ANALYZE}
          </button>
          <button
            type="button"
            onClick={() => {
              setProblem(null);
              setScreen({ name: "choose" });
            }}
          >
            {BUTTON_BACK}
          </button>
          <button type="button" onClick={close}>
            {BUTTON_CLOSE}
          </button>
        </div>
      </>
    );
  }

  const busy = screen.name === "reading" || screen.name === "analyzing";
  return (
    <DialogFrame title={heading("local", purpose)} busy={busy} screenKey={screen.name} onEscape={close}>
      {body}
    </DialogFrame>
  );
}