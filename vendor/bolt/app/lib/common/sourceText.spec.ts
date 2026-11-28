import { describe, expect, it } from 'vitest';
import { restoreEscapedLineBreaks } from './sourceText';

describe('restoreEscapedLineBreaks', () => {
  it('returns undefined when the source already has real line breaks', () => {
    expect(restoreEscapedLineBreaks("import React from 'react';\nexport const App = () => null;")).toBeUndefined();
  });

  it('restores escaped breaks even when the source also contains real line breaks', () => {
    expect(restoreEscapedLineBreaks("import React from 'react'\\nexport const App = () => null;\n")).toBe(
      "import React from 'react'\nexport const App = () => null;\n",
    );
  });

  it('restores statement-level escaped breaks', () => {
    expect(restoreEscapedLineBreaks("import React from 'react';\\nexport const App = () => null;\\n")).toBe(
      "import React from 'react';\nexport const App = () => null;\n",
    );
  });

  it('keeps escaped breaks inside string literals even after semicolons', () => {
    const source = 'export const label = "done;\\nnext";';
    expect(restoreEscapedLineBreaks(source)).toBeUndefined();
  });

  it('preserves string literals while restoring nearby statement breaks', () => {
    expect(restoreEscapedLineBreaks('const label = "line\\nbreak";\\nexport default label;')).toBe(
      'const label = "line\\nbreak";\nexport default label;',
    );
  });

  it('preserves string escapes when real and escaped line breaks are mixed', () => {
    expect(restoreEscapedLineBreaks('const label = "line\\nbreak";\nexport default label;\\n')).toBe(
      'const label = "line\\nbreak";\nexport default label;\n',
    );
  });

  it('keeps escaped breaks inside regex literals while restoring the statement break', () => {
    expect(restoreEscapedLineBreaks('const re = /a\\nb/;\\nexport default re;')).toBe(
      'const re = /a\\nb/;\nexport default re;',
    );
  });
});
