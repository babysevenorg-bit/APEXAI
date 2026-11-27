import { atom } from 'nanostores';
import type { ApexQuestion } from '~/lib/common/apexQuestion';

export interface PendingApexQuestion {
  toolCallId: string;
  chatId?: string;
  generation: number;
  questions: ApexQuestion[];
}

export const pendingApexQuestion = atom<PendingApexQuestion | null>(null);

export function requestApexQuestion(request: PendingApexQuestion): void {
  pendingApexQuestion.set(request);
}

export function clearApexQuestion(toolCallId?: string): void {
  const current = pendingApexQuestion.get();

  if (!current || (toolCallId && current.toolCallId !== toolCallId)) {
    return;
  }

  pendingApexQuestion.set(null);
}
