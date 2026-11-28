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
    } else if (char === '/' && startsRegex(lastToken)) {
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
