/**
 * Recovered tool calls are executed by `agent-stream`, but small models also
 * print the call markup as plain text. Apex strips that markup so the raw
 * `<tool_call>` / `<function=…>` / `<arg_key>…` blocks never reach the UI;
 * the actual tool invocation still runs separately.
 */

const TOOL_CALL_BLOCK = /<(?:tool_call|toolCall|invoke)\b[^>]*>[\s\S]*?<\/(?:tool_call|toolCall|invoke)>/gi;
const FUNCTION_EQUALS_BLOCK = /<function\s*=[^>]*>[\s\S]*?<\/function\s*>/gi;
const FUNCTION_NAME_BLOCK = /<function\s+name\s*=\s*["'][^"']*["'][^>]*>[\s\S]*?<\/function\s*>/gi;
const STRAY_ARG_PAIR = /<arg_key>[\s\S]*?<\/arg_key>\s*<arg_value>[\s\S]*?<\/arg_value>/gi;
const STRAY_PARAMETER = /<parameter\b[^>]*>[\s\S]*?<\/parameter\s*>/gi;
const STRAY_FUNCTION_TAG = /<\/?function\b[^>]*>/gi;
const STRAY_TOOL_TAG = /<\/?(?:tool_call|toolCall|invoke)\b[^>]*>/gi;
const TRAILING_PARTIAL = /<(?:tool_call|toolCall|invoke|function|arg_key|arg_value|parameter)\b[^]*$/i;

export function stripToolCallMarkup(text: string): string {
  if (!text) {
    return text;
  }

  let out = text;

  out = out.replace(TOOL_CALL_BLOCK, '');
  out = out.replace(FUNCTION_NAME_BLOCK, '');
  out = out.replace(FUNCTION_EQUALS_BLOCK, '');
  out = out.replace(STRAY_ARG_PAIR, '');
  out = out.replace(STRAY_PARAMETER, '');

  /* Drop a half-streamed opener / unclosed block at the very end. */
  out = out.replace(TRAILING_PARTIAL, '');

  out = out.replace(STRAY_FUNCTION_TAG, '');
  out = out.replace(STRAY_TOOL_TAG, '');

  /* Collapse blank lines left behind by removed blocks. */
  out = out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n');

  return out.trim();
}
