import type { CycleReport, CyclicComponent, ImportRecord, Investigation, OmittedLoops, Preset } from "../../contracts/types";
import { presetRelations } from "./presets";

interface Edge {
  to: string;
  relationId: string;
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** The most loops listed for one group of mutually reachable modules; the rest are counted (`omitted`). */
export const LOOPS_PER_GROUP = 50;
/** The most edges one group may examine while it looks for its loops, so that the time is bounded whatever the shape. */
export const STEP_LIMIT = 300_000;
/** The most routes one group keeps in memory while it counts; a group with more is also searched for its shortest routes. */
const STORE_LIMIT = 2_000;
/** The edges and the longest route of the second search, which looks for the shortest routes of a group that has too many. */
const SHORT_STEP_LIMIT = 100_000;
const SHORT_MAX_LENGTH = 40;

/** The number of loops of a report: the ones listed and the ones counted but not listed. The one count every surface uses. */
export function loopCount(report: CycleReport): number {
  return report.components.length + (report.omitted ?? []).reduce((sum, group) => sum + group.count, 0);
}

/**
 * The loops of the preset's resolved local relations. A loop is one distinct route: a closed walk that visits no module twice.
 * Modules that can reach one another (the strongly connected components, found with Tarjan, no recursion, modules in sorted
 * order) are only the place where loops live. Inside each group every route is listed, shortest first and, among routes of one
 * length, in the order of their module names, up to `LOOPS_PER_GROUP`; the others are counted in `omitted`. A group of one
 * module has a route only when that module imports itself. A route has its sorted `members` and its walk (`witness`), which
 * starts at its smallest module and takes the smallest `relationId` where two relations join the same two modules.
 * Time is linear in modules plus relations for the groups, and at most `STEP_LIMIT` edges for the routes of each group.
 */
export function findCycles(investigation: Investigation, preset: Preset): CycleReport {
  const ids = investigation.modules.map((m) => m.id).sort(compareText);
  const outgoing = new Map<string, Edge[]>();
  for (const id of ids) outgoing.set(id, []);
  const relations: ImportRecord[] = presetRelations(investigation, preset);
  for (const relation of relations) {
    if (relation.to === null) continue;
    outgoing.get(relation.from)?.push({ to: relation.to, relationId: relation.relationId });
  }

  const groups = tarjan(ids, outgoing)
    .filter((members) => members.length > 1 || hasEdge(outgoing, members[0] as string, members[0] as string))
    .sort((a, b) => compareText(a[0] as string, b[0] as string));
  const components: CyclicComponent[] = [];
  const omitted: OmittedLoops[] = [];
  for (const group of groups) {
    const found = routesOf(group, outgoing);
    components.push(...found.routes);
    if (found.more > 0 || found.stopped) omitted.push({ members: group, count: found.more, atLeast: found.stopped });
  }
  return omitted.length === 0 ? { preset, components } : { preset, components, omitted };
}

function hasEdge(outgoing: Map<string, Edge[]>, from: string, to: string): boolean {
  return (outgoing.get(from) ?? []).some((edge) => edge.to === to);
}

function tarjan(ids: string[], outgoing: Map<string, Edge[]>): string[][] {
  const index = new Map<string, number>();
  const lowlink = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const result: string[][] = [];
  let counter = 0;

  for (const root of ids) {
    if (index.has(root)) continue;
    const frames: { node: string; next: number }[] = [{ node: root, next: 0 }];
    index.set(root, counter);
    lowlink.set(root, counter);
    counter += 1;
    stack.push(root);
    onStack.add(root);

    while (frames.length > 0) {
      const frame = frames[frames.length - 1] as { node: string; next: number };
      const edges = outgoing.get(frame.node) ?? [];
      if (frame.next < edges.length) {
        const target = (edges[frame.next] as Edge).to;
        frame.next += 1;
        if (!index.has(target)) {
          index.set(target, counter);
          lowlink.set(target, counter);
          counter += 1;
          stack.push(target);
          onStack.add(target);
          frames.push({ node: target, next: 0 });
        } else if (onStack.has(target)) {
          lowlink.set(frame.node, Math.min(lowlink.get(frame.node) as number, index.get(target) as number));
        }
        continue;
      }
      frames.pop();
      const parent = frames[frames.length - 1];
      if (parent !== undefined) {
        lowlink.set(parent.node, Math.min(lowlink.get(parent.node) as number, lowlink.get(frame.node) as number));
      }
      if (lowlink.get(frame.node) === index.get(frame.node)) {
        const members: string[] = [];
        let member: string;
        do {
          member = stack.pop() as string;
          onStack.delete(member);
          members.push(member);
        } while (member !== frame.node);
        result.push(members.sort(compareText));
      }
    }
  }
  return result;
}

interface Route {
  modules: string[];
  relationIds: string[];
}

/** Shorter routes first; routes of one length in the order of their module names. */
function routeOrder(a: Route, b: Route): number {
  if (a.modules.length !== b.modules.length) return a.modules.length - b.modules.length;
  for (let i = 0; i < a.modules.length; i++) {
    const order = compareText(a.modules[i] as string, b.modules[i] as string);
    if (order !== 0) return order;
  }
  return 0;
}

const asComponent = (route: Route): CyclicComponent => ({ members: [...route.modules].sort(compareText), witness: { modules: route.modules, relationIds: route.relationIds } });

/**
 * The routes inside one group of mutually reachable modules. Like Johnson's method, it takes the smallest module of a
 * group, walks every simple route through it, removes it, and goes on with the groups that are left. The walk is depth first
 * with an explicit stack, so a chain of thousands of modules closed into one loop needs no recursion. It stops at `STEP_LIMIT`
 * edges (then `stopped` is true and the count is a lower bound). The `LOOPS_PER_GROUP` shortest routes are listed; the rest are
 * counted. When the group has more routes than it keeps in memory, a second search by increasing length finds its shortest.
 */
function routesOf(members: string[], outgoing: Map<string, Edge[]>): { routes: CyclicComponent[]; more: number; stopped: boolean } {
  const inside = new Set(members);
  // One edge for each pair of modules: the one with the smallest relationId.
  const next = new Map<string, Edge[]>();
  for (const id of members) {
    const byTarget = new Map<string, Edge>();
    for (const edge of outgoing.get(id) ?? []) {
      if (!inside.has(edge.to)) continue;
      const kept = byTarget.get(edge.to);
      if (kept === undefined || compareText(edge.relationId, kept.relationId) < 0) byTarget.set(edge.to, edge);
    }
    next.set(id, [...byTarget.values()].sort((a, b) => compareText(a.to, b.to)));
  }

  const found: Route[] = [];
  let overflow = 0;
  let steps = 0;
  let stopped = false;
  const record = (modules: string[], relationIds: string[]): void => {
    if (found.length < STORE_LIMIT) found.push({ modules: [...modules], relationIds: [...relationIds] });
    else overflow += 1;
  };

  // A module that imports itself is a route of one module.
  for (const id of members) {
    const loopback = (next.get(id) ?? []).find((edge) => edge.to === id);
    if (loopback !== undefined) record([id], [loopback.relationId]);
  }

  /** The groups of two or more modules inside `ids`, using only the relations between them. */
  const groupsIn = (ids: string[]): string[][] => {
    const keep = new Set(ids);
    const sub = new Map<string, Edge[]>();
    for (const id of ids) {
      const edges = (next.get(id) ?? []).filter((edge) => keep.has(edge.to) && edge.to !== id);
      steps += edges.length + 1;
      sub.set(id, edges);
    }
    return tarjan(ids, sub).filter((group) => group.length > 1);
  };

  const work: string[][] = groupsIn(members);
  while (work.length > 0 && !stopped) {
    const group = work.pop() as string[];
    const start = group[0] as string;
    const keep = new Set(group);
    const modules: string[] = [start];
    const entering: string[] = [];
    const onPath = new Set<string>([start]);
    const frames: { edges: Edge[]; next: number }[] = [{ edges: (next.get(start) ?? []).filter((edge) => keep.has(edge.to)), next: 0 }];
    while (frames.length > 0) {
      const frame = frames[frames.length - 1] as { edges: Edge[]; next: number };
      const edge = frame.edges[frame.next];
      if (edge === undefined) {
        frames.pop();
        const left = modules.pop() as string;
        onPath.delete(left);
        entering.pop();
        continue;
      }
      frame.next += 1;
      steps += 1;
      if (steps > STEP_LIMIT) {
        stopped = true;
        break;
      }
      if (edge.to === start) {
        if (modules.length > 1) record(modules, [...entering, edge.relationId]);
        continue;
      }
      if (onPath.has(edge.to) || !keep.has(edge.to)) continue;
      modules.push(edge.to);
      entering.push(edge.relationId);
      onPath.add(edge.to);
      frames.push({ edges: (next.get(edge.to) ?? []).filter((e) => keep.has(e.to)), next: 0 });
    }
    if (!stopped) work.push(...groupsIn(group.slice(1)));
  }

  const total = found.length + overflow;
  let candidates = found;
  if (stopped || overflow > 0) {
    // Too many routes to keep them all: look for the shortest ones by increasing length, within a smaller limit.
    const seen = new Set(found.map((route) => JSON.stringify(route.modules)));
    const short: Route[] = [];
    let shortSteps = 0;
    const path: string[] = [];
    const via: string[] = [];
    const onShort = new Set<string>();
    const deepen = (start: string, node: string, length: number): void => {
      for (const edge of next.get(node) ?? []) {
        if (shortSteps > SHORT_STEP_LIMIT) return;
        shortSteps += 1;
        if (edge.to === start) {
          if (path.length === length && path.length > 1) {
            const route = { modules: [...path], relationIds: [...via, edge.relationId] };
            const key = JSON.stringify(route.modules);
            if (!seen.has(key)) {
              seen.add(key);
              short.push(route);
            }
          }
          continue;
        }
        if (path.length >= length || compareText(edge.to, start) < 0 || onShort.has(edge.to)) continue;
        path.push(edge.to);
        via.push(edge.relationId);
        onShort.add(edge.to);
        deepen(start, edge.to, length);
        onShort.delete(edge.to);
        via.pop();
        path.pop();
      }
    };
    for (let length = 2; length <= Math.min(SHORT_MAX_LENGTH, members.length) && shortSteps <= SHORT_STEP_LIMIT; length++) {
      for (const start of members) {
        if (shortSteps > SHORT_STEP_LIMIT) break;
        path.push(start);
        onShort.add(start);
        deepen(start, start, length);
        onShort.delete(start);
        path.pop();
      }
      if (found.length + short.length >= LOOPS_PER_GROUP && short.length > 0) {
        const shorter = [...found, ...short].filter((route) => route.modules.length <= length).length;
        if (shorter >= LOOPS_PER_GROUP) break;
      }
    }
    candidates = [...found, ...short];
  }
  candidates.sort(routeOrder);
  const listed = candidates.slice(0, LOOPS_PER_GROUP);
  const known = Math.max(total, candidates.length);
  return { routes: listed.map(asComponent), more: known - listed.length, stopped: stopped };
}
