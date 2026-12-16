import assert from 'node:assert/strict'
import test from 'node:test'
import { codeAsMarkdown, highlightCode, normalizeMarkdownSource } from '../src/utils/markdown.ts'

test('converts legacy pre blocks into Markdown fences while preserving surrounding content', () => {
  const source = '示例：\n<pre>\n*\n**\n</pre>\n\n接下来输入 n。'
  assert.equal(
    normalizeMarkdownSource(source),
    '示例：\n\n```\n*\n**\n```\n\n接下来输入 n。'
  )
})

test('preserves fenced code examples and unwraps pre code language classes', () => {
  const source = '```html\n<pre>literal</pre>\n```\n<pre><code class="language-java">\nSystem.out.println("ok");\n</code></pre>'
  assert.equal(
    normalizeMarkdownSource(source),
    '```html\n<pre>literal</pre>\n```\n\n```java\nSystem.out.println("ok");\n```'
  )
})

test('wraps reference code in a fence longer than any code backtick run', () => {
  assert.equal(codeAsMarkdown('const fence = ````;\nreturn fence;'), '`````\nconst fence = ````;\nreturn fence;\n`````')
})

test('preserves fill-in markers while highlighting HTML-like code', () => {
  const code = '<h1><\uE0006\uE001>标题</\uE0007\uE001></h1>'
  const highlighted = highlightCode(code, 'c++', 'c++')

  assert.match(highlighted, /\uE0006\uE001/)
  assert.match(highlighted, /\uE0007\uE001/)
})
