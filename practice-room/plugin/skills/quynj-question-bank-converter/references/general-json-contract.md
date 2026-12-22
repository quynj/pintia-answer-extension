# 通用题库与答案 JSON 契约

本文件是 `quynj-question-bank-converter` Skill 的随附参考。它是独立安装所需的最小契约。

## 顶层

```json
{
  "schemaVersion": 1,
  "kind": "question-bank",
  "title": "题库标题",
  "questions": [
    {
      "id": "q-001",
      "type": "subjective",
      "prompt": "题干"
    }
  ]
}
```

- 顶层必须是对象。
- `schemaVersion` 固定为整数 `1`。
- `kind` 为 `question-bank` 或 `answers`。
- `question-bank` 必须有非空 `questions` 数组。
- `answers` 文件必须有 `answers` 数组。
- `question-bank` 可选包含顶层 `answers`，形成混合文件。

## 题库字段

| 字段 | 必需 | 规则 |
| --- | --- | --- |
| `schemaVersion` | 是 | 固定为 `1`。 |
| `kind` | 是 | `question-bank`。 |
| `title` | 是 | 非空字符串。 |
| `questions` | 是 | 非空题目数组。 |
| `answers` | 否 | 顶层答案数组。 |
| `categories` | 否 | 分类对象数组。 |
| `sourceUrl` | 否 | HTTPS 原题库入口。 |
| `totalScore` | 否 | 非负数。 |

分类对象：

```json
{
  "id": "language.java",
  "name": "Java"
}
```

分类 `id` 和 `name` 都是非空字符串；同一题库内 `id` 不重复。分类只用于筛选和展示。

## 题目字段

| 字段 | 必需 | 规则 |
| --- | --- | --- |
| `id` | 是 | 非空字符串，同一 JSON 文件内唯一。 |
| `type` | 是 | 固定通用题型之一。 |
| `prompt` | 条件 | Markdown 题干；题干与图片至少一项有效。 |
| `options` | 条件 | 选择题必须提供选项字符串数组。 |
| `number` | 否 | 正整数；缺失时按位置生成。 |
| `sourceNumber` | 否 | 正整数；缺失时回退为 `number`。 |
| `score` | 否 | 非负数。 |
| `sourceUrl` | 否 | HTTPS 原题目链接。 |
| `images` | 否 | 图片对象数组。 |
| `blankCount` | 条件 | 填空题和程序填空题必需。 |
| `language` | 否 | 程序题编辑器语言。 |

题目链接优先使用 `questions[].sourceUrl`，缺失时回退顶层 `sourceUrl`。

图片对象：

```json
{
  "url": "https://example.com/image.png",
  "alt": "题目图片"
}
```

`url` 必须是无内嵌凭据的 HTTPS URL；`alt` 可选。

## 通用题型

| 题型 | 题库要求 | 答案值 |
| --- | --- | --- |
| `single-choice` | `options` 至少两个字符串 | 非空字符串，例如 `"A"` |
| `multiple-choice` | `options` 至少两个字符串 | 无重复字符串数组，例如 `["A", "C"]` |
| `true-false` | 无特殊字段 | 布尔值 |
| `fill-in-the-blank` | `prompt` 含 `{{blank}}`，`blankCount` 必需 | 字符串数组 |
| `programming-fill-in-the-blank` | `prompt` 含 `{{blank}}`，`blankCount` 必需 | 字符串数组 |
| `programming` | `language` 可选 | 非空代码字符串 |
| `sql-programming` | `language` 可选 | 非空 SQL 字符串 |
| `code-completion` | `language` 可选 | 非空代码字符串 |
| `subjective` | 无特殊字段 | 字符串 |

`language` 可选值：

- `cpp`
- `java`
- `python`
- `javascript`
- `typescript`
- `sql`
- `html`
- `css`
- `json`

## 答案字段

```json
{
  "schemaVersion": 1,
  "kind": "answers",
  "answers": [
    {
      "questionId": "q-001",
      "answer": "A",
      "status": "accepted",
      "sourceKind": "standard"
    }
  ]
}
```

答案项：

- `questionId` 必须是非空字符串，并匹配题目 `id`
- `answer` 按题型使用对应值类型
- `status` 可选；可为 `accepted`、`partially-correct`、`wrong`、`submitted`、`not-answered`、`pending`
- `sourceKind` 可选；可为 `standard`、`user`、`mixed`、`unknown`

答案通过 `questionId` 精确关联，不使用题号、文件名或题干匹配。一个答案文件可先导入，再与题库配对。

## 填空标记

```json
{
  "id": "q-fill-001",
  "type": "fill-in-the-blank",
  "prompt": "统计记录数使用 {{blank}}，表名是 {{blank}}。",
  "blankCount": 2
}
```

`blankCount` 必须等于 `{{blank}}` 的数量。程序填空也使用相同标记。

## 完整题型示例

```json
{
  "schemaVersion": 1,
  "kind": "question-bank",
  "title": "完整题型示例",
  "categories": [
    {
      "id": "language.java",
      "name": "Java"
    }
  ],
  "questions": [
    {
      "id": "q-001",
      "type": "single-choice",
      "prompt": "单选题干",
      "options": ["甲", "乙"]
    },
    {
      "id": "q-002",
      "type": "multiple-choice",
      "prompt": "多选题干",
      "options": ["甲", "乙", "丙"]
    },
    {
      "id": "q-003",
      "type": "true-false",
      "prompt": "判断题干"
    },
    {
      "id": "q-004",
      "type": "fill-in-the-blank",
      "prompt": "填写 {{blank}} 和 {{blank}}。",
      "blankCount": 2
    },
    {
      "id": "q-005",
      "type": "programming-fill-in-the-blank",
      "prompt": "```cpp\nreturn {{blank}} + {{blank}};\n```",
      "blankCount": 2,
      "language": "cpp"
    },
    {
      "id": "q-006",
      "type": "programming",
      "prompt": "普通程序题",
      "language": "cpp"
    },
    {
      "id": "q-007",
      "type": "sql-programming",
      "prompt": "SQL 编程题",
      "language": "sql"
    },
    {
      "id": "q-008",
      "type": "code-completion",
      "prompt": "补全代码",
      "language": "java"
    },
    {
      "id": "q-009",
      "type": "subjective",
      "prompt": "主观题"
    }
  ]
}
```

## 校验

- 顶层必须是对象。
- `schemaVersion` 必须为 `1`。
- `kind` 必须为受支持值。
- `questions[].id` 和 `answers[].questionId` 必须唯一。
- 题目和答案的题型与值类型必须匹配。
- 填空答案数量必须等于 `blankCount`。
- 多选答案不能重复。
- 程序题答案必须是非空字符串。
- URL 必须是无内嵌凭据的 HTTPS URL。
- 未知题型、状态和来源类型必须明确报错。
