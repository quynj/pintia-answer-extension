# 通用题库与答案 JSON 数据契约

本文定义刷题室未来使用的、与平台无关的题库与答案 JSON 格式。它用于普通题库导入、答案导入、文档转 JSON Skill 和独立仓库共享。

> 状态：当前实现。Pintia 旧字段只由独立适配器转换，本契约不描述 Pintia API 原始结构。

## 设计原则

- 题库和答案分别使用顶层数组，不把答案嵌入题目对象。
- 题目通过 `questions[].id` 精确关联答案，不使用题号或文件名兜底。
- `questions[].id` 在同一 JSON 文件内必须唯一。
- 通用格式不使用顶层题库 `id` 或 `questionBankId`。
- `kind` 表示 JSON 文档类型，不表示题目类型。
- 通用题型使用稳定的小写 kebab-case 名称；Pintia 旧题型只在适配器中转换。
- 题库与答案可以放在同一个 JSON 文件，也可以分别放在两个文件。
- 可选字段缺失时使用明确的默认值或隐藏对应 UI，不用空字符串伪造数据。
- 未知字段可忽略；未知 `schemaVersion`、`kind` 或题型必须明确报错。

## 格式识别

顶层必须是 JSON 对象，并且必须包含：

- `schemaVersion`: 固定整数 `1`
- `kind`: `question-bank` 或 `answers`

识别规则：

1. `schemaVersion` 不是 `1` 时拒绝。
2. `kind: "question-bank"` 的文件必须包含 `questions` 数组；可选包含 `answers` 数组。
3. `kind: "answers"` 的文件必须包含 `answers` 数组，不需要 `questions`。
4. 同时包含 `questions` 和 `answers` 时，按 `kind` 处理，不把其中一个静默忽略。
5. 没有 `schemaVersion` 的旧 Pintia JSON 由旧格式适配器识别；这不属于通用格式。

## 题库 JSON

### 最小结构

```json
{
  "schemaVersion": 1,
  "kind": "question-bank",
  "title": "示例题库",
  "questions": [
    {
      "id": "q-001",
      "type": "single-choice",
      "prompt": "下列哪个选项是正确的？",
      "options": ["甲", "乙"],
      "number": 1,
      "sourceNumber": 1
    }
  ]
}
```

### 顶层字段

| 字段 | 必需 | 规则 |
| --- | --- | --- |
| `schemaVersion` | 是 | 固定为整数 `1`。 |
| `kind` | 是 | 固定为 `question-bank`。 |
| `title` | 是 | 非空字符串。 |
| `questions` | 是 | 非空数组。 |
| `answers` | 否 | 答案数组；与独立答案文件使用相同结构。 |
| `categories` | 否 | 分类对象数组；用于题库列表筛选和展示，不参与题目或答案关联。 |
| `sourceUrl` | 否 | 原题库、作业或课程入口；必须是无内嵌凭据的 HTTPS URL。 |
| `totalScore` | 否 | 非负数。缺失时，只有所有题目都有 `score` 时才可求和，否则显示未提供。 |

分类对象：

```json
{
  "id": "language.java",
  "name": "Java"
}
```

- `id` 必须是非空字符串，同一题库内不能重复。
- `name` 必须是非空字符串。
- 一个题库可以属于多个分类。
- 缺失 `categories` 时，题库归入应用的“未分类”或本地导入分类。
- 分类只用于题库列表筛选和展示；不参与题目 ID、答案匹配、合并去重或判分。
- 未知分类字段可忽略。

### 题目字段

| 字段 | 必需 | 规则 |
| --- | --- | --- |
| `id` | 是 | 非空字符串，同一 JSON 文件内唯一。 |
| `type` | 是 | 必须是下表中的通用题型之一。 |
| `prompt` | 条件 | Markdown 题干。题干与图片至少一项有效。 |
| `options` | 条件 | 选择题必须提供选项字符串数组；顺序对应 `A`、`B`、`C`……。 |
| `number` | 否 | 正整数；缺失时按题目在数组中的位置生成。 |
| `sourceNumber` | 否 | 正整数；缺失时回退为 `number`。 |
| `score` | 否 | 非负数；缺失时显示“分值未提供”。 |
| `sourceUrl` | 否 | 原题目链接；必须是无内嵌凭据的 HTTPS URL。 |
| `images` | 否 | 图片对象数组；题干与图片至少一项有效。 |
| `blankCount` | 条件 | 填空题和程序填空题必需；必须与题干中的 `{{blank}}` 数量一致。 |
| `language` | 否 | 程序题、SQL 编程题和代码补全题的编辑器语言；可选值见下文。 |

题目链接的回退顺序：

1. 使用 `questions[].sourceUrl`
2. 若题目没有 `sourceUrl`，使用顶层 `sourceUrl`
3. 两者都没有时，不显示原题链接

### 图片字段

```json
{
  "url": "https://example.com/image.png",
  "alt": "题目结构图"
}
```

- `url` 必须是无内嵌凭据的 HTTPS URL。
- `alt` 可选；缺失时由页面生成替代文本。
- 图片对象的未知字段可忽略。

## 答案 JSON

### 独立答案文件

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

答案文件不使用 `questionBankId`。答案项通过 `questionId` 与题库中的 `questions[].id` 精确匹配。

### 答案字段

| 字段 | 必需 | 规则 |
| --- | --- | --- |
| `questionId` | 是 | 非空字符串，必须匹配题库中的题目 ID。 |
| `answer` | 是 | 按题目类型使用下表中的值类型。 |
| `status` | 否 | 可选判定状态；缺失表示只提供答案，不表示正确性。 |
| `sourceKind` | 否 | 答案来源；可选值为 `standard`、`user`、`mixed`、`unknown`。 |

`status` 的可选值：

| 值 | 含义 |
| --- | --- |
| `accepted` | 已确认通过。 |
| `partially-correct` | 部分正确。 |
| `wrong` | 已确认未通过。 |
| `submitted` | 已提交，但没有最终判定。 |
| `not-answered` | 未作答。 |
| `pending` | 等待判定。 |

`sourceKind` 只描述答案来源，不替代 `status`：

- `standard`: 平台或权威标准答案
- `user`: 用户提交或用户提供的答案
- `mixed`: 合并了标准答案与用户答案
- `unknown`: 来源未知或未提供

## 支持的题型

通用格式支持以下题型。题型名称是固定枚举，不接受未列出的名称。

| 通用题型 | 题库字段要求 | `answer` 类型 |
| --- | --- | --- |
| `single-choice` | `options` 为至少两个字符串 | 非空字符串，例如 `"A"` |
| `multiple-choice` | `options` 为至少两个字符串 | 无重复字符串数组，例如 `["A", "C"]`；空数组有效 |
| `true-false` | 不需要 `options` | 布尔值 |
| `fill-in-the-blank` | `prompt` 含 `{{blank}}`，`blankCount` 必需 | 字符串数组，长度等于 `blankCount` |
| `programming-fill-in-the-blank` | `prompt` 含 `{{blank}}`，`blankCount` 必需 | 字符串数组，长度等于 `blankCount` |
| `programming` | `language` 可选 | 非空完整代码字符串 |
| `sql-programming` | `language` 可选；缺失时按 SQL 处理 | 非空完整 SQL 字符串 |
| `code-completion` | `language` 可选 | 非空完整代码字符串 |
| `subjective` | 无特殊字段 | 字符串 |

程序题的 `language` 可选值：

- `cpp`
- `java`
- `python`
- `javascript`
- `typescript`
- `sql`
- `html`
- `css`
- `json`

`language` 只用于编辑器语法和默认语言，不用于推断题目类型。

## 完整题库示例

下面的题库包含通用格式支持的全部 9 种题型。

```json
{
  "schemaVersion": 1,
  "kind": "question-bank",
  "title": "通用格式完整示例",
  "sourceUrl": "https://example.com/banks/general-1",
  "totalScore": 18,
  "categories": [
    {
      "id": "language.java",
      "name": "Java"
    },
    {
      "id": "difficulty.beginner",
      "name": "入门"
    }
  ],
  "questions": [
    {
      "id": "q-single-001",
      "number": 1,
      "sourceNumber": 101,
      "type": "single-choice",
      "prompt": "下列哪个选项是正确的？",
      "options": ["甲", "乙", "丙"],
      "score": 2,
      "sourceUrl": "https://example.com/questions/q-single-001"
    },
    {
      "id": "q-multiple-002",
      "number": 2,
      "sourceNumber": 102,
      "type": "multiple-choice",
      "prompt": "请选择所有正确选项。",
      "options": ["甲", "乙", "丙", "丁"],
      "score": 2
    },
    {
      "id": "q-boolean-003",
      "number": 3,
      "sourceNumber": 103,
      "type": "true-false",
      "prompt": "判断：二维数组的每一行长度都相同。",
      "score": 2
    },
    {
      "id": "q-fill-004",
      "number": 4,
      "sourceNumber": 104,
      "type": "fill-in-the-blank",
      "prompt": "SQL 中统计记录数可使用 {{blank}}；学生表的表名是 {{blank}}。",
      "blankCount": 2,
      "score": 2
    },
    {
      "id": "q-program-fill-005",
      "number": 5,
      "sourceNumber": 105,
      "type": "programming-fill-in-the-blank",
      "prompt": "```cpp\nint add(int a, int b) {\n    return {{blank}} + {{blank}};\n}\n```",
      "blankCount": 2,
      "score": 2,
      "language": "cpp"
    },
    {
      "id": "q-programming-006",
      "number": 6,
      "sourceNumber": 106,
      "type": "programming",
      "prompt": "读取两个整数，输出它们的和。",
      "score": 2,
      "language": "cpp"
    },
    {
      "id": "q-sql-007",
      "number": 7,
      "sourceNumber": 107,
      "type": "sql-programming",
      "prompt": "查询 `Student` 表中 `id` 大于 50 的记录。",
      "score": 2,
      "language": "sql"
    },
    {
      "id": "q-completion-008",
      "number": 8,
      "sourceNumber": 108,
      "type": "code-completion",
      "prompt": "补全 `User` 类的构造函数。",
      "score": 2,
      "language": "java"
    },
    {
      "id": "q-subjective-009",
      "number": 9,
      "sourceNumber": 109,
      "type": "subjective",
      "prompt": "请解释为什么需要使用索引。",
      "score": 2,
      "images": [
        {
          "url": "https://example.com/images/index-structure.png",
          "alt": "索引结构示意图"
        }
      ]
    }
  ]
}
```

## 完整答案示例

下面的独立答案文件对应上面的 9 道题。

```json
{
  "schemaVersion": 1,
  "kind": "answers",
  "answers": [
    {
      "questionId": "q-single-001",
      "answer": "B",
      "status": "accepted",
      "sourceKind": "standard"
    },
    {
      "questionId": "q-multiple-002",
      "answer": ["A", "C"],
      "status": "partially-correct",
      "sourceKind": "standard"
    },
    {
      "questionId": "q-boolean-003",
      "answer": false,
      "status": "wrong",
      "sourceKind": "standard"
    },
    {
      "questionId": "q-fill-004",
      "answer": ["COUNT(*)", "Student"],
      "status": "submitted",
      "sourceKind": "user"
    },
    {
      "questionId": "q-program-fill-005",
      "answer": ["a", "b"],
      "status": "accepted",
      "sourceKind": "user"
    },
    {
      "questionId": "q-programming-006",
      "answer": "#include <iostream>\nusing namespace std;\n\nint main() {\n    int a, b;\n    cin >> a >> b;\n    cout << a + b << '\\n';\n    return 0;\n}",
      "status": "accepted",
      "sourceKind": "user"
    },
    {
      "questionId": "q-sql-007",
      "answer": "SELECT * FROM Student WHERE id > 50;",
      "status": "accepted",
      "sourceKind": "user"
    },
    {
      "questionId": "q-completion-008",
      "answer": "public class User {\n    private String name;\n\n    public User(String name) {\n        this.name = name;\n    }\n}",
      "status": "submitted",
      "sourceKind": "user"
    },
    {
      "questionId": "q-subjective-009",
      "answer": "索引可以减少查询时需要扫描的数据量，但会增加写入和存储开销。",
      "status": "pending",
      "sourceKind": "user"
    }
  ]
}
```

## 混合题库与答案文件

题库文件可选包含 `answers`。此时 `kind` 仍为 `question-bank`，答案项与独立答案文件完全相同：

```json
{
  "schemaVersion": 1,
  "kind": "question-bank",
  "title": "混合示例",
  "questions": [
    {
      "id": "q-001",
      "type": "single-choice",
      "prompt": "题干",
      "options": ["甲", "乙"]
    }
  ],
  "answers": [
    {
      "questionId": "q-001",
      "answer": "A",
      "status": "accepted"
    }
  ]
}
```

## 校验规则

- 顶层必须是对象，不能是数组或 `null`。
- `schemaVersion` 必须是整数 `1`。
- `kind` 必须是 `question-bank` 或 `answers`。
- `question-bank` 必须有非空 `questions` 数组。
- `categories` 若存在必须是数组；分类 `id` 和 `name` 必须是非空字符串，且 `id` 不重复。
- `answers` 必须是数组；空数组有效。
- 每个 `questions[].id` 必须是非空字符串且全局唯一。
- 每个 `answers[].questionId` 必须是非空字符串且唯一。
- 混合文件中的答案 ID 必须都能匹配题目 ID。
- 独立答案文件可先导入，再与题库按 `questionId` 配对。
- `answers[].answer` 的值类型必须与题目类型匹配。
- 填空答案数组长度必须等于题目的 `blankCount`。
- 多选答案不能重复；空数组有效。
- 程序题答案必须是非空字符串，保留换行和缩进。
- `sourceUrl`、图片 `url` 和其他 HTTPS 地址不能包含用户名或密码。
- `number`、`sourceNumber`、`score`、`blankCount` 和 `totalScore` 必须是有限数值；计数和编号必须是正整数。
- 未知字段可忽略；未知题型、未知状态或未知来源类型必须明确报错。
- 通用格式不读取或推断 Pintia 的 `problemSetId`、`problemId`、`problemStatus`、`apiData`、`content` 或模板文本。

## 与旧 Pintia 格式的边界

旧 Pintia JSON 不包含 `schemaVersion` 和通用 `kind`，只由 Pintia 适配器读取。适配器负责：

- `problemSetId`、`problemId` 和 `problemStatus` 的映射
- Pintia 旧题型到通用题型的转换
- `apiData`、模板文本、空位配置、Pintia 图片和来源链接的清洗
- 旧文件缺少通用题目 ID 时的兼容策略

通用格式的其他模块不得读取这些旧字段。适配器输出的领域对象必须与本契约一致，之后再进入练习、考试、合并和本地存储流程。
