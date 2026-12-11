import type { PintiaQuestion } from '../shared/types';

interface QuestionCacheEntry {
  savedAt: number;
  question: PintiaQuestion;
}

const QUESTION_CACHE_PREFIX = 'pintia-question-cache:v1:';
const QUESTION_CACHE_TTL_MS = 10 * 60 * 1000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isPintiaQuestion(value: unknown): value is PintiaQuestion {
  return isRecord(value) && typeof value.type === 'string';
}

function validQuestionCacheKey(value: unknown): value is string {
  return typeof value === 'string'
    && value.startsWith(QUESTION_CACHE_PREFIX)
    && value.length <= 512;
}

function validQuestionCacheEntries(value: unknown, now: number): Record<string, QuestionCacheEntry> {
  const entries: Record<string, QuestionCacheEntry> = {};
  if (!isRecord(value)) return entries;
  Object.entries(value).forEach(([problemId, candidate]) => {
    if (!isRecord(candidate)
      || typeof candidate.savedAt !== 'number'
      || now - candidate.savedAt < 0
      || now - candidate.savedAt >= QUESTION_CACHE_TTL_MS
      || !isPintiaQuestion(candidate.question)) return;
    entries[problemId] = {
      savedAt: candidate.savedAt,
      question: candidate.question
    };
  });
  return entries;
}

export function createQuestionCacheService(
  storage: Pick<chrome.storage.StorageArea, 'get' | 'set' | 'remove'>,
  getNow: () => number = Date.now
) {
  async function handleRequest(sender: chrome.runtime.MessageSender, message: Record<string, unknown>) {
    if (!sender.tab?.url?.startsWith('https://pintia.cn/')) {
      throw new Error('题目缓存仅可由 Pintia 页面访问。');
    }
    if (!validQuestionCacheKey(message.cacheKey)) throw new Error('题目缓存键无效。');
    const cacheKey = message.cacheKey;
    if (message.type === 'get-question-cache') {
      const stored = await storage.get(null);
      const now = getNow();
      const updates: Record<string, Record<string, QuestionCacheEntry>> = {};
      const removals: string[] = [];
      Object.entries(stored)
        .filter(([key]) => key.startsWith(QUESTION_CACHE_PREFIX))
        .forEach(([key, value]) => {
          const freshEntries = validQuestionCacheEntries(value, now);
          if (!Object.keys(freshEntries).length) removals.push(key);
          else if (JSON.stringify(freshEntries) !== JSON.stringify(value)) updates[key] = freshEntries;
        });
      if (removals.length) await storage.remove(removals);
      if (Object.keys(updates).length) await storage.set(updates);
      return { entries: validQuestionCacheEntries(stored[cacheKey], now) };
    }
    if (message.type === 'set-question-cache') {
      const entries = validQuestionCacheEntries(message.entries, getNow());
      if (Object.keys(entries).length) await storage.set({ [cacheKey]: entries });
      else await storage.remove(cacheKey);
      return { saved: Object.keys(entries).length };
    }
    throw new Error('题目缓存操作无效。');
  }

  return { handleRequest };
}
