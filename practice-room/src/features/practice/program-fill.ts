export type ProgramFillSections = {
  before: string
  code: string
  after: string
  hasCodeBlock: boolean
}

type FencedCodeBlock = {
  start: number
  end: number
  source: string
}

const blankMarkerPattern = /\uE000\d+\uE001/g

export function splitProgramFillSections(source: string): ProgramFillSections {
  const blocks = fencedCodeBlocks(source)
  const blankCount = [...source.matchAll(blankMarkerPattern)].length
  const codeBlock = blocks.find((block) => [...block.source.matchAll(blankMarkerPattern)].length > 0)

  if (blankCount === 0 || !codeBlock) {
    return { before: '', code: source, after: '', hasCodeBlock: false }
  }

  const codeBlankCount = [...codeBlock.source.matchAll(blankMarkerPattern)].length
  if (codeBlankCount !== blankCount) {
    return { before: '', code: source, after: '', hasCodeBlock: false }
  }

  return {
    before: source.slice(0, codeBlock.start).trim(),
    code: codeBlock.source.trim(),
    after: source.slice(codeBlock.end).trim(),
    hasCodeBlock: true
  }
}

function fencedCodeBlocks(source: string): FencedCodeBlock[] {
  const blocks: FencedCodeBlock[] = []
  const lines = source.match(/[^\n]*(?:\n|$)/g) ?? []
  let openFence: { character: string; length: number; start: number } | null = null
  let offset = 0

  for (const line of lines) {
    if (!line) continue
    const content = line.replace(/\r?\n$/, '')

    if (!openFence) {
      const opening = /^ {0,3}(`{3,}|~{3,})/.exec(content)?.[1]
      if (opening) {
        openFence = {
          character: opening[0],
          length: opening.length,
          start: offset
        }
      }
    } else {
      const closing = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(content)?.[1]
      if (closing?.[0] === openFence.character && closing.length >= openFence.length) {
        blocks.push({
          start: openFence.start,
          end: offset + line.length,
          source: source.slice(openFence.start, offset + line.length)
        })
        openFence = null
      }
    }

    offset += line.length
  }

  return blocks
}
