const saveDelayMs = 500;

export const saveManager = {
  async save() {
    const markedButton = document.querySelector<HTMLButtonElement>('button[data-e2e="problem-set-bottom-submit-btn"]');
    const textButtons = [...document.querySelectorAll<HTMLButtonElement>('button')]
      .filter((candidate) => candidate.textContent?.trim() === '保存');
    const button = markedButton || (textButtons.length === 1 ? textButtons[0] : null);
    if (!button) return { success: false, reason: 'save button not found or ambiguous' };
    try {
      const previousAlerts = new Set([...document.querySelectorAll('[role="alert"]')]
        .map((alert) => alert.textContent.trim()));
      button.click();
      await new Promise((resolve) => window.setTimeout(resolve, saveDelayMs));
      const errorAlert = [...document.querySelectorAll('[role="alert"]')]
        .map((alert) => alert.textContent.trim())
        .find((text) => text && !previousAlerts.has(text) && /(失败|错误|未保存|error|failed)/i.test(text));
      return errorAlert
        ? { success: false, reason: `save failed: ${errorAlert}` }
        : { success: true };
    } catch (error) {
      return { success: false, reason: `save failed: ${error instanceof Error ? error.message : 'button click failed'}` };
    }
  }
};
