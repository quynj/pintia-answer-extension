export type ImportFormat =
  | 'general-question-bank'
  | 'general-answers'
  | 'pintia-question-bank'
  | 'pintia-answers'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function detectImportFormat(input: unknown): ImportFormat {
  if (!isRecord(input)) throw new Error('JSON 顶层必须是对象。')

  if (Object.prototype.hasOwnProperty.call(input, 'schemaVersion')) {
    if (input.schemaVersion !== 1) throw new Error('schemaVersion 必须是整数 1。')
    if (input.kind === 'question-bank') return 'general-question-bank'
    if (input.kind === 'answers') return 'general-answers'
    throw new Error(`不支持的 kind：${String(input.kind)}`)
  }

  if (input.kind !== undefined
    && input.kind !== 'question-bank'
    && input.kind !== 'answers') {
    throw new Error(`不支持的 kind：${String(input.kind)}`)
  }

  if (Array.isArray(input.questions)) return 'pintia-question-bank'
  if (Array.isArray(input.answers)) return 'pintia-answers'
  throw new Error('无法识别文件类型；需要题库的 questions 或答案的 answers 数组。')
}
