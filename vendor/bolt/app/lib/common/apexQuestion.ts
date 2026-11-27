export const APEX_QUESTION_TOOL = 'apex_ask_question';

export const MAX_QUESTION_COUNT = 4;
export const MAX_QUESTION_OPTIONS = 5;
export const MAX_QUESTION_HEADER_LENGTH = 30;
export const MAX_QUESTION_PROMPT_LENGTH = 240;
export const MAX_QUESTION_OPTION_LABEL_LENGTH = 60;
export const MAX_QUESTION_OPTION_DESCRIPTION_LENGTH = 160;

export interface ApexQuestionOption {
  label: string;
  description: string;
  recommended: boolean;
}

export interface ApexQuestion {
  header: string;
  question: string;
  options: ApexQuestionOption[];
  multiple: boolean;
}

export interface ApexQuestionAnswer {
  header: string;
  selected: string[];
  freeform: string;
}

interface UnknownRecord {
  [key: string]: unknown;
}

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function cleanText(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

function normalizeOption(value: unknown): ApexQuestionOption | null {
  if (!isRecord(value)) {
    return null;
  }

  const label = cleanText(value.label, MAX_QUESTION_OPTION_LABEL_LENGTH);

  if (!label) {
    return null;
  }

  return {
    label,
    description: cleanText(value.description, MAX_QUESTION_OPTION_DESCRIPTION_LENGTH),
    recommended: value.recommended === true,
  };
}

/**
 * Converts the LLM's structured question tool input into the bounded shape the
 * Apex dialog renders. Invalid input returns null so the tool can report it.
 */
export function normalizeApexQuestionInput(input: unknown): ApexQuestion[] | null {
  if (!isRecord(input) || !Array.isArray(input.questions) || input.questions.length === 0) {
    return null;
  }

  const questions: ApexQuestion[] = [];

  for (const rawQuestion of input.questions.slice(0, MAX_QUESTION_COUNT)) {
    if (!isRecord(rawQuestion)) {
      return null;
    }

    const header = cleanText(rawQuestion.header, MAX_QUESTION_HEADER_LENGTH);
    const question = cleanText(rawQuestion.question, MAX_QUESTION_PROMPT_LENGTH);

    if (!header || !question || !Array.isArray(rawQuestion.options)) {
      return null;
    }

    const options = rawQuestion.options
      .slice(0, MAX_QUESTION_OPTIONS)
      .map(normalizeOption)
      .filter((option): option is ApexQuestionOption => option !== null);

    if (options.length < 2) {
      return null;
    }

    questions.push({
      header,
      question,
      options,
      multiple: rawQuestion.multiple === true,
    });
  }

  return questions.length ? questions : null;
}

export function recommendedLabel(question: ApexQuestion): string | undefined {
  return question.options.find((option) => option.recommended)?.label;
}

/** The answer text sent back as the tool result so the model can continue the build. */
export function buildApexQuestionAnswerPrompt(questions: ApexQuestion[], answers: ApexQuestionAnswer[]): string {
  const lines = [
    'The user answered the Apex clarification questions. Use these answers to continue. Do not ask the same questions again.',
  ];

  questions.forEach((question, index) => {
    const answer = answers[index];
    const selected = answer?.selected?.length ? answer.selected.join(', ') : 'No option selected';
    const freeform = answer?.freeform?.trim() ? answer.freeform.trim() : 'No extra detail';

    lines.push('', `${index + 1}. ${question.header}: ${selected}`, `   Extra detail: ${freeform}`);
  });

  lines.push('', 'Continue the current build from these answers. Keep any unrelated work already completed.');

  return lines.join('\n');
}
