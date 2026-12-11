const programmingEditorSelector = [
  '.cm-editor .cm-content[contenteditable="true"][role="textbox"]',
  '[data-e2e="code-editor-input"] .cm-content[contenteditable="true"]',
  '[data-e2e="code-editor-input"] textarea',
  '[data-e2e="code-editor-input"] input[type="text"]'
].join(', ');

export function programmingEditorsWithin(root: ParentNode): Element[] {
  const editors = root instanceof Element && root.matches(programmingEditorSelector)
    ? [root]
    : [];
  editors.push(...root.querySelectorAll(programmingEditorSelector));
  return editors;
}

export function visibleProgrammingEditors(root: ParentNode = document): Element[] {
  return programmingEditorsWithin(root)
    .filter((editor) => editor.getClientRects().length > 0
      && !editor.closest('#pintia-assistant-panel'));
}
