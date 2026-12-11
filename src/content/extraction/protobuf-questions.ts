import { extractorApi as commonApi } from './extractor-common';
import type { PintiaQuestion } from '../../shared/types';

function readVarint(bytes: Uint8Array, offset: number): { value: number; offset: number } | null {
  let value = 0;
  let shift = 0;
  while (offset < bytes.length && shift < 64) {
    const byte = bytes[offset++];
    value += (byte & 0x7f) * 2 ** shift;
    if (!(byte & 0x80)) return { value, offset };
    shift += 7;
  }
  return null;
}

function protobufStrings(bytes: Uint8Array): string[] {
  const strings: string[] = [];
  let offset = 0;
  while (offset < bytes.length) {
    const key = readVarint(bytes, offset);
    if (!key) break;
    offset = key.offset;
    const wireType = key.value % 8;
    if (wireType === 0) {
      const value = readVarint(bytes, offset);
      if (!value) break;
      offset = value.offset;
    } else if (wireType === 1) offset += 8;
    else if (wireType === 2) {
      const length = readVarint(bytes, offset);
      if (!length || length.value > bytes.length - length.offset) break;
      offset = length.offset;
      const end = offset + length.value;
      const chunk = bytes.slice(offset, end);
      const text = new TextDecoder('utf-8', { fatal: false }).decode(chunk).replace(/\u0000/g, '').trim();
      if (text && !/[\ufffd]/.test(text) && !/[\u0001-\u0008\u000b\u000c\u000e-\u001f]/.test(text) && /[\p{L}\p{N}]/u.test(text)) {
        strings.push(text);
      }
      if (chunk.length > 1) strings.push(...protobufStrings(chunk));
      offset = end;
    } else if (wireType === 5) offset += 4;
    else break;
  }
  return strings;
}

export function extractProtobufQuestions(bytes: Uint8Array): PintiaQuestion[] {
  const strings = protobufStrings(bytes);
  const types = new Set([
    'MULTIPLE_CHOICE',
    'MULTIPLE_CHOICE_MORE_THAN_ONE_ANSWER',
    'SINGLE_CHOICE',
    'TRUE_FALSE',
    'TRUE_OR_FALSE',
    'FILL_IN_THE_BLANK',
    'FILL_IN_THE_BLANK_FOR_PROGRAMMING',
    'CODE_COMPLETION',
    'PROGRAMMING',
    'SQL_PROGRAMMING',
    'SUBJECTIVE',
    'MULTIPLE_FILE',
    'SCRATCH',
    'CHOICE_BLANK',
    'NO_PROBLEM_TYPE'
  ]);
  const records: string[][] = [];
  let current: string[] = [];
  strings.forEach((value) => {
    if (types.has(value) && current.length) {
      records.push(current);
      current = [];
    }
    current.push(value);
  });
  if (current.length) records.push(current);
  return commonApi.uniqueQuestions(records.map((record, index) => {
    const type = record.find((value) => types.has(value));
    if (!type) return null;
    const candidates = record.filter((value) => !types.has(value) && value.length >= 2);
    const content = candidates.sort((left, right) => right.length - left.length)[0] || '';
    const optionLines: string[] = content.match(/(?:^|\n)\s*[A-Z][.、)]\s*[^\n]+/g) || [];
    const options = optionLines.map((line) => line.replace(/^\s*[A-Z][.、)]\s*/, '').trim());
    const prompt = content.replace(/\n\s*[A-Z][.、)]\s*[^\n]+/g, '').trim() || candidates[0];
    return commonApi.normalizeApiQuestion({
      type,
      title: prompt,
      problemConfig: { multipleChoiceProblemConfig: { choices: options } }
    }, index);
  }).filter((question): question is PintiaQuestion => question !== null));
}
