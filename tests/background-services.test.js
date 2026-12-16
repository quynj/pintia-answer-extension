import assert from 'node:assert/strict';
import test from 'node:test';
import { createQuestionCacheService } from '../src/background/question-cache-service.ts';
import { createReviewExportService } from '../src/background/review-export-service.ts';
import { createUpdateCheckService } from '../src/background/update-check-service.ts';

function createMemoryStorage(initial = {}) {
  const values = { ...initial };
  return {
    values,
    async get(key) {
      return key === null ? { ...values } : { [key]: values[key] };
    },
    async set(items) {
      Object.assign(values, items);
    },
    async remove(keys) {
      for (const key of Array.isArray(keys) ? keys : [keys]) delete values[key];
    }
  };
}

const pintiaSender = { tab: { url: 'https://pintia.cn/problem-sets/1' } };

test('question cache keeps fresh entries and removes expired session data', async () => {
  const now = 1_000_000;
  const storage = createMemoryStorage({
    'pintia-question-cache:v1:current': {
      fresh: { savedAt: now - 100, question: { type: 'choice' } },
      expired: { savedAt: now - 600_000, question: { type: 'choice' } }
    },
    'pintia-question-cache:v1:expired': {
      old: { savedAt: now - 600_000, question: { type: 'choice' } }
    }
  });
  const service = createQuestionCacheService(storage, () => now);

  const result = await service.handleRequest(pintiaSender, {
    type: 'get-question-cache',
    cacheKey: 'pintia-question-cache:v1:current'
  });

  assert.deepEqual(Object.keys(result.entries), ['fresh']);
  assert.deepEqual(storage.values['pintia-question-cache:v1:current'], result.entries);
  assert.equal('pintia-question-cache:v1:expired' in storage.values, false);
});

test('question cache rejects requests outside Pintia pages', async () => {
  const service = createQuestionCacheService(createMemoryStorage());

  await assert.rejects(
    service.handleRequest({ tab: { url: 'https://example.com/' } }, {
      type: 'get-question-cache',
      cacheKey: 'pintia-question-cache:v1:current'
    }),
    /题目缓存仅可由 Pintia 页面访问/
  );
});

test('review export forwards the standard-answer request to the Pintia tab', async () => {
  const requests = [];
  const service = createReviewExportService(async (tabId, message) => {
    assert.equal(tabId, 7);
    requests.push(message);
    return { result: { questions: [{ id: 'question-1', type: 'MULTIPLE_CHOICE' }] } };
  });

  await service.handleRequest({
    tab: { id: 7, url: 'https://pintia.cn/problem-sets/1/exam/overview' }
  }, {
    type: 'export-review-problem-set',
    problemSet: { id: 'set-1', name: '练习' },
    detailRequestDelayMs: 0,
    includeStandardAnswers: true
  });

  assert.equal(requests[0].includeStandardAnswers, true);
});

test('update check uses fresh stored results unless forced', async () => {
  const now = Date.parse('2026-12-11T00:00:00.000Z');
  const storage = createMemoryStorage({
    extensionUpdateCheck: {
      latestVersion: '2.0',
      currentVersion: '1.0',
      updateAvailable: true,
      releaseUrl: 'https://github.com/example/release',
      checkedAt: new Date(now - 1000).toISOString()
    }
  });
  let requests = 0;
  const service = createUpdateCheckService(
    storage,
    () => '1.5',
    async () => {
      requests += 1;
      return new Response(JSON.stringify({ tag_name: 'v3.0' }));
    },
    () => now
  );

  const cached = await service.checkForUpdates();
  assert.equal(cached.currentVersion, '1.5');
  assert.equal(cached.latestVersion, '2.0');
  assert.equal(requests, 0);

  const refreshed = await service.checkForUpdates(true);
  assert.equal(refreshed.latestVersion, '3.0');
  assert.equal(refreshed.updateAvailable, true);
  assert.equal(requests, 1);
  assert.equal(storage.values.extensionUpdateCheck.latestVersion, '3.0');
});
