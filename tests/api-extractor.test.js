import assert from 'node:assert/strict';
import test from 'node:test';
import { pintiaExtractor } from '../src/content/extraction/api-extractor.ts';
import { reviewAnswerPayload } from '../src/content/extraction/review-submissions.ts';

const problemSetId = '2119080236219047936';
const examId = '2125778248639754240';
const problemType = 'FILL_IN_THE_BLANK_FOR_PROGRAMMING';
const problemIds = [
  '2119080236256796672',
  '2119080236256796673',
  '2119080236256796674'
];
const answers = [
  ['list-style', 'repeat-x', 'float'],
  ['4px', 'float', 'background'],
  ['*', 'list-style', 'font-family']
];

function jsonResponse(data, headers = {}) {
  return new Response(JSON.stringify(data), {
    headers: { 'content-type': 'application/json', ...headers }
  });
}

async function extractWithEndpoint(collectionReturnsQuestions, standardAnswersUnlocked = true) {
  const originals = new Map(
    ['fetch', 'location', 'chrome'].map((key) => [
      key,
      Object.getOwnPropertyDescriptor(globalThis, key)
    ])
  );
  const requestedUrls = [];

  globalThis.location = new URL(`https://pintia.cn/problem-sets/${problemSetId}/exam/overview`);
  globalThis.chrome = {
    runtime: {
      sendMessage(_message, callback) {
        callback({ entries: {} });
      }
    }
  };
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    requestedUrls.push(url);
    if (url.pathname.endsWith('/problem-summaries')) {
      return jsonResponse({ summaries: { [problemType]: { total: problemIds.length } } });
    }
    if (url.pathname.endsWith('/exams')) {
      return jsonResponse({
        exam: {
          endAt: standardAnswersUnlocked
            ? '2026-01-01T00:00:00Z'
            : '2027-01-01T00:00:00Z'
        },
        serverTime: '2026-06-01T00:00:00Z'
      });
    }
    if (url.pathname.endsWith('/exam-problems')) {
      return jsonResponse({
        total: collectionReturnsQuestions ? problemIds.length : 0,
        problemSetProblems: collectionReturnsQuestions
          ? problemIds.map((id, index) => ({
            id,
            title: `program fill ${index + 1}`,
            type: problemType
          }))
          : []
      });
    }
    if (url.pathname.endsWith('/exam-problem-list')) {
      return jsonResponse({
        total: problemIds.length,
        problemSetProblems: problemIds.map((id, index) => ({
          id,
          title: `program fill ${index + 1}`,
          type: problemType,
          problemPoolIndex: index + 1
        }))
      });
    }
    if (url.pathname.endsWith('/standard-answers')) {
      return jsonResponse({
        submissionDetailByProblemSetProblemId: {
          [problemIds[0]]: {
            problemSetProblemId: '0',
            fillInTheBlankForProgrammingSubmissionDetail: {
              answers: ['standard', 'standard', 'standard']
            }
          }
        }
      });
    }
    if (/\/exam-problems\/[^/]+$/.test(url.pathname)) {
      const problemId = url.pathname.split('/').at(-1);
      const index = problemIds.indexOf(problemId);
      return jsonResponse({
        problemSetProblem: {
          id: problemId,
          title: `program fill ${index + 1}`,
          type: problemType
        }
      });
    }
    if (url.pathname.endsWith('/last-submissions')) {
      return jsonResponse({
        submission: {
          submissionDetails: problemIds.map((problemSetProblemId, index) => ({
            problemSetProblemId,
            problemId: '0',
            fillInTheBlankForProgrammingSubmissionDetail: { answers: answers[index] }
          }))
        }
      });
    }
    throw new Error(`Unexpected request: ${url.href}`);
  };

  try {
    const result = await pintiaExtractor.extractProblemSetForReview({
      id: problemSetId,
      name: '程序填空题测试',
      examId
    }, 0, true, false, true);
    return { result, requestedUrls };
  } finally {
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
}

test('merges standard answers with program-fill submissions by problem ID', async () => {
  for (const collectionReturnsQuestions of [true, false]) {
    const { result, requestedUrls } = await extractWithEndpoint(collectionReturnsQuestions);
    const submissionRequests = requestedUrls.filter((url) => url.pathname.endsWith('/last-submissions'));
    const standardAnswerRequests = requestedUrls.filter((url) => url.pathname.endsWith('/standard-answers'));

    assert.deepEqual(result.questions.map((question) => question.id), problemIds);
    assert.deepEqual(result.questions.map((question) => question.submission?.answer), answers);
    assert.deepEqual(result.standardAnswerById, {
      [problemIds[0]]: ['standard', 'standard', 'standard']
    });
    const answerPayload = reviewAnswerPayload(
      problemSetId,
      result.questions,
      {},
      result.standardAnswerById
    );
    assert.deepEqual(answerPayload.answers.map((item) => item.answer), [
      ['standard', 'standard', 'standard'],
      answers[1],
      answers[2]
    ]);
    assert.equal(submissionRequests.length, 1);
    assert.equal(submissionRequests[0].searchParams.get('problem_type'), problemType);
    assert.equal(submissionRequests[0].searchParams.has('problem_set_problem_id'), false);
    assert.equal(standardAnswerRequests.length, 1);
    assert.equal(standardAnswerRequests[0].searchParams.get('problem_type'), problemType);

    assert.equal(
      requestedUrls.some((url) => url.pathname.endsWith('/exam-problem-list')),
      !collectionReturnsQuestions
    );
    assert.equal(
      requestedUrls.filter((url) => /\/exam-problems\/[^/]+$/.test(url.pathname)).length,
      collectionReturnsQuestions ? 0 : problemIds.length
    );
  }
});

test('does not request standard answers before the submission deadline', async () => {
  const { result, requestedUrls } = await extractWithEndpoint(true, false);

  assert.equal(requestedUrls.some((url) => url.pathname.endsWith('/standard-answers')), false);
  assert.deepEqual(result.standardAnswerById, {});
  assert.deepEqual(result.questions.map((question) => question.submission?.answer), answers);
});

test('preserves permission-denied API errors and does not try an alternate question endpoint', async () => {
  const originals = new Map(
    ['fetch', 'location', 'chrome'].map((key) => [
      key,
      Object.getOwnPropertyDescriptor(globalThis, key)
    ])
  );
  const requestedUrls = [];

  globalThis.location = new URL(`https://pintia.cn/problem-sets/${problemSetId}/exam/overview`);
  globalThis.chrome = {
    runtime: {
      sendMessage(_message, callback) {
        callback({ entries: {} });
      }
    }
  };
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    requestedUrls.push(url);
    if (url.pathname.endsWith('/problem-summaries')) {
      return jsonResponse({ summaries: { [problemType]: { total: 1 } } });
    }
    if (url.pathname.endsWith('/exam-problems')) {
      return jsonResponse({
        error: { code: 'PERMISSION_DENIED', message: '无操作权限' }
      });
    }
    throw new Error(`Unexpected request: ${url.href}`);
  };

  try {
    await assert.rejects(
      pintiaExtractor.extractProblemSetForReview({
        id: problemSetId,
        name: '无权限题目集',
        examId
      }, 0, false),
      (error) => error.code === 'PERMISSION_DENIED'
    );
    assert.equal(requestedUrls.length, 2);
    assert.equal(requestedUrls.some((url) => url.pathname.endsWith('/exam-problem-list')), false);
  } finally {
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});

test('extracts code completion from collection or list/detail endpoints and orders request parameters', async () => {
  const codeCompletionType = 'CODE_COMPLETION';
  const codeCompletionId = '2129889433092542464';
  const detail = {
    id: codeCompletionId,
    problemId: '1383611198839107584',
    type: codeCompletionType,
    title: '矩形类的设计',
    description: '设计一个名为 Rectangle 的类。',
    content: 'class Rectangle { /* 请在这里填写答案 */ }',
    compiler: 'JAVAC',
    problemConfig: {
      codeCompletionProblemConfig: {
        timeLimit: 400,
        memoryLimit: 65536,
        codeSizeLimit: 16,
        exampleTestDatas: [{ input: '3.14 2.78', output: '8.73\\n11.84' }],
        cases: { hidden: { isPublic: false } }
      }
    }
  };

  for (const useCollection of [true, false]) {
    const originals = new Map(
      ['fetch', 'location', 'chrome', 'performance'].map((key) => [
        key,
        Object.getOwnPropertyDescriptor(globalThis, key)
      ])
    );
    const requestedUrls = [];
    const collectionUrl = `https://pintia.cn/api/problem-sets/${problemSetId}/exam-problems?problem_type=${codeCompletionType}&exam_id=${examId}`;
    const listUrl = `https://pintia.cn/api/problem-sets/${problemSetId}/exam-problem-list?problem_type=${codeCompletionType}&exam_id=${examId}`;

    globalThis.location = new URL(`https://pintia.cn/problem-sets/${problemSetId}/exam/problems/type/${codeCompletionType}`);
    globalThis.chrome = {
      runtime: {
        sendMessage(_message, callback) {
          callback({ entries: {} });
        }
      }
    };
    Object.defineProperty(globalThis, 'performance', {
      configurable: true,
      value: {
        getEntriesByType() {
          return [{ name: collectionUrl }, { name: listUrl }];
        }
      }
    });

    globalThis.fetch = async (input) => {
      const url = new URL(String(input));
      requestedUrls.push(url);
      if (url.pathname.endsWith('/exams')) {
        return jsonResponse({ problemSet: { name: '代码补全测试' }, exam: { id: examId } });
      }
      if (url.pathname.endsWith('/problem-summaries')) {
        return jsonResponse({ summaries: { [codeCompletionType]: { total: 1 } } });
      }
      if (url.pathname.endsWith('/exam-problems')) {
        return jsonResponse({
          problemSetProblems: useCollection ? [detail] : []
        });
      }
      if (url.pathname.endsWith('/exam-problem-list')) {
        return jsonResponse({
          total: 1,
          problemSetProblems: [{ id: codeCompletionId, type: codeCompletionType, problemPoolIndex: 1 }]
        });
      }
      if (url.pathname.endsWith(`/exam-problems/${codeCompletionId}`)) {
        return jsonResponse({ problemSetProblem: detail });
      }
      throw new Error(`Unexpected request: ${url.href}`);
    };

    try {
      const result = await pintiaExtractor.extractFromApi({ detailRequestDelayMs: 0 });
      const question = result.questions.find((item) => item.id === codeCompletionId);
      assert.ok(question);
      assert.equal(question.type, codeCompletionType);
      assert.equal(question.prompt, detail.description);
      assert.equal(question.apiData.problemConfig.codeCompletionProblemConfig.timeLimit, 400);

      for (const endpoint of ['/exam-problems', '/exam-problem-list']) {
        const request = requestedUrls.find((url) => url.pathname.endsWith(endpoint));
        if (endpoint === '/exam-problem-list' && useCollection) {
          assert.equal(request, undefined);
          continue;
        }
        assert.deepEqual([...request.searchParams.keys()].slice(0, 2), ['exam_id', 'problem_type']);
      }
      assert.equal(
        requestedUrls.filter((url) => url.pathname.endsWith(`/exam-problems/${codeCompletionId}`)).length,
        useCollection ? 0 : 1
      );
    } finally {
      for (const [key, descriptor] of originals) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else Reflect.deleteProperty(globalThis, key);
      }
    }
    }
});

test('exports code completion submissions as code answers', async () => {
    const originals = new Map(
      ['fetch', 'location', 'chrome'].map((key) => [
        key,
        Object.getOwnPropertyDescriptor(globalThis, key)
      ])
    );
    const requestedUrls = [];
    const codeCompletionId = '2129889433092542464';
    const detail = {
      id: codeCompletionId,
      type: 'CODE_COMPLETION',
      title: '矩形类的设计',
      description: '设计 Rectangle 类。',
      content: 'class Rectangle { /* answer */ }'
    };
    globalThis.location = new URL(`https://pintia.cn/problem-sets/${problemSetId}/exam/overview`);
    globalThis.chrome = {
      runtime: {
        sendMessage(_message, callback) {
          callback({ entries: {} });
        }
      }
    };
    globalThis.fetch = async (input) => {
      const url = new URL(String(input));
      requestedUrls.push(url);
      if (url.pathname.endsWith('/problem-summaries')) {
        return jsonResponse({ summaries: { CODE_COMPLETION: { total: 1 } } });
      }
      if (url.pathname.endsWith('/exams')) {
        return jsonResponse({
          exam: { endAt: '2026-01-01T00:00:00Z' },
          serverTime: '2026-06-01T00:00:00Z'
        });
      }
      if (url.pathname.endsWith('/exam-problems')) return jsonResponse({ problemSetProblems: [] });
      if (url.pathname.endsWith('/exam-problem-list')) {
        return jsonResponse({
          total: 1,
          problemSetProblems: [{ id: codeCompletionId, type: 'CODE_COMPLETION', problemPoolIndex: 1 }]
        });
      }
      if (url.pathname.endsWith(`/exam-problems/${codeCompletionId}`)) {
        return jsonResponse({ problemSetProblem: detail });
      }
      if (url.pathname.endsWith('/last-submissions')) {
        return jsonResponse({
          submission: {
            submissionDetails: [{
              problemSetProblemId: codeCompletionId,
              programSubmissionDetail: { program: 'class Rectangle {}' }
            }]
          }
        });
      }
      throw new Error(`Unexpected request: ${url.href}`);
    };

    try {
      const result = await pintiaExtractor.extractProblemSetForReview({
        id: problemSetId,
        name: '代码补全作业',
        examId
      }, 0, true, false, true);
      const answerPayload = reviewAnswerPayload(problemSetId, result.questions);

      assert.equal(result.questions[0].submission.answer, 'class Rectangle {}');
      assert.equal(requestedUrls.some((url) => url.pathname.endsWith('/standard-answers')), false);
      assert.deepEqual(answerPayload.answers, [{
        problemId: codeCompletionId,
        questionNumber: 1,
        type: 'CODE_COMPLETION',
        answer: 'class Rectangle {}'
      }]);
    } finally {
      for (const [key, descriptor] of originals) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else Reflect.deleteProperty(globalThis, key);
      }
    }
});
