import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildQuestionMetadata,
  validateAnswerQuestions
} from '../src/content/assistant/assistant-answer-questions.ts';

test('requires programming language, complete statements, and readable choice options', () => {
  const programmingQuestion = { type: 'PROGRAMMING', hasStatement: false };
  assert.throws(() => validateAnswerQuestions([programmingQuestion], ''), /选择编程语言/);
  assert.throws(() => validateAnswerQuestions([programmingQuestion], 'Python 3'), /未能读取完整题干/);
  assert.throws(() => validateAnswerQuestions([{ type: 'MULTIPLE_CHOICE' }], 'Python 3'), /未读取到选项/);
});

test('builds question metadata with IDs, blank counts, and supported option labels', () => {
  const [metadata] = buildQuestionMetadata([{
    id: 'question-1',
    number: 2,
    type: 'FILL_IN_THE_BLANK_FOR_PROGRAMMING',
    options: ['first', 'second'],
    apiData: {
      problemConfig: {
        fillInTheBlankForProgrammingProblemConfig: {
          blanks: [{ index: 0 }, { index: 1 }]
        }
      }
    }
  }]);

  assert.deepEqual(metadata, {
    problemId: 'question-1',
    questionNumber: 2,
    type: 'FILL_IN_THE_BLANK_FOR_PROGRAMMING',
    fillBlankCount: 2,
    optionLabels: ['A', 'B']
  });
});
