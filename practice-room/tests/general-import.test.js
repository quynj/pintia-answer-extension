import assert from 'node:assert/strict'
import test from 'node:test'
import {
  parseGeneralAnswers,
  parseGeneralQuestionBank,
  validateGeneralAnswers
} from '../src/features/import/contracts.ts'
import { parseImport } from '../src/features/import/pipeline.ts'

test('parses a minimal general question bank and generates number fallbacks', () => {
  const parsed = parseGeneralQuestionBank({
    schemaVersion: 1,
    kind: 'question-bank',
    title: '最小题库',
    questions: [{ id: 'q-1', type: 'single-choice', prompt: '题干', options: ['甲', '乙'] }]
  })
  assert.equal(parsed.bank.questions[0].number, 1)
  assert.equal(parsed.bank.questions[0].sourceNumber, 1)
  assert.equal(parsed.bank.questions[0].type, 'single-choice')
  assert.deepEqual(parsed.bank.categories, [])
})

test('parses all general question types and validates embedded answers', () => {
  const parsed = parseGeneralQuestionBank({
    schemaVersion: 1,
    kind: 'question-bank',
    title: '全部题型',
    categories: [{ id: 'language.java', name: 'Java' }],
    sourceUrl: 'https://example.com/bank',
    questions: [
      { id: 'q-1', type: 'single-choice', prompt: '单选', options: ['甲', '乙'] },
      { id: 'q-2', type: 'multiple-choice', prompt: '多选', options: ['甲', '乙'] },
      { id: 'q-3', type: 'true-false', prompt: '判断' },
      { id: 'q-4', type: 'fill-in-the-blank', prompt: '{{blank}}', blankCount: 1 },
      { id: 'q-5', type: 'programming-fill-in-the-blank', prompt: '{{blank}}', blankCount: 1, language: 'cpp' },
      { id: 'q-6', type: 'programming', prompt: '编程', language: 'cpp' },
      { id: 'q-7', type: 'sql-programming', prompt: 'SQL', language: 'sql' },
      { id: 'q-8', type: 'code-completion', prompt: '补全', language: 'java' },
      { id: 'q-9', type: 'subjective', prompt: '主观' }
    ],
    answers: [
      { questionId: 'q-1', answer: 'A', status: 'accepted', sourceKind: 'standard' },
      { questionId: 'q-2', answer: [], status: 'accepted', sourceKind: 'standard' },
      { questionId: 'q-3', answer: true },
      { questionId: 'q-4', answer: ['x'] },
      { questionId: 'q-5', answer: ['x'] },
      { questionId: 'q-6', answer: 'int main() {}' },
      { questionId: 'q-7', answer: 'SELECT 1;' },
      { questionId: 'q-8', answer: 'return 1;' },
      { questionId: 'q-9', answer: '解释' }
    ]
  })
  assert.equal(parsed.bank.questions.length, 9)
  assert.equal(parsed.bank.questions[7].type, 'code-completion')
  assert.equal(parsed.bank.questions[7].language, 'java')
  assert.equal(parsed.answers.length, 9)
})

test('parses independent answers and validates exact question IDs', () => {
  const answers = parseGeneralAnswers({
    schemaVersion: 1,
    kind: 'answers',
    answers: [{ questionId: 'q-1', answer: 'A' }]
  })
  const questions = parseGeneralQuestionBank({
    schemaVersion: 1,
    kind: 'question-bank',
    title: '题库',
    questions: [{ id: 'q-1', type: 'single-choice', prompt: '题干', options: ['甲', '乙'] }]
  }).bank.questions
  validateGeneralAnswers(answers, questions)
  assert.throws(() => validateGeneralAnswers(
    [{ questionId: 'missing', answer: 'A', sourceKind: 'unknown' }],
    questions
  ), /questionId 不匹配/)
})

test('rejects duplicate IDs, unknown values, bad URLs, and blank-count mismatch', () => {
  assert.throws(() => parseGeneralQuestionBank({
    schemaVersion: 1,
    kind: 'question-bank',
    title: '重复',
    questions: [
      { id: 'q-1', type: 'subjective', prompt: '甲' },
      { id: 'q-1', type: 'subjective', prompt: '乙' }
    ]
  }), /题目 id 重复/)
  assert.throws(() => parseGeneralQuestionBank({
    schemaVersion: 1,
    kind: 'question-bank',
    title: '未知',
    questions: [{ id: 'q-1', type: 'unknown', prompt: '题干' }]
  }), /不受支持/)
  assert.throws(() => parseGeneralQuestionBank({
    schemaVersion: 1,
    kind: 'question-bank',
    title: 'URL',
    questions: [{ id: 'q-1', type: 'subjective', prompt: '题干', sourceUrl: 'http://example.com/q' }]
  }), /HTTPS URL/)
  assert.throws(() => parseGeneralQuestionBank({
    schemaVersion: 1,
    kind: 'question-bank',
    title: '空位',
    questions: [{ id: 'q-1', type: 'fill-in-the-blank', prompt: '{{blank}}', blankCount: 2 }]
  }), /blankCount/)
  assert.throws(() => parseGeneralAnswers({
    schemaVersion: 1,
    kind: 'answers',
    answers: [{ questionId: 'q-1', answer: 'A', status: 'unknown-status' }]
  }), /status 不受支持/)
})

test('detects and imports mixed general files without falling back to Pintia fields', () => {
  const parsed = parseImport({
    schemaVersion: 1,
    kind: 'question-bank',
    title: '混合',
    questions: [{ id: 'q-1', type: 'single-choice', prompt: '题干', options: ['甲', '乙'] }],
    answers: [{ questionId: 'q-1', answer: 'A' }],
    problemId: 'pintia-id',
    problemStatus: 'PROBLEM_ACCEPTED'
  })
  assert.equal(parsed.kind, 'question-bank')
  if (parsed.kind !== 'question-bank') return
  assert.equal(parsed.answers.length, 1)
  assert.equal(parsed.answers[0].questionId, 'q-1')
  assert.equal(parsed.answers[0].status, undefined)
})
