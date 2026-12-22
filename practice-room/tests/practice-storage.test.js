import assert from 'node:assert/strict'
import test from 'node:test'
import {
  PRACTICE_STORAGE_KEY,
  readStoredPracticeState,
  saveStoredPracticeState
} from '../src/features/common/practice-storage.ts'

function memoryStorage() {
  const values = new Map()
  return {
    getItem(key) {
      return values.get(key) ?? null
    },
    setItem(key, value) {
      values.set(key, value)
    }
  }
}

function storedBank(key, title, questionText = '题目') {
  const question = {
    id: `${key}-question`,
    key: 'question-1',
    number: 1,
    sourceNumber: 1,
    type: 'SINGLE_CHOICE',
    text: questionText,
    options: ['甲', '乙'],
    blankCount: 1,
    score: 2,
    imageUrls: [],
    sourceUrl: null
  }
  return {
    key,
    bank: {
      title,
      problemSetId: `${key}-set`,
      questions: [question],
      totalScore: 2
    },
    answers: [[`${key}-question`, {
      problemId: `${key}-question`,
      questionNumber: 1,
      type: 'SINGLE_CHOICE',
      answer: 'A',
      problemStatus: 'PROBLEM_ACCEPTED'
    }]],
    bankFileName: `${title}.json`,
    answerFileName: `${title}-答案.json`,
    categories: [{ id: 'source.local-import', name: '本地导入' }],
    isMerged: false
  }
}

function storedState(importedBanks = []) {
  return {
    version: 1,
    screen: 'practice',
    activeBankKey: 'bank-0',
    sessions: {
      'bank-0': {
        activeQuestionKeys: ['id:bank-0-question'],
        responses: [['id:bank-0-question', 'B']],
        submittedQuestionKeys: [],
        visibleAnswerKeys: ['id:bank-0-question'],
        isStudyMode: false,
        position: 0,
        restoreOrderKeys: null,
        previewMode: 'single',
        selectedTypes: ['SINGLE_CHOICE'],
        requestedCount: 1
      }
    },
    importedBanks
  }
}

test('saves and restores the current bank, position, and responses', () => {
  const storage = memoryStorage()
  const state = storedState([storedBank('bank-0', '本地题库')])

  const result = saveStoredPracticeState(storage, state)
  const restored = readStoredPracticeState(storage)

  assert.equal(result.status, 'saved')
  assert.equal(restored?.activeBankKey, 'bank-0')
  assert.equal(restored?.screen, 'practice')
  assert.deepEqual(restored?.sessions['bank-0'].responses, [['id:bank-0-question', 'B']])
  assert.equal(restored?.importedBanks[0].bank.title, '本地题库')
})

test('round-trips a general-format stored bank', () => {
  const storage = memoryStorage()
  const state = storedState([storedBank('bank-0', '通用题库')])
  const snapshot = state.importedBanks[0]
  snapshot.bank = {
    title: '通用题库',
    questions: [{
      id: 'bank-0-question',
      key: 'question-1',
      number: 1,
      sourceNumber: 1,
      type: 'single-choice',
      text: '题目',
      options: ['甲', '乙'],
      blankCount: 0,
      score: 2,
      imageUrls: [],
      sourceUrl: null,
      language: null
    }],
    totalScore: 2,
    categories: [{ id: 'source.local-import', name: '本地导入' }]
  }
  snapshot.answers = [['bank-0-question', {
    questionId: 'bank-0-question',
    answer: 'A',
    status: 'accepted',
    sourceKind: 'standard'
  }]]
  snapshot.pairing = { format: 'general' }

  saveStoredPracticeState(storage, state)
  const restored = readStoredPracticeState(storage)

  assert.equal(restored?.importedBanks[0].bank.questions[0].type, 'single-choice')
  assert.equal(restored?.importedBanks[0].answers[0][1].sourceKind, 'standard')
  assert.deepEqual(restored?.importedBanks[0].pairing, { format: 'general' })
})

test('migrates saved question fields without discarding existing progress', () => {
  const storage = memoryStorage()
  const state = storedState([storedBank('bank-0', '旧版题库')])
  const legacyQuestion = state.importedBanks[0].bank.questions[0]
  delete legacyQuestion.sourceNumber
  delete legacyQuestion.sourceUrl
  legacyQuestion.pintiaUrl = 'https://pintia.cn/problem-sets/legacy-set'
  storage.setItem(PRACTICE_STORAGE_KEY, JSON.stringify(state))

  const restored = readStoredPracticeState(storage)

  assert.equal(restored?.activeBankKey, 'bank-0')
  assert.equal(restored?.importedBanks[0].bank.questions[0].sourceNumber, 1)
  assert.equal(
    restored?.importedBanks[0].bank.questions[0].sourceUrl,
    'https://pintia.cn/problem-sets/legacy-set'
  )
  assert.equal(restored?.importedBanks[0].bank.questions[0].type, 'single-choice')
  assert.equal(restored?.importedBanks[0].bank.questions[0].language, null)
  assert.equal(restored?.importedBanks[0].answers[0][1].questionId, 'bank-0-question')
  assert.equal(restored?.importedBanks[0].answers[0][1].status, 'accepted')
  assert.equal(restored?.importedBanks[0].pairing.format, 'pintia')
  assert.equal(restored?.importedBanks[0].pairing.problemSetId, 'bank-0-set')
})

test('ignores corrupted browser state instead of hydrating malformed data', () => {
  const storage = memoryStorage()
  storage.setItem(PRACTICE_STORAGE_KEY, JSON.stringify({ version: 1, screen: 'practice' }))
  assert.equal(readStoredPracticeState(storage), null)

  storage.setItem(PRACTICE_STORAGE_KEY, '{not-json')
  assert.equal(readStoredPracticeState(storage), null)
})

test('keeps the active imported bank first and omits large banks before exceeding the byte budget', () => {
  const storage = memoryStorage()
  const activeBank = storedBank('bank-1', '当前题库')
  const inactiveBank = storedBank('bank-0', '旧题库', '很长的题目'.repeat(200))
  const state = {
    ...storedState([inactiveBank, activeBank]),
    activeBankKey: 'bank-1'
  }

  const result = saveStoredPracticeState(storage, state, 3500)
  const restored = readStoredPracticeState(storage)

  assert.equal(result.status, 'partial')
  assert.deepEqual(restored?.importedBanks.map((bank) => bank.key), ['bank-1'])
  assert.deepEqual(result.omittedBankKeys, ['bank-0'])
  assert.ok(new TextEncoder().encode(storage.getItem(PRACTICE_STORAGE_KEY)).byteLength <= 3500)
})

test('reports a failed save without replacing a previously valid snapshot', () => {
  const storage = memoryStorage()
  const valid = storedState()
  saveStoredPracticeState(storage, valid)
  const before = storage.getItem(PRACTICE_STORAGE_KEY)

  const result = saveStoredPracticeState(storage, {
    ...valid,
    sessions: {
      ...valid.sessions,
      'bank-0': {
        ...valid.sessions['bank-0'],
        responses: [['id:bank-0-question', '很大'.repeat(2000)]]
      }
    }
  }, 1000)

  assert.equal(result.status, 'failed')
  assert.equal(storage.getItem(PRACTICE_STORAGE_KEY), before)
})

test('persists an exam draft and submitted result without changing practice sessions', () => {
  const storage = memoryStorage()
  const state = {
    ...storedState(),
    screen: 'exam',
    examSessions: {
      'bank-0': {
        activeQuestionKeys: ['id:bank-0-question'],
        responses: [['id:bank-0-question', 'A']],
        startedAt: 1700000000000,
        durationMinutes: 60,
        submittedAt: 1700000060000,
        position: 0
      }
    }
  }

  const result = saveStoredPracticeState(storage, state)
  const restored = readStoredPracticeState(storage)

  assert.equal(result.status, 'saved')
  assert.equal(restored?.screen, 'exam')
  assert.deepEqual(restored?.examSessions?.['bank-0'], state.examSessions['bank-0'])
  assert.deepEqual(restored?.sessions, state.sessions)
})

test('rejects malformed exam sessions while still reading older states without them', () => {
  const storage = memoryStorage()
  const legacy = storedState()
  storage.setItem(PRACTICE_STORAGE_KEY, JSON.stringify(legacy))
  assert.equal(readStoredPracticeState(storage)?.screen, 'practice')

  storage.setItem(PRACTICE_STORAGE_KEY, JSON.stringify({
    ...legacy,
    examSessions: {
      'bank-0': {
        activeQuestionKeys: ['id:bank-0-question'],
        responses: [],
        startedAt: 1,
        durationMinutes: 0,
        submittedAt: null,
        position: 0
      }
    }
  }))
  assert.equal(readStoredPracticeState(storage), null)
})
