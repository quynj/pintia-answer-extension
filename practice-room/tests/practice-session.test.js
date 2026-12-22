import assert from 'node:assert/strict'
import test from 'node:test'
import { computed, ref } from 'vue'
import { usePracticeSession } from '../src/features/practice/usePracticeSession.ts'

function question(id, text, type = 'subjective') {
  return {
    id,
    key: `question-${id}`,
    number: 1,
    sourceNumber: 1,
    type,
    text,
    options: [],
    blankCount: 0,
    score: null,
    imageUrls: [],
    sourceUrl: null,
    language: null
  }
}

function bank(title, item) {
  return {
    title,
    questions: Array.isArray(item) ? item : [item],
    totalScore: null,
    categories: []
  }
}

test('restores responses and completion state when switching practice banks', () => {
  const firstQuestion = question('first', '第一题')
  const secondQuestion = question('second', '第二题')
  const activeBank = ref(bank('第一份', firstQuestion))
  const answers = ref(new Map())
  const session = usePracticeSession(
    computed(() => activeBank.value),
    computed(() => answers.value),
    () => {}
  )

  session.restoreSession(null, activeBank.value)
  session.setPracticeResponse(firstQuestion, '我的作答')
  session.submitPracticeAnswer(firstQuestion)
  const savedSession = session.captureSession()

  activeBank.value = bank('第二份', secondQuestion)
  session.restoreSession(null, activeBank.value)
  assert.equal(session.responseFor(secondQuestion), null)

  activeBank.value = bank('第一份', firstQuestion)
  session.restoreSession(savedSession, activeBank.value)
  assert.equal(session.responseFor(firstQuestion), '我的作答')
  assert.equal(session.hasCompletedQuestion(firstQuestion), true)
})

test('defaults the requested count to the selected question types', () => {
  const choiceQuestions = [
    question('choice-1', '单选一', 'single-choice'),
    question('choice-2', '单选二', 'single-choice')
  ]
  const subjectiveQuestion = question('subjective', '主观题')
  const activeBank = ref(bank('混合题库', [...choiceQuestions, subjectiveQuestion]))
  const session = usePracticeSession(
    computed(() => activeBank.value),
    computed(() => new Map()),
    () => {}
  )

  session.restoreSession(null, activeBank.value)
  assert.equal(session.requestedCount.value, 3)

  session.toggleQuestionType('subjective')
  assert.equal(session.requestedCount.value, 2)

  session.toggleQuestionType('single-choice')
  assert.equal(session.requestedCount.value, 0)
})

test('shows answers independently of completion and restores their visibility', () => {
  const item = question('answer-visibility', '填空题', 'fill-in-the-blank')
  const activeBank = ref(bank('答案显隐题库', item))
  const session = usePracticeSession(
    computed(() => activeBank.value),
    computed(() => new Map([
      ['answer-visibility', {
        questionId: 'answer-visibility',
        answer: ['参考答案'],
        sourceKind: 'unknown'
      }]
    ])),
    () => {}
  )
  session.restoreSession(null, activeBank.value)

  assert.equal(session.hasCompletedQuestion(item), false)
  assert.equal(session.isAnswerVisible(item), false)

  session.toggleAnswerVisibility(item)
  assert.equal(session.isAnswerVisible(item), true)
  const snapshot = session.captureSession()

  session.restoreSession(null, activeBank.value)
  assert.equal(session.isAnswerVisible(item), false)
  session.restoreSession(snapshot, activeBank.value)
  assert.equal(session.isAnswerVisible(item), true)

  session.toggleAnswerVisibility(item)
  assert.equal(session.isAnswerVisible(item), false)
})

test('reveals answers after answering and shows all active answers in study mode', () => {
  const choiceQuestion = question('auto-choice', '单选题', 'single-choice')
  const writtenQuestion = question('auto-written', '主观题')
  const unansweredQuestion = question('not-answered', '未作答题')
  const activeBank = ref(bank('答案展示题库', [choiceQuestion, writtenQuestion, unansweredQuestion]))
  const session = usePracticeSession(
    computed(() => activeBank.value),
    computed(() => new Map()),
    () => {}
  )
  session.restoreSession(null, activeBank.value)

  session.setPracticeResponse(choiceQuestion, 'A')
  assert.equal(session.isAnswerVisible(choiceQuestion), true)
  assert.equal(session.isAnswerVisible(unansweredQuestion), false)

  session.setPracticeResponse(writtenQuestion, '我的作答')
  assert.equal(session.isAnswerVisible(writtenQuestion), false)
  session.submitPracticeAnswer(writtenQuestion)
  assert.equal(session.isAnswerVisible(writtenQuestion), true)

  session.toggleAnswerVisibility(choiceQuestion)
  assert.equal(session.isAnswerVisible(choiceQuestion), false)
  session.toggleStudyMode()
  assert.equal(session.isAnswerVisible(choiceQuestion), true)
  assert.equal(session.isAnswerVisible(unansweredQuestion), true)
  const snapshot = session.captureSession()

  session.toggleStudyMode()
  assert.equal(session.isAnswerVisible(choiceQuestion), false)
  assert.equal(session.isAnswerVisible(writtenQuestion), true)
  assert.equal(session.isAnswerVisible(unansweredQuestion), false)

  session.restoreSession(snapshot, activeBank.value)
  assert.equal(session.isStudyMode.value, true)
  assert.equal(session.isAnswerVisible(unansweredQuestion), true)
})

test('does not add blank inputs beyond the question blank count', () => {
  const item = { ...question('two-blanks', '填空题', 'fill-in-the-blank'), blankCount: 2 }
  const activeBank = ref(bank('填空题库', item))
  const answers = ref(new Map([
    ['two-blanks', {
      questionId: 'two-blanks',
      answer: ['答案一', '答案二', '多余答案'],
      sourceKind: 'unknown'
    }]
  ]))
  const session = usePracticeSession(
    computed(() => activeBank.value),
    computed(() => answers.value),
    () => {}
  )
  session.restoreSession(null, activeBank.value)

  assert.equal(session.blankCountFor(item), 2)
})

test('redo clears only the current set responses and completion state', () => {
  const writtenQuestion = question('written', '主观题')
  const choiceQuestion = question('choice', '单选题', 'single-choice')
  const outsideQuestion = question('outside', '题组外主观题')
  const activeBank = ref(bank('练习题库', [writtenQuestion, choiceQuestion, outsideQuestion]))
  const notices = []
  const session = usePracticeSession(
    computed(() => activeBank.value),
    computed(() => new Map()),
    (message) => notices.push(message)
  )
  session.restoreSession(null, activeBank.value)

  session.setPracticeResponse(writtenQuestion, '我的文字答案')
  session.submitPracticeAnswer(writtenQuestion)
  session.setPracticeResponse(choiceQuestion, 'A')
  session.setPracticeResponse(outsideQuestion, '题组外答案')
  session.submitPracticeAnswer(outsideQuestion)
  session.activeQuestions.value = [writtenQuestion, choiceQuestion]
  session.position.value = 1
  session.redoActiveSet()

  assert.equal(session.responseFor(writtenQuestion), null)
  assert.equal(session.submittedQuestions.value.has(session.questionKey(writtenQuestion)), false)
  assert.equal(session.hasCompletedQuestion(writtenQuestion), false)
  assert.equal(session.responseFor(choiceQuestion), null)
  assert.equal(session.hasCompletedQuestion(choiceQuestion), false)
  assert.equal(session.responseFor(outsideQuestion), '题组外答案')
  assert.equal(session.hasCompletedQuestion(outsideQuestion), true)
  assert.equal(session.position.value, 0)
  assert.equal(notices.length, 0)
})

test('reports progress using imported answer statuses conservatively', () => {
  const acceptedQuestion = question('accepted', '通过题', 'single-choice')
  const acceptedMismatchQuestion = question('accepted-mismatch', '答案不一致题', 'single-choice')
  const rejectedQuestion = question('rejected', '未通过题', 'single-choice')
  const partialQuestion = question('partial', '部分正确题', 'multiple-choice')
  const blankQuestion = question('blank', '填空题', 'fill-in-the-blank')
  const subjectiveQuestion = question('subjective', '主观题')
  const questions = [
    acceptedQuestion,
    acceptedMismatchQuestion,
    rejectedQuestion,
    partialQuestion,
    blankQuestion,
    subjectiveQuestion
  ]
  const records = new Map([
    ['accepted', { questionId: 'accepted', answer: 'A', status: 'accepted', sourceKind: 'unknown' }],
    ['accepted-mismatch', { questionId: 'accepted-mismatch', answer: 'A', status: 'accepted', sourceKind: 'unknown' }],
    ['rejected', { questionId: 'rejected', answer: 'B', status: 'wrong', sourceKind: 'unknown' }],
    ['partial', { questionId: 'partial', answer: ['A', 'B'], status: 'partially-correct', sourceKind: 'unknown' }],
    ['blank', { questionId: 'blank', answer: ['标准答案'], status: 'accepted', sourceKind: 'unknown' }],
    ['subjective', { questionId: 'subjective', answer: '参考答案', status: 'accepted', sourceKind: 'unknown' }]
  ])
  const activeBank = ref(bank('状态题库', questions))
  const answers = ref(records)
  const session = usePracticeSession(
    computed(() => activeBank.value),
    computed(() => answers.value),
    () => {}
  )
  session.restoreSession(null, activeBank.value)

  assert.equal(session.questionProgressStatus(acceptedQuestion), 'unanswered')

  session.setPracticeResponse(acceptedQuestion, 'A')
  session.setPracticeResponse(acceptedMismatchQuestion, 'B')
  session.setPracticeResponse(rejectedQuestion, 'B')
  session.setPracticeResponse(partialQuestion, ['B', 'A'])
  session.submitPracticeAnswer(partialQuestion)
  session.setPracticeResponse(blankQuestion, ['不同写法'])
  session.submitPracticeAnswer(blankQuestion)
  session.setPracticeResponse(subjectiveQuestion, '我的作答')
  session.submitPracticeAnswer(subjectiveQuestion)

  assert.equal(session.questionProgressStatus(acceptedQuestion), 'correct')
  assert.equal(session.questionProgressStatus(acceptedMismatchQuestion), 'wrong')
  assert.equal(session.questionProgressStatus(rejectedQuestion), 'wrong')
  assert.equal(session.questionProgressStatus(partialQuestion), 'partial')
  assert.equal(session.questionProgressStatus(blankQuestion), 'unjudged')
  assert.equal(session.questionProgressStatus(subjectiveQuestion), 'manual')

  session.setPracticeResponse(rejectedQuestion, 'A')
  assert.equal(session.questionProgressStatus(rejectedQuestion), 'unjudged')
})

test('auto-collects wrong and partial questions into an exportable-style wrong set', () => {
  const userWrong = question('user-wrong', '答错题', 'single-choice')
  const platformWrong = question('platform-wrong', '平台未通过题', 'single-choice')
  const partial = question('partial-answer', '部分正确题', 'multiple-choice')
  const correct = question('correct-answer', '正确题', 'single-choice')
  const activeBank = ref(bank('错题池', [userWrong, platformWrong, partial, correct]))
  const answers = ref(new Map([
    ['user-wrong', { questionId: 'user-wrong', answer: 'A', status: 'accepted', sourceKind: 'unknown' }],
    ['platform-wrong', { questionId: 'platform-wrong', answer: 'B', status: 'wrong', sourceKind: 'unknown' }],
    ['partial-answer', { questionId: 'partial-answer', answer: ['A', 'B'], status: 'partially-correct', sourceKind: 'unknown' }],
    ['correct-answer', { questionId: 'correct-answer', answer: 'A', status: 'accepted', sourceKind: 'unknown' }]
  ]))
  const session = usePracticeSession(
    computed(() => activeBank.value),
    computed(() => answers.value),
    () => {}
  )
  session.restoreSession(null, activeBank.value)

  session.setPracticeResponse(userWrong, 'B')
  session.submitPracticeAnswer(partial)
  session.setPracticeResponse(partial, ['B', 'A'])
  session.submitPracticeAnswer(partial)
  session.setPracticeResponse(correct, 'A')

  assert.equal(session.questionProgressStatus(userWrong), 'wrong')
  assert.equal(session.questionProgressStatus(partial), 'partial')
  assert.equal(session.wrongQuestionCount.value, 3)

  session.generateSet(true)
  assert.deepEqual(
    new Set(session.activeQuestions.value.map((item) => item.id)),
    new Set(['user-wrong', 'platform-wrong', 'partial-answer'])
  )
})

test('marks selected and expected options without treating a failed platform answer as standard', () => {
  const accepted = question('accepted-option', '通过答案', 'single-choice')
  const rejected = question('rejected-option', '未通过答案', 'single-choice')
  const activeBank = ref(bank('选项反馈', [accepted, rejected]))
  const answers = ref(new Map([
    ['accepted-option', { questionId: 'accepted-option', answer: 'A', status: 'accepted', sourceKind: 'unknown' }],
    ['rejected-option', { questionId: 'rejected-option', answer: 'B', status: 'wrong', sourceKind: 'unknown' }]
  ]))
  const session = usePracticeSession(
    computed(() => activeBank.value),
    computed(() => answers.value),
    () => {}
  )
  session.restoreSession(null, activeBank.value)
  session.setPracticeResponse(accepted, 'B')
  session.setPracticeResponse(rejected, 'B')

  assert.equal(session.statusNames.accepted, '判定：通过')
  assert.equal(session.optionFeedback(accepted, 'A'), 'missed')
  assert.equal(session.optionFeedback(accepted, 'B'), 'wrong')
  assert.equal(session.optionFeedback(rejected, 'B'), null)
})

test('round-trips a session through compact browser storage data', () => {
  const firstQuestion = question('persist-1', '第一题', 'single-choice')
  const secondQuestion = question('persist-2', '第二题', 'subjective')
  const activeBank = ref(bank('持久化题库', [firstQuestion, secondQuestion]))
  const session = usePracticeSession(
    computed(() => activeBank.value),
    computed(() => new Map()),
    () => {}
  )
  session.restoreSession(null, activeBank.value)
  session.setPracticeResponse(firstQuestion, 'A')
  session.setPracticeResponse(secondQuestion, '需要保存的文字')
  session.submitPracticeAnswer(secondQuestion)
  session.toggleShuffle()
  session.position.value = 1
  session.showAllQuestions()

  const stored = session.serializeSession(session.captureSession())
  const activeKeys = session.activeQuestions.value.map((item) => item.id)
  const restored = session.restoreStoredSession(stored, activeBank.value)

  assert.ok(restored)
  assert.deepEqual(restored.activeQuestions.map((item) => item.id), activeKeys)
  assert.equal(restored.practiceResponses.get('id:persist-2'), '需要保存的文字')
  assert.equal(restored.submittedQuestions.has('id:persist-2'), true)
  assert.equal(restored.position, 1)
  assert.equal(restored.previewMode, 'all')
  assert.deepEqual(restored.restoreOrder?.map((item) => item.id), ['persist-1', 'persist-2'])
})
