import { describe, expect, it } from 'vitest';
import { repairCollapsedDeclarations, restoreEscapedLineBreaks } from './sourceText';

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

describe('repairCollapsedDeclarations', () => {
  it('restores separators between a collapsed import and interface fields', () => {
    const source =
      "import { Feature } from '../types/feature' export interface FeatureCardProps { title: string feature: Feature readonly icon?: string }";

    expect(repairCollapsedDeclarations(source)).toBe(
      [
        "import { Feature } from '../types/feature'",
        'export interface FeatureCardProps {',
        '  title: string;',
        '  feature: Feature;',
        '  readonly icon?: string;',
        '}',
      ].join('\n'),
    );
  });

  it('does not rewrite declaration-looking text inside a string literal', () => {
    const source = 'export const label = "export interface X { a: string b: string }";';
    expect(repairCollapsedDeclarations(source)).toBeUndefined();
  });

  it('returns undefined for already separated source', () => {
    const source = "import React from 'react';\nexport const App = () => null;";
    expect(repairCollapsedDeclarations(source)).toBeUndefined();
  });
});
