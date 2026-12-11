import { answerRunner } from '../answer/answer-runner';
import { questionTypes } from '../question-types';
import { promptBuilder } from '../../shared/prompt-builder';
import { buildQuestionMetadata, hasAnswerChanges, validateAnswerQuestions } from './assistant-answer-questions';
import type {
  AiConfig,
  AnswerRunResult,
  PintiaQuestion
} from '../../shared/types';

const promptApi = promptBuilder;
const { labels: typeLabels } = questionTypes;

interface AssistantActionState {
  problemSetId: string | null;
  aiConfig: AiConfig | null;
  apiKeyConfigured: boolean;
  activeAiRequestId: string | null;
  aiMessageSentRequestId: string | null;
  aiPhase: '初稿' | '复核' | null;
  aiPhaseStartedAt: number;
  aiElapsedTimer: ReturnType<typeof setInterval> | null;
  aiTimerRequestId: string | null;
  programmingLanguage: string;
  configReady: Promise<void>;
}

interface AssistantAnswerActionsOptions {
  state: AssistantActionState;
  requiredElement<T extends HTMLElement>(panel: HTMLElement, selector: string): T;
  selectedQuestions(panel: HTMLElement): PintiaQuestion[];
  selectedFillTypes(panel: HTMLElement): string[];
  currentProgrammingQuestion(): PintiaQuestion | null;
  loadConfig(panel: HTMLElement): Promise<void>;
  updateAiElapsed(panel: HTMLElement): void;
  updateAiGenerateControl(panel: HTMLElement): void;
  isAiConfig(value: unknown): value is AiConfig;
  isAiConfigReady(config: AiConfig | null, apiKeyConfigured?: boolean): boolean;
  sendRuntimeMessage(message: Record<string, unknown>): Promise<Record<string, unknown>>;
  setStatus(panel: HTMLElement, message: string): void;
  setLog(panel: HTMLElement, message: string, level?: string): void;
  appendLog(panel: HTMLElement | null, message: string, level?: string): void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function createAssistantAnswerActions({
  state,
  requiredElement,
  selectedQuestions,
  selectedFillTypes,
  currentProgrammingQuestion,
  loadConfig,
  updateAiElapsed,
  updateAiGenerateControl,
  isAiConfig,
  isAiConfigReady,
  sendRuntimeMessage,
  setStatus,
  setLog,
  appendLog
}: AssistantAnswerActionsOptions) {
  async function copyPrompt(panel: HTMLElement): Promise<void> {
    const questions = selectedQuestions(panel);
    if (!questions.length) throw new Error('请至少选择一种题型。');
    validateAnswerQuestions(questions, state.programmingLanguage);
    if (!state.aiConfig) await loadConfig(panel);
    const prompt = promptApi.build(
      document.title,
      questions,
      state.problemSetId,
      state.aiConfig?.prompt,
      state.programmingLanguage
    );
    await navigator.clipboard.writeText(prompt);
    setStatus(panel, '提示词已复制');
    setLog(panel, '可将提示词粘贴至兼容的 AI 服务。');
  }

  async function requestApiAnswer(panel: HTMLElement): Promise<void> {
    const questions = selectedQuestions(panel);
    if (!questions.length) throw new Error('请至少选择一种题型。');
    validateAnswerQuestions(questions, state.programmingLanguage);
    const control = requiredElement<HTMLButtonElement>(panel, '[data-action="generate"]');
    const requestId = crypto.randomUUID();
    state.activeAiRequestId = requestId;
    control.disabled = true;
    try {
      await state.configReady;
      if (state.activeAiRequestId !== requestId) return;
      const configResponse = await sendRuntimeMessage({ type: 'get-ai-config' });
      if (!isAiConfig(configResponse.config) || typeof configResponse.apiKeyConfigured !== 'boolean') {
        throw new Error('后台返回了无效的 AI 配置。');
      }
      const config = configResponse.config;
      if (state.activeAiRequestId !== requestId) return;
      state.aiConfig = config;
      state.apiKeyConfigured = configResponse.apiKeyConfigured;
      if (!isAiConfigReady(config, state.apiKeyConfigured)) {
        throw new Error('请先在 AI 配置页填写有效的 API 地址、模型名称和 API Key。');
      }
      state.aiPhase = '初稿';
      state.aiPhaseStartedAt = Date.now();
      state.aiTimerRequestId = requestId;
      state.aiElapsedTimer = window.setInterval(() => updateAiElapsed(panel), 1000);
      updateAiElapsed(panel);
      appendLog(panel, `AI 请求开始（${questions.length} 道题）`);
      const input = promptApi.buildInput(
        document.title,
        questions,
        state.problemSetId,
        state.programmingLanguage
      );
      const questionMetadata = buildQuestionMetadata(questions);
      const responseValue: unknown = await new Promise((resolve, reject) => {
        state.aiMessageSentRequestId = requestId;
        chrome.runtime.sendMessage({
          type: 'ask-ai',
          input,
          questions: questionMetadata,
          problemSetId: state.problemSetId,
          requestId
        }, (result: unknown) => {
          if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
          else resolve(result);
        });
      });
      if (state.activeAiRequestId !== requestId) return;
      if (!isRecord(responseValue)) throw new Error('后台返回了无效的 AI 响应。');
      if (typeof responseValue.error === 'string') throw new Error(responseValue.error);
      if (typeof responseValue.text !== 'string' || !responseValue.text.trim()) {
        throw new Error('API 未返回答案文本。');
      }
      const answerText = responseValue.text;
      const response = responseValue;
      requiredElement<HTMLTextAreaElement>(panel, '[data-answer]').value = answerText;
      if (typeof response.secondaryError === 'string') {
        setStatus(panel, '答案复核未完成，未执行自动回填');
        setLog(panel, `${response.secondaryError} 答案编辑区保留第一阶段草稿，请核对后再手动回填。`);
        return;
      }
      const secondaryChecked = response.secondaryChecked === true;
      const fillTypes = selectedFillTypes(panel);
      const generatedAnswers = answerRunner.parse(answerText, state.problemSetId);
      const matchingAnswerCount = generatedAnswers.answers
        .filter((answer) => fillTypes.includes(answer.type)).length;
      if (!matchingAnswerCount) {
        setStatus(panel, secondaryChecked ? '答案已复核并载入' : '答案已载入');
        setLog(panel, fillTypes.length
          ? '生成题型与回填题型没有共同答案；答案已载入编辑区，未执行自动回填。'
          : '尚未选择回填题型；答案已载入编辑区，未执行自动回填。');
        return;
      }
      setStatus(panel, '最终答案已生成，正在按回填题型自动回填并保存');
      setLog(panel, secondaryChecked
        ? '答案复核已完成，正在校验最终答案并按所选题型回填。'
        : '正在校验模型答案并按所选题型回填。');
      await applyAnswers(panel, { save: true });
    } finally {
      if (state.aiTimerRequestId === requestId) {
        if (state.aiElapsedTimer) window.clearInterval(state.aiElapsedTimer);
        state.aiElapsedTimer = null;
        state.aiTimerRequestId = null;
        state.aiPhase = null;
        state.aiPhaseStartedAt = 0;
      }
      if (state.activeAiRequestId === requestId) state.activeAiRequestId = null;
      if (state.aiMessageSentRequestId === requestId) state.aiMessageSentRequestId = null;
      updateAiGenerateControl(panel);
    }
  }

  async function applyAnswers(
    panel: HTMLElement,
    options: { save?: boolean; rawCode?: string; actionButton?: HTMLButtonElement } = {}
  ): Promise<void> {
    const button = options.actionButton || requiredElement<HTMLButtonElement>(panel, '[data-action="apply"]');
    button.disabled = true;
    try {
      const answerText = requiredElement<HTMLTextAreaElement>(panel, '[data-answer]').value;
      const answers = options.rawCode !== undefined
        ? (() => {
          const question = currentProgrammingQuestion();
          const problemId = question?.id ?? question?.problemId;
          if (!question || typeof problemId !== 'string') {
            throw new Error('无法从当前页面唯一确定编程题，请在具体编程题编辑器页面使用代码输入框。');
          }
          return answerRunner.parse(JSON.stringify({
            problemSetId: state.problemSetId,
            answers: [{
              questionNumber: question.number ?? question.questionNumber ?? null,
              problemId,
              type: question.type,
              answer: options.rawCode
            }]
          }), state.problemSetId);
        })()
        : answerRunner.parse(answerText, state.problemSetId);
      const selectedTypes = selectedFillTypes(panel);
      if (!selectedTypes.length) throw new Error('请至少选择一种回填题型。');
      const answerCount = answers.answers.filter((answer) => selectedTypes.includes(answer.type)).length;
      if (!answerCount) throw new Error('答案 JSON 中没有已勾选题型的答案。');
      const save = options.save ?? true;
      setStatus(panel, selectedTypes.includes('PROGRAMMING')
        || selectedTypes.includes('SQL_PROGRAMMING')
        || selectedTypes.includes('CODE_COMPLETION')
        ? '正在校验答案并逐字输入编程代码'
        : '正在校验并回填答案');
      setLog(panel, `开始回填 ${answerCount} 道题，题型：${selectedTypes.join('、')}。`);
      const report = await answerRunner.run(answers, selectedTypes, { save });
      const { total, success, failed, skipped } = report.summary;
      setStatus(panel, report.success
        ? report.saved ? '答案已回填并保存' : '答案已回填，尚未保存'
        : '答案输入/回填流程已完成，部分题目未处理');
      report.results.forEach((result: AnswerRunResult) => {
        const type = result.type || '';
        const question = `第 ${result.questionNumber ?? '?'} 题（${typeLabels[type] || type}）`;
        const message = result.success
          ? `${question}：${hasAnswerChanges(result) ? '已修改并验证' : '答案已验证，无需修改'}`
          : `${question}：${result.skipped ? '已跳过' : '失败'}${result.reason ? `，${result.reason}` : ''}`;
        appendLog(panel, message, result.success ? 'success' : result.skipped ? 'warn' : 'error');
      });
      const changedCount = report.results.filter(hasAnswerChanges).length;
      const saveMessage = report.saved
        ? '已执行保存'
        : report.saveRequested
          ? '没有成功执行保存'
          : '本次未触发保存（如有修改，仍留在页面）';
      const changeMessage = changedCount ? `实际修改 ${changedCount} 道题` : '本次没有题目内容发生变化';
      const message = `答案项 ${total}；成功 ${success}；失败 ${failed}；跳过 ${skipped}；${changeMessage}；${saveMessage}。`;
      setLog(panel, message);
    } finally {
      button.disabled = false;
    }
  }

  return { copyPrompt, requestApiAnswer, applyAnswers };
}
