import assert from 'node:assert/strict'
import test from 'node:test'
import { evaluateExamQuestion } from '../src/features/exam/exam-grading.ts'

function question(type = 'single-choice') {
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
    sourceUrl: null,
    language: null
  }
}

function accepted(answer) {
  return {
    questionId: 'q-1',
    answer,
    status: 'accepted',
    sourceKind: 'unknown'
  }
}

test('grades only reliably comparable exam answers and records blanks separately', () => {
  assert.equal(evaluateExamQuestion(question(), null, accepted('A')), 'unanswered')
  assert.equal(evaluateExamQuestion(question(), 'A', accepted('A')), 'correct')
  assert.equal(evaluateExamQuestion(question(), 'B', accepted('A')), 'wrong')
  assert.equal(
    evaluateExamQuestion(question(), 'A', { ...accepted('A'), status: 'submitted' }),
    'unjudged'
  )
})

test('requires the exact option set for multiple choice', () => {
  const multiple = question('multiple-choice')
  assert.equal(evaluateExamQuestion(multiple, ['A', 'B'], accepted(['A', 'B'])), 'correct')
  assert.equal(evaluateExamQuestion(multiple, ['A'], accepted(['A', 'B'])), 'wrong')
})

test('keeps subjective and programming questions for manual review', () => {
  assert.equal(
    evaluateExamQuestion(question('subjective'), '我的答案', accepted('参考答案')),
    'manual'
  )
  assert.equal(
    evaluateExamQuestion(
      question('programming-fill-in-the-blank'),
      ['a', 'b'],
      accepted(['a', 'b'])
    ),
    'manual'
  )
})

test('does not declare a fill mismatch wrong when an accepted answer may have alternatives', () => {
  const fill = question('fill-in-the-blank')
  assert.equal(evaluateExamQuestion(fill, ['答案'], accepted(['答案'])), 'correct')
  assert.equal(evaluateExamQuestion(fill, ['另一种写法'], accepted(['答案'])), 'unjudged')
})
