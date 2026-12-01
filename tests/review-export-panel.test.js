import assert from 'node:assert/strict';
import test from 'node:test';
import { createReviewExportPanel } from '../src/content/assistant/review-export-panel.ts';
import { PintiaApiError } from '../src/shared/pintia-api-error.ts';

test('filters loaded problem sets by owner nickname without changing selections', () => {
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const options = [];
  const select = {
    value: '',
    replaceChildren() {
      options.length = 0;
    },
    appendChild(option) {
      options.push(option);
    }
  };
  const labels = ['QQ', '辛勤芳'].map((owner) => ({
    dataset: { owner },
    hidden: false,
    style: {},
    checkbox: { disabled: false, checked: false }
  }));
  labels.forEach((label) => {
    label.checkbox.closest = () => label;
  });
  const selectAll = { disabled: true, checked: false, indeterminate: false };
  const panel = {
    querySelectorAll(selector) {
      if (selector === '[data-review-sets] label[data-owner]') return labels;
      if (selector === '[data-review-sets] [data-review-set]') return labels.map(({ checkbox }) => checkbox);
      return labels;
    }
  };
  globalThis.document = {
    createElement() {
      return { value: '', textContent: '' };
    }
  };
  const problemSets = [
    { id: '1', name: '作业1', ownerNickname: 'QQ', examId: 'exam-1' },
    { id: '2', name: '作业2', ownerNickname: '辛勤芳', examId: 'exam-2' },
    { id: '3', name: '作业3', examId: 'exam-3' }
  ];
  const exporter = createReviewExportPanel({
    state: { reviewProblemSets: problemSets, problemSetId: null },
    requiredElement(_panel, selector) {
      if (selector === '[data-review-owner-filter]') return select;
      if (selector === '[data-review-select-visible]') return selectAll;
      throw new Error(`Unexpected selector: ${selector}`);
    },
    isQuestionBankResult: () => false,
    isProblemSet: () => false,
    sendRuntimeMessage: async () => ({}),
    setStatus() {},
    setLog() {},
    appendLog() {},
    errorMessage: (error) => String(error)
  });

  try {
    exporter.updateOwnerFilter(panel);

    assert.deepEqual(
      options.map((option) => option.textContent).sort(),
      ['全部作者', 'QQ', '未知作者', '辛勤芳'].sort()
    );
    assert.equal(select.value, '');

    select.value = 'QQ';
    exporter.applyOwnerFilter(panel);
    assert.equal(labels[0].hidden, false);
    assert.equal(labels[0].style.display, '');
    assert.equal(labels[1].hidden, true);
    assert.equal(labels[1].style.display, 'none');
    assert.equal(selectAll.disabled, false);
    assert.equal(selectAll.checked, false);
    assert.equal(selectAll.indeterminate, false);
  } finally {
    if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument);
    else Reflect.deleteProperty(globalThis, 'document');
  }
});

test('selects only visible selectable problem sets and reflects partial selection', () => {
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const ownerSelect = { value: 'QQ' };
  const selectAll = { disabled: true, checked: false, indeterminate: false };
  const labels = [
    { dataset: { owner: 'QQ' }, hidden: false, checkbox: { value: '1', checked: false, disabled: false } },
    { dataset: { owner: 'QQ' }, hidden: false, checkbox: { value: '2', checked: false, disabled: true } },
    { dataset: { owner: 'QQ' }, hidden: false, checkbox: { value: '4', checked: false, disabled: false } },
    { dataset: { owner: '辛勤芳' }, hidden: true, checkbox: { value: '3', checked: true, disabled: false } }
  ];
  labels.forEach((label) => {
    label.checkbox.closest = () => label;
    label.checkbox.dataset = { reviewSet: '' };
  });
  const selectedList = { replaceChildren() {} };
  const selectedContainer = { hidden: false };
  const elements = new Map([
    ['[data-review-owner-filter]', ownerSelect],
    ['[data-review-select-visible]', selectAll],
    ['[data-review-delay-option]', { hidden: false }],
    ['[data-review-delay-hint]', { hidden: false }],
    ['[data-action="export-review-sets"]', { disabled: false }],
    ['[data-action="export-review-answers"]', { disabled: false }],
    ['[data-action="export-review-question-bank"]', { disabled: false }],
    ['[data-selected-review-container]', selectedContainer],
    ['[data-selected-review-sets]', selectedList],
    ['[data-selected-review-count]', { textContent: '' }]
  ]);
  const panel = {
    querySelectorAll(selector) {
      if (selector === '[data-review-sets] label[data-owner]') return labels;
      if (selector === '[data-review-sets] [data-review-set]') return labels.map(({ checkbox }) => checkbox);
      if (selector === '[data-review-set]:checked') return labels.filter(({ checkbox }) => checkbox.checked).map(({ checkbox }) => checkbox);
      return [];
    }
  };
  globalThis.document = {
    createElement() {
      return { textContent: '' };
    }
  };
  const exporter = createReviewExportPanel({
    state: {
      reviewProblemSets: [
        { id: '1', name: 'QQ 作业', ownerNickname: 'QQ', examId: 'exam-1' },
        { id: '2', name: 'QQ 不可导出', ownerNickname: 'QQ' },
        { id: '4', name: 'QQ 作业2', ownerNickname: 'QQ', examId: 'exam-4' },
        { id: '3', name: '其他作者作业', ownerNickname: '辛勤芳', examId: 'exam-3' }
      ],
      problemSetId: null
    },
    requiredElement(_panel, selector) {
      const element = elements.get(selector);
      if (!element) throw new Error(`Unexpected selector: ${selector}`);
      return element;
    },
    isQuestionBankResult: () => false,
    isProblemSet: () => false,
    sendRuntimeMessage: async () => ({}),
    setStatus() {},
    setLog() {},
    appendLog() {},
    errorMessage: (error) => String(error)
  });

  try {
    exporter.selectVisibleProblemSets(panel, true);
    assert.equal(labels[0].checkbox.checked, true);
    assert.equal(labels[1].checkbox.checked, false);
    assert.equal(labels[2].checkbox.checked, true);
    assert.equal(labels[3].checkbox.checked, true);
    assert.equal(selectAll.checked, true);
    assert.equal(selectAll.indeterminate, false);

    labels[0].checkbox.checked = false;
    exporter.updateVisibleSelectionControl(panel);
    assert.equal(selectAll.checked, false);
    assert.equal(selectAll.indeterminate, true);
  } finally {
    if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument);
    else Reflect.deleteProperty(globalThis, 'document');
  }
});

test('skips a permission-denied question bank and continues exporting selected sets', async () => {
  const originalDescriptors = new Map(
    ['chrome', 'document', 'window'].map((key) => [
      key,
      Object.getOwnPropertyDescriptor(globalThis, key)
    ])
  );
  const originalCreateObjectUrl = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
  const requestedSetIds = [];
  const downloads = [];
  const appendedLogs = [];
  const statusMessages = [];
  const finalLogs = [];
  const problemSets = [
    { id: 'denied', name: '无权限题目集', examId: 'exam-denied' },
    { id: 'allowed', name: '可访问题目集', examId: 'exam-allowed' }
  ];
  let selectedSetIds = problemSets.map(({ id }) => id);
  const elements = new Map([
    ['[data-review-delay]', { value: '0' }],
    ['[data-problem-detail-delay]', { value: '0' }],
    ['[data-review-include-answers]', { checked: false }],
    ['[data-action="export-review-question-bank"]', { disabled: false }],
    ['[data-action="export-review-sets"]', { disabled: false }]
  ]);
  const panel = {
    querySelectorAll: () => selectedSetIds.map((id) => ({ value: id }))
  };

  globalThis.chrome = { storage: { local: { set: async () => {} } } };
  globalThis.document = {
    createElement() {
      return {
        click() {
          downloads.push(this.download);
        }
      };
    }
  };
  globalThis.window = { setTimeout: () => 0 };
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    value: () => 'blob:test'
  });

  try {
    const exporter = createReviewExportPanel({
      state: { reviewProblemSets: problemSets, problemSetId: null },
      requiredElement(_panel, selector) {
        const element = elements.get(selector);
        if (!element) throw new Error(`Unexpected selector: ${selector}`);
        return element;
      },
      isQuestionBankResult(value) {
        return typeof value === 'object'
          && value !== null
          && typeof value.problemSetId === 'string'
          && Array.isArray(value.questions);
      },
      isProblemSet: () => false,
      async sendRuntimeMessage(message) {
        const problemSet = message.problemSet;
        requestedSetIds.push(problemSet.id);
        if (problemSet.id === 'denied') {
          throw new PintiaApiError('PERMISSION_DENIED', '无操作权限');
        }
        return {
          result: {
            problemSetId: 'allowed',
            title: '可访问题目集',
            questions: [{ id: 'question-1', type: 'PROGRAMMING' }]
          }
        };
      },
      setStatus(_panel, message) {
        statusMessages.push(message);
      },
      setLog(_panel, message, level) {
        finalLogs.push({ message, level });
      },
      appendLog(_panel, message, level) {
        appendedLogs.push({ message, level });
      },
      errorMessage: (error) => error instanceof Error ? error.message : 'unknown'
    });

    await exporter.exportSelectedQuestionBanks(panel);

    assert.deepEqual(requestedSetIds, ['denied', 'allowed']);
    assert.deepEqual(downloads, ['可访问题目集-题库.json']);
    assert.ok(appendedLogs.some(({ message, level }) =>
      message.includes('无权限题目集') && level === 'warn'));
    assert.deepEqual(finalLogs.at(-1), {
      message: '题库 JSON 导出完成：成功 1 套，因无权限跳过 1 套。',
      level: 'warn'
    });
    assert.equal(statusMessages.at(-1), '题库 JSON 导出完成');

    selectedSetIds = ['denied'];
    await exporter.exportSelectedReviewSets(panel);

    assert.deepEqual(requestedSetIds, ['denied', 'allowed']);
    assert.ok(appendedLogs.some(({ message, level }) =>
      message.includes('未重复请求') && level === 'warn'));
    assert.equal(statusMessages.at(-1), 'Markdown 导出完成');
    assert.deepEqual(finalLogs.at(-1), {
      message: 'Markdown 导出完成：成功 0 套，因无权限跳过 1 套。',
      level: 'warn'
    });
  } finally {
    for (const [key, descriptor] of originalDescriptors) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    if (originalCreateObjectUrl) Object.defineProperty(URL, 'createObjectURL', originalCreateObjectUrl);
    else Reflect.deleteProperty(URL, 'createObjectURL');
  }
});
