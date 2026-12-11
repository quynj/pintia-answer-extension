import { aiConfig } from '../shared/ai-config';
import { PintiaApiError } from '../shared/pintia-api-error';
import { createAiRequestService } from './ai-request-service';
import { createQuestionCacheService } from './question-cache-service';
import { createReviewExportService } from './review-export-service';
import { createUpdateCheckService } from './update-check-service';
import type {
  AiConfig,
  PintiaProblemSet,
  PintiaQuestion,
  PintiaQuestionBankResult
} from '../shared/types';

const { defaults, isLegacyPrompt, isPreviousTypePrompt, isPreviousSecondaryPrompt } = aiConfig;

interface TabMessageResponse {
  error?: string;
  errorCode?: string;
  questions?: PintiaQuestion[];
  problemSets?: PintiaProblemSet[];
  result?: PintiaQuestionBankResult;
  [key: string]: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function sendTabMessage(tabId: number, message: Record<string, unknown>): Promise<TabMessageResponse> {
  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(tabId, message, (response: unknown) => {
      if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
      else if (isRecord(response)) resolve(response);
      else reject(new Error('页面返回了无效响应。'));
    });
  });
}

const questionCacheService = createQuestionCacheService(chrome.storage.session);
const updateCheckService = createUpdateCheckService(
  chrome.storage.local,
  () => chrome.runtime.getManifest().version
);
const reviewExportService = createReviewExportService(sendTabMessage);

async function getAiConfig() {
  const { aiConfig } = await chrome.storage.local.get('aiConfig');
  const config = { ...defaults, ...aiConfig };
  if (!aiConfig?.apiType && aiConfig?.endpoint?.includes('/responses')) config.apiType = 'responses';
  if (isLegacyPrompt(config.prompt)) config.prompt = defaults.prompt;
  if (isPreviousTypePrompt(config.prompt)) config.prompt = defaults.prompt;
  if (isPreviousSecondaryPrompt(config.secondaryPrompt)) config.secondaryPrompt = defaults.secondaryPrompt;
  return config;
}

const aiRequestService = createAiRequestService(getAiConfig);

async function saveAiConfig(config: AiConfig) {
  if (!config || typeof config !== 'object') throw new Error('AI 配置格式无效。');
  const { aiConfig: existingConfig } = await chrome.storage.local.get('aiConfig');
  const endpoint = new URL(config.endpoint);
  if (!['http:', 'https:'].includes(endpoint.protocol)) throw new Error('API 地址必须使用 HTTP 或 HTTPS。');
  if (!config.model?.trim()) throw new Error('请填写模型名称。');
  if (!config.apiKey?.trim()) throw new Error('请填写 API Key。');
  if (!['chat-completions', 'responses'].includes(config.apiType)) throw new Error('API 类型无效。');

  const useSeparateVerifierConfig = config.useSeparateVerifierConfig === true;
  const secondaryCheckEnabled = config.secondaryCheckEnabled === true;
  const requestTimeoutSeconds = Number(config.requestTimeoutSeconds);
  if (!Number.isInteger(requestTimeoutSeconds) || requestTimeoutSeconds < 10 || requestTimeoutSeconds > 300) {
    throw new Error('单次模型请求超时必须为 10 到 300 秒之间的整数。');
  }
  if (secondaryCheckEnabled && !config.secondaryPrompt?.trim()) {
    throw new Error('请填写答案复核提示词。');
  }
  let verifierConfig = config.verifierConfig;
  if (secondaryCheckEnabled && useSeparateVerifierConfig) {
    if (!verifierConfig || typeof verifierConfig !== 'object') {
      throw new Error('请填写复核模型配置。');
    }
    const verifierEndpoint = new URL(verifierConfig.endpoint);
    if (!['http:', 'https:'].includes(verifierEndpoint.protocol)) {
      throw new Error('复核模型 API 地址必须使用 HTTP 或 HTTPS。');
    }
    if (!verifierConfig.model?.trim()) throw new Error('请填写复核模型名称。');
    if (!verifierConfig.apiKey?.trim()) throw new Error('请填写复核模型 API Key。');
    if (!['chat-completions', 'responses'].includes(verifierConfig.apiType)) {
      throw new Error('复核模型 API 类型无效。');
    }
    verifierConfig = {
      apiType: verifierConfig.apiType,
      endpoint: verifierEndpoint.href,
      model: verifierConfig.model.trim(),
      apiKey: verifierConfig.apiKey.trim()
    };
  } else if (verifierConfig && typeof verifierConfig === 'object') {
    verifierConfig = {
      apiType: verifierConfig.apiType,
      endpoint: verifierConfig.endpoint,
      model: verifierConfig.model,
      apiKey: verifierConfig.apiKey
    };
  }

  const savedConfig = {
    apiType: config.apiType,
    endpoint: endpoint.href,
    model: config.model.trim(),
    apiKey: config.apiKey.trim(),
    prompt: config.prompt?.trim() || defaults.prompt,
    requestTimeoutSeconds,
    autoApplyAnswers: existingConfig?.autoApplyAnswers !== false,
    secondaryCheckEnabled,
    secondaryPrompt: config.secondaryPrompt?.trim() || defaults.secondaryPrompt,
    useSeparateVerifierConfig,
    ...(verifierConfig ? { verifierConfig } : {})
  };
  await chrome.storage.local.set({ aiConfig: savedConfig });
  return savedConfig;
}

async function saveAssistantOptions(options: Pick<AiConfig, 'autoApplyAnswers'>) {
  if (typeof options.autoApplyAnswers !== 'boolean') {
    throw new Error('助手选项格式无效。');
  }
  const { aiConfig } = await chrome.storage.local.get('aiConfig');
  const updatedConfig = {
    ...defaults,
    ...aiConfig,
    autoApplyAnswers: options.autoApplyAnswers
  };
  await chrome.storage.local.set({ aiConfig: updatedConfig });
  return { autoApplyAnswers: updatedConfig.autoApplyAnswers };
}

async function getQuestionBank(sender: chrome.runtime.MessageSender) {
  const tab = sender.tab;
  const tabId = tab?.id;
  if (!tabId || !tab?.url?.startsWith('https://pintia.cn/')) {
    throw new Error('请在 Pintia 题目页面中导出题库。');
  }
  const result = await sendTabMessage(tabId, { type: 'export' });
  if (result?.error) throw new Error(result.error);
  if (!result?.questions?.length) throw new Error('当前页面没有可导出的题目。');
  return { result };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  let operation;
  if (message.type === 'get-question-cache' || message.type === 'set-question-cache') {
    operation = questionCacheService.handleRequest(sender, message);
  }
  else if (message.type === 'check-for-updates') {
    operation = updateCheckService.checkForUpdates(message.force === true).then((update) => ({ update }));
  }
  else if (message.type === 'get-ai-config') {
    operation = getAiConfig().then((config) => {
      const apiKeyConfigured = Boolean(config.apiKey.trim());
      if (!sender.url?.startsWith(chrome.runtime.getURL(''))) {
        config = {
          ...config,
          apiKey: '',
          verifierConfig: config.verifierConfig
            ? { ...config.verifierConfig, apiKey: '' }
            : undefined
        };
      }
      return { config, apiKeyConfigured };
    });
  }
  else if (message.type === 'save-ai-config') operation = saveAiConfig(message.config).then((config) => ({ config }));
  else if (message.type === 'save-assistant-options') operation = saveAssistantOptions(message);
  else if (message.type === 'open-ai-settings') {
    operation = chrome.tabs.create({ url: chrome.runtime.getURL('src/settings/settings.html') })
      .then(() => ({ opened: true }));
  }
  else if (message.type === 'get-question-bank') operation = getQuestionBank(sender);
  else if (message.type === 'download-review-markdown') operation = reviewExportService.downloadMarkdown(sender, message);
  else if (message.type === 'list-review-problem-sets'
    || message.type === 'export-review-problem-set'
    || message.type === 'check-review-problem-set-progress') {
    operation = reviewExportService.handleRequest(sender, message);
  }
  else if (message.type === 'ask-ai') {
    operation = aiRequestService.ask(message.input, message.questions, message.problemSetId, sender, message.requestId);
  }
  else if (message.type === 'cancel-ai') {
    operation = Promise.resolve({ cancelled: aiRequestService.cancel(message.requestId) });
  }
  else return false;

  operation.then(sendResponse).catch((error) => {
    if (error instanceof PintiaApiError) {
      sendResponse({ error: error.message || '操作失败。', errorCode: error.code });
    } else {
      sendResponse({ error: error.message || '操作失败。' });
    }
  });
  return true;
});
