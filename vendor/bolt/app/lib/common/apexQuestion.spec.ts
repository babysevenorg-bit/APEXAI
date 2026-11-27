import { describe, expect, it } from 'vitest';
import { APEX_QUESTION_TOOL, buildApexQuestionAnswerPrompt, normalizeApexQuestionInput } from './apexQuestion';

const validInput = {
  questions: [
    {
      header: 'Auth scope',
      question: 'Which signup flow should the demo include?',
      options: [
        { label: 'Email only', description: 'Profile row, no password.', recommended: true },
        { label: 'Email + passkey', description: 'Adds a second step.' },
      ],
      multiple: false,
    },
    {
      header: 'Preview',
      question: 'Which pages should open first?',
      options: [{ label: 'Overview', recommended: true }, { label: 'Register' }, { label: 'Records' }],
      multiple: true,
    },
  ],
};

describe('Apex clarification questions', () => {
  it('uses an Apex-only tool name', () => {
    expect(APEX_QUESTION_TOOL).toBe('apex_ask_question');
  });

  it('normalizes valid question input and keeps recommendations', () => {
    const questions = normalizeApexQuestionInput(validInput);

    expect(questions).toHaveLength(2);
    expect(questions?.[0].header).toBe('Auth scope');
    expect(questions?.[0].multiple).toBe(false);
    expect(questions?.[0].options[0]).toMatchObject({ label: 'Email only', recommended: true });
    expect(questions?.[0].options).toHaveLength(2);
    expect(questions?.[1].multiple).toBe(true);
  });

  it.each([
    [{}],
    [{ questions: [] }],
    [{ questions: [{ header: 'Only one', question: 'Pick?', options: [{ label: 'Yes' }] }] }],
    [{ questions: [{ header: '', question: 'Pick?', options: [{ label: 'Yes' }, { label: 'No' }] }] }],
  ])('rejects malformed or incomplete input', (input) => {
    expect(normalizeApexQuestionInput(input)).toBeNull();
  });

  it('builds a continuation prompt from selected and free-form answers', () => {
    const questions = normalizeApexQuestionInput(validInput)!;

    const prompt = buildApexQuestionAnswerPrompt(questions, [
      { header: 'Auth scope', selected: ['Email only'], freeform: '' },
      { header: 'Preview', selected: ['Overview'], freeform: 'Also show SQL' },
    ]);

    expect(prompt).toContain('1. Auth scope: Email only');
    expect(prompt).toContain('2. Preview: Overview');
    expect(prompt).toContain('Also show SQL');
    expect(prompt).toContain('Do not ask the same questions again');
  });
});
