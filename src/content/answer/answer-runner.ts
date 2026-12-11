import { answerContract } from '../../shared/answer-contract';
import { programmingEditorsWithin, visibleProgrammingEditors } from '../programming-editor';
import { programmingAnswerInjector, programmingAnswerText } from './programming-answer-injector';
import { injectProgrammingBlankAnswers } from './programming-blank-inputs';
import { saveManager } from './save-manager';
import type { AnswerInjector, InjectionResult, TextControl } from './answer-runner-types';
import type {
  AnswerRunReport,
  JsonValue,
  PintiaAnswerItem,
  PintiaAnswerPayload,
  PintiaAnswerRunnerApi
} from '../../shared/types';

type QuestionResolution =
  | { success: true; root: Element }
  | { success: false; reason: string };
type InternalAnswerRunResult = Record<string, unknown> & { success: boolean; skipped?: boolean };

  const supportedTypes = ['PROGRAMMING', 'SQL_PROGRAMMING', 'CODE_COMPLETION', 'MULTIPLE_CHOICE', 'MULTIPLE_CHOICE_MORE_THAN_ONE_ANSWER', 'TRUE_OR_FALSE', 'FILL_IN_THE_BLANK', 'FILL_IN_THE_BLANK_FOR_PROGRAMMING'];
  const isProgrammingType = (type: string): boolean =>
    type === 'PROGRAMMING' || type === 'SQL_PROGRAMMING' || type === 'CODE_COMPLETION';

  const AnswerParser = {
    parse(text: string, expectedProblemSetId?: string | null): PintiaAnswerPayload {
      return answerContract.parse(text, expectedProblemSetId);
    }
  };

  const QuestionResolver = {
    resolve(problemId: string): QuestionResolution {
      const root = document.getElementById(problemId);
      return root
        ? { success: true, root }
        : { success: false, reason: 'question container not found' };
    }
  };

  function problemIdFromLocation(items: PintiaAnswerItem[]): string | null {
    const pathSegments = location.pathname.split('/').filter(Boolean).map((segment) => {
      try {
        return decodeURIComponent(segment);
      } catch (_) {
        return segment;
      }
    });
    const queryValues = [...new URLSearchParams(location.search).values()];
    const matches = items.filter(({ problemId }) => pathSegments.includes(problemId)
      || queryValues.includes(problemId));
    return matches.length === 1 ? matches[0].problemId : null;
  }

  function resolveQuestion(item: PintiaAnswerItem, allowSingleEditorFallback = false): QuestionResolution {
    const question = QuestionResolver.resolve(item.problemId);
    if (!isProgrammingType(item.type)) return question;
    if (question.success && programmingEditorsWithin(question.root).length === 1) {
      return question;
    }
    if (!allowSingleEditorFallback) return question;
    const visibleEditors = visibleProgrammingEditors();
    return visibleEditors.length === 1
      ? { success: true, root: visibleEditors[0] }
      : { success: false, reason: 'question container not found and no unique visible code editor is available' };
  }

  const typeNavigationIds: Record<string, string> = {
    MULTIPLE_CHOICE: 'MULTIPLE_CHOICE',
    MULTIPLE_CHOICE_MORE_THAN_ONE_ANSWER: 'MULTIPLE_CHOICE_MORE_THAN_ONE_ANSWER',
    TRUE_OR_FALSE: 'TRUE_OR_FALSE',
    FILL_IN_THE_BLANK: 'FILL_IN_THE_BLANK',
    FILL_IN_THE_BLANK_FOR_PROGRAMMING: 'FILL_IN_THE_BLANK_FOR_PROGRAMMING'
  };

  const QuestionTypeNavigator = {
    async navigate(type: string, items: PintiaAnswerItem[]): Promise<{ success: boolean; reason?: string }> {
      const hasQuestion = () => items.some((item) => {
        const question = document.getElementById(item.problemId);
        return question && question.getClientRects().length > 0;
      });
      if (hasQuestion()) return { success: true };

      const navigationId = typeNavigationIds[type];
      if (!navigationId) return { success: false, reason: `navigation id not configured for type: ${type}` };
      const control = document.getElementById(navigationId);
      if (!control || control.tagName !== 'A' || control.getClientRects().length === 0) {
        return { success: false, reason: `question type navigation not found: ${navigationId}` };
      }
      try {
        control.click();
      } catch (error) {
        return {
          success: false,
          reason: `question type navigation failed: ${error instanceof Error ? error.message : navigationId}`
        };
      }

      const deadline = Date.now() + 5000;
      while (!hasQuestion() && Date.now() < deadline) {
        await new Promise((resolve) => window.setTimeout(resolve, 100));
      }
      return hasQuestion()
        ? { success: true }
        : { success: false, reason: `questions did not load after switching to ${navigationId}` };
    }
  };

  function radioFor(problemId: string, option: string, root: Element): HTMLInputElement | null {
    const input = document.getElementById(`input-radio-option-${problemId}-${option}`);
    return input instanceof HTMLInputElement
      && input.type === 'radio'
      && input.name === problemId
      && root.contains(input)
      ? input
      : null;
  }

  function stringAnswer(item: PintiaAnswerItem): string {
    if (typeof item.answer !== 'string') throw new Error('answer must be a string');
    return item.answer;
  }

  function stringArrayAnswer(item: PintiaAnswerItem): string[] {
    if (!Array.isArray(item.answer) || !item.answer.every((value) => typeof value === 'string')) {
      throw new Error('answer must be an array of strings');
    }
    return item.answer;
  }

  function booleanAnswer(item: PintiaAnswerItem): boolean {
    if (typeof item.answer !== 'boolean') throw new Error('answer must be a boolean');
    return item.answer;
  }

  const SingleChoiceInjector: AnswerInjector = {
    inject(item, root) {
      const input = radioFor(item.problemId, stringAnswer(item), root);
      if (!input) return { success: false, reason: 'target radio option not found' };
      const changed = !input.checked;
      if (changed) input.click();
      return input.checked
        ? { success: true, action: changed ? 'updated' : 'unchanged' }
        : { success: false, reason: 'radio option did not become checked' };
    }
  };

  const MultipleChoiceInjector: AnswerInjector = {
    inject(item, root) {
      const inputs = [...root.querySelectorAll('input[type="checkbox"]')]
        .filter((input): input is HTMLInputElement => input instanceof HTMLInputElement)
        .filter((input) => input.name === item.problemId
          && input.id.startsWith(`input-checkbox-option-${item.problemId}-`));
      const answers = stringArrayAnswer(item);
      const desiredAnswers = new Set(answers);
      const availableOptions = new Set(inputs.map((input) => input.id.slice(`input-checkbox-option-${item.problemId}-`.length)));
      const missingOption = answers.find((option) => !availableOptions.has(option));
      if (missingOption) return { success: false, reason: `checkbox option not found: ${missingOption}` };

      const optionActions: Array<{ option: string; action: string }> = [];
      inputs.forEach((input) => {
        const option = input.id.slice(`input-checkbox-option-${item.problemId}-`.length);
        const shouldBeChecked = desiredAnswers.has(option);
        if (input.checked !== shouldBeChecked) {
          input.click();
          optionActions.push({ option, action: shouldBeChecked ? 'checked' : 'unchecked' });
        } else {
          optionActions.push({ option, action: shouldBeChecked ? 'already_checked' : 'already_unchecked' });
        }
      });
      return {
        success: true,
        action: optionActions.some(({ action }) => action === 'checked' || action === 'unchecked') ? 'updated' : 'unchanged',
        optionActions
      };
    }
  };

  const TrueFalseInjector: AnswerInjector = {
    inject(item, root) {
      return SingleChoiceInjector.inject({
        ...item,
        answer: booleanAnswer(item) ? 'TRUE' : 'FALSE'
      }, root);
    }
  };

  function blankInput(root: Element, index: number): TextControl | null {
    const matches = [...root.querySelectorAll('[data-blank-index]')]
      .filter((element) => element.getAttribute('data-blank-index') === String(index));
    if (matches.length !== 1) return null;
    const blank = matches[0];
    if (blank instanceof HTMLInputElement || blank instanceof HTMLTextAreaElement) return blank;
    return blank.querySelector<HTMLInputElement | HTMLTextAreaElement>('input, textarea');
  }

  function setInputValue(input: TextControl, value: string): void {
    let prototype = input;
    let setter;
    while (prototype && !setter) {
      setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
      prototype = Object.getPrototypeOf(prototype);
    }
    if (setter) setter.call(input, value);
    else input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  const FillBlankInjector: AnswerInjector = {
    async inject(item, root) {
      const answers = stringArrayAnswer(item);
      const blankActions: Array<{ index: number; action: string }> = [];
      const action = () => blankActions.some(({ action: blankAction }) => blankAction === 'updated')
        ? 'updated'
        : 'unchanged';
      if (item.type === 'FILL_IN_THE_BLANK_FOR_PROGRAMMING') {
        return injectProgrammingBlankAnswers(root, answers, setInputValue);
      }

      const inputs = answers.map((_answer, index) => blankInput(root, index));
      for (let index = 0; index < answers.length; index += 1) {
        const input = inputs[index];
        if (!input) {
          return {
            success: false,
            reason: `blank input not found: ${index}`,
            action: action(),
            blankActions
          };
        }
        const changed = input.value !== answers[index];
        if (changed) setInputValue(input, answers[index]);
        blankActions.push({ index, action: changed ? 'updated' : 'unchanged' });
        if (input.value !== answers[index]) {
          return {
            success: false,
            reason: `blank value did not update: ${index}`,
            action: action(),
            blankActions
          };
        }
      }
      return {
        success: true,
        action: action(),
        blankActions
      };
    }
  };

  function checkedRadio(item: PintiaAnswerItem, root: Element): boolean {
    const input = radioFor(item.problemId, item.type === 'TRUE_OR_FALSE'
      ? (booleanAnswer(item) ? 'TRUE' : 'FALSE')
      : stringAnswer(item), root);
    return Boolean(input?.checked);
  }

  const AnswerVerifier = {
    async verify(item: PintiaAnswerItem, root: Element, injected?: InjectionResult): Promise<{ success: boolean; reason?: string }> {
      if (isProgrammingType(item.type)) {
        const typedCharacters = [...programmingAnswerText(item)].length;
        return injected?.success && injected.typedCharacters === typedCharacters
          ? { success: true }
          : { success: false, reason: 'programming answer typing verification failed' };
      }
      if (item.type === 'MULTIPLE_CHOICE' || item.type === 'TRUE_OR_FALSE') {
        return checkedRadio(item, root)
          ? { success: true }
          : { success: false, reason: 'answer verification failed' };
      }
      if (item.type === 'MULTIPLE_CHOICE_MORE_THAN_ONE_ANSWER') {
        const answers = stringArrayAnswer(item);
        const actual = new Set<string>([...root.querySelectorAll('input[type="checkbox"]')]
          .filter((input): input is HTMLInputElement => input instanceof HTMLInputElement)
          .filter((input) => input.name === item.problemId
            && input.id.startsWith(`input-checkbox-option-${item.problemId}-`)
            && input.checked)
          .map((input) => input.id.slice(`input-checkbox-option-${item.problemId}-`.length)));
        const desired = new Set(answers);
        const matches = actual.size === desired.size && [...desired].every((option) => actual.has(option));
        return matches
          ? { success: true }
          : { success: false, reason: 'answer verification failed' };
      }
      if (item.type === 'FILL_IN_THE_BLANK_FOR_PROGRAMMING') {
        return injected?.success
          ? { success: true }
          : { success: false, reason: 'answer verification failed' };
      }
      if (item.type === 'FILL_IN_THE_BLANK') {
        const answers = stringArrayAnswer(item);
        const inputs = answers.map((_answer, index) => blankInput(root, index));
        const matches = inputs.length === answers.length
          && answers.every((value, index) => inputs[index]?.value === value);
        return matches
          ? { success: true }
          : { success: false, reason: 'answer verification failed' };
      }
      return { success: false, reason: 'unsupported question type' };
    }
  };

  function currentAnswer(item: PintiaAnswerItem, root: Element): JsonValue | null {
    if (item.type === 'MULTIPLE_CHOICE' || item.type === 'TRUE_OR_FALSE') {
      const input = [...root.querySelectorAll<HTMLInputElement>('input[type="radio"]')]
        .find((candidate) => candidate.name === item.problemId
          && candidate.checked
          && candidate.id.startsWith(`input-radio-option-${item.problemId}-`));
      return input
        ? input.id.slice(`input-radio-option-${item.problemId}-`.length)
        : null;
    }
    if (item.type === 'MULTIPLE_CHOICE_MORE_THAN_ONE_ANSWER') {
      return [...root.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')]
        .filter((input) => input.name === item.problemId
          && input.id.startsWith(`input-checkbox-option-${item.problemId}-`)
          && input.checked)
        .map((input) => input.id.slice(`input-checkbox-option-${item.problemId}-`.length));
    }
    if (item.type === 'FILL_IN_THE_BLANK') {
      return stringArrayAnswer(item).map((_answer, index) => blankInput(root, index)?.value ?? null);
    }
    return null;
  }

  const injectors: Record<string, AnswerInjector> = {
    PROGRAMMING: programmingAnswerInjector,
    SQL_PROGRAMMING: programmingAnswerInjector,
    CODE_COMPLETION: programmingAnswerInjector,
    MULTIPLE_CHOICE: SingleChoiceInjector,
    MULTIPLE_CHOICE_MORE_THAN_ONE_ANSWER: MultipleChoiceInjector,
    TRUE_OR_FALSE: TrueFalseInjector,
    FILL_IN_THE_BLANK: FillBlankInjector,
    FILL_IN_THE_BLANK_FOR_PROGRAMMING: FillBlankInjector
  };

  function requiresBatchSave(payload: PintiaAnswerPayload, allowedTypes: string[]): boolean {
    const selectedTypes = new Set(allowedTypes);
    return supportedTypes.filter((type) => selectedTypes.has(type)
      && payload.answers.some((item) => item.type === type)).length > 1;
  }

  const TaskRunner = {
    async run(
      payload: PintiaAnswerPayload,
      allowedTypes: string[] = supportedTypes,
      options: { save?: boolean } = {}
    ):     Promise<AnswerRunReport> {
      const selectedTypes = new Set(allowedTypes);
      const answers = payload.answers.filter((item) => selectedTypes.has(item.type));
      const forcedBatchSave = requiresBatchSave(payload, allowedTypes);
      const saveRequested = options.save !== false || forcedBatchSave;
      const results: Array<InternalAnswerRunResult | undefined> = new Array(answers.length);
      let saved = false;
      let saveSafe = true;
      const programmingAnswers = answers.filter((item) => isProgrammingType(item.type));
      const currentPageProblemId = problemIdFromLocation(programmingAnswers);
      if (currentPageProblemId) {
        answers.forEach((item, index) => {
          if (isProgrammingType(item.type) && item.problemId !== currentPageProblemId) {
            results[index] = {
              questionNumber: item.questionNumber,
              problemId: item.problemId,
              type: item.type,
              success: false,
              skipped: true,
              reason: 'programming question is on a different page'
            };
          }
        });
      }

      answers.forEach((item, index) => {
        if (!injectors[item.type]) {
          results[index] = {
            questionNumber: item.questionNumber,
            problemId: item.problemId,
            type: item.type,
            success: false,
            skipped: true,
            reason: 'unsupported question type'
          };
        }
      });

      for (const type of supportedTypes) {
        const batch = answers
          .map((item, index) => ({ item, index }))
          .filter(({ item, index }) => item.type === type && !results[index]);
        if (!batch.length) continue;

        const navigation = isProgrammingType(type)
          ? { success: true }
          : await QuestionTypeNavigator.navigate(type, batch.map(({ item }) => item));
        if (!navigation.success) {
          batch.forEach(({ item, index }) => {
            results[index] = {
              questionNumber: item.questionNumber,
              problemId: item.problemId,
              type,
              success: false,
              reason: navigation.reason || 'question type navigation failed'
            };
          });
          continue;
        }

        let batchHasVerifiedAnswer = false;

        for (const { item, index } of batch) {
          try {
            const question = resolveQuestion(item, isProgrammingType(type) && batch.length === 1);
            if (!question.success) {
              results[index] = {
                questionNumber: item.questionNumber,
                problemId: item.problemId,
                type,
                success: false,
                reason: question.reason
              };
              continue;
            }
            const answerContext = {
              ...(isProgrammingType(type) || item.type === 'FILL_IN_THE_BLANK_FOR_PROGRAMMING'
                ? {}
                : { previousAnswer: currentAnswer(item, question.root) }),
              targetAnswer: Array.isArray(item.answer) ? [...item.answer] : item.answer
            };
            const injected = await injectors[type].inject(item, question.root);
            if (injected.saveUnsafe) saveSafe = false;
            if (!injected.success) {
              results[index] = {
                questionNumber: item.questionNumber,
                problemId: item.problemId,
                type,
                success: false,
                ...(injected.skipped ? { skipped: true } : {}),
                reason: injected.reason,
                ...answerContext,
                ...(injected.action ? { action: injected.action } : {}),
                ...(injected.typedCharacters !== undefined ? { typedCharacters: injected.typedCharacters } : {}),
                ...(injected.optionActions ? { optionActions: injected.optionActions } : {}),
                ...(injected.blankActions ? { blankActions: injected.blankActions } : {})
              };
              continue;
            }
            const verification = await AnswerVerifier.verify(item, question.root, injected);
            results[index] = verification.success
              ? {
                questionNumber: item.questionNumber,
                problemId: item.problemId,
                type,
                success: true,
                ...answerContext,
                action: injected.action,
                ...(injected.typedCharacters !== undefined ? { typedCharacters: injected.typedCharacters } : {}),
                ...(injected.optionActions ? { optionActions: injected.optionActions } : {}),
                ...(injected.blankActions ? { blankActions: injected.blankActions } : {})
              }
              : {
                questionNumber: item.questionNumber,
                problemId: item.problemId,
                type,
                success: false,
                reason: verification.reason,
                ...answerContext,
                action: injected.action,
                ...(injected.optionActions ? { optionActions: injected.optionActions } : {}),
                ...(injected.blankActions ? { blankActions: injected.blankActions } : {})
              };
            if (verification.success) batchHasVerifiedAnswer = true;
          } catch (error) {
            results[index] = {
              questionNumber: item.questionNumber,
              problemId: item.problemId,
              type,
              success: false,
              reason: error instanceof Error ? error.message : 'answer injection failed'
            };
          }
        }

        if (batchHasVerifiedAnswer && saveRequested && saveSafe) {
          const saveResult = await saveManager.save();
          if (saveResult.success) saved = true;
          if (!saveResult.success) {
            batch.forEach(({ index }) => {
              if (results[index]?.success) {
                results[index] = { ...results[index], success: false, reason: saveResult.reason };
              }
            });
            if (saveRequested) {
              const remainingTypes = new Set(supportedTypes.slice(supportedTypes.indexOf(type) + 1));
              for (const { item, index } of answers
                .map((item, index) => ({ item, index }))
                .filter(({ item, index }) => remainingTypes.has(item.type) && !results[index])) {
                results[index] = {
                  questionNumber: item.questionNumber,
                  problemId: item.problemId,
                  type: item.type,
                  success: false,
                  reason: 'stopped because the previous question type batch could not be saved'
                };
              }
              break;
            }
          }
        }
      }

      answers.forEach((item, index) => {
        if (results[index]) return;
        results[index] = {
          questionNumber: item.questionNumber,
          problemId: item.problemId,
          type: item.type,
          success: false,
          skipped: true,
          reason: 'unsupported question type'
        };
      });

      const completedResults = results.filter(
        (result): result is InternalAnswerRunResult => result !== undefined
      );
      const summary = {
        total: completedResults.length,
        success: completedResults.filter((result) => result.success).length,
        failed: completedResults.filter((result) => !result.success && !result.skipped).length,
        skipped: completedResults.filter((result) => result.skipped).length
      };
      return {
        success: summary.total > 0 && summary.failed === 0 && summary.skipped === 0,
        problemSetId: payload.problemSetId,
        saveRequested,
        saved,
        summary,
        results: completedResults
      };
    }
  };

export const answerRunner: PintiaAnswerRunnerApi = {
    parse: AnswerParser.parse,
    requiresBatchSave,
    run: TaskRunner.run
};