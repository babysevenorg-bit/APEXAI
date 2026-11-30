import { describe, expect, it } from 'vitest';
import { getFileRevision, validateProjectSource } from './projectFileValidation';

const misplacedMap = `export const App = () => (
  <ul>
    {[[1, 'Work']] as const}.map(
      ([id, label]) => <li key={id}>{label}</li>
    )}
  </ul>
);
`;

const fixedMap = misplacedMap.replace("{[[1, 'Work']] as const}", "{([[1, 'Work']] as const)");

describe('project source validation', () => {
  it('returns stable revisions that change with even a line-ending edit', async () => {
    const revision = await getFileRevision('hello\n');
    expect(await getFileRevision('hello\n')).toBe(revision);
    expect(await getFileRevision('hello\r\n')).not.toBe(revision);
  });

  it.each([
    ['App.tsx', "import React from 'react'\nexport default function App() { return <main>Hello</main> }\n"],
    ['main.mts', 'export const count: number = 1;'],
    ['main.jsx', 'export const App = () => <main>Hello</main>;'],
    ['main.cjs', 'module.exports = { value: 1 };'],
  ])('accepts valid %s without changing supplied content', async (filePath, content) => {
    await expect(validateProjectSource(filePath, content)).resolves.toEqual({ content });
  });

  it('restores statement-level escaped line breaks before saving', async () => {
    const escaped = "import React from 'react'\\nexport default function App() { return <main>Hello</main>; }\\n";

    await expect(validateProjectSource('src/App.tsx', escaped)).resolves.toEqual({
      content: "import React from 'react'\nexport default function App() { return <main>Hello</main>; }\n",
      sourceRepair: expect.stringContaining('escaped line breaks'),
    });
  });

  it('does not rewrite an escaped newline inside a string literal', async () => {
    const source = 'export const text = "line\\nbreak";';
    await expect(validateProjectSource('src/text.ts', source)).resolves.toEqual({ content: source });
  });

  it('repairs the flattened import and function shown in the failed preview', async () => {
    await expect(
      validateProjectSource('src/App.tsx', "import { ArrowRight } from 'lucide-react' function App() {}"),
    ).resolves.toEqual({
      content: "import { ArrowRight } from 'lucide-react'\nfunction App() {}",
      sourceRepair: expect.stringContaining('collapsed imports'),
    });
  });

  it('repairs collapsed type fields instead of rejecting the whole file', async () => {
    await expect(
      validateProjectSource(
        'src/types/feature.ts',
        'export interface Feature { title: string description: string icon: string }',
      ),
    ).resolves.toEqual({
      content: [
        'export interface Feature {',
        '  title: string;',
        '  description: string;',
        '  icon: string;',
        '}',
      ].join('\n'),
      sourceRepair: expect.stringContaining('collapsed imports'),
    });
  });

  it('repairs a JSX template expression emitted without backticks', async () => {
    const broken = [
      "import { forwardRef } from 'react';",
      'export const Button = forwardRef((props, ref) => {',
      '  const baseClasses = "btn";',
      '  const variantClasses = { primary: "btn-primary" };',
      '  return (',
      '    <button ref={ref} className={${baseClasses} ${variantClasses.primary}} />',
      '  );',
      '});',
      '',
    ].join('\n');
    const repaired = broken.replace(
      'className={${baseClasses} ${variantClasses.primary}}',
      'className={`${baseClasses} ${variantClasses.primary}`}',
    );

    await expect(validateProjectSource('src/components/Button.tsx', broken)).resolves.toEqual({
      content: repaired,
      sourceRepair: expect.stringContaining('backticks'),
    });
  });

  it('repairs a mixed JSX class expression emitted without backticks', async () => {
    const classExpression = "className={header ${scrolled ? 'scrolled' : ''}}";
    const repairedExpression = "className={`header ${scrolled ? 'scrolled' : ''}`}";

    const source = [
      "import { useState } from 'react';",
      'export default function Header() {',
      '  const [scrolled, setScrolled] = useState(false);',
      `  return <header ${classExpression} role="banner" />;`,
      '}',
      '',
    ].join('\n');

    await expect(validateProjectSource('src/components/Header.tsx', source)).resolves.toEqual({
      content: source.replace(classExpression, repairedExpression),
      sourceRepair: expect.stringContaining('backticks'),
    });
  });

  it('repairs escaped line breaks together with a mixed JSX class expression', async () => {
    const classExpression = "className={header ${scrolled ? 'scrolled' : ''}}";
    const repairedExpression = "className={`header ${scrolled ? 'scrolled' : ''}`}";

    const source = [
      "import { useState } from 'react';",
      'export default function Header() {',
      `  return <header ${classExpression} />;`,
      '}',
      '',
    ].join('\n');

    await expect(validateProjectSource('src/components/Header.tsx', source.replace(/\n/g, '\\n'))).resolves.toEqual({
      content: source.replace(classExpression, repairedExpression),
      sourceRepair: expect.stringContaining('backticks'),
    });
  });

  it('rejects incomplete JSX while allowing non-JS files to use their own syntax', async () => {
    await expect(validateProjectSource('App.tsx', 'export const App = () => <main>')).rejects.toThrow(
      'Syntax check failed',
    );
    await expect(validateProjectSource('page.md', '<main>')).resolves.toEqual({ content: '<main>' });
  });

  it.each(['\n', '\r\n'])('fixes the misplaced JSX map brace while preserving %j line endings', async (newline) => {
    const source = misplacedMap.replace(/\n/g, newline);
    await expect(validateProjectSource('PomodoroTimer.tsx', source, { repairJsxMap: true })).resolves.toEqual({
      content: fixedMap.replace(/\n/g, newline),
      sourceRepair: expect.stringContaining('.map()'),
    });
  });

  it('provides a focused correction when validation does not allow automatic edits', async () => {
    await expect(validateProjectSource('PomodoroTimer.tsx', misplacedMap)).rejects.toThrow('Keep the whole .map()');
  });

  it('rejects a correction when a separate syntax error remains', async () => {
    await expect(
      validateProjectSource('PomodoroTimer.tsx', `${misplacedMap}\nexport const broken =`, { repairJsxMap: true }),
    ).rejects.toThrow('File was not saved');
  });
});
