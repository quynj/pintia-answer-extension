import { programmingEditorsWithin, visibleProgrammingEditors } from '../programming-editor';
import type { PintiaAnswerItem } from '../../shared/types';
import type {
  AnswerInjector,
  EditorElement,
  EditorSelection,
  TextControl
} from './answer-runner-types';

const typingDelayMs = 8;
let focusedEditor: EditorElement | null = null;
let focusedEditorSelection: EditorSelection | null = null;
const observedDocuments = new WeakSet<Document>();

function isEditorElement(element: Element | null): element is EditorElement {
  return element instanceof HTMLInputElement
    || element instanceof HTMLTextAreaElement
    || (element instanceof HTMLElement && element.isContentEditable);
}

function editableElement(element: Element | null): EditorElement | null {
  if (element?.nodeType !== Node.ELEMENT_NODE
    || element.closest('#pintia-assistant-panel')
    || element.closest('[contenteditable="false"]')) return null;
  if (element instanceof HTMLElement && element.isContentEditable) {
    return element as HTMLElement & { isContentEditable: true };
  }
  if (element instanceof HTMLInputElement && element.matches('input[type="text"], input:not([type])')) return element;
  if (element instanceof HTMLTextAreaElement) return element;
  return null;
}

function selectionEditor(ownerDocument: Document): EditorElement | null {
  const selection = ownerDocument.getSelection();
  const anchor = selection?.anchorNode;
  const anchorElement = anchor instanceof Element ? anchor : anchor?.parentElement ?? null;
  return editableElement(anchorElement?.closest('[contenteditable="true"], [contenteditable="plaintext-only"]')
    || anchorElement);
}

function observeDocument(ownerDocument: Document): void {
  if (observedDocuments.has(ownerDocument)) return;
  observedDocuments.add(ownerDocument);
  ownerDocument.addEventListener('focusin', () => rememberFocusedEditor(ownerDocument), true);
  ownerDocument.addEventListener('selectionchange', () => rememberFocusedEditor(ownerDocument), true);
  for (const eventName of ['click', 'keyup', 'pointerup', 'select', 'input']) {
    ownerDocument.addEventListener(eventName, (event: Event) => {
      if (event.target instanceof Element && editableElement(event.target)) rememberFocusedEditor(ownerDocument);
    }, true);
  }
  ownerDocument.defaultView?.addEventListener(
    'focus',
    () => rememberFocusedEditor(ownerDocument),
    true
  );
}

function deepestActiveElement(ownerDocument: Document = document): Element | null {
  let activeElement = ownerDocument.activeElement;
  while (activeElement instanceof HTMLIFrameElement) {
    try {
      const frameDocument = activeElement.contentDocument;
      if (!frameDocument) return null;
      ownerDocument = frameDocument;
      observeDocument(ownerDocument);
      activeElement = ownerDocument.activeElement;
    } catch (_) {
      return null;
    }
  }
  return activeElement;
}

function selectionFor(element: EditorElement): EditorSelection | null {
  if ((element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement)
    && typeof element.selectionStart === 'number') {
    return {
      start: element.selectionStart,
      end: element.selectionEnd ?? element.selectionStart,
      direction: element.selectionDirection || 'none'
    };
  }
  const selection = element.ownerDocument.getSelection();
  if (selection?.rangeCount && element.contains(selection.anchorNode)) {
    return { range: selection.getRangeAt(0).cloneRange() };
  }
  return null;
}

function rememberFocusedEditor(ownerDocument: Document = document): void {
  const activeElement = deepestActiveElement(ownerDocument);
  const editor = editableElement(activeElement) || selectionEditor(ownerDocument);
  if (!editor) return;
  focusedEditor = editor;
  focusedEditorSelection = selectionFor(editor);
}

observeDocument(document);
rememberFocusedEditor();

export function programmingAnswerText(item: PintiaAnswerItem): string {
  if (typeof item.answer !== 'string') throw new Error('answer must be a string');
  return item.answer.replace(/\r\n?/g, '\n');
}

function belongsToQuestion(element: Element, root: Element): boolean {
  let current: Element | null = element;
  while (current) {
    if (root.contains(current)) return true;
    const frameElement: Element | null = current.ownerDocument.defaultView?.frameElement ?? null;
    current = frameElement instanceof Element ? frameElement : null;
  }
  return false;
}

function programmingEditorFor(root: Element): EditorElement | null {
  const editors = programmingEditorsWithin(root)
    .filter((editor): editor is EditorElement => isEditorElement(editor));
  if (editors.length === 1) return editors[0];
  return focusedEditor?.isConnected && belongsToQuestion(focusedEditor, root)
    ? focusedEditor
    : null;
}

function dispatchInput(element: EditorElement, character: string): void {
  try {
    element.dispatchEvent(new InputEvent('input', {
      bubbles: true,
      inputType: 'insertText',
      data: character
    }));
  } catch (_) {
    element.dispatchEvent(new Event('input', { bubbles: true }));
  }
}

function setNativeValue(element: TextControl, value: string): void {
  let prototype = element;
  let setter;
  while (prototype && !setter) {
    setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
    prototype = Object.getPrototypeOf(prototype);
  }
  if (setter) setter.call(element, value);
  else element.value = value;
}

function insertIntoTextControl(element: TextControl, character: string): void {
  const selection = focusedEditor === element ? focusedEditorSelection : selectionFor(element);
  const start = selection && 'start' in selection
    ? selection.start
    : element.selectionStart ?? element.value.length;
  const end = selection && 'end' in selection
    ? selection.end
    : element.selectionEnd ?? start;
  setNativeValue(element, `${element.value.slice(0, start)}${character}${element.value.slice(end)}`);
  const caret = start + character.length;
  element.setSelectionRange(caret, caret);
  focusedEditorSelection = { start: caret, end: caret, direction: 'none' };
  dispatchInput(element, character);
}

function insertIntoContentEditable(element: HTMLElement & { isContentEditable: true }, character: string): void {
  const selection = element.ownerDocument.getSelection();
  const rememberedSelection = focusedEditor === element
    ? focusedEditorSelection
    : selectionFor(element);
  const rememberedRange = rememberedSelection && 'range' in rememberedSelection
    ? rememberedSelection.range
    : null;
  const range = rememberedRange?.cloneRange();
  if (!selection || !range || !element.contains(range.startContainer)
    || !element.contains(range.endContainer)) {
    throw new Error('programming editor cursor position is unavailable');
  }
  element.focus({ preventScroll: true });
  selection.removeAllRanges();
  selection.addRange(range);
  if (!element.ownerDocument.execCommand('insertText', false, character)) {
    throw new Error('programming editor rejected text insertion');
  }
  const updatedSelection = element.ownerDocument.getSelection();
  if (updatedSelection?.rangeCount && element.contains(updatedSelection.anchorNode)) {
    focusedEditor = element;
    focusedEditorSelection = { range: updatedSelection.getRangeAt(0).cloneRange() };
  }
}

function selectProgrammingEditorContents(editor: EditorElement): void {
  editor.focus({ preventScroll: true });
  focusedEditor = editor;
  if (editor instanceof HTMLInputElement || editor instanceof HTMLTextAreaElement) {
    editor.setSelectionRange(0, editor.value.length);
    focusedEditorSelection = { start: 0, end: editor.value.length, direction: 'none' };
    return;
  }
  const selection = editor.ownerDocument.getSelection();
  if (!selection) throw new Error('programming editor selection is unavailable');
  const range = editor.ownerDocument.createRange();
  range.selectNodeContents(editor);
  selection.removeAllRanges();
  selection.addRange(range);
  focusedEditorSelection = { range: range.cloneRange() };
}

function programmingEditorValue(editor: EditorElement): string {
  if (editor instanceof HTMLInputElement || editor instanceof HTMLTextAreaElement) return editor.value;
  const lines = [...editor.querySelectorAll('.cm-line')];
  return lines.length
    ? lines.map((line) => line.textContent || '').join('\n')
    : editor.innerText.replace(/\r\n/g, '\n');
}

export const programmingAnswerInjector: AnswerInjector = {
  async inject(item, root) {
    const editor = programmingEditorFor(root);
    if (!editor || !editor.isConnected
      || ((editor instanceof HTMLInputElement || editor instanceof HTMLTextAreaElement)
        && (editor.disabled || editor.readOnly))) {
      return { success: false, reason: 'programming editor not found in the target question' };
    }
    if (!belongsToQuestion(editor, root)) {
      return { success: false, skipped: true, reason: 'programming editor is outside the target question' };
    }

    let typedCharacters = 0;
    const answer = programmingAnswerText(item);
    try {
      selectProgrammingEditorContents(editor);
      for (const character of answer) {
        if (!editor.isConnected) throw new Error('programming editor was removed while typing');
        if (editor instanceof HTMLInputElement || editor instanceof HTMLTextAreaElement) {
          insertIntoTextControl(editor, character);
        } else {
          insertIntoContentEditable(editor, character);
        }
        typedCharacters += 1;
        await new Promise((resolve) => window.setTimeout(resolve, typingDelayMs));
      }
      editor.dispatchEvent(new Event('change', { bubbles: true }));
      if (programmingEditorValue(editor) !== answer) {
        throw new Error('programming editor content did not match answer');
      }
    } catch (error) {
      return {
        success: false,
        reason: error instanceof Error ? error.message : 'programming answer typing failed',
        action: typedCharacters ? 'updated' : 'unchanged',
        typedCharacters
      };
    }
    return {
      success: true,
      action: typedCharacters ? 'updated' : 'unchanged',
      typedCharacters
    };
  }
};
