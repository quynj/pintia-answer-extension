import assert from 'node:assert/strict';
import test from 'node:test';
import { saveManager } from '../src/content/answer/save-manager.ts';

function installSavePage({ button, alerts = [] }) {
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  let alertReads = 0;
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      querySelector: () => button,
      querySelectorAll: (selector) => {
        if (selector === 'button') return button ? [button] : [];
        if (selector === '[role="alert"]') {
          alertReads += 1;
          return alertReads === 1 ? [] : alerts;
        }
        return [];
      }
    }
  });
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { setTimeout: (callback) => callback() }
  });
  return () => {
    if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument);
    else Reflect.deleteProperty(globalThis, 'document');
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  };
}

test('clicks the save control and reports a new save error alert', async () => {
  let clicks = 0;
  const restore = installSavePage({
    button: { textContent: '保存', click: () => { clicks += 1; } },
    alerts: [{ textContent: '保存失败，请重试' }]
  });
  try {
    assert.deepEqual(await saveManager.save(), {
      success: false,
      reason: 'save failed: 保存失败，请重试'
    });
    assert.equal(clicks, 1);
  } finally {
    restore();
  }
});

test('does not click when the save control cannot be resolved', async () => {
  const restore = installSavePage({ button: null });
  try {
    assert.deepEqual(await saveManager.save(), {
      success: false,
      reason: 'save button not found or ambiguous'
    });
  } finally {
    restore();
  }
});
