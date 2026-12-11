import type { AnswerRunResult, PintiaQuestion } from '../../shared/types';
import { questionTypes } from '../question-types';

const isProgrammingQuestion = questionTypes.isProgramming;

export function hasAnswerChanges(result: AnswerRunResult): boolean {
  return Boolean(result.action === 'updated'
    || result.optionActions?.some(({ action }) => action === 'checked' || action === 'unchecked')
    || result.blankActions?.some(({ action }) => action === 'updated'));
}

export function validateAnswerQuestions(questions: PintiaQuestion[], programmingLanguage: string): void {
  if (questions.some(isProgrammingQuestion) && !programmingLanguage) {
    throw new Error('请先选择编程语言，并手动将 Pintia 编辑器切换到相同语言。');
  }
  const missingStatements = questions.filter((question) => isProgrammingQuestion(question) && !question.hasStatement);
  if (missingStatements.length) {
    throw new Error(`有 ${missingStatements.length} 道编程题未能读取完整题干；请确认题目详情接口可用后重新检测。`);
  }
  const missingOptions = questions.filter((question) =>
    (question.type === 'MULTIPLE_CHOICE' || question.type === 'MULTIPLE_CHOICE_MORE_THAN_ONE_ANSWER')
    && !question.options?.length
  );
  if (missingOptions.length) {
    const numbers = missingOptions.map((question) => question.number ?? question.id ?? '未知题号').join('、');
    throw new Error(`选择题 ${numbers} 未读取到选项，无法生成可靠答案；请重新检测题库。`);
  }
}

export function buildQuestionMetadata(questions: PintiaQuestion[]) {
  return questions.map((question) => {
    const rawId = question.id ?? question.apiData?.id ?? question.apiData?.problem_id ?? question.apiData?.question_id;
    const options = question.options || [];
    const fillBlankConfig = question.apiData?.problemConfig?.fillInTheBlankProblemConfig
      || question.apiData?.problemConfig?.fillInTheBlankForProgrammingProblemConfig
      || question.problemConfig?.fillInTheBlankProblemConfig
      || question.problemConfig?.fillInTheBlankForProgrammingProblemConfig;
    return {
      problemId: rawId === undefined || rawId === null ? null : String(rawId),
      questionNumber: question.number ?? null,
      type: question.type,
      ...(question.type === 'FILL_IN_THE_BLANK_FOR_PROGRAMMING'
        && Array.isArray(fillBlankConfig?.blanks)
        ? { fillBlankCount: fillBlankConfig.blanks.length }
        : {}),
      optionLabels: options.length <= 26
        ? options.map((_, index) => String.fromCharCode(65 + index))
        : []
    };
  });
}
