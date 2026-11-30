type EscapedBreak = { index: number; text: string };
type ScanState = 'code' | 'single' | 'double' | 'template' | 'regex' | 'line-comment' | 'block-comment';

function escapedBreakAt(value: string, index: number): string | undefined {
  if (value.startsWith('\\r\\n', index)) {
    return '\\r\\n';
  }

  if (value.startsWith('\\n', index)) {
    return '\\n';
  }

  if (value.startsWith('\\r', index)) {
    return '\\r';
  }

  return undefined;
}

function startsRegex(lastToken: string): boolean {
  if (!lastToken || /[=(,:[!&|?{};+\-*%^~]/.test(lastToken)) {
    return true;
  }

  return /(?:return|throw|case|typeof|instanceof|in|of|new|delete|void|yield|await|else|do)$/.test(lastToken);
}

/**
 * Restore escaped line separators that small models sometimes place inside a
 * source string. Only statement-level breaks outside string, regex and comment
 * literals are converted, so an intentional escape inside a value is preserved.
 */
export function restoreEscapedLineBreaks(value: string): string | undefined {
  const candidates: EscapedBreak[] = [];

  let state: ScanState = 'code';
  let lastToken = '';
  let regexClass = false;

  for (let index = 0; index < value.length; index++) {
    const char = value[index];

    if (state === 'single' || state === 'double' || state === 'template') {
      const quote = state === 'single' ? "'" : state === 'double' ? '"' : '`';

      if (char === '\\') {
        index++;
      } else if (char === quote) {
        state = 'code';
        lastToken = quote;
      }

      continue;
    }

    if (state === 'regex') {
      if (char === '\\') {
        index++;
      } else if (char === '[') {
        regexClass = true;
      } else if (char === ']') {
        regexClass = false;
      } else if (char === '/' && !regexClass) {
        state = 'code';
        lastToken = '/';
      }

      continue;
    }

    if (char === '\n' || char === '\r') {
      if (state === 'line-comment') {
        state = 'code';
      }

      continue;
    }

    const breakText = escapedBreakAt(value, index);

    if (breakText) {
      candidates.push({ index, text: breakText });
      index += breakText.length - 1;

      if (state === 'line-comment') {
        state = 'code';
      }

      continue;
    }

    if (state === 'line-comment') {
      continue;
    }

    if (state === 'block-comment') {
      if (char === '*' && value[index + 1] === '/') {
        index++;
        state = 'code';
        lastToken = '/';
      }

      continue;
    }

    if (char === "'" || char === '"' || char === '`') {
      state = char === "'" ? 'single' : char === '"' ? 'double' : 'template';
      lastToken = char;
    } else if (char === '/' && value[index + 1] === '/') {
      index++;
      state = 'line-comment';
    } else if (char === '/' && value[index + 1] === '*') {
      index++;
      state = 'block-comment';
    } else if (char === '/' && value[index + 1] !== '>' && startsRegex(lastToken)) {
      state = 'regex';
      regexClass = false;
    } else if (!/\s/.test(char)) {
      lastToken = /\w/.test(char) ? lastToken + char : char;
    }
  }

  if (candidates.length === 0) {
    return undefined;
  }

  const separator = candidates.some(({ index, text }) => {
    const before = value[index - 1] ?? '';
    const after = value.slice(index + text.length);

    return (
      /[;{})\]]/.test(before) ||
      /^\s*(?:import|export|const|let|var|function|class|return|interface|type|\/\/|\/\*|\})/.test(after)
    );
  });

  if (!separator) {
    return undefined;
  }

  let restored = '';
  let cursor = 0;

  for (const { index, text } of candidates) {
    restored += value.slice(cursor, index) + '\n';
    cursor = index + text.length;
  }

  return restored + value.slice(cursor);
}

type SourceSpan = { text: string; code: boolean };

/** Split source into code and non-code spans so repairs never touch strings or comments. */
function sourceCodeSpans(value: string): SourceSpan[] {
  const spans: SourceSpan[] = [];

  let start = 0;
  let state: ScanState = 'code';
  let regexClass = false;
  let lastToken = '';

  const push = (end: number, code: boolean) => {
    if (end > start) {
      spans.push({ text: value.slice(start, end), code });
      start = end;
    }
  };

  for (let index = 0; index < value.length; index++) {
    const char = value[index];

    if (state === 'code') {
      if (char === "'" || char === '"' || char === '`') {
        push(index, true);
        state = char === "'" ? 'single' : char === '"' ? 'double' : 'template';
      } else if (char === '/' && value[index + 1] === '/') {
        push(index, true);
        state = 'line-comment';
        index++;
      } else if (char === '/' && value[index + 1] === '*') {
        push(index, true);
        state = 'block-comment';
        index++;
      } else if (char === '/' && value[index + 1] !== '>' && startsRegex(lastToken)) {
        push(index, true);
        state = 'regex';
        regexClass = false;
      } else if (!/\s/.test(char)) {
        lastToken = /\w/.test(char) ? lastToken + char : char;
      }

      continue;
    }

    if (state === 'regex') {
      if (char === '\\') {
        index++;
      } else if (char === '[') {
        regexClass = true;
      } else if (char === ']') {
        regexClass = false;
      } else if (char === '/' && !regexClass) {
        push(index + 1, false);
        state = 'code';
        lastToken = '/';
      }

      continue;
    }

    if (state === 'line-comment') {
      if (char === '\n' || char === '\r') {
        push(index, false);
        state = 'code';
        lastToken = '/';
      }

      continue;
    }

    const quote = state === 'single' ? "'" : state === 'double' ? '"' : state === 'block-comment' ? '*' : '`';

    if (state === 'block-comment') {
      if (char === '*' && value[index + 1] === '/') {
        push(index + 2, false);
        state = 'code';
        lastToken = '/';
        index++;
      }

      continue;
    }

    if (char === '\\') {
      index++;
    } else if (char === quote) {
      push(index + 1, false);
      state = 'code';
      lastToken = quote;
    }
  }

  push(value.length, state === 'code');

  return spans;
}

const DECLARATION_START = /^(?:import|export|declare|abstract|interface|type|const|let|var|function|class|enum)\b/;
const FIELD_START = /(?:readonly\s+)?[A-Za-z_$][\w$]*\??\s*:/;

/**
 * Repair source that a small model collapsed onto one line. The result is only
 * used when a full syntax check passes, so malformed guesses are never saved.
 */
export function repairCollapsedDeclarations(value: string): string | undefined {
  const spans = sourceCodeSpans(value);

  let changed = false;
  let lastMeaningful = '';

  const repaired = spans.map((span) => {
    if (!span.code) {
      const trimmed = span.text.replace(/\s+$/, '');

      if (trimmed) {
        lastMeaningful = trimmed[trimmed.length - 1];
      }

      return span.text;
    }

    let text = span.text;

    const leading = /^\s+/.exec(text)?.[0];

    if (leading && DECLARATION_START.test(text.slice(leading.length)) && /[;}\])'"`]/.test(lastMeaningful)) {
      text = `\n${text.slice(leading.length)}`;
      changed = true;
    }

    text = text
      .replace(/([;}])\s*(?=(?:export|declare|interface|type|const|let|var|function|class|enum)\b)/g, '$1\n')
      .replace(/(['"`\]\)])\s+(?=(?:import|export|interface|type|const|let|var|function|class)\b)/g, '$1\n');

    text = text.replace(
      /((?:\bexport\s+)?(?:\bdeclare\s+)?(?:interface|type)\s+[A-Za-z_$][\w$]*(?:\s*<[^<>{};]*>)?(?:\s+extends\s+[A-Za-z_$][\w$<>,.\s]*)?\s*(?:=\s*)?)\{([^{}]*)\}/g,
      (match, prefix: string, body: string) => {
        if (/[\r\n;]/.test(body)) {
          return match;
        }

        const fields = body
          .trim()
          .split(new RegExp(`\\s+(?=${FIELD_START.source})`))
          .map((field) => field.trim().replace(/;+$/, ''));

        for (let index = 0; index < fields.length - 1; index++) {
          if (fields[index] === 'readonly') {
            fields[index] = `readonly ${fields.splice(index + 1, 1)[0]}`;
          }
        }

        if (fields.length < 2 || !fields.every((field) => FIELD_START.test(field))) {
          return match;
        }

        changed = true;

        return `${prefix}{\n${fields.map((field) => `  ${field};`).join('\n')}\n}`;
      },
    );

    if (text !== span.text) {
      changed = true;
    }

    const trimmed = text.replace(/\s+$/, '');

    if (trimmed) {
      lastMeaningful = trimmed[trimmed.length - 1];
    }

    return text;
  });

  return changed ? repaired.join('') : undefined;
}

/** True when a JSX expression contains `${...}` outside an existing string or template literal. */
function hasRawTemplateExpression(expression: string): boolean {
  return sourceCodeSpans(expression).some((span) => span.code && span.text.includes('${'));
}

/**
 * Repair a JSX attribute where a model emitted a template-style expression
 * directly inside `{}` instead of wrapping it in backticks. The braces are
 * matched by depth so object literals and nested calls are preserved.
 */
export function repairUnbacktickedJsxTemplateExpressions(value: string): string | undefined {
  /*
   * A JSX expression can contain string spans, so the brace match must use the
   * original offsets instead of rewriting each code span in isolation.
   */
  const code = new Array<boolean>(value.length);

  let spanCursor = 0;

  for (const span of sourceCodeSpans(value)) {
    for (let index = 0; index < span.text.length; index++) {
      code[spanCursor + index] = span.code;
    }

    spanCursor += span.text.length;
  }

  let changed = false;
  let result = '';
  let copyFrom = 0;

  for (let index = 0; index < value.length - 1; index++) {
    if (!code[index] || value[index] !== '=' || value[index + 1] !== '{' || !code[index + 1]) {
      continue;
    }

    let depth = 1;
    let end = index + 2;

    for (; end < value.length && depth > 0; end++) {
      if (!code[end]) {
        continue;
      }

      if (value[end] === '{') {
        depth++;
      } else if (value[end] === '}') {
        depth--;
      }
    }

    if (depth !== 0) {
      continue;
    }

    const expression = value.slice(index + 2, end - 1);
    const trimmed = expression.trim();

    if (
      !expression.includes('${') ||
      !hasRawTemplateExpression(expression) ||
      (trimmed.startsWith('`') && trimmed.endsWith('`'))
    ) {
      continue;
    }

    result += `${value.slice(copyFrom, index + 2)}\`${expression}\`}`;
    copyFrom = end;
    index = end - 1;
    changed = true;
  }

  return changed ? result + value.slice(copyFrom) : undefined;
}
