import assert from 'node:assert/strict';
import test from 'node:test';
import {
  injectProgrammingBlankAnswers,
  visitProgrammingBlankInputs
} from '../src/content/answer/programming-blank-inputs.ts';

function createWidget({ top, control, before = true, after = true, score = true, scroller }) {
  const line = {
    children: [],
    getBoundingClientRect: () => ({
      top: top + scroller.getBoundingClientRect().top - scroller.scrollTop
    })
  };
  const widget = {
    isConnected: true,
    parentElement: line,
    previousElementSibling: { matches: (selector) => before && selector === 'img.cm-widgetBuffer' },
    nextElementSibling: { matches: (selector) => after && selector === 'img.cm-widgetBuffer' },
    matches: (selector) => selector === 'span[contenteditable="false"]',
    querySelectorAll(selector) {
      if (selector === 'input') return control.tag === 'input' ? [control] : [];
      if (selector === 'textarea') return control.tag === 'textarea' ? [control] : [];
      if (selector === 'span') {
        return score
          ? [{ classList: { contains: (name) => name === 'select-none' }, textContent: '1 分' }]
          : [];
      }
      throw new Error(`unexpected selector: ${selector}`);
    },
    querySelector(selector) {
      assert.equal(
        selector,
        'input[data-e2e^="blankProblemAnswerInput"], textarea[data-e2e^="blankProblemAnswerInput"]'
      );
      return control.dataE2e ? control : null;
    }
  };
  line.children.push(widget);
  return widget;
}

function createFixture(items, { scrollTop = 100, clientHeight = 100, scrollHeight = 300 } = {}) {
  let currentScrollTop = scrollTop;
  let scrollChanges = 0;
  const scroller = {
    classList: { contains: (name) => name === 'cm-scroller' },
    ownerDocument: {
      defaultView: {
        requestAnimationFrame: (callback) => callback(0),
        getComputedStyle: () => ({ overflowY: 'auto' })
      }
    },
    clientHeight,
    scrollHeight,
    get scrollTop() {
      return currentScrollTop;
    },
    set scrollTop(value) {
      const nextScrollTop = Math.max(0, Math.min(value, scrollHeight - clientHeight));
      if (nextScrollTop !== currentScrollTop) scrollChanges += 1;
      currentScrollTop = nextScrollTop;
    },
    getBoundingClientRect: () => ({ top: 0 }),
    querySelectorAll(selector) {
      assert.equal(selector, '.cm-content .cm-line > span[contenteditable="false"]');
      return items
        .filter(({ top }) => top >= currentScrollTop - 25
          && top <= currentScrollTop + clientHeight + 25)
        .map((item) => createWidget({ ...item, scroller }));
    }
  };
  const root = {
    querySelectorAll(selector) {
      assert.equal(selector, 'div');
      return [scroller];
    }
  };
  return {
    root,
    scroller,
    get scrollChanges() {
      return scrollChanges;
    }
  };
}

function createOuterScrollFixture(items, { scrollTop = 0 } = {}) {
  let currentScrollTop = scrollTop;
  const view = {
    requestAnimationFrame: (callback) => callback(0),
    getComputedStyle: (element) => ({
      overflowY: element.classList.contains('page-scroll') ? 'auto' : 'visible'
    })
  };
  const ownerDocument = { defaultView: view, scrollingElement: null };
  const pageScroller = {
    classList: { contains: (name) => name === 'page-scroll' },
    ownerDocument,
    parentElement: null,
    clientHeight: 100,
    scrollHeight: 500,
    get scrollTop() {
      return currentScrollTop;
    },
    set scrollTop(value) {
      currentScrollTop = Math.max(0, Math.min(value, this.scrollHeight - this.clientHeight));
    },
    getBoundingClientRect: () => ({ top: 0 })
  };
  const editorTop = 100;
  const scroller = {
    classList: { contains: (name) => name === 'cm-scroller' },
    ownerDocument,
    parentElement: pageScroller,
    scrollTop: 0,
    clientHeight: 300,
    scrollHeight: 300,
    getBoundingClientRect: () => ({ top: editorTop - pageScroller.scrollTop }),
    querySelectorAll(selector) {
      assert.equal(selector, '.cm-content .cm-line > span[contenteditable="false"]');
      return items
        .filter(({ top }) => editorTop + top >= pageScroller.scrollTop - 25
          && editorTop + top <= pageScroller.scrollTop + pageScroller.clientHeight + 25)
        .map((item) => createWidget({ ...item, scroller }));
    }
  };
  const root = {
    querySelectorAll(selector) {
      assert.equal(selector, 'div');
      return [pageScroller, scroller];
    }
  };
  return { root, pageScroller };
}

test('scans virtualized widgets in DOM order and restores the editor scroll position', async () => {
  const controls = [
    { tag: 'input', type: 'text', value: 'first', isConnected: true },
    { tag: 'textarea', value: 'second', isConnected: true },
    { tag: 'input', type: 'text', value: 'third', isConnected: true },
    { tag: 'input', type: 'text', value: 'fourth', isConnected: true },
    { tag: 'textarea', value: 'fifth', isConnected: true }
  ];
  const fixture = createFixture(controls.map((control, index) => ({
    top: [20, 80, 145, 210, 280][index],
    control
  })));
  const { root, scroller } = fixture;
  const visited = [];

  const count = await visitProgrammingBlankInputs(root, (input, index) => {
    visited.push([index, input.value]);
  });

  assert.equal(count, controls.length);
  assert.deepEqual(visited, controls.map((control, index) => [index, control.value]));
  assert.equal(scroller.scrollTop, 100);
  assert.equal(fixture.scrollChanges, 4);
});

test('skips scrolling when all expected widgets are already mounted', async () => {
  const controls = [
    { tag: 'input', type: 'text', value: 'first', isConnected: true },
    { tag: 'textarea', value: 'second', isConnected: true }
  ];
  const { root, scroller } = createFixture(controls.map((control, index) => ({
    top: [80, 145][index],
    control
  })));
  const visited = [];

  const count = await visitProgrammingBlankInputs(
    root,
    (input, index) => visited.push([index, input.value]),
    controls.length
  );

  assert.equal(count, controls.length);
  assert.deepEqual(visited, controls.map((control, index) => [index, control.value]));
  assert.equal(scroller.scrollTop, 100);
});

test('restores already written blanks when the second scan finds fewer controls', async () => {
  const inputs = Array.from({ length: 10 }, (_, index) => ({ value: `original-${index}` }));
  let scan = 0;
  const visit = async (_root, callback) => {
    scan += 1;
    const mountedInputs = scan === 1 ? inputs : inputs.slice(0, 6);
    mountedInputs.forEach((input, index) => callback(input, index));
    return mountedInputs.length;
  };

  const result = await injectProgrammingBlankAnswers(
    {},
    inputs.map((_input, index) => `answer-${index}`),
    (input, value) => { input.value = value; },
    visit
  );

  assert.equal(result.success, false);
  assert.equal(result.reason, 'programming blank input count mismatch: expected 10, found 6');
  assert.equal(result.action, 'unchanged');
  assert.ok(result.blankActions?.every(({ action }) => action === 'unchanged'));
  assert.deepEqual(inputs.map(({ value }) => value), Array.from(
    { length: 10 },
    (_, index) => `original-${index}`
  ));
  assert.equal(scan, 3);
});

test('marks the batch unsafe to save when partial blank writes cannot be restored', async () => {
  const inputs = Array.from({ length: 10 }, (_, index) => ({ value: `original-${index}` }));
  let scan = 0;
  const visit = async (_root, callback) => {
    scan += 1;
    const mountedInputs = scan === 1
      ? inputs
      : scan === 2
        ? inputs.slice(0, 6)
        : [];
    mountedInputs.forEach((input, index) => callback(input, index));
    return mountedInputs.length;
  };

  const result = await injectProgrammingBlankAnswers(
    {},
    inputs.map((_input, index) => `answer-${index}`),
    (input, value) => { input.value = value; },
    visit
  );

  assert.equal(result.success, false);
  assert.equal(result.saveUnsafe, true);
  assert.equal(result.action, 'updated');
  assert.match(result.reason, /rollback failed/);
});

test('scrolls the outer page container when the editor itself has no overflow', async () => {
  const controls = [
    { tag: 'input', type: 'text', value: 'first', isConnected: true },
    { tag: 'textarea', value: 'second', isConnected: true },
    { tag: 'input', type: 'text', value: 'third', isConnected: true },
    { tag: 'textarea', value: 'fourth', isConnected: true }
  ];
  const { root, pageScroller } = createOuterScrollFixture(controls.map((control, index) => ({
    top: [20, 100, 190, 280][index],
    control
  })));
  const visited = [];

  const count = await visitProgrammingBlankInputs(root, (input, index) => {
    visited.push([index, input.value]);
  });

  assert.equal(count, controls.length);
  assert.deepEqual(visited, controls.map((control, index) => [index, control.value]));
  assert.equal(pageScroller.scrollTop, 0);
});

test('ignores malformed widgets and non-text input controls while scanning', async () => {
  const valid = { tag: 'input', type: 'text', value: 'blank', isConnected: true };
  const { root } = createFixture([
    { top: 20, control: { tag: 'input', type: 'text', value: 'unpaired', isConnected: true }, before: false, score: false },
    { top: 80, control: { tag: 'input', type: 'search', value: 'not a blank', isConnected: true } },
    { top: 145, control: valid }
  ], { scrollTop: 0 });
  const visited = [];

  const count = await visitProgrammingBlankInputs(root, (input) => visited.push(input.value));

  assert.equal(count, 1);
  assert.deepEqual(visited, ['blank']);
});

test('uses the neighboring score badge when widget buffer images are absent', async () => {
  const control = { tag: 'textarea', value: 'blank', isConnected: true };
  const { root } = createFixture([
    { top: 20, control, before: false, after: false }
  ], { scrollTop: 0, scrollHeight: 100 });
  const visited = [];

  const count = await visitProgrammingBlankInputs(root, (input) => visited.push(input.value));

  assert.equal(count, 1);
  assert.deepEqual(visited, ['blank']);
});

test('uses a blank data-e2e marker when buffer images and score badge are absent', async () => {
  const control = { tag: 'input', type: 'text', value: 'blank', dataE2e: true, isConnected: true };
  const { root } = createFixture([
    { top: 20, control, before: false, after: false, score: false }
  ], { scrollTop: 0, scrollHeight: 100 });
  const visited = [];

  const count = await visitProgrammingBlankInputs(root, (input) => visited.push(input.value));

  assert.equal(count, 1);
  assert.deepEqual(visited, ['blank']);
});
