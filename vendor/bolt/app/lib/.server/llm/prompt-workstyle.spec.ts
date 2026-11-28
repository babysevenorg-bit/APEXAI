import { describe, expect, it } from 'vitest';
import { withDevelopmentCommentaryWorkstyle } from './prompt-workstyle';

describe('withDevelopmentCommentaryWorkstyle', () => {
  it('should append <workstyle> block when not already present', () => {
    const basePrompt = 'You are an AI assistant.';
    const enhanced = withDevelopmentCommentaryWorkstyle(basePrompt);

    expect(enhanced).toContain(basePrompt);
    expect(enhanced).toContain('<workstyle>');
    expect(enhanced).toContain('</workstyle>');
    expect(enhanced).toContain('provide frequent short progress updates in plain English Markdown');
    expect(enhanced).toContain('Keep runtime load lightweight in WebContainer');
    expect(enhanced).toContain('call apex_ask_question with 1-4 short questions');
    expect(enhanced).toContain('include design questions in that same popup');
    expect(enhanced).toContain('<apex_design_palette_catalog>');
    expect(enhanced).toContain('primer-dark');
    expect(enhanced).toContain('Apex starter files are already in the project before you begin');
    expect(enhanced).toContain('<apex_professional_screen_patterns>');
    expect(enhanced).toContain('Build product screens, not generic demo pages');
    expect(enhanced).toContain('Developer/agent workspace');
    expect(enhanced).toContain('glinui-glass-violet-dark');
    expect(enhanced).toContain('blurssism-crema-light');
    expect(enhanced).toContain('aoleme-cyber-dashboard-dark');
    expect(enhanced).toContain('treat a visual prototype as only the first step');
    expect(enhanced).toContain('focused tests for critical paths');
    expect(enhanced).toContain('Never call the app production-ready until the relevant checks pass');
  });

  it('should preserve existing workstyle and append MCP guidance only once', () => {
    const basePrompt = 'You are an AI assistant.\n\n<workstyle>\nExisting instructions\n</workstyle>';
    const enhanced = withDevelopmentCommentaryWorkstyle(basePrompt);

    expect(enhanced).toContain('<workstyle>\nExisting instructions\n</workstyle>');
    expect(enhanced.match(/<workstyle>/g)).toHaveLength(1);
    expect(enhanced).toContain('<project_mcp_workflow>');
    expect(enhanced.match(/<apex_professional_screen_patterns>/g)).toHaveLength(1);
    expect(withDevelopmentCommentaryWorkstyle(enhanced)).toBe(enhanced);
  });

  it('instructs follow-ups to preserve unrelated files and use numbered patches', () => {
    const prompt = withDevelopmentCommentaryWorkstyle('Build the requested app.');
    expect(prompt).toContain('Follow-up requests must preserve the existing project');
    expect(prompt).toContain('Edit only files needed for the request');
    expect(prompt).toContain('project_replace_lines with inclusive startLine and endLine integers');
    expect(prompt).toContain("the read result's revision as expectedRevision");
    expect(prompt).toContain('You may include replacementReason');
    expect(prompt).toContain('Reuse a live preview server on follow-ups');
  });

  it('forbids fabricated Expo QR codes and requires Apex device QR tool', () => {
    const prompt = withDevelopmentCommentaryWorkstyle('Build the requested app.');

    expect(prompt).toContain('apex_start_expo_device_qr');
    expect(prompt).toContain('Never use expokr.com, qrcode-terminal');
    expect(prompt).toContain('ASCII QR art');
    expect(prompt).toContain('A localhost QR cannot work on a phone');
  });

  it('requires the real Apex local database kit and native viewer tab', () => {
    const prompt = withDevelopmentCommentaryWorkstyle('Build the requested app.');

    expect(prompt).toContain('call apex_enable_local_database (no arguments) before writing persistence code');
    expect(prompt).toContain('keep existing db/migrations and db/seed.sql files');
    expect(prompt).toContain('install, poll, run, poll steps exactly');
    expect(prompt).toContain('Port 5544 belongs to the database sidecar');
    expect(prompt).toContain('port 5173 belongs to the app dev server');
    expect(prompt).toContain('Poll that database process at most 10 times');
    expect(prompt).toContain('If either database tool fails, report the exact error once');
    expect(prompt).toContain(
      'call apex_open_database_viewer (no arguments) to open the real Penguin DB console in a native Apex tab',
    );
    expect(prompt).toContain('call apex_database_schema (no arguments)');
    expect(prompt).toContain('apex_database_query');
    expect(prompt).toContain('Do not generate a separate SQL console UI');
    expect(prompt).toContain('/_apex/db?view=tables&table=penguin_users');
  });
});
