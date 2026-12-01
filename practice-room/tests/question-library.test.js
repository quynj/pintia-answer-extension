import assert from 'node:assert/strict'
import test from 'node:test'
import { useQuestionLibrary } from '../src/features/library/useQuestionLibrary.ts'

test('imports and pairs bank and answer files before returning the new bank key', async () => {
  const notices = []
  const library = useQuestionLibrary((message, isError = false) => notices.push({ message, isError }))
  const bank = {
    title: '示例题集',
    problemSetId: 'set-1',
    questions: [{ id: 'q-1', type: 'MULTIPLE_CHOICE', content: '第一题', options: ['甲', '乙'] }]
  }
  const answers = {
    problemSetId: 'set-1',
    answers: [{ problemId: 'q-1', questionNumber: 1, type: 'MULTIPLE_CHOICE', answer: 'A' }]
  }

  const selectedKey = await library.importFiles([
    new File([JSON.stringify(bank)], 'set-1-题库.json', { type: 'application/json' }),
    new File([JSON.stringify(answers)], 'set-1-我的答案.json', { type: 'application/json' })
  ])

  assert.equal(selectedKey, 'bank-0')
  assert.equal(library.activeBankKey.value, null)
  library.selectBank(selectedKey)
  assert.equal(library.bank.value?.title, '示例题集')
  assert.equal(library.answerMap.value.get('q-1')?.answer, 'A')
  assert.equal(library.matchedAnswerCount.value, 1)
  assert.deepEqual(library.bankEntries.value[0].categories, [
    { id: 'source.local-import', name: '本地导入' }
  ])
  assert.equal(notices.at(-1)?.isError, false)
})

test('loads platform banks and paired answers from a JSON catalog', async () => {
  const notices = []
  const library = useQuestionLibrary((message, isError = false) => notices.push({ message, isError }))
  const resources = new Map([
    ['https://example.test/question-banks/catalog.json', {
      categories: [{ id: 'language.java', name: 'Java' }],
      banks: [{
        id: 'bank-1',
        categoryIds: ['language.java'],
        questionBankUrl: 'bank-1/questions.json',
        answerUrl: 'bank-1/answers.json'
      }]
    }],
    ['https://example.test/question-banks/bank-1/questions.json', {
      title: '平台题库',
      problemSetId: 'set-1',
      questions: [{ id: 'q-1', type: 'MULTIPLE_CHOICE', content: '第一题', options: ['甲', '乙'] }]
    }],
    ['https://example.test/question-banks/bank-1/answers.json', {
      problemSetId: 'set-1',
      answers: [{ problemId: 'q-1', questionNumber: 1, type: 'MULTIPLE_CHOICE', answer: 'A' }]
    }]
  ])
  const fetcher = async (url) => new Response(JSON.stringify(resources.get(url)), { status: 200 })

  await library.loadPlatformBanks('https://example.test/question-banks/catalog.json', fetcher)

  assert.equal(library.bankEntries.value.length, 1)
  assert.equal(library.bankEntries.value[0].isPlatformBank, true)
  assert.deepEqual(library.bankEntries.value[0].categories, [
    { id: 'language.java', name: 'Java' }
  ])
  library.selectBank('platform-bank-1')
  assert.equal(library.bank.value?.title, '平台题库')
  assert.equal(library.answerMap.value.get('q-1')?.answer, 'A')
  assert.equal(library.isPlatformBankLoading.value, false)
  assert.equal(notices.at(-1)?.isError, false)
})

test('shows each platform bank as soon as it loads, without waiting for slower banks', async () => {
  const library = useQuestionLibrary(() => {})
  const resources = new Map([
    ['https://example.test/catalog.json', {
      banks: [
        { id: 'slow', questionBankUrl: 'slow.json', answerUrl: 'slow-answers.json' },
        { id: 'fast', questionBankUrl: 'fast.json', answerUrl: 'fast-answers.json' }
      ]
    }],
    ['https://example.test/slow.json', {
      title: '慢题库',
      questions: [{ id: 'slow-q', type: 'SUBJECTIVE', content: '题目' }]
    }],
    ['https://example.test/slow-answers.json', { problemSetId: null, answers: [] }],
    ['https://example.test/fast.json', {
      title: '快题库',
      questions: [{ id: 'fast-q', type: 'SUBJECTIVE', content: '题目' }]
    }],
    ['https://example.test/fast-answers.json', { problemSetId: null, answers: [] }]
  ])
  let releaseSlowBank
  const slowBankGate = new Promise((resolve) => {
    releaseSlowBank = resolve
  })
  const fetcher = async (url) => {
    if (url === 'https://example.test/slow.json') await slowBankGate
    return new Response(JSON.stringify(resources.get(url)), { status: 200 })
  }

  const loading = library.loadPlatformBanks('https://example.test/catalog.json', fetcher)
  for (let attempt = 0; attempt < 20 && library.bankEntries.value.length === 0; attempt += 1) {
    await new Promise((resolve) => setImmediate(resolve))
  }

  assert.deepEqual(library.bankEntries.value.map((entry) => entry.bank.title), ['快题库'])
  assert.equal(library.isPlatformBankLoading.value, true)

  releaseSlowBank()
  await loading

  assert.deepEqual(library.bankEntries.value.map((entry) => entry.bank.title), ['慢题库', '快题库'])
  assert.equal(library.isPlatformBankLoading.value, false)
})

test('reports individual platform bank failures without discarding valid banks', async () => {
  const notices = []
  const library = useQuestionLibrary((message, isError = false) => notices.push({ message, isError }))
  const resources = new Map([
    ['https://example.test/catalog.json', {
      banks: [
        { id: 'valid', questionBankUrl: 'valid.json', answerUrl: 'answers.json' },
        { id: 'broken', questionBankUrl: 'missing.json', answerUrl: 'answers.json' }
      ]
    }],
    ['https://example.test/valid.json', {
      title: '可用题库',
      questions: [{ id: 'q-1', type: 'SUBJECTIVE', content: '题目' }]
    }],
    ['https://example.test/answers.json', { problemSetId: null, answers: [] }]
  ])
  const fetcher = async (url) => {
    if (!resources.has(url)) return new Response(null, { status: 404 })
    return new Response(JSON.stringify(resources.get(url)), { status: 200 })
  }

  await library.loadPlatformBanks('https://example.test/catalog.json', fetcher)

  assert.deepEqual(library.bankEntries.value.map((entry) => entry.bank.title), ['可用题库'])
  assert.deepEqual(library.bankEntries.value[0].categories, [
    { id: 'source.uncategorized', name: '未分类' }
  ])
  assert.equal(notices.at(-1)?.isError, true)
  assert.match(notices.at(-1)?.message, /broken.*HTTP 404/)
})

test('rejects insecure cross-origin platform bank URLs', async () => {
  const notices = []
  const library = useQuestionLibrary((message, isError = false) => notices.push({ message, isError }))
  const fetcher = async () => new Response(JSON.stringify({
    banks: [{
      id: 'insecure',
      questionBankUrl: 'http://example.test/questions.json',
      answerUrl: 'answers.json'
    }]
  }), { status: 200 })

  await library.loadPlatformBanks('https://catalog.example.test/catalog.json', fetcher)

  assert.equal(library.bankEntries.value.length, 0)
  assert.equal(notices.at(-1)?.isError, true)
  assert.match(notices.at(-1)?.message, /数据地址无效/)
})

test('keeps selection outside the visible group and labels merged banks', async () => {
  const library = useQuestionLibrary(() => {})
  const bankFiles = ['甲', '乙', '丙'].map((title, index) => new File([JSON.stringify({
    title,
    questions: [{ id: `q-${index}`, type: 'SUBJECTIVE', content: title }]
  })], `${title}.json`, { type: 'application/json' }))

  await library.importFiles(bankFiles)
  const keys = library.bankEntries.value.map((entry) => entry.key)
  library.toggleBanksSelection(keys.slice(0, 2))
  library.toggleBanksSelection(keys.slice(2))
  assert.deepEqual(library.mergeSelection.value, keys)

  library.toggleBanksSelection(keys.slice(2))
  assert.deepEqual(library.mergeSelection.value, keys.slice(0, 2))
  library.mergeSelectedBanks()

  assert.deepEqual(library.bankEntries.value[3].categories, [
    { id: 'source.merged', name: '合并' }
  ])
})

test('rejects catalog bank references to undefined categories', async () => {
  const notices = []
  const library = useQuestionLibrary((message, isError = false) => notices.push({ message, isError }))
  const fetcher = async () => new Response(JSON.stringify({
    categories: [],
    banks: [{
      id: 'broken',
      categoryIds: ['missing'],
      questionBankUrl: 'questions.json',
      answerUrl: 'answers.json'
    }]
  }), { status: 200 })

  await library.loadPlatformBanks('https://example.test/catalog.json', fetcher)

  assert.equal(library.bankEntries.value.length, 0)
  assert.equal(notices.at(-1)?.isError, true)
  assert.match(notices.at(-1)?.message, /未定义的分类：missing/)
})
