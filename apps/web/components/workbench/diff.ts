/**
 * Minimal line diff used by the Apex workbench diff tab.
 * Pattern inspired by bolt.diy's MIT-licensed diff view; reimplemented here
 * without the upstream `diff` dependency so Apex stays dependency-light.
 */

export interface DiffLine {
  type: "same" | "add" | "remove";
  oldNumber?: number;
  newNumber?: number;
  text: string;
}

export function diffLines(before: string, after: string, limit = 600): DiffLine[] {
  const a = before.replace(/\r\n/g, "\n").split("\n");
  const b = after.replace(/\r\n/g, "\n").split("\n");
  if (a.length > limit || b.length > limit) {
    return [
      { type: "same", text: `// Diff omitted: file exceeds ${limit} lines.` },
      { type: "same", text: `// before: ${a.length} lines, after: ${b.length} lines` }
    ];
  }

  const table: number[][] = Array.from({ length: a.length + 1 }, () =>
    new Array<number>(b.length + 1).fill(0)
  );

  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }

  const result: DiffLine[] = [];
  let i = 0;
  let j = 0;

  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      result.push({ type: "same", oldNumber: i + 1, newNumber: j + 1, text: a[i] });
      i += 1;
      j += 1;
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      result.push({ type: "remove", oldNumber: i + 1, text: a[i] });
      i += 1;
    } else {
      result.push({ type: "add", newNumber: j + 1, text: b[j] });
      j += 1;
    }
  }

  while (i < a.length) {
    result.push({ type: "remove", oldNumber: i + 1, text: a[i] });
    i += 1;
  }
  while (j < b.length) {
    result.push({ type: "add", newNumber: j + 1, text: b[j] });
    j += 1;
  }

  return result;
}
