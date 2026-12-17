import assert from 'node:assert/strict'
import test from 'node:test'
import { splitProgramFillSections } from '../src/features/practice/program-fill.ts'

test('splits program-fill text around the code block that owns every blank', () => {
  const source = [
    '先阅读题目要求。',
    '',
    '```html',
    '<label>姓名：\uE0000\uE001</label>',
    '<input value="\uE0001\uE001">',
    '```',
    '',
    '填写后自行检查。'
  ].join('\n')

  assert.deepEqual(splitProgramFillSections(source), {
    before: '先阅读题目要求。',
    code: '```html\n<label>姓名：\uE0000\uE001</label>\n<input value="\uE0001\uE001">\n```',
    after: '填写后自行检查。',
    hasCodeBlock: true
  })
})

test('keeps the source together when blanks are not all in one code block', () => {
  const source = '题干空位：\uE0000\uE001\n\n```html\n<p>\uE0001\uE001</p>\n```'

  assert.deepEqual(splitProgramFillSections(source), {
    before: '',
    code: source,
    after: '',
    hasCodeBlock: false
  })
})

test('uses the source as the answer area when there is no fenced code block', () => {
  const source = '在下方作答：\uE0000\uE001'

  assert.deepEqual(splitProgramFillSections(source), {
    before: '',
    code: source,
    after: '',
    hasCodeBlock: false
  })
})
