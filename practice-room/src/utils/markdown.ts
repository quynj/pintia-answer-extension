import DOMPurify from 'dompurify'
import MarkdownIt from 'markdown-it'
import hljs from 'highlight.js/lib/common'

type MarkdownRenderOptions = { interactiveBlanks?: boolean; blankValues?: string[] }
type MarkdownRenderer = InstanceType<typeof MarkdownIt>

export const codeFontSizes = [12, 14, 16, 18, 20, 24] as const

export const codeThemes = [
  { value: 'forest', label: '深林' },
  { value: 'github', label: 'GitHub 浅色' },
  { value: 'monokai', label: 'Monokai' },
  { value: 'dracula', label: 'Dracula' },
  { value: 'one-dark', label: 'One Dark' }
] as const

const markdown = createMarkdown()
let mathMarkdown: Promise<MarkdownRenderer> | null = null

function createMarkdown(): MarkdownRenderer {
  const instance = new MarkdownIt({
    html: false,
    linkify: true,
    breaks: true
  })
  const imageRenderer = instance.renderer.rules.image

  instance.renderer.rules.image = (tokens, index, options, env, renderer) => {
    const token = tokens[index]
    const source = token.attrGet('src')
    if (typeof source !== 'string' || !isHttpsUrl(source) || !imageRenderer) return ''

    token.attrSet('loading', 'lazy')
    token.attrSet('decoding', 'async')
    token.attrSet('referrerpolicy', 'no-referrer')
    return imageRenderer(tokens, index, options, env, renderer)
  }

  instance.renderer.rules.fence = (tokens, index) => {
    const token = tokens[index]
    const language = token.info.trim().split(/\s+/)[0]?.toLowerCase() ?? ''
    const knownLanguage = language && hljs.getLanguage(language) ? language : ''
    const languageLabel = language || 'Code'
    const code = highlightCode(token.content, language, knownLanguage)
    const languageClass = knownLanguage ? ` language-${escapeHtml(knownLanguage)}` : ''

    return `<div class="code-block"><div class="code-block-toolbar"><span class="code-block-language">${escapeHtml(languageLabel)}</span><div class="code-block-tools"><span class="code-block-status" role="status" aria-live="polite"></span><button type="button" class="code-block-button" data-code-action="copy" aria-label="复制代码" title="复制代码"><span aria-hidden="true">⧉</span><span data-code-label>复制</span></button><button type="button" class="code-block-button" data-code-action="format" aria-expanded="false" aria-label="调整代码格式" title="调整代码格式"><span aria-hidden="true">Aa</span><span>格式</span></button><button type="button" class="code-block-button" data-code-action="fullscreen" aria-label="全屏显示代码" title="全屏显示代码"><span aria-hidden="true">⛶</span><span data-code-label>全屏</span></button></div></div>${renderCodeFormatPanel()}<pre><code class="hljs${languageClass}">${code}</code></pre></div>\n`
  }

  return instance
}

export function highlightCode(code: string, language: string, knownLanguage: string): string {
  const protectedMarkers = new Map<string, string>()
  let markerId = 0
  const protectedCode = code.replace(/\uE000(\d+)\uE001/g, (marker) => {
    let placeholder = ''
    do {
      placeholder = `\uE100${[...String(markerId++)].map((digit) => String.fromCharCode(0xE200 + Number(digit))).join('')}\uE101`
    } while (code.includes(placeholder))
    protectedMarkers.set(placeholder, marker)
    return placeholder
  })
  const highlighted = knownLanguage
    ? hljs.highlight(protectedCode, { language: knownLanguage, ignoreIllegals: true })
    : language
      ? null
      : hljs.highlightAuto(protectedCode)
  let renderedCode = highlighted?.value ?? escapeHtml(protectedCode)

  for (const [placeholder, marker] of protectedMarkers) {
    renderedCode = renderedCode.replaceAll(placeholder, marker)
  }
  return renderedCode
}

export function normalizeMarkdownSource(source: string): string {
  const lines = source.match(/[^\n]*(?:\n|$)/g) ?? []
  let normalized = ''
  let plainText = ''
  let openFence: { character: string; length: number } | null = null

  for (const line of lines) {
    const lineContent = line.replace(/\r?\n$/, '')
    const fence = /^ {0,3}(`{3,}|~{3,})/.exec(lineContent)?.[1]

    if (openFence) {
      normalized += line
      if (fence?.[0] === openFence.character && fence.length >= openFence.length
        && /^ {0,3}(?:`{3,}|~{3,})[ \t]*$/.test(lineContent)) {
        openFence = null
      }
      continue
    }

    if (fence) {
      normalized += convertPreBlocks(plainText)
      plainText = ''
      normalized += line
      openFence = { character: fence[0], length: fence.length }
      continue
    }

    plainText += line
  }

  return normalized + convertPreBlocks(plainText)
}

function convertPreBlocks(source: string): string {
  return source.replace(/<pre\b([^>]*)>([\s\S]*?)<\/pre\s*>/gi, (_match, preAttributes: string, contents: string) => {
    let code = contents
    let codeAttributes = ''
    const codeWrapper = /^\s*<code\b([^>]*)>([\s\S]*?)<\/code\s*>\s*$/i.exec(contents)
    if (codeWrapper) {
      codeAttributes = codeWrapper[1]
      code = codeWrapper[2]
    }

    code = code.replace(/^\r?\n/, '').replace(/\r?\n$/, '')
    const attributes = `${preAttributes} ${codeAttributes}`
    const classValue = /\bclass\s*=\s*(["'])(.*?)\1/i.exec(attributes)?.[2] ?? ''
    const language = /\b(?:language|lang)-([a-z0-9_+#.-]+)/i.exec(classValue)?.[1]
    const longestBacktickRun = Math.max(0, ...[...code.matchAll(/`+/g)].map((match) => match[0].length))
    const fence = '`'.repeat(Math.max(3, longestBacktickRun + 1))

    return `\n${fence}${language ?? ''}\n${code}\n${fence}`
  })
}

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:'
  } catch {
    return false
  }
}

export async function renderMarkdown(source: string, options: MarkdownRenderOptions = {}): Promise<string> {
  const normalizedSource = normalizeMarkdownSource(source)
  const renderer = hasMath(normalizedSource) ? await getMathMarkdown() : markdown
  const rendered = renderer.render(normalizedSource).replace(/\uE000(\d+)\uE001/g, (_match: string, rawIndex: string) => {
    const index = Number(rawIndex)
    if (options.interactiveBlanks) {
      const value = escapeAttributeValue(options.blankValues?.[index] ?? '')
      return `<input class="inline-blank-input" data-blank-index="${index}" aria-label="填空 ${index + 1}" autocomplete="off" value="${value}">`
    }
    return `<span class="inline-blank" aria-label="填空 ${index + 1}"></span>`
  })
  return String(DOMPurify.sanitize(rendered, {
    ADD_ATTR: ['loading', 'decoding', 'referrerpolicy', 'data-blank-index', 'data-code-action', 'data-code-label', 'data-code-format']
  }))
}

function renderCodeFormatPanel(): string {
  const fontSizeOptions = codeFontSizes.map((size) => `<option value="${size}">${size}px</option>`).join('')
  const themeOptions = codeThemes
    .map(({ value, label }) => `<option value="${value}">${escapeHtml(label)}</option>`)
    .join('')

  return `<div class="code-block-format-panel" role="group" aria-label="代码格式设置" hidden><label>字号<select data-code-format="font-size" aria-label="代码字号">${fontSizeOptions}</select></label><label>配色方案<select data-code-format="theme" aria-label="代码配色方案">${themeOptions}</select></label><div class="code-format-actions"><button type="button" class="code-format-cancel" data-code-action="cancel-format">取消</button><button type="button" class="code-format-apply" data-code-action="apply-format">确认</button></div></div>`
}

function hasMath(source: string): boolean {
  return source.includes('$$') || /(^|[^\\])\$[^$\n]+\$/.test(source)
}

async function getMathMarkdown(): Promise<MarkdownRenderer> {
  if (!mathMarkdown) {
    mathMarkdown = Promise.all([
      import('markdown-it-texmath'),
      import('katex/dist/katex.min.css')
    ]).then(([{ default: texmath }]) => {
      const instance = createMarkdown()
      instance.use(texmath, {
        delimiters: 'dollars',
        katexOptions: { throwOnError: false }
      })
      return instance
    })
  }
  return mathMarkdown
}

function escapeAttributeValue(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character] ?? character)
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character] ?? character)
}

export function codeAsMarkdown(code: string): string {
  const longestBacktickRun = Math.max(0, ...[...code.matchAll(/`+/g)].map((match) => match[0].length))
  const fence = '`'.repeat(Math.max(3, longestBacktickRun + 1))
  return `${fence}\n${code}\n${fence}`
}

export function getCodeBlockFormat(): { fontSize: string; theme: string } {
  const root = document.documentElement
  const rawFontSize = root.style.getPropertyValue('--code-font-size').trim()
  const fontSize = codeFontSizes.find((size) => rawFontSize === `${size}px` || rawFontSize === String(size))
  const theme = codeThemes.find((option) => option.value === root.dataset.codeTheme)

  return {
    fontSize: String(fontSize ?? codeFontSizes[0]),
    theme: theme?.value ?? codeThemes[0].value
  }
}

export function applyCodeBlockFormat(fontSizeValue: string, themeValue: string): void {
  const fontSize = codeFontSizes.find((size) => String(size) === fontSizeValue)
  const theme = codeThemes.find((option) => option.value === themeValue)
  if (!fontSize || !theme) throw new Error('请选择有效的字号和配色方案。')

  const root = document.documentElement
  root.dataset.codeTheme = theme.value
  root.style.setProperty('--code-font-size', `${fontSize}px`)
  root.style.setProperty('--code-fullscreen-font-size', `${fontSize}px`)
}
