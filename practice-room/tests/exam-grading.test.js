import assert from 'node:assert/strict'
import test from 'node:test'
import { evaluateExamQuestion } from '../src/features/exam/exam-grading.ts'

function question(type = 'SINGLE_CHOICE') {
  return {
    id: 'q-1',
    key: 'question-1',
    number: 1,
    sourceNumber: 1,
    type,
    text: '题目',
    options: ['甲', '乙'],
    blankCount: 1,
    score: 2,
    imageUrls: [],
    sourceUrl: null
  }
}

function accepted(answer) {
  return {
    problemId: 'q-1',
    questionNumber: 1,
    type: 'SINGLE_CHOICE',
    answer,
    problemStatus: 'PROBLEM_ACCEPTED'
  }
}

test('grades only reliably comparable exam answers and records blanks separately', () => {
  assert.equal(evaluateExamQuestion(question(), null, accepted('A')), 'unanswered')
  assert.equal(evaluateExamQuestion(question(), 'A', accepted('A')), 'correct')
  assert.equal(evaluateExamQuestion(question(), 'B', accepted('A')), 'wrong')
  assert.equal(
    evaluateExamQuestion(question(), 'A', { ...accepted('A'), problemStatus: 'PROBLEM_SUBMITTED' }),
    'unjudged'
  )
})

test('requires the exact option set for multiple choice', () => {
  const multiple = question('MULTIPLE_CHOICE_MORE_THAN_ONE_ANSWER')
  assert.equal(evaluateExamQuestion(multiple, ['A', 'B'], accepted(['A', 'B'])), 'correct')
  assert.equal(evaluateExamQuestion(multiple, ['A'], accepted(['A', 'B'])), 'wrong')
})

test('keeps subjective and programming questions for manual review', () => {
  assert.equal(
    evaluateExamQuestion(question('SUBJECTIVE'), '我的答案', accepted('参考答案')),
    'manual'
  )
  assert.equal(
    evaluateExamQuestion(
      question('FILL_IN_THE_BLANK_FOR_PROGRAMMING'),
      ['a', 'b'],
      accepted(['a', 'b'])
    ),
    'manual'
  )
})

test('does not declare a fill mismatch wrong when an accepted answer may have alternatives', () => {
  const fill = question('FILL_IN_THE_BLANK')
  assert.equal(evaluateExamQuestion(fill, ['答案'], accepted(['答案'])), 'correct')
  assert.equal(evaluateExamQuestion(fill, ['另一种写法'], accepted(['答案'])), 'unjudged')
})
