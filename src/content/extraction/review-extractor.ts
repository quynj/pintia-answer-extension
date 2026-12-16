import { extractorApi as commonApi } from './extractor-common';
import {
  isSubmissionOnlyAnswerType,
  standardAnswerResults,
  submissionResults
} from './review-submissions';
import type { ReviewSubmission } from './review-submissions';
import {
  calculateQuestionProgress,
  examResponseData,
  isPastProgressDeadline,
  problemStatusById,
  problemStatusEntriesFromResponse,
  progressDeadlineFromExamResponse,
  serverTimeFromResponse
} from './progress-check';
import type {
  PintiaProblemSet,
  PintiaProblemSetProgress,
  PintiaProblemSubmissionStatus,
  PintiaQuestion
} from '../../shared/types';

type ApiRecord = Record<string, unknown>;
type ResponseData = { data: unknown; binary: Uint8Array | null };
type FetchQuestionOptions = {
  collectionUrl?: string | null;
  listUrl?: string | null;
  expectedTotal?: number;
  detailRequestDelayMs?: number;
};
type ReviewExtractorDependencies = {
  fetchResponse: (url: string, requestDelayMs?: number) => Promise<Response | null>;
  responseData: (response: Response) => Promise<ResponseData>;
  fetchQuestionsForType: (type: string, options?: FetchQuestionOptions) => Promise<PintiaQuestion[]>;
  isListBackedProblemType: (type: string) => boolean;
};

function isRecord(value: unknown): value is ApiRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asRecord(value: unknown): ApiRecord {
  return isRecord(value) ? value : {};
}

export function createReviewExtractor({
  fetchResponse,
  responseData,
  fetchQuestionsForType,
  isListBackedProblemType
}: ReviewExtractorDependencies) {
  let reviewProblemSetsCache: PintiaProblemSet[] | null = null;
  let reviewProblemSetsPromise: Promise<PintiaProblemSet[]> | null = null;

  function requiredResponse(response: Response | null, label: string): Response {
    if (!response) throw new Error(`${label}读取失败，请确认已登录且有权访问该作业。`);
    return response;
  }

  function reviewSubmissionUrl(
    examId: string,
    problemSetId: string,
    type: string,
    problemSetProblemId?: string
  ): string {
    const url = new URL(
      `/api/exams/${encodeURIComponent(examId)}/problem-sets/${encodeURIComponent(problemSetId)}/last-submissions`,
      location.origin
    );
    url.searchParams.set('problem_type', type);
    if (problemSetProblemId) url.searchParams.set('problem_set_problem_id', problemSetProblemId);
    return url.href;
  }

  function standardAnswerUrl(problemSetId: string, type: string): string {
    const url = new URL(
      `/api/problem-sets/${encodeURIComponent(problemSetId)}/standard-answers`,
      location.origin
    );
    url.searchParams.set('problem_type', type);
    return url.href;
  }

  async function listProblemSets(forceRefresh = false): Promise<PintiaProblemSet[]> {
    if (!forceRefresh && reviewProblemSetsCache) return reviewProblemSetsCache;
    if (!forceRefresh && reviewProblemSetsPromise) return reviewProblemSetsPromise;
    if (forceRefresh) {
      reviewProblemSetsCache = null;
      reviewProblemSetsPromise = null;
    }
    const pendingProblemSets = (async () => {
      const setsById = new Map<string, PintiaProblemSet>();
      const examIds: Record<string, string | number> = {};
      let page = 0;
      let total = Infinity;
      while (setsById.size < total) {
        const url = new URL('/api/problem-sets', location.origin);
        url.searchParams.set('filter', '{}');
        url.searchParams.set('page', String(page));
        url.searchParams.set('limit', '30');
        url.searchParams.set('order_by', 'END_AT');
        url.searchParams.set('asc', 'false');
        const response = requiredResponse(await fetchResponse(url.href), '题目集列表');
        const result = await responseData(response);
        const root = asRecord(result.data);
        const data = asRecord(root.data || root);
        const sets = Array.isArray(data.problemSets)
          ? data.problemSets.filter((set): set is PintiaProblemSet =>
            isRecord(set)
            && (typeof set.id === 'string' || typeof set.id === 'number')
            && typeof set.name === 'string')
          : [];
        if (!sets.length) break;
        sets.forEach((set) => setsById.set(String(set.id), set));
        Object.entries(asRecord(data.examIdByProblemSetId)).forEach(([id, examId]) => {
          if (typeof examId === 'string' || typeof examId === 'number') examIds[id] = examId;
        });
        total = Number(data.total || setsById.size);
        page += 1;
      }
      return [...setsById.values()].map((set) => ({
        ...set,
        examId: examIds[set.id] ? String(examIds[set.id]) : null
      }));
    })();
    reviewProblemSetsPromise = pendingProblemSets;
    try {
      const problemSets = await pendingProblemSets;
      if (reviewProblemSetsPromise === pendingProblemSets) reviewProblemSetsCache = problemSets;
      return problemSets;
    } finally {
      if (reviewProblemSetsPromise === pendingProblemSets) reviewProblemSetsPromise = null;
    }
  }

  async function extractProblemSetForReview(
    problemSet: PintiaProblemSet,
    detailRequestDelayMs = 1000,
    includeSubmissions = true,
    includeProblemStatus = false,
    includeStandardAnswers = false
  ) {
    const problemSetId = String(problemSet?.id || '');
    const examId = String(problemSet?.examId || '');
    if (!problemSetId || !examId) throw new Error('作业缺少考试 ID，无法读取题目及作答。');

    const summaryUrl = new URL(
      `/api/problem-sets/${encodeURIComponent(problemSetId)}/problem-summaries`,
      location.origin
    );
    const summaryResponse = requiredResponse(await fetchResponse(summaryUrl.href), '题型摘要');
    const summaryData = await responseData(summaryResponse);
    const summaryRoot = asRecord(summaryData.data);
    const summaryDataObject = asRecord(summaryRoot.data || summaryRoot);
    const summaries = asRecord(summaryRoot.summaries || summaryDataObject.summaries);
    const types = Object.entries(summaries)
      .filter(([, summary]) => Number(asRecord(summary).total || 0) > 0)
      .map(([type]) => type);
    if (!types.length) throw new Error(`“${problemSet.name}”没有可导出的题型。`);

    let standardAnswersUnlocked = false;
    if (includeStandardAnswers && types.some((type) => !isSubmissionOnlyAnswerType(type))) {
      const metadataUrl = new URL(
        `/api/problem-sets/${encodeURIComponent(problemSetId)}/exams`,
        location.origin
      );
      const metadataResponse = await fetchResponse(metadataUrl.href);
      if (metadataResponse) {
        const metadataResult = await responseData(metadataResponse);
        const deadline = progressDeadlineFromExamResponse(metadataResult.data, problemSet.endAt);
        const serverNow = serverTimeFromResponse(metadataResult.data, metadataResponse.headers.get('date'));
        standardAnswersUnlocked = deadline !== null
          && serverNow !== null
          && isPastProgressDeadline(deadline, serverNow);
      }
    }

    const questions: PintiaQuestion[] = [];
    const submissions = new Map<string, ReviewSubmission>();
    const standardAnswers = new Map<string, unknown>();
    const collectionUrl = new URL(
      `/api/problem-sets/${encodeURIComponent(problemSetId)}/exam-problems`,
      location.origin
    );
    collectionUrl.searchParams.set('exam_id', examId);
    for (const type of types) {
      const listUrl = isListBackedProblemType(type)
        ? new URL(`/api/problem-sets/${encodeURIComponent(problemSetId)}/exam-problem-list`, location.origin)
        : null;
      if (listUrl) {
        listUrl.searchParams.set('exam_id', examId);
        listUrl.searchParams.set('problem_type', type);
      }
      const typeQuestions = await fetchQuestionsForType(type, {
        collectionUrl: collectionUrl.href,
        listUrl: listUrl?.href || null,
        expectedTotal: Number(asRecord(summaries[type]).total || 0),
        detailRequestDelayMs
      });
      if (!typeQuestions.length) {
        throw new Error(`${type}题目读取失败：接口未返回可导出的题目。`);
      }
      questions.push(...typeQuestions);

      if (standardAnswersUnlocked && !isSubmissionOnlyAnswerType(type)) {
        const response = requiredResponse(
          await fetchResponse(standardAnswerUrl(problemSetId, type)),
          `${type}标准答案`
        );
        const result = await responseData(response);
        for (const [id, answer] of standardAnswerResults(result.data || {}).entries()) {
          standardAnswers.set(id, answer);
        }
      }

      if (!includeSubmissions) continue;
      if (type === 'FILL_IN_THE_BLANK_FOR_PROGRAMMING') {
        const response = requiredResponse(
          await fetchResponse(reviewSubmissionUrl(examId, problemSetId, type)),
          `${type}作答记录`
        );
        const result = await responseData(response);
        for (const [id, submission] of submissionResults(result.data || {}).entries()) {
          submissions.set(id, submission);
        }
      } else if (isListBackedProblemType(type)) {
        for (const [index, question] of typeQuestions.entries()) {
          const problemSetProblemId = String(question.id || question.problemId || '');
          if (!problemSetProblemId) {
            throw new Error(`${type}题目缺少 ID，无法读取对应的最近作答记录。`);
          }
          if (index > 0 && detailRequestDelayMs > 0) {
            await new Promise((resolve) => window.setTimeout(resolve, detailRequestDelayMs));
          }
          const response = requiredResponse(
            await fetchResponse(reviewSubmissionUrl(examId, problemSetId, type, problemSetProblemId)),
            `${type}题目 ${problemSetProblemId} 作答记录`
          );
          const result = await responseData(response);
          for (const [id, submission] of submissionResults(result.data || {}, problemSetProblemId).entries()) {
            submissions.set(id, submission);
          }
        }
      } else {
        const response = requiredResponse(
          await fetchResponse(reviewSubmissionUrl(examId, problemSetId, type)),
          `${type}作答记录`
        );
        const result = await responseData(response);
        for (const [id, submission] of submissionResults(result.data || {}).entries()) {
          submissions.set(id, submission);
        }
      }
    }

    const uniqueQuestions = commonApi.uniqueQuestions(questions);
    let statuses: Record<string, PintiaProblemSubmissionStatus> | undefined;
    if (includeProblemStatus) {
      const statusUrl = new URL(
        `/api/exams/${encodeURIComponent(examId)}/problem-sets/${encodeURIComponent(problemSetId)}/problem-status`,
        location.origin
      );
      const statusResponse = requiredResponse(await fetchResponse(statusUrl.href), '题目状态');
      const statusResult = await responseData(statusResponse);
      statuses = Object.fromEntries(problemStatusById(problemStatusEntriesFromResponse(statusResult.data)));
    }
    return {
      title: problemSet.name || 'Pintia 作业',
      problemSetName: problemSet.name || 'Pintia 作业',
      problemSetId,
      source: `${location.origin}/problem-sets/${encodeURIComponent(problemSetId)}`,
      extraction: 'api' as const,
      exportedAt: new Date().toISOString(),
      summaries,
      ...(statuses ? { problemStatusById: statuses } : {}),
      ...(includeStandardAnswers ? { standardAnswerById: Object.fromEntries(standardAnswers) } : {}),
      questions: uniqueQuestions.map((question) => ({
        ...question,
        submission: submissions.get(String(question.id ?? question.problemId ?? '')) || null
      }))
    };
  }

  function progressResult(
    problemSet: PintiaProblemSet,
    state: PintiaProblemSetProgress['state'],
    reason?: string,
    progress?: { completed: number; total: number; percentage: number },
    deadline: number | null = null
  ): PintiaProblemSetProgress {
    return {
      problemSetId: String(problemSet.id),
      problemSetName: problemSet.name,
      state,
      completed: progress?.completed ?? null,
      total: progress?.total ?? null,
      percentage: progress?.percentage ?? null,
      deadline,
      ...(reason ? { reason } : {})
    };
  }

  async function checkProblemSetProgress(problemSet: PintiaProblemSet): Promise<PintiaProblemSetProgress> {
    const problemSetId = problemSet?.id === undefined || problemSet.id === null ? '' : String(problemSet.id);
    if (!problemSetId) throw new Error('题目集缺少 ID，无法检查进度。');

    const metadataUrl = new URL(`/api/problem-sets/${encodeURIComponent(problemSetId)}/exams`, location.origin);
    const metadataResponse = requiredResponse(await fetchResponse(metadataUrl.href), '题集考试信息');
    const metadataResult = await responseData(metadataResponse);
    const metadataData = examResponseData(metadataResult.data);
    const exam = asRecord(metadataData.exam);
    const metadataProblemSet = asRecord(metadataData.problemSet);
    const deadline = progressDeadlineFromExamResponse(metadataResult.data, problemSet.endAt);
    const serverNow = serverTimeFromResponse(metadataResult.data, metadataResponse.headers.get('date'));
    if (deadline === null) {
      return progressResult(problemSet, 'unavailable', '无法确定题目集截止时间。', undefined, deadline);
    }
    if (serverNow !== null && isPastProgressDeadline(deadline, serverNow)) {
      return progressResult(problemSet, 'expired');
    }

    const connections = asRecord(metadataProblemSet.connections);
    const examIdValue = [problemSet.examId, exam.id, connections.omsExamId]
      .find((candidate) => (typeof candidate === 'string' || typeof candidate === 'number')
        && String(candidate).trim());
    const examId = examIdValue === undefined ? '' : String(examIdValue).trim();
    if (!examId) {
      return progressResult(problemSet, 'unavailable', '题目集没有可用的考试 ID。', undefined, deadline);
    }

    const statusUrl = new URL(
      `/api/exams/${encodeURIComponent(examId)}/problem-sets/${encodeURIComponent(problemSetId)}/problem-status`,
      location.origin
    );
    const statusResponse = requiredResponse(await fetchResponse(statusUrl.href), '题目状态');
    const statusResult = await responseData(statusResponse);
    const statusNow = serverTimeFromResponse(statusResult.data, statusResponse.headers.get('date')) ?? serverNow;
    if (statusNow === null) {
      return progressResult(problemSet, 'unavailable', '接口未提供可用的服务端时间。', undefined, deadline);
    }
    if (isPastProgressDeadline(deadline, statusNow)) {
      return progressResult(problemSet, 'expired');
    }
    const entries = problemStatusEntriesFromResponse(statusResult.data);
    try {
      const progress = calculateQuestionProgress(entries);
      return progressResult(
        problemSet,
        progress.completed === progress.total ? 'complete' : 'incomplete',
        undefined,
        progress,
        deadline
      );
    } catch (error) {
      return progressResult(
        problemSet,
        'unavailable',
        error instanceof Error ? error.message : '题目状态无法解析。',
        undefined,
        deadline
      );
    }
  }

  return { listProblemSets, extractProblemSetForReview, checkProblemSetProgress };
}
