import { describe, expect, it } from 'vitest';
import { stripToolCallMarkup } from './toolCallMarkup';

describe('stripToolCallMarkup', () => {
  it('removes recovered <tool_call> blocks', () => {
    const text =
      'All tasks completed.<tool_call>agent_complete<arg_key>outcome</arg_key><arg_value>complete</arg_value></tool_call>';

    expect(stripToolCallMarkup(text)).toBe('All tasks completed.');
  });

  it('removes <function=…> blocks', () => {
    expect(stripToolCallMarkup('Before<function=project_read_file>{"path":"a"}</function>After')).toBe('BeforeAfter');
  });

  it('removes stray arg_key/arg_value pairs', () => {
    expect(stripToolCallMarkup('x<arg_key>path</arg_key><arg_value>a.ts</arg_value>y')).toBe('xy');
  });

  it('removes a half-streamed trailing opener', () => {
    expect(stripToolCallMarkup('working…<tool_call>project_rea')).toBe('working…');
  });

  it('keeps normal prose', () => {
    expect(stripToolCallMarkup('Run npm run dev then npm run build.')).toBe('Run npm run dev then npm run build.');
  });
});
