import assert from 'node:assert/strict'
import test from 'node:test'
import {
  BANK_PAGE_SIZE,
  buildBankPageItems,
  paginateBankEntries,
  sortBankEntries
} from '../src/features/library/question-bank-list.ts'

function entry(key, title, questionCount, isPlatformBank = false) {
  return {
    key,
    bank: {
      title,
      questions: Array.from({ length: questionCount }, (_, index) => index)
    },
    isPlatformBank
  }
}

test('keeps the active, local, and platform priority for the default bank order', () => {
  const entries = [
    entry('platform-b', '平台乙', 5, true),
    entry('local-b', '本地乙', 4),
    entry('platform-a', '平台甲', 2, true),
    entry('local-a', '本地甲', 10),
    entry('active', '当前题库', 3)
  ]

  assert.deepEqual(
    sortBankEntries(entries, 'default', 'active').map((item) => item.key),
    ['active', 'local-b', 'local-a', 'platform-b', 'platform-a']
  )
})

test('sorts bank titles naturally in both directions', () => {
  const entries = [
    entry('ten', 'Course 10', 1),
    entry('alpha', 'alpha', 1),
    entry('two', 'Course 2', 1)
  ]

  assert.deepEqual(
    sortBankEntries(entries, 'title-asc', null).map((item) => item.key),
    ['alpha', 'two', 'ten']
  )
  assert.deepEqual(
    sortBankEntries(entries, 'title-desc', null).map((item) => item.key),
    ['ten', 'two', 'alpha']
  )
})

test('sorts by question count with a title tie-breaker', () => {
  const entries = [
    entry('beta-five', 'Beta', 5),
    entry('three', 'Gamma', 3),
    entry('alpha-five', 'Alpha', 5),
    entry('ten', 'Delta', 10)
  ]

  assert.deepEqual(
    sortBankEntries(entries, 'questions-desc', null).map((item) => item.key),
    ['ten', 'alpha-five', 'beta-five', 'three']
  )
  assert.deepEqual(
    sortBankEntries(entries, 'questions-asc', null).map((item) => item.key),
    ['three', 'alpha-five', 'beta-five', 'ten']
  )
})

test('slices banks into bounded pages and clamps out-of-range input', () => {
  const entries = Array.from({ length: 25 }, (_, index) => entry(`bank-${index}`, `题库 ${index}`, 1))

  assert.equal(BANK_PAGE_SIZE, 12)
  const firstPage = paginateBankEntries(entries, 0)
  assert.equal(firstPage.page, 1)
  assert.equal(firstPage.startIndex, 0)
  assert.equal(firstPage.entries.length, 12)
  assert.equal(firstPage.totalPages, 3)

  const lastPage = paginateBankEntries(entries, 99)
  assert.equal(lastPage.page, 3)
  assert.equal(lastPage.startIndex, 24)
  assert.deepEqual(lastPage.entries.map((item) => item.key), ['bank-24'])
})

test('builds compact page controls with ellipses around distant pages', () => {
  assert.deepEqual(
    buildBankPageItems(5, 10).map((item) => item.page),
    [1, null, 4, 5, 6, null, 10]
  )
  assert.deepEqual(
    buildBankPageItems(2, 4).map((item) => item.page),
    [1, 2, 3, 4]
  )
})
