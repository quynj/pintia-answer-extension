export function enableAssistantPanelDragging(panel: HTMLElement): void {
  const head = panel.querySelector<HTMLElement>('.pintia-assistant-head');
  if (!head) throw new Error('答案助手面板缺少拖动区域。');
  let dragging = false;
  let moved = false;
  let offsetX = 0;
  let offsetY = 0;
  let startX = 0;
  let startY = 0;
  let pointerId: number | null = null;
  let ignoreNextCollapseClick = false;
  const moveDragging = (event: PointerEvent) => {
    if (!dragging || event.pointerId !== pointerId) return;
    if (Math.hypot(event.clientX - startX, event.clientY - startY) > 4) moved = true;
    const rect = panel.getBoundingClientRect();
    const maxLeft = Math.max(0, window.innerWidth - rect.width);
    const maxTop = Math.max(0, window.innerHeight - Math.min(rect.height, head.offsetHeight));
    panel.style.left = `${Math.min(maxLeft, Math.max(0, event.clientX - offsetX))}px`;
    panel.style.top = `${Math.min(maxTop, Math.max(0, event.clientY - offsetY))}px`;
    panel.style.right = 'auto';
  };
  const stopDragging = (event: PointerEvent) => {
    if (!dragging || event.pointerId !== pointerId) return;
    if (moved) {
      ignoreNextCollapseClick = true;
      window.setTimeout(() => { ignoreNextCollapseClick = false; }, 0);
    }
    dragging = false;
    pointerId = null;
    panel.classList.remove('is-dragging');
    window.removeEventListener('pointermove', moveDragging);
    window.removeEventListener('pointerup', stopDragging);
    window.removeEventListener('pointercancel', stopDragging);
  };
  head.addEventListener('pointerdown', (event: PointerEvent) => {
    if (event.button !== 0 || dragging) return;
    const target = event.target;
    const collapseButton = target instanceof Element ? target.closest('[data-action="collapse"]') : null;
    const collapsedBadge = panel.classList.contains('is-collapsed') && collapseButton;
    if (target instanceof Element && target.closest('button') && !collapsedBadge) return;
    const rect = panel.getBoundingClientRect();
    dragging = true;
    moved = false;
    startX = event.clientX;
    startY = event.clientY;
    offsetX = event.clientX - rect.left;
    offsetY = event.clientY - rect.top;
    pointerId = event.pointerId;
    panel.classList.add('is-dragging');
    window.addEventListener('pointermove', moveDragging);
    window.addEventListener('pointerup', stopDragging);
    window.addEventListener('pointercancel', stopDragging);
    if (!collapsedBadge) event.preventDefault();
  });
  panel.addEventListener('click', (event: MouseEvent) => {
    if (!(event.target instanceof Element)
      || !ignoreNextCollapseClick
      || !event.target.closest('[data-action="collapse"]')) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    ignoreNextCollapseClick = false;
  }, true);
}
