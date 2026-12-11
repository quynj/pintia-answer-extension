import assert from 'node:assert/strict';
import test from 'node:test';
import { createListedQuestionFetcher } from '../src/content/extraction/listed-question-fetcher.ts';

test('caches listed question details while reporting detail progress on cache hits', async () => {
  const originalChrome = Object.getOwnPropertyDescriptor(globalThis, 'chrome');
  const cacheByKey = new Map();
  const cacheMessages = [];
  const detailRequests = [];
  globalThis.chrome = {
    runtime: {
      sendMessage(message, callback) {
        cacheMessages.push(message.type);
        if (message.type === 'get-question-cache') {
          callback({ entries: cacheByKey.get(message.cacheKey) || {} });
        } else {
          cacheByKey.set(message.cacheKey, message.entries);
          callback({});
        }
      }
    }
  };

  const fetchResponse = async (url) => {
    const parsedUrl = new URL(url);
    if (parsedUrl.pathname.endsWith('/exam-problem-list')) {
      return new Response(JSON.stringify({
        total: 2,
        problemSetProblems: [
          { id: 'q-1', type: 'PROGRAMMING', problemPoolIndex: 1 },
          { id: 'q-2', type: 'PROGRAMMING', problemPoolIndex: 2 }
        ],
        examLabelByProblemSetProblemId: { 'q-1': '1', 'q-2': '2' }
      }), { headers: { 'content-type': 'application/json' } });
    }
    detailRequests.push(parsedUrl.href);
    const id = parsedUrl.pathname.split('/').at(-1);
    return new Response(JSON.stringify({
      problemSetProblem: {
        id,
        type: 'PROGRAMMING',
        title: `Question ${id}`,
        description: `Description ${id}`
      }
    }), { headers: { 'content-type': 'application/json' } });
  };
  const responseData = async (response) => ({ data: await response.json(), binary: null });
  const fetcher = createListedQuestionFetcher({ fetchResponse, responseData });
  const listUrl = 'https://pintia.cn/api/problem-sets/set-1/exam-problem-list?exam_id=exam-1&problem_type=PROGRAMMING';

  try {
    const list = await fetcher.fetchExamProblemList(listUrl);
    const firstProgress = [];
    const observedQuestions = [];
    const firstQuestions = await fetcher.fetchListedQuestions(listUrl, list, {
      typeProgress: { type: 'PROGRAMMING', typeIndex: 1, typeCount: 1 },
      onProgress: (progress) => firstProgress.push(progress),
      onQuestion: (question) => observedQuestions.push(question.id)
    });
    const secondList = await fetcher.fetchExamProblemList(listUrl);
    const secondProgress = [];
    const cachedQuestions = await fetcher.fetchListedQuestions(listUrl, secondList, {
      onProgress: (progress) => secondProgress.push(progress)
    });

    assert.deepEqual(firstQuestions.map((question) => question.id), ['q-1', 'q-2']);
    assert.deepEqual(firstQuestions.map((question) => question.apiData.examLabel), ['1', '2']);
    assert.deepEqual(cachedQuestions, firstQuestions);
    assert.deepEqual(observedQuestions, ['q-1', 'q-2']);
    assert.deepEqual(detailRequests.map((url) => new URL(url).pathname.split('/').at(-1)), ['q-1', 'q-2']);
    assert.deepEqual(cacheMessages, [
      'get-question-cache',
      'set-question-cache',
      'set-question-cache',
      'get-question-cache'
    ]);
    assert.deepEqual(firstProgress.map(({ type, typeIndex, typeCount, phase, detailCompleted, detailTotal }) => ({
      type, typeIndex, typeCount, phase, detailCompleted, detailTotal
    })), [
      { type: 'PROGRAMMING', typeIndex: 1, typeCount: 1, phase: 'details', detailCompleted: 1, detailTotal: 2 },
      { type: 'PROGRAMMING', typeIndex: 1, typeCount: 1, phase: 'details', detailCompleted: 2, detailTotal: 2 }
    ]);
    assert.deepEqual(secondProgress.map(({ detailCompleted }) => detailCompleted), [1, 2]);
  } finally {
    if (originalChrome) Object.defineProperty(globalThis, 'chrome', originalChrome);
    else Reflect.deleteProperty(globalThis, 'chrome');
  }
});
