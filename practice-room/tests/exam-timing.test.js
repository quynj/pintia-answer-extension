import assert from 'node:assert/strict'
import test from 'node:test'
import {
  examDeadlineReached,
  hasRunningTimedExam,
  remainingExamSeconds
} from '../src/features/exam/exam-timing.ts'

const startedAt = 1_700_000_000_000

test('uses an absolute deadline for timed exams across reloads or absences', () => {
  const exam = {
    startedAt,
    durationMinutes: 30,
    submittedAt: null
  }

  assert.equal(remainingExamSeconds(exam, startedAt), 1800)
  assert.equal(remainingExamSeconds(exam, startedAt + 1_799_500), 1)
  assert.equal(remainingExamSeconds(exam, startedAt + 1_800_000), 0)
  assert.equal(examDeadlineReached(exam, startedAt + 1_799_999), false)
  assert.equal(examDeadlineReached(exam, startedAt + 1_800_000), true)
})

test('does not put a time limit on untimed or already submitted exams', () => {
  assert.equal(remainingExamSeconds({
    startedAt,
    durationMinutes: null,
    submittedAt: null
  }, startedAt + 99_999), null)
  assert.equal(remainingExamSeconds({
    startedAt,
    durationMinutes: 30,
    submittedAt: startedAt + 20
  }, startedAt + 99_999), 0)
  assert.equal(examDeadlineReached({
    startedAt,
    durationMinutes: 30,
    submittedAt: startedAt + 20
  }, startedAt + 99_999), false)
})

test('requests one shared clock only while a timed exam is still running', () => {
  const submitted = {
    startedAt,
    durationMinutes: 30,
    submittedAt: startedAt + 1000
  }
  const untimed = {
    startedAt,
    durationMinutes: null,
    submittedAt: null
  }
  const running = {
    startedAt,
    durationMinutes: 30,
    submittedAt: null
  }

  assert.equal(hasRunningTimedExam([submitted, untimed]), false)
  assert.equal(hasRunningTimedExam([submitted, untimed, running]), true)
})
