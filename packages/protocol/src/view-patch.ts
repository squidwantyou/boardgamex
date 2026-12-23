/**
 * 对局视图增量（B42）：框架层把完整的 MatchView 压成可应用的 JSON 差异，
 * 插件仍返回完整视图，不需要了解本格式。
 *
 * 路径使用 string[]（对象字段名 / 数组下标），避免 JSON Pointer 的转义问题。
 * 差异只在「可证明安全」时缩小数组（前缀相等的 append / 截断），其余整体 set。
 */

export type ViewPatchOp =
  | { op: 'set'; path: string[]; value: unknown }
  | { op: 'del'; path: string[] }
  | { op: 'append'; path: string[]; items: unknown[] }
  | { op: 'truncate'; path: string[]; len: number };

type JsonObject = Record<string, unknown>;

function isPlainObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * 与 JSON 传输语义一致的深比较：对象的 undefined 字段视同不存在（JSON.stringify 会丢弃）。
 */
export function jsonEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (!jsonEqual(a[i], b[i])) return false;
    }
    return true;
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const aKeys = Object.keys(a).filter((key) => a[key] !== undefined);
    const bKeys = Object.keys(b).filter((key) => b[key] !== undefined);
    if (aKeys.length !== bKeys.length) return false;
    for (const key of aKeys) {
      if (b[key] === undefined) return false;
      if (!jsonEqual(a[key], b[key])) return false;
    }
    return true;
  }
  return false;
}

/** 计算 prev → next 的最小操作集；applyViewPatch(prev, ops) 与 next 的 JSON 语义一致。 */
export function diffView(prev: unknown, next: unknown): ViewPatchOp[] {
  const ops: ViewPatchOp[] = [];
  diffInto(prev, next, [], ops);
  return ops;
}

function diffInto(prev: unknown, next: unknown, path: string[], ops: ViewPatchOp[]): void {
  if (prev === next) return;

  if (Array.isArray(prev) && Array.isArray(next)) {
    if (jsonEqual(prev, next)) return;
    if (next.length > prev.length && jsonEqual(prev, next.slice(0, prev.length))) {
      ops.push({ op: 'append', path, items: next.slice(prev.length) });
      return;
    }
    if (next.length < prev.length && jsonEqual(prev.slice(0, next.length), next)) {
      ops.push({ op: 'truncate', path, len: next.length });
      return;
    }
    ops.push({ op: 'set', path, value: next });
    return;
  }

  if (isPlainObject(prev) && isPlainObject(next)) {
    const seen = new Set<string>();
    for (const key of Object.keys(prev)) {
      if (prev[key] === undefined) continue;
      seen.add(key);
      if (next[key] === undefined) {
        ops.push({ op: 'del', path: [...path, key] });
      } else {
        diffInto(prev[key], next[key], [...path, key], ops);
      }
    }
    for (const key of Object.keys(next)) {
      if (next[key] === undefined || seen.has(key)) continue;
      ops.push({ op: 'set', path: [...path, key], value: next[key] });
    }
    return;
  }

  ops.push({ op: 'set', path, value: next });
}

function applyAt(node: unknown, op: ViewPatchOp, depth: number): unknown {
  const path = op.path;
  if (depth === path.length) {
    if (op.op === 'set') return op.value;
    if (op.op === 'del') return undefined;
    if (op.op === 'append') {
      if (!Array.isArray(node)) throw new Error('append target is not an array');
      return [...node, ...op.items];
    }
    if (op.op === 'truncate') {
      if (!Array.isArray(node)) throw new Error('truncate target is not an array');
      if (op.len < 0 || op.len > node.length) throw new Error('truncate length out of range');
      return node.slice(0, op.len);
    }
    throw new Error('unknown patch op');
  }

  const key = path[depth];
  if (Array.isArray(node)) {
    const index = Number(key);
    if (!Number.isInteger(index) || index < 0 || index >= node.length) {
      throw new Error('patch array index out of range');
    }
    const copy = node.slice();
    copy[index] = applyAt(node[index], op, depth + 1);
    return copy;
  }
  if (isPlainObject(node)) {
    const copy: JsonObject = { ...node };
    if (depth === path.length - 1 && op.op === 'del') {
      delete copy[key];
      return copy;
    }
    copy[key] = applyAt(node[key], op, depth + 1);
    return copy;
  }
  throw new Error('patch path descends into a non-container');
}

/** 应用差异；不修改入参（沿路径 copy-on-write），失败时抛错调用方应回退到全量快照。 */
export function applyViewPatch<T>(view: T, ops: readonly ViewPatchOp[]): T {
  let result: unknown = view;
  for (const op of ops) {
    result = applyAt(result, op, 0);
  }
  return result as T;
}
