import { useEffect, useState } from 'react';
import { Dialog, DialogButton, DialogDescription, DialogRoot, DialogTitle } from '~/components/ui/Dialog';
import type { ApexQuestionAnswer } from '~/lib/common/apexQuestion';
import type { PendingApexQuestion } from '~/lib/stores/apexQuestion';
import { classNames } from '~/utils/classNames';

interface ApexQuestionDialogProps {
  request: PendingApexQuestion | null;
  onSubmit: (answers: ApexQuestionAnswer[]) => void;
  onDismiss: () => void;
}

function initialAnswers(request: PendingApexQuestion | null): ApexQuestionAnswer[] {
  if (!request) {
    return [];
  }

  return request.questions.map((question) => ({
    header: question.header,
    selected: question.options.filter((option) => option.recommended).map((option) => option.label),
    freeform: '',
  }));
}

export function ApexQuestionDialog({ request, onSubmit, onDismiss }: ApexQuestionDialogProps) {
  const [answers, setAnswers] = useState<ApexQuestionAnswer[]>(() => initialAnswers(request));

  useEffect(() => {
    setAnswers(initialAnswers(request));
  }, [request?.toolCallId]);

  if (!request) {
    return null;
  }

  const canSubmit = answers.every((answer, index) => {
    const question = request.questions[index];

    return answer.selected.length > 0 || Boolean(answer.freeform.trim()) || question.options.length === 0;
  });

  function toggleOption(questionIndex: number, label: string, multiple: boolean) {
    setAnswers((current) =>
      current.map((answer, index) => {
        if (index !== questionIndex) {
          return answer;
        }

        if (!multiple) {
          return { ...answer, selected: [label] };
        }

        return {
          ...answer,
          selected: answer.selected.includes(label)
            ? answer.selected.filter((item) => item !== label)
            : [...answer.selected, label],
        };
      }),
    );
  }

  function updateFreeform(questionIndex: number, freeform: string) {
    setAnswers((current) =>
      current.map((answer, index) => (index === questionIndex ? { ...answer, freeform } : answer)),
    );
  }

  return (
    <DialogRoot open onOpenChange={(open) => !open && onDismiss()}>
      <Dialog className="max-h-[85vh] w-[min(680px,calc(100vw-32px))] overflow-hidden" showCloseButton={false}>
        <div className="flex items-center justify-between border-b border-bolt-elements-borderColor px-5 py-4">
          <div>
            <DialogTitle>Clarify before Apex builds</DialogTitle>
            <DialogDescription>
              Pick an answer for each question. Apex pre-selects its recommendation, and you can always type your own.
            </DialogDescription>
          </div>
          <span className="rounded-full bg-purple-500/15 px-2 py-1 text-[10px] font-semibold text-purple-400">
            Recommended
          </span>
        </div>

        <div className="max-h-[60vh] space-y-5 overflow-y-auto px-5 py-4">
          {request.questions.map((question, questionIndex) => {
            const answer = answers[questionIndex];
            const inputType = question.multiple ? 'checkbox' : 'radio';
            const name = `apex-question-${request.toolCallId}-${questionIndex}`;

            return (
              <fieldset key={`${request.toolCallId}-${questionIndex}`}>
                <legend className="text-sm font-medium text-bolt-elements-textPrimary">
                  {questionIndex + 1}. {question.header}
                </legend>
                <p className="mt-1 text-xs text-bolt-elements-textSecondary">{question.question}</p>
                <div className="mt-3 space-y-2">
                  {question.options.map((option) => {
                    const checked = answer.selected.includes(option.label);

                    return (
                      <label
                        key={option.label}
                        className={classNames(
                          'flex cursor-pointer gap-3 rounded-lg border px-3 py-2 text-xs',
                          checked
                            ? 'border-purple-500 bg-purple-500/10 text-bolt-elements-textPrimary'
                            : 'border-bolt-elements-borderColor text-bolt-elements-textSecondary hover:bg-bolt-elements-background-depth-2',
                        )}
                      >
                        <input
                          type={inputType}
                          name={name}
                          checked={checked}
                          onChange={() => toggleOption(questionIndex, option.label, question.multiple)}
                          className="mt-0.5"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-2 font-medium">
                            {option.label}
                            {option.recommended && (
                              <span className="rounded bg-purple-500/20 px-1.5 py-0.5 text-[10px] text-purple-400">
                                Apex recommends
                              </span>
                            )}
                          </span>
                          {option.description && <span className="mt-1 block text-[11px]">{option.description}</span>}
                        </span>
                      </label>
                    );
                  })}
                </div>
                <label className="mt-3 block text-xs text-bolt-elements-textSecondary">
                  Your own answer (optional)
                  <input
                    aria-label={`${question.header} custom answer`}
                    value={answer.freeform}
                    onChange={(event) => updateFreeform(questionIndex, event.target.value)}
                    placeholder="Type something different…"
                    className="mt-1 w-full rounded-md border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 p-2 text-xs text-bolt-elements-textPrimary"
                  />
                </label>
              </fieldset>
            );
          })}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-bolt-elements-borderColor px-5 py-3">
          <DialogButton type="secondary" onClick={onDismiss}>
            Cancel
          </DialogButton>
          <DialogButton type="primary" disabled={!canSubmit} onClick={() => onSubmit(answers)}>
            Use these answers
          </DialogButton>
        </div>
      </Dialog>
    </DialogRoot>
  );
}
