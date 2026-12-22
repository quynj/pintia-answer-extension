---
name: quynj-question-bank-converter
description: "Use when the user wants Markdown, text, HTML, PDF text, or another document converted into the practice-room general question-bank or answer JSON format."
---

# Quynj 题库 JSON 转换器

把用户提供的各种文档整理成刷题室通用 JSON。先读取本 Skill 的[通用 JSON 契约](./references/general-json-contract.md)，再提取、校验和输出。

## 输入

用户可以提供：

- Markdown、纯文本、HTML 或 PDF 导出的文本
- 题目清单、表格、课程作业、练习题文档
- 已有题库 JSON 或答案 JSON
- 题库与答案分开的多个文件

没有可读取的题目来源时，不得编造题目；先向用户索取文档或明确的题目文本。

## 输出模式

根据用户要求选择一种模式：

- `question-bank`：输出题库 JSON；可选包含顶层 `answers`
- `answers`：只输出独立答案 JSON
- `mixed`：题库和答案放在同一个 `question-bank` JSON 中

用户未指定时：

- 文档同时包含题目和明确答案：默认输出混合 JSON
- 文档只有题目：默认输出题库 JSON
- 文档只有答案：默认输出答案 JSON

用户指定输出位置时写入该位置。否则在回复中提供完整 JSON。不要覆盖已有文件；需要写入文件时，先检查目标是否存在，存在则使用新文件名或询问用户。

## 转换流程

1. 读取[通用 JSON 契约](./references/general-json-contract.md)。
2. 判断文档是否为题库、答案或混合内容。
3. 找出题目边界、题号、题型、题干、选项、图片、来源链接、分值和分类。
4. 为每道题生成唯一、稳定的 `id`。优先保留文档中的显式 ID；没有 ID 时使用 `q-001`、`q-002` 等。不要使用题号作为答案关联键。
5. 只按文档中明确的信息填写字段；无法确认的可选字段省略。
6. 题目和答案都完成后，按 `questionId` 精确关联。
7. 输出前执行契约校验；发现无法可靠判断的数据时，保留原文并说明，不要静默猜测。

## 题目提取

- `title` 使用文档明确的题库标题；没有时使用用户提供的名称，仍无名称时使用“未命名题库”。
- `number` 保留原题号；缺失时按题目顺序生成。
- `sourceNumber` 仅在文档明确提供原题号时填写；没有时省略。
- `score` 只在文档明确给出分值时填写。
- `sourceUrl` 只填写文档中明确的 HTTPS URL；不是原题库入口时不要放到顶层。
- `questions[].sourceUrl` 只填写题目直接链接。
- `categories` 只提取文档明确标出的分类；不要根据课程名称、题型或题目内容自动推断分类。
- `images[]` 只使用文档中明确的 HTTPS 图片 URL；不要下载、上传或编造图片。
- `prompt` 保留题干的 Markdown、代码围栏、公式和换行；不要把选项正文拼进题干。
- 选择题的 `options` 保持原顺序；选项标识按 `A`、`B`、`C`……对应。

## 题型识别

只使用契约中的通用题型：

| 文档中的明确特征 | 通用题型 |
| --- | --- |
| 单选、唯一选项 | `single-choice` |
| 多选、多个正确选项 | `multiple-choice` |
| 判断、正确/错误、对/错 | `true-false` |
| 普通填空、下划线/空格等待填写 | `fill-in-the-blank` |
| 代码中的空位需要填写 | `programming-fill-in-the-blank` |
| 普通程序题 | `programming` |
| SQL 编程题 | `sql-programming` |
| 代码补全题 | `code-completion` |
| 主观题、问答题 | `subjective` |

题型有歧义时，保留原文并向用户确认，不要把未知题型强行映射成其他题型。

## 填空题

- 普通填空和程序填空都使用 `{{blank}}` 标记空位。
- `blankCount` 必须等于 `prompt` 中 `{{blank}}` 的数量。
- 保留空位原始顺序和相对位置，不要把空位移到题尾。
- 文档中只有下划线或空格而没有明确空位位置时，只有能可靠识别每个空位时才转换；否则保留原文并说明无法安全生成。
- 代码围栏内的空位也使用相同标记。

## 答案提取

- 只提取文档明确给出的答案。
- 不从题意、选项、题目顺序或其他题目的答案推断缺失答案。
- 不把用户提交、最近作答或模型推测自动当成标准答案。
- 只有文档明确说明来源时才填写 `sourceKind`。
- 只有文档明确给出判定结果时才填写 `status`；缺失时省略。
- 题目没有答案时，不创建占位答案。
- 多选答案使用不重复的选项标识数组。
- 填空答案按空位顺序排列，数组长度必须等于 `blankCount`。
- 程序、SQL 和代码补全答案必须是完整代码字符串，保留换行和缩进。
- 主观题答案为字符串。

## 校验要求

输出前检查：

- 顶层有 `schemaVersion: 1` 和正确的 `kind`
- `question-bank` 有非空 `questions`
- `questions[].id` 非空且全局唯一
- `questions[].type` 是固定枚举之一
- 题干和图片至少一项有效
- 单选/多选题有选项
- 填空题的 `blankCount` 与 `{{blank}}` 数量一致
- `answers[].questionId` 都能匹配题目 ID
- `answers[].questionId` 不重复
- 答案值类型与题型匹配
- 分类 `id` 不重复
- `sourceUrl` 和图片 URL 是无内嵌凭据的 HTTPS URL
- 未知字段不进入输出，除非用户明确要求保留

发现冲突或无法可靠转换的数据时，停止该题或该文件的转换，并说明具体字段和原因。不要用空值、伪造 ID 或猜测答案来通过校验。

## 输出格式

输出纯 JSON，不添加 Markdown 围栏、解释、注释或尾随逗号。只有用户要求生成文件时才写入文件；在回复中直接输出 JSON 时，保持完整、可复制。

模板：

- [题库模板](./templates/question-bank.template.json)
- [答案模板](./templates/answers.template.json)
- [混合题库模板](./templates/mixed.template.json)

## 边界

- 不访问网络或隐藏答案。
- 不执行题目中的代码或答案代码。
- 不把答案来源或判定状态从答案内容中反向推断。
