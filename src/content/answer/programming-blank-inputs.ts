import type { TextControl } from './answer-runner-types';

const programmingBlankWidgetSelector = '.cm-content .cm-line > span[contenteditable="false"]';

type BlankPosition = {
  lineTop: number;
  widgetIndex: number;
  controlIndex: number;
};

type BlankControl = {
  input: TextControl;
  widget: Element;
  controlIndex: number;
};

type BlankAction = {
  index: number;
  action: 'updated' | 'unchanged';
};

type ProgrammingBlankInjectionResult = {
  success: boolean;
  reason?: string;
  action?: 'updated' | 'unchanged';
  blankActions?: BlankAction[];
  saveUnsafe?: boolean;
};

function isBlankWidget(widget: Element): boolean {
  if (!widget.matches('span[contenteditable="false"]')) return false;
  const hasBufferPair = widget.previousElementSibling?.matches('img.cm-widgetBuffer')
    && widget.nextElementSibling?.matches('img.cm-widgetBuffer');
  if (hasBufferPair) return true;

  const hasBlankId = Boolean(widget.querySelector(
    'input[data-e2e^="blankProblemAnswerInput"], textarea[data-e2e^="blankProblemAnswerInput"]'
  ));
  const hasScoreBadge = [...widget.querySelectorAll('span')].some((badge) =>
    badge.classList.contains('select-none')
    && /^\d+(?:\.\d+)?\s*分$/.test(badge.textContent?.trim() ?? ''));
  return hasBlankId || hasScoreBadge;
}

function controlsWithin(scroller: HTMLDivElement): BlankControl[] {
  return [...scroller.querySelectorAll(programmingBlankWidgetSelector)].flatMap((widget) => {
    if (!isBlankWidget(widget)) return [];
    const inputs = [...widget.querySelectorAll('input')]
      .filter((input) => input.type === 'text');
    const textareas = [...widget.querySelectorAll('textarea')];
    return [...inputs, ...textareas].map((input, controlIndex) => ({
      input,
      widget,
      controlIndex
    }));
  });
}

function positionOf(
  widget: Element,
  controlIndex: number,
  scrollContainer: HTMLElement
): BlankPosition | null {
  const line = widget.parentElement;
  if (!line) return null;
  const widgetIndex = [...line.children].filter(isBlankWidget).indexOf(widget);
  if (widgetIndex < 0) return null;
  const lineTop = line.getBoundingClientRect().top
    - scrollContainer.getBoundingClientRect().top
    + scrollContainer.scrollTop;
  return {
    lineTop: Math.round(lineTop * 100) / 100,
    widgetIndex,
    controlIndex
  };
}

function comparePositions(left: BlankPosition, right: BlankPosition): number {
  return left.lineTop - right.lineTop
    || left.widgetIndex - right.widgetIndex
    || left.controlIndex - right.controlIndex;
}

function scrollableAncestor(scroller: HTMLDivElement): HTMLElement | null {
  const view = scroller.ownerDocument.defaultView;
  if (!view) throw new Error('programming blank editor window is unavailable');
  let current: HTMLElement | null = scroller;
  while (current) {
    const overflowY = view.getComputedStyle(current).overflowY;
    const canScroll = current.scrollHeight > current.clientHeight + 1
      && (/(auto|scroll|overlay)/.test(overflowY)
        || current.ownerDocument.scrollingElement === current);
    if (canScroll) return current;
    current = current.parentElement;
  }
  return null;
}

function waitForEditorRender(element: HTMLElement): Promise<void> {
  const view = element.ownerDocument.defaultView;
  if (!view) throw new Error('programming blank editor window is unavailable');
  return new Promise((resolve) => {
    view.requestAnimationFrame(() => view.requestAnimationFrame(() => resolve()));
  });
}

function editorScrollRange(
  scroller: HTMLDivElement,
  scrollContainer: HTMLElement
): { start: number; end: number } {
  const containerTop = scrollContainer.getBoundingClientRect().top;
  const editorTop = scroller === scrollContainer
    ? 0
    : scroller.getBoundingClientRect().top - containerTop + scrollContainer.scrollTop;
  const editorHeight = Math.max(scroller.clientHeight, scroller.scrollHeight);
  const maxScrollTop = Math.max(0, scrollContainer.scrollHeight - scrollContainer.clientHeight);
  const start = Math.min(maxScrollTop, Math.max(0, editorTop));
  const end = Math.min(
    maxScrollTop,
    Math.max(start, editorTop + editorHeight - scrollContainer.clientHeight)
  );
  return { start, end };
}

export async function visitProgrammingBlankInputs(
  root: Element,
  visit: (input: TextControl, index: number) => void,
  expectedCount?: number
): Promise<number> {
  const scrollers = [...root.querySelectorAll('div')]
    .filter((element) => element.classList.contains('cm-scroller'));
  if (!scrollers.length) return 0;

  const initiallyMounted = scrollers.flatMap(controlsWithin);
  if (expectedCount !== undefined && initiallyMounted.length === expectedCount) {
    initiallyMounted.forEach(({ input }, index) => visit(input, index));
    return initiallyMounted.length;
  }

  let total = 0;
  for (const scroller of scrollers) {
    const scrollContainer = scrollableAncestor(scroller);
    let lastPosition: BlankPosition | null = null;
    if (!scrollContainer) {
      for (const { input } of controlsWithin(scroller)) {
        visit(input, total);
        total += 1;
      }
      continue;
    }

    const originalScrollTop = scrollContainer.scrollTop;
    try {
      const { start } = editorScrollRange(scroller, scrollContainer);
      if (scrollContainer.scrollTop !== start) {
        scrollContainer.scrollTop = start;
        await waitForEditorRender(scrollContainer);
      }

      while (true) {
        let visitedNewInput: boolean;
        do {
          visitedNewInput = false;
          for (const { input, widget, controlIndex } of controlsWithin(scroller)) {
            if (!input.isConnected || !widget.isConnected) continue;
            const position = positionOf(widget, controlIndex, scrollContainer);
            if (!position || (lastPosition && comparePositions(position, lastPosition) <= 0)) continue;
            visit(input, total);
            total += 1;
            lastPosition = position;
            visitedNewInput = true;
          }
        } while (visitedNewInput);

        if (scrollContainer.clientHeight <= 0) break;
        const { end } = editorScrollRange(scroller, scrollContainer);
        const currentScrollTop = scrollContainer.scrollTop;
        if (currentScrollTop >= end) break;

        const nextScrollTop = Math.min(
          end,
          currentScrollTop + Math.max(1, scrollContainer.clientHeight)
        );
        scrollContainer.scrollTop = nextScrollTop;
        await waitForEditorRender(scrollContainer);
        if (scrollContainer.scrollTop <= currentScrollTop) {
          throw new Error('programming blank editor could not advance while scanning');
        }
      }
    } finally {
      if (scrollContainer.scrollTop !== originalScrollTop) {
        scrollContainer.scrollTop = originalScrollTop;
        await waitForEditorRender(scrollContainer);
      }
    }
  }
  return total;
}

export async function injectProgrammingBlankAnswers(
  root: Element,
  answers: readonly string[],
  setValue: (input: TextControl, value: string) => void,
  visit: typeof visitProgrammingBlankInputs = visitProgrammingBlankInputs
): Promise<ProgrammingBlankInjectionResult> {
  const originalValues: string[] = [];
  const found = await visit(root, (input, index) => {
    originalValues[index] = input.value;
  }, answers.length);
  if (!found || found !== answers.length) {
    return {
      success: false,
      reason: `programming blank input count mismatch: expected ${answers.length}, found ${found}`
    };
  }

  const blankActions: BlankAction[] = [];
  let extraInput = false;
  let injectedCount = 0;
  let injectionError: string | undefined;
  try {
    injectedCount = await visit(root, (input, index) => {
      const answer = answers[index];
      if (answer === undefined) {
        extraInput = true;
        return;
      }
      const changed = input.value !== answer;
      blankActions.push({ index, action: changed ? 'updated' : 'unchanged' });
      if (changed) setValue(input, answer);
      if (input.value !== answer) {
        injectionError = `blank value did not update: ${index}`;
      }
    }, answers.length);
  } catch (error) {
    injectionError = error instanceof Error ? error.message : 'programming blank injection failed';
  }

  if (injectionError || extraInput || injectedCount !== answers.length) {
    const reason = injectionError
      || `programming blank input count mismatch: expected ${answers.length}, found ${injectedCount}`;
    const changedIndexes = new Set(
      blankActions.filter(({ action }) => action === 'updated').map(({ index }) => index)
    );
    if (!changedIndexes.size) return { success: false, reason };

    const restoredIndexes = new Set<number>();
    let rollbackError: string | undefined;
    try {
      await visit(root, (input, index) => {
        if (!changedIndexes.has(index)) return;
        const original = originalValues[index];
        if (original === undefined) {
          rollbackError = `original value unavailable for blank ${index}`;
          return;
        }
        if (input.value !== original) setValue(input, original);
        if (input.value !== original) {
          rollbackError = `blank value did not restore: ${index}`;
          return;
        }
        restoredIndexes.add(index);
      });
    } catch (error) {
      rollbackError = error instanceof Error ? error.message : 'programming blank rollback failed';
    }

    const unrestoredIndex = [...changedIndexes].find((index) => !restoredIndexes.has(index));
    if (rollbackError || unrestoredIndex !== undefined) {
      return {
        success: false,
        reason: `${reason}; rollback failed: ${rollbackError || `blank ${unrestoredIndex} was not restored`}`,
        action: 'updated',
        blankActions,
        saveUnsafe: true
      };
    }
    return {
      success: false,
      reason,
      action: 'unchanged',
      blankActions: blankActions.map(({ index }) => ({ index, action: 'unchanged' }))
    };
  }

  return {
    success: true,
    action: blankActions.some(({ action }) => action === 'updated') ? 'updated' : 'unchanged',
    blankActions
  };
}
