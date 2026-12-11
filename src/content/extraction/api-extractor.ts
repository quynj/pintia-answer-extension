import { extractorApi as commonApi } from './extractor-common';
import { extractProtobufQuestions } from './protobuf-questions';
import { createReviewExtractor } from './review-extractor';
import { createListedQuestionFetcher } from './listed-question-fetcher';
import { PintiaApiError, isPintiaPermissionDenied } from '../../shared/pintia-api-error';
import type {
  PintiaExtractOptions,
  PintiaExtractorApi,
  PintiaQuestion
} from '../../shared/types';
type ApiObject = Record<string, unknown>;
type ResponseData = { data: unknown; binary: Uint8Array | null };
type FetchQuestionOptions = {
  collectionUrl?: string | null;
  listUrl?: string | null;
  examId?: string | null;
  expectedTotal?: number;
  detailRequestDelayMs?: number;
  requestDelayMs?: number;
  forceRefresh?: boolean;
  onQuestion?: (question: PintiaQuestion) => void;
  onProgress?: ((progress: Record<string, unknown>) => void) | null;
  typeProgress?: Record<string, unknown>;
};
  const API_HINTS = ['exam-problem-list', 'exam-problems', 'problem-summaries', 'exams'];
  let lastFailureReason: string | null = null;
  const problemSetMetadataCache = new Map<string, { name: string | null; examId: string | null } | Promise<{ name: string | null; examId: string | null }>>();

  function isRecord(value: unknown): value is ApiObject {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  function asRecord(value: unknown): ApiObject {
    return isRecord(value) ? value : {};
  }

  async function responseData(response: Response): Promise<ResponseData> {
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('json')) {
      const data: unknown = await response.json();
      const error = apiErrorFromData(data);
      if (error) throw error;
      return { data, binary: null };
    }
    const binary = new Uint8Array(await response.arrayBuffer());
    try {
      const data: unknown = JSON.parse(new TextDecoder().decode(binary));
      const error = apiErrorFromData(data);
      if (error) throw error;
      return { data, binary: null };
    } catch (error) {
      if (error instanceof PintiaApiError) throw error;
      if (error instanceof SyntaxError) return { data: null, binary };
      throw error;
    }
  }

  function apiErrorFromData(data: unknown): PintiaApiError | null {
    const error = asRecord(asRecord(data).error);
    if (typeof error.code !== 'string') return null;
    const message = typeof error.message === 'string'
      ? error.message
      : `Pintia API 请求失败（${error.code}）。`;
    return new PintiaApiError(error.code, message);
  }

  async function apiErrorFromResponse(response: Response): Promise<PintiaApiError | null> {
    if (!(response.headers.get('content-type') || '').includes('json')) return null;
    try {
      return apiErrorFromData(await response.clone().json());
    } catch (error) {
      if (error instanceof SyntaxError) return null;
      throw error;
    }
  }

  function apiUrls(): string[] {
    const urls = performance.getEntriesByType('resource').map((entry) => entry.name).filter((url) => {
      try {
        const parsed = new URL(url);
        return parsed.origin === location.origin && parsed.pathname.startsWith('/api/') && API_HINTS.some((hint) => parsed.pathname.includes(`/${hint}`));
      } catch (_) { return false; }
    });
    return [...new Set(urls)];
  }

  function isExamProblemListUrl(url: string): boolean {
    return new URL(url).pathname.endsWith('/exam-problem-list');
  }

  function isExamProblemCollectionUrl(url: string): boolean {
    return new URL(url).pathname.endsWith('/exam-problems');
  }

  function isExamProblemDetailUrl(url: string): boolean {
    return /\/exam-problems\/[^/]+$/.test(new URL(url).pathname);
  }

  function problemSetIdFromUrl(url: string): string | null {
    return new URL(url).pathname.match(/\/problem-sets\/([^/]+)/)?.[1] || null;
  }

  function currentProblemSetPage() {
    const match = location.pathname.match(/^\/problem-sets\/([^/]+)\/exam\/(?:overview|problems\/type\/[^/]+)\/?$/);
    return match ? { id: match[1], path: location.pathname } : null;
  }

  function currentProblemSetId() {
    return currentProblemSetPage()?.id || null;
  }

  async function problemSetMetadata(problemSetId: string): Promise<{ name: string | null; examId: string | null }> {
    const cachedMetadata = problemSetMetadataCache.get(problemSetId);
    if (cachedMetadata) return cachedMetadata;
    const metadataPromise = (async () => {
      const url = new URL(`/api/problem-sets/${encodeURIComponent(problemSetId)}/exams`, location.origin);
      const response = requiredResponse(await fetchResponse(url.href), '题集考试信息');
      const result = await responseData(response);
      const root = asRecord(result.data);
      const data = asRecord(root.data || root);
      const problemSet = asRecord(data.problemSet);
      const exam = asRecord(data.exam);
      return {
        name: typeof problemSet.name === 'string' ? problemSet.name : null,
        examId: exam.id ? String(exam.id) : null
      };
    })();

    problemSetMetadataCache.set(problemSetId, metadataPromise);
    try {
      const metadata = await metadataPromise;
      problemSetMetadataCache.set(problemSetId, metadata);
      return metadata;
    } catch (error) {
      problemSetMetadataCache.delete(problemSetId);
      throw error;
    }
  }

  async function fetchResponse(url: string, requestDelayMs = 0): Promise<Response | null> {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (requestDelayMs > 0) await new Promise((resolve) => window.setTimeout(resolve, requestDelayMs));
      try {
        const response = await fetch(url, { credentials: 'include', cache: 'no-store', headers: { accept: 'application/json, */*' } });
        if (response.ok) return response;
        if (response.status === 401 || response.status === 403) lastFailureReason = 'auth';
        const apiError = await apiErrorFromResponse(response);
        if (apiError) throw apiError;
      } catch (error) {
        if (error instanceof PintiaApiError) throw error;
        if (attempt === 1) throw error;
      }
    }
    return null;
  }

  function requiredResponse(response: Response | null, label: string): Response {
    if (!response) throw new Error(`${label}读取失败，请确认已登录且有权访问该作业。`);
    return response;
  }

  function questionPayload(result: ResponseData): PintiaQuestion[] {
    return result.binary ? extractProtobufQuestions(result.binary) : commonApi.problemSetProblems(result.data);
  }

  function hasQuestionDetails(question: PintiaQuestion): boolean {
    const apiData = asRecord(question.apiData);
    return ['description', 'question', 'text', 'body', 'content']
      .some((field) => typeof apiData[field] === 'string' && String(apiData[field]).trim().length > 0);
  }

  function paginationInfo(data: unknown, count: number): { total: number; pageSize: number } {
    const root = asRecord(data);
    const source = asRecord(root.data || root);
    const pagination = asRecord(source.pagination);
    const total = Number(source.total || source.totalCount || pagination.total || 0);
    const pageSize = Number(source.pageSize || source.page_size || source.limit || pagination.pageSize || count);
    return { total, pageSize };
  }

  async function fetchExamUrl(url: string, expectedTotal = 0, requestDelayMs = 0): Promise<PintiaQuestion[]> {
    const first = await fetchResponse(url, requestDelayMs);
    if (!first) return [];
    const firstResult = await responseData(first);
    const requestedType = new URL(url).searchParams.get('problem_type');
    const applyRequestedType = (question: PintiaQuestion) => question.type === 'NO_PROBLEM_TYPE' && requestedType
      ? { ...question, type: commonApi.normalizeType(requestedType, question.options) }
      : question;
    const firstQuestions = questionPayload(firstResult).map(applyRequestedType);
    const questions = [...firstQuestions];
    const { total, pageSize } = paginationInfo(firstResult.data, firstQuestions.length);
    const pages = Math.max(total, expectedTotal) > firstQuestions.length && pageSize > 0
      ? Math.ceil(Math.max(total, expectedTotal) / pageSize) : 1;
    for (let page = 2; page <= pages; page += 1) {
      const parsed = new URL(url);
      parsed.searchParams.set('page', String(page));
      parsed.searchParams.set('page_size', String(pageSize));
      const response = await fetchResponse(parsed.toString(), requestDelayMs);
      if (!response) break;
      const result = await responseData(response);
      const pageQuestions = questionPayload(result).map(applyRequestedType);
      if (!pageQuestions.length) break;
      questions.push(...pageQuestions);
    }
    return questions;
  }

  function isListBackedProblemType(type: string): boolean {
    return type === 'PROGRAMMING' || type === 'SQL_PROGRAMMING'
      || type === 'FILL_IN_THE_BLANK_FOR_PROGRAMMING'
      || type === 'CODE_COMPLETION'
      || type === 'SUBJECTIVE';
  }

  function orderProblemTypeQuery(parsed: URL, type?: string | null, examId?: string | null): void {
    const selectedType = type ?? parsed.searchParams.get('problem_type');
    const selectedExamId = examId ?? parsed.searchParams.get('exam_id');
    const remainingParameters = [...parsed.searchParams.entries()]
      .filter(([key]) => key !== 'exam_id' && key !== 'problem_type');
    parsed.search = '';
    if (selectedExamId) parsed.searchParams.set('exam_id', selectedExamId);
    if (selectedType) parsed.searchParams.set('problem_type', selectedType);
    remainingParameters.forEach(([key, value]) => parsed.searchParams.append(key, value));
  }

  function typedUrl(url: string | null | undefined, type: string): string | null {
    if (!url) return null;
    const parsed = new URL(url, location.origin);
    parsed.searchParams.delete('problemType');
    parsed.searchParams.delete('type');
    orderProblemTypeQuery(parsed, type);
    return parsed.href;
  }

  function problemListUrl(
    collectionUrl: string | null | undefined,
    observedListUrl: string | null | undefined,
    type: string
  ): string | null {
    if (observedListUrl) return typedUrl(observedListUrl, type);
    if (!collectionUrl) return null;
    const parsed = new URL(collectionUrl, location.origin);
    if (!parsed.pathname.startsWith('/api/exams/') || !parsed.pathname.endsWith('/exam-problems')) return null;
    parsed.pathname = parsed.pathname.replace(/\/exam-problems$/, '/exam-problem-list');
    return typedUrl(parsed.href, type);
  }

  function problemSetListUrl(
    problemSetId: string | null | undefined,
    examId: string | null | undefined,
    type: string
  ): string | null {
    if (!problemSetId || !examId) return null;
    const url = new URL(`/api/problem-sets/${encodeURIComponent(problemSetId)}/exam-problem-list`, location.origin);
    url.searchParams.set('exam_id', examId);
    url.searchParams.set('problem_type', type);
    return url.href;
  }

  function withExamId(url: string | null, examId: string | null | undefined): string | null {
    if (!url || !examId) return url;
    const parsed = new URL(url, location.origin);
    orderProblemTypeQuery(parsed, undefined, examId);
    return parsed.href;
  }

  const listedQuestionFetcher = createListedQuestionFetcher({ fetchResponse, responseData });

  async function fetchQuestionsForType(type: string, options: FetchQuestionOptions = {}): Promise<PintiaQuestion[]> {
    const requestDelayMs = options.requestDelayMs || 0;
    if (type === 'FILL_IN_THE_BLANK_FOR_PROGRAMMING' || type === 'CODE_COMPLETION') {
      const collectionUrl = withExamId(typedUrl(options.collectionUrl, type), options.examId);
      if (collectionUrl) {
        try {
          const questions = await fetchExamUrl(collectionUrl, options.expectedTotal || 0, requestDelayMs);
          if (questions.length
            && (type !== 'CODE_COMPLETION' || questions.every(hasQuestionDetails))) {
            questions.forEach((question) => options.onQuestion?.(question));
            return questions;
          }
        } catch (error) {
          if (isPintiaPermissionDenied(error)) throw error;
          console.warn(`${type}题目集合接口读取失败，将尝试列表接口：`, error);
        }
      }

      const listUrl = withExamId(problemListUrl(options.collectionUrl, options.listUrl, type), options.examId);
      if (!listUrl) return [];
      const list = await listedQuestionFetcher.fetchExamProblemList(listUrl, requestDelayMs);
      return listedQuestionFetcher.fetchListedQuestions(listUrl, list, {
        detailRequestDelayMs: options.detailRequestDelayMs,
        onProgress: options.onProgress,
        typeProgress: options.typeProgress,
        forceRefresh: options.forceRefresh,
        onQuestion: options.onQuestion
      });
    }
    if (isListBackedProblemType(type)) {
      const listUrl = withExamId(problemListUrl(options.collectionUrl, options.listUrl, type), options.examId);
      if (!listUrl) return [];
      const list = await listedQuestionFetcher.fetchExamProblemList(listUrl, requestDelayMs);
      return listedQuestionFetcher.fetchListedQuestions(listUrl, list, {
        detailRequestDelayMs: options.detailRequestDelayMs,
        onProgress: options.onProgress,
        typeProgress: options.typeProgress,
        forceRefresh: options.forceRefresh,
        onQuestion: options.onQuestion
      });
    }
    const collectionUrl = withExamId(typedUrl(options.collectionUrl, type), options.examId);
    if (!collectionUrl) return [];
    const questions = await fetchExamUrl(collectionUrl, options.expectedTotal || 0, requestDelayMs);
    questions.forEach((question) => options.onQuestion?.(question));
    return questions;
  }

  const reviewExtractor = createReviewExtractor({
    fetchResponse,
    responseData,
    fetchQuestionsForType,
    isListBackedProblemType
  });

  async function extractFromApi(options: PintiaExtractOptions = {}) {
    lastFailureReason = null;
    const detailRequestDelayMs = options.detailRequestDelayMs ?? 1000;
    if (!Number.isInteger(detailRequestDelayMs) || detailRequestDelayMs < 0 || detailRequestDelayMs > 10000) {
      throw new Error('题目详情间隔必须是 0 到 10000 毫秒之间的整数。');
    }
    const currentPage = currentProblemSetPage();
    if (!currentPage) {
      return { problemSetId: null, problemSetName: null, examId: null, questions: [], summaries: {}, reason: 'not_problem_set_exam_page' };
    }
    const observedUrls = apiUrls().filter((url) => problemSetIdFromUrl(url) === currentPage.id);
    const observedSummaryUrls = observedUrls.filter((url) => url.includes('/problem-summaries'));
    const examUrls = observedUrls.filter(isExamProblemCollectionUrl);
    const examProblemListUrls = observedUrls.filter(isExamProblemListUrl);
    const examDetailUrls = observedUrls.filter(isExamProblemDetailUrl);
    const problemSetId = currentPage.id
      || [...examProblemListUrls, ...examUrls, ...examDetailUrls, ...observedSummaryUrls].map(problemSetIdFromUrl).find(Boolean)
      || null;
    let metadata: { name: string | null; examId: string | null } = { name: null, examId: null };
    if (problemSetId) {
      try {
        metadata = await problemSetMetadata(problemSetId);
      } catch (error) {
        console.warn('当前题集信息读取失败：', error);
      }
    }
    const examId = metadata.examId || observedUrls
      .filter((url) => problemSetIdFromUrl(url) === problemSetId)
      .map((url) => new URL(url).searchParams.get('exam_id'))
      .find(Boolean) || null;
    if (currentPage.path.endsWith('/overview')) {
      return {
        problemSetId,
        problemSetName: metadata.name,
        examId,
        questions: [],
        summaries: {},
        reason: 'overview_metadata_only'
      };
    }
    let summaries: Record<string, unknown> = {};
    const summaryUrls = observedSummaryUrls.length
      ? observedSummaryUrls
      : problemSetId
        ? [new URL(`/api/problem-sets/${encodeURIComponent(problemSetId)}/problem-summaries`, location.origin).href]
        : [];
    for (const url of summaryUrls) {
      try {
        const response = await fetchResponse(url);
        if (!response) continue;
        const result = await responseData(response);
        const resultRoot = asRecord(result.data);
        const resultData = asRecord(resultRoot.data || resultRoot);
        summaries = asRecord(resultRoot.summaries || resultData.summaries);
        if (Object.keys(summaries).length) break;
      } catch (_) { /* The exam request can still be used. */ }
    }
    const examUrl = examUrls.find((url) => new URL(url).searchParams.has('problem_type')) || examUrls[0];
    const types = Object.keys(summaries).length
      ? Object.entries(summaries)
        .filter(([, summary]) => Number(asRecord(summary).total || 0) > 0)
        .map(([type]) => type)
      : [...examUrls, ...examProblemListUrls]
        .map((url) => new URL(url).searchParams.get('problem_type'))
        .filter((type): type is string => type !== null);
    const questions = [];
    const observedListUrl = examProblemListUrls.find((url) => new URL(url).searchParams.has('problem_type')) || examProblemListUrls[0];
    const fallbackExamUrl = examId && problemSetId
      ? new URL(`/api/exams/${encodeURIComponent(examId)}/problem-sets/${encodeURIComponent(problemSetId)}/exam-problems`, location.origin).href
      : null;
    for (const [typeIndex, type] of types.entries()) {
      const typeProgress = { type, typeIndex: typeIndex + 1, typeCount: types.length };
      options.onProgress?.({ ...typeProgress, phase: 'type' });
      const collectionUrl = examUrls.find((url) => new URL(url).searchParams.get('problem_type') === type)
        || examUrl
        || fallbackExamUrl;
      const listUrl = observedListUrl || (isListBackedProblemType(type)
        ? problemSetListUrl(problemSetId, examId, type)
        : null);
      try {
        questions.push(...await fetchQuestionsForType(type, {
          collectionUrl,
          listUrl,
          examId,
          expectedTotal: Number(asRecord(summaries[type]).total || 0),
          detailRequestDelayMs,
          forceRefresh: options.forceRefresh,
          onQuestion: (question) => options.onQuestion?.(question, problemSetId),
          onProgress: options.onProgress,
          typeProgress
        }));
        options.onProgress?.({ ...typeProgress, phase: 'type-complete' });
      } catch (error) {
        console.warn(`${type}题目读取失败：`, error);
      }
    }
    for (const url of examDetailUrls) {
      try {
        const response = await fetchResponse(url, detailRequestDelayMs);
        if (response) {
          const question = listedQuestionFetcher.normalizeProblemDetail(
            await responseData(response),
            null,
            null,
            new URL(url).searchParams.get('problem_type') || 'NO_PROBLEM_TYPE'
          );
          if (question) questions.push(question);
        }
      } catch (error) {
        console.warn('当前题目详情读取失败：', error);
      }
    }
    const uniqueQuestions = commonApi.uniqueQuestions(questions);
    return {
      problemSetId,
      problemSetName: metadata.name,
      examId,
      questions: uniqueQuestions,
      summaries,
      reason: uniqueQuestions.length ? null : (lastFailureReason || 'no_questions')
    };
  }

export const pintiaExtractor: PintiaExtractorApi = {
  ...commonApi,
  currentProblemSetPage,
  ...reviewExtractor,
  extractFromApi
};