import { PintiaApiError } from '../shared/pintia-api-error';
import type { PintiaProblemSet, PintiaQuestion, PintiaQuestionBankResult } from '../shared/types';

interface TabMessageResponse {
  error?: string;
  errorCode?: string;
  questions?: PintiaQuestion[];
  problemSets?: PintiaProblemSet[];
  result?: PintiaQuestionBankResult;
  [key: string]: unknown;
}

interface ReviewExportMessage {
  type: 'list-review-problem-sets' | 'export-review-problem-set' | 'check-review-problem-set-progress';
  problemSet?: PintiaProblemSet;
  detailRequestDelayMs?: unknown;
  includeSubmissions?: boolean;
  includeProblemStatus?: boolean;
  includeStandardAnswers?: boolean;
  forceRefresh?: boolean;
}

interface ReviewMarkdownMessage {
  markdown: unknown;
  filename?: unknown;
}

type SendTabMessage = (tabId: number, message: Record<string, unknown>) => Promise<TabMessageResponse>;

export function createReviewExportService(sendTabMessage: SendTabMessage) {
  async function handleRequest(
    sender: chrome.runtime.MessageSender,
    message: ReviewExportMessage
  ): Promise<TabMessageResponse> {
    const tab = sender.tab;
    const tabId = tab?.id;
    if (!tabId || !tab?.url?.startsWith('https://pintia.cn/')) {
      throw new Error('请在已登录的 Pintia 页面中执行此操作。');
    }
    const request: Record<string, unknown> = { type: message.type };
    if (message.type === 'list-review-problem-sets') {
      request.forceRefresh = message.forceRefresh === true;
    } else {
      if (!message.problemSet
        || (typeof message.problemSet.id !== 'string' && typeof message.problemSet.id !== 'number')
        || typeof message.problemSet.name !== 'string') {
        throw new Error('题目集参数无效。');
      }
      request.problemSet = message.problemSet;
    }
    if (message.type === 'export-review-problem-set') {
      const detailRequestDelayMs = Number(message.detailRequestDelayMs);
      if (!Number.isInteger(detailRequestDelayMs) || detailRequestDelayMs < 0 || detailRequestDelayMs > 10000) {
        throw new Error('题目详情间隔必须是 0 到 10000 毫秒之间的整数。');
      }
      request.detailRequestDelayMs = detailRequestDelayMs;
      request.includeSubmissions = message.includeSubmissions !== false;
      request.includeProblemStatus = message.includeProblemStatus === true;
      request.includeStandardAnswers = message.includeStandardAnswers === true;
    }
    const response = await sendTabMessage(tabId, request);
    if (response?.error) {
      if (typeof response.errorCode === 'string') {
        throw new PintiaApiError(response.errorCode, response.error);
      }
      throw new Error(response.error);
    }
    if (message.type === 'list-review-problem-sets' && !Array.isArray(response?.problemSets)) {
      throw new Error('题目集列表接口返回格式无效。');
    }
    if (message.type === 'check-review-problem-set-progress' && !response?.result) {
      throw new Error('题目集进度接口返回格式无效。');
    }
    if (message.type === 'export-review-problem-set' && !response?.result?.questions?.length) {
      throw new Error('该题目集没有读取到题目，未生成文件。');
    }
    return response;
  }

  function downloadMarkdown(
    sender: chrome.runtime.MessageSender,
    message: ReviewMarkdownMessage
  ): Promise<{ downloadId: number; filename: string }> {
    if (!sender.tab?.url?.startsWith('https://pintia.cn/')) {
      throw new Error('只能从 Pintia 页面导出题库 Markdown。');
    }
    if (typeof message.markdown !== 'string' || !message.markdown.trim()) {
      throw new Error('Markdown 内容为空，无法下载。');
    }
    const filename = String(message.filename || 'pintia-review.md')
      .replace(/[\\/:*?"<>|]/g, '_')
      .slice(0, 100) || 'pintia-review.md';
    const bytes = new TextEncoder().encode(message.markdown);
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
    }
    const url = `data:text/markdown;charset=utf-8;base64,${btoa(binary)}`;
    return new Promise<{ downloadId: number; filename: string }>((resolve, reject) => {
      chrome.downloads.download({
        url,
        filename,
        conflictAction: 'uniquify',
        saveAs: false
      }, (downloadId: number) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        if (!Number.isInteger(downloadId)) {
          reject(new Error('浏览器未创建 Markdown 下载任务。'));
          return;
        }
        waitForDownload(downloadId)
          .then(() => resolve({ downloadId, filename }))
          .catch(reject);
      });
    });
  }

  return { handleRequest, downloadMarkdown };
}

function waitForDownload(downloadId: number): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      chrome.downloads.onChanged.removeListener(onChanged);
      clearTimeout(timeoutId);
      if (error) reject(error);
      else resolve();
    };
    const onChanged = (delta: chrome.downloads.DownloadDelta) => {
      if (delta.id !== downloadId) return;
      if (delta.state?.current === 'complete') finish();
      else if (delta.state?.current === 'interrupted') {
        finish(new Error(delta.error?.current || '浏览器中断了文件下载。'));
      }
    };
    const timeoutId = setTimeout(() => finish(new Error('等待 Markdown 文件下载完成超时。')), 60000);
    chrome.downloads.onChanged.addListener(onChanged);
    chrome.downloads.search({ id: downloadId }, (items) => {
      if (chrome.runtime.lastError) finish(new Error(chrome.runtime.lastError.message));
      else if (items[0]?.state === 'complete') finish();
      else if (items[0]?.state === 'interrupted') {
        finish(new Error(items[0].error || '浏览器中断了文件下载。'));
      }
    });
  });
}
