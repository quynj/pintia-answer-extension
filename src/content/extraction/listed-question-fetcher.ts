import { extractorApi as commonApi } from './extractor-common';
import type { PintiaQuestion } from '../../shared/types';

type ApiRecord = Record<string, unknown>;
type ResponseData = { data: unknown; binary: Uint8Array | null };
type ProblemList = {
  problems: ApiRecord[];
  total?: number;
  examLabelByProblemSetProblemId: Record<string, string>;
};
type CachedQuestion = { savedAt: number; question: PintiaQuestion };

type ListedQuestionFetcherDependencies = {
  fetchResponse: (url: string, requestDelayMs?: number) => Promise<Response | null>;
  responseData: (response: Response) => Promise<ResponseData>;
};

export type FetchListedQuestionsOptions = {
  detailRequestDelayMs?: number;
  onProgress?: ((progress: Record<string, unknown>) => void) | null;
  typeProgress?: Record<string, unknown>;
  forceRefresh?: boolean;
  onQuestion?: (question: PintiaQuestion) => void;
};

function isRecord(value: unknown): value is ApiRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asRecord(value: unknown): ApiRecord {
  return isRecord(value) ? value : {};
}

function isPintiaQuestion(value: unknown): value is PintiaQuestion {
  return isRecord(value) && typeof value.type === 'string';
}

function listData(result: ResponseData): ProblemList {
  const root = asRecord(result.data);
  const source = asRecord(root.data || root);
  const examLabels = Object.fromEntries(
    Object.entries(asRecord(source.examLabelByProblemSetProblemId))
      .filter((entry): entry is [string, string] => typeof entry[1] === 'string')
  );
  return {
    problems: Array.isArray(source.problemSetProblems)
      ? source.problemSetProblems.filter(isRecord)
      : [],
    total: Number(source.total || source.totalCount || 0),
    examLabelByProblemSetProblemId: examLabels
  };
}

function problemDetailUrl(listUrl: string, problemId: string, problemType: string): string {
  const parsed = new URL(listUrl);
  parsed.pathname = parsed.pathname.replace(/\/exam-problem-list$/, `/exam-problems/${encodeURIComponent(problemId)}`);
  parsed.searchParams.delete('page');
  parsed.searchParams.delete('limit');
  parsed.searchParams.delete('page_size');
  if (parsed.pathname.startsWith('/api/problem-sets/')) {
    parsed.searchParams.delete('exam_id');
    parsed.searchParams.delete('problem_type');
  } else if (problemType) {
    parsed.searchParams.set('problem_type', problemType);
  }
  return parsed.toString();
}

function questionCacheKey(listUrl: string, problemType: string): string | null {
  const parsed = new URL(listUrl);
  const problemSetId = parsed.pathname.match(/^\/api\/problem-sets\/([^/]+)\//)?.[1];
  const examId = parsed.searchParams.get('exam_id');
  if (!problemSetId || !examId) return null;
  return `pintia-question-cache:v1:${encodeURIComponent(problemSetId)}:${encodeURIComponent(examId)}:${encodeURIComponent(problemType)}`;
}

function sendQuestionCacheMessage(message: Record<string, unknown>): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, (response: unknown) => {
      if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
      else if (!isRecord(response)) reject(new Error('题目缓存返回了无效响应。'));
      else if (typeof response.error === 'string') reject(new Error(response.error));
      else resolve(response);
    });
  });
}

async function readQuestionCache(cacheKey: string): Promise<Map<string, CachedQuestion>> {
  try {
    const response = await sendQuestionCacheMessage({ type: 'get-question-cache', cacheKey });
    const entries = asRecord(response.entries);
    return new Map(Object.entries(entries).flatMap(([problemId, value]) => {
      if (!isRecord(value) || typeof value.savedAt !== 'number'
        || !isPintiaQuestion(value.question)) return [];
      return [[problemId, {
        savedAt: value.savedAt,
        question: value.question
      }]];
    }));
  } catch (error) {
    console.warn('读取题目详情缓存失败，将重新请求：', error);
    return new Map();
  }
}

async function writeQuestionCache(cacheKey: string, entries: Map<string, CachedQuestion>): Promise<void> {
  try {
    await sendQuestionCacheMessage({
      type: 'set-question-cache',
      cacheKey,
      entries: Object.fromEntries(entries)
    });
  } catch (error) {
    console.warn('保存题目详情缓存失败：', error);
  }
}

function normalizeProblemDetail(
  data: unknown,
  listedProblem: ApiRecord | null,
  examLabel: string | null,
  problemType: string
): PintiaQuestion | null {
  const root = asRecord(data);
  const nestedData = asRecord(root.data);
  const problemValue = root.problemSetProblem || nestedData.problemSetProblem || root;
  if (!isRecord(problemValue)) return null;
  const problem = problemValue;
  const normalized = commonApi.normalizeApiQuestion({
    ...problem,
    type: problem.type || problem.problem_type || problem.problemType || problem.question_type || problemType,
    id: problem.id || listedProblem?.id,
    number: listedProblem?.problemPoolIndex ?? listedProblem?.indexInProblemPool ?? problem.problemPoolIndex,
    score: problem.score ?? listedProblem?.score
  }, Number(listedProblem?.problemPoolIndex) || 0);
  if (!normalized) return null;
  return {
    ...normalized,
    apiData: {
      ...normalized.apiData,
      examLabel: examLabel || undefined
    }
  };
}

export function createListedQuestionFetcher({ fetchResponse, responseData }: ListedQuestionFetcherDependencies) {
  async function fetchExamProblemList(url: string, requestDelayMs = 0): Promise<ProblemList> {
    const first = await fetchResponse(url, requestDelayMs);
    if (!first) return { problems: [], examLabelByProblemSetProblemId: {} };
    const firstPage = listData(await responseData(first));
    const problems = [...firstPage.problems];
    const examLabelByProblemSetProblemId = { ...firstPage.examLabelByProblemSetProblemId };
    const parsed = new URL(url);
    const pageParameter = parsed.searchParams.has('page') ? 'page' : null;
    const pageSizeParameter = parsed.searchParams.has('limit') ? 'limit' : 'page_size';
    const pageSize = Number(parsed.searchParams.get(pageSizeParameter)) || firstPage.problems.length;
    const firstPageNumber = Number(parsed.searchParams.get(pageParameter || 'page')) || 0;
    const pageCount = pageSize > 0 ? Math.ceil((firstPage.total ?? 0) / pageSize) : 1;
    for (let offset = 1; offset < pageCount; offset += 1) {
      parsed.searchParams.set(pageParameter || 'page', String(firstPageNumber + offset));
      const response = await fetchResponse(parsed.toString(), requestDelayMs);
      if (!response) break;
      const page = listData(await responseData(response));
      if (!page.problems.length) break;
      problems.push(...page.problems);
      Object.assign(examLabelByProblemSetProblemId, page.examLabelByProblemSetProblemId);
    }
    return { problems, examLabelByProblemSetProblemId };
  }

  async function fetchListedQuestions(
    listUrl: string,
    list: ProblemList,
    options: FetchListedQuestionsOptions = {}
  ): Promise<PintiaQuestion[]> {
    const labelById = list.examLabelByProblemSetProblemId || {};
    const problemType = new URL(listUrl).searchParams.get('problem_type');
    const questions: PintiaQuestion[] = [];
    const listedProblems = list.problems.filter((problem) => problem.id !== undefined && problem.id !== null);
    const cacheKey = questionCacheKey(listUrl, problemType || '');
    const cachedEntries = cacheKey && !options.forceRefresh
      ? await readQuestionCache(cacheKey)
      : new Map<string, CachedQuestion>();
    for (const [index, listedProblem] of listedProblems.entries()) {
      if (listedProblem.id === undefined || listedProblem.id === null) continue;
      const listedProblemId = String(listedProblem.id);
      let question: PintiaQuestion | null = null;
      let fetchedDetail = false;
      const cachedQuestion = cachedEntries.get(listedProblemId)?.question;
      if (!options.forceRefresh && cachedQuestion
        && String(cachedQuestion.id || cachedQuestion.problemId || '') === listedProblemId) {
        question = cachedQuestion;
      } else {
        try {
          const listedType = String(listedProblem.type || listedProblem.problem_type || problemType || 'NO_PROBLEM_TYPE');
          const response = await fetchResponse(
            problemDetailUrl(listUrl, listedProblemId, listedType),
            options.detailRequestDelayMs || 0
          );
          if (response) {
            question = normalizeProblemDetail(
              await responseData(response),
              listedProblem,
              labelById[listedProblemId],
              listedType
            );
            fetchedDetail = question !== null;
          }
        } catch (error) {
          console.warn(`题目详情读取失败（${listedProblemId}）：`, error);
        }
      }
      if (!question) {
        question = commonApi.normalizeApiQuestion({
          ...listedProblem,
          type: listedProblem.type || listedProblem.problem_type || problemType || 'NO_PROBLEM_TYPE',
          number: listedProblem.problemPoolIndex ?? listedProblem.indexInProblemPool
        }, Number(listedProblem.problemPoolIndex) || 0);
      }
      if (question) {
        questions.push(question);
        options.onQuestion?.(question);
        if (cacheKey && fetchedDetail) {
          cachedEntries.set(listedProblemId, { savedAt: Date.now(), question });
          await writeQuestionCache(cacheKey, cachedEntries);
        }
      }
      options.onProgress?.({
        ...options.typeProgress,
        phase: 'details',
        detailCompleted: index + 1,
        detailTotal: listedProblems.length
      });
    }
    return questions;
  }

  return { fetchExamProblemList, fetchListedQuestions, normalizeProblemDetail };
}
