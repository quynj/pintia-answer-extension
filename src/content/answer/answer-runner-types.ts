import type { PintiaAnswerItem } from '../../shared/types';

export type TextControl = HTMLInputElement | HTMLTextAreaElement;
export type EditorElement = TextControl | (HTMLElement & { isContentEditable: true });
export type EditorSelection =
  | { start: number; end: number; direction: 'forward' | 'backward' | 'none' }
  | { range: Range };

export type InjectionResult = {
  success: boolean;
  reason?: string;
  skipped?: boolean;
  action?: string;
  typedCharacters?: number;
  optionActions?: Array<{ option: string; action: string }>;
  blankActions?: Array<{ index: number; action: string }>;
  saveUnsafe?: boolean;
};

export type AnswerInjector = {
  inject(item: PintiaAnswerItem, root: Element): InjectionResult | Promise<InjectionResult>;
};
