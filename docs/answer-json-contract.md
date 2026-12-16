# 答案 JSON 契约

本文是答案粘贴、AI 输出及答案导出的字段基准。扩展行为需求见[产品规格](./product-specification.md)，页面写入流程见[回填设计](./answer-fill-design.md)。

## 结构

顶层必须是对象，包含 `problemSetId` 和 `answers`：

```json
{
  "problemSetId": "2103814750050508800",
  "answers": [
    {
      "questionNumber": 1,
      "problemId": "2103815555000360960",
      "type": "MULTIPLE_CHOICE",
      "answer": "B",
      "problemStatus": "PROBLEM_ACCEPTED"
    }
  ]
}
```

| 字段 | 规则 |
| --- | --- |
| `problemSetId` | 字符串或 `null`。页面与答案都提供非空 ID 时必须相同。 |
| `answers` | 答案对象数组；每个 `problemId` 唯一。 |
| `problemId` | 非空题目 ID，是唯一定位键；不可用题号替代。 |
| `questionNumber` | 必填，数字或 `null`，仅供显示和报告。 |
| `type` | Pintia 原始大写题型值。 |
| `answer` | 按题型使用下表类型。 |
| `problemStatus` | 可选状态字符串，不参与定位或回填；使用标准答案时导出为 `PROBLEM_ACCEPTED`，使用最近提交时保留可关联的平台状态。 |

## 题型和值

| `type` | `answer` | 说明 |
| --- | --- | --- |
| `MULTIPLE_CHOICE` | 非空字符串 | 单选项标识，如 `"A"`。 |
| `MULTIPLE_CHOICE_MORE_THAN_ONE_ANSWER` | 字符串数组 | 多选项标识，不重复；空数组有效。 |
| `TRUE_OR_FALSE` | 布尔值 | 用 `true` / `false`，不能用字符串。 |
| `FILL_IN_THE_BLANK` | 字符串数组 | 按空位索引顺序填写。 |
| `FILL_IN_THE_BLANK_FOR_PROGRAMMING` | 字符串数组 | 按配置空位的 `index` 顺序填写。 |
| `PROGRAMMING`、`SQL_PROGRAMMING`、`CODE_COMPLETION` | 非空字符串 | 完整代码文本，保留换行。 |
| `SUBJECTIVE` | 字符串 | 可生成和导出，但不支持页面回填。 |

填空题存在空位配置时，答案数组长度须与空位数量一致。未支持的 Pintia 题型可保留原始 `type`，但页面回填会跳过。

## 校验与兼容

- 非法 JSON、顶层类型错误、非数组 `answers`、重复/空 ID、缺失必需字段、题集 ID 冲突或支持题型的答案类型错误，均在回填开始前拒绝。
- 通过整体校验后，页面仍可能缺少题目或控件；这些属于逐题执行错误，应单独报告。
- `problemStatus` 兼容旧文件的可选元数据。当前常见值包括 `PROBLEM_NO_ANSWER`、`PROBLEM_SUBMITTED`、`PROBLEM_WRONG_ANSWER` 和 `PROBLEM_ACCEPTED`；未知字符串不应被解释为标准答案。
- 未使用的额外字段不得参与定位或回填。
- 答案导出只在题集截止后请求标准答案；普通题型优先采用标准答案，接口未返回对应答案时回退到用户最近提交。`PROGRAMMING`、`SQL_PROGRAMMING` 和 `CODE_COMPLETION` 始终采用用户最近提交。标准答案只按题目 ID 关联。

## AI 生成约定

- 返回纯 JSON，不附 Markdown 围栏、解释或注释。
- `problemId` 和 `type` 必须来自输入题目；不得按题号构造 ID。
- 填空答案按 `content` 中已编号的空位顺序生成；数量与配置不符时不得擅自补齐或截断。
- 选择题有选项数据时，答案使用选项对应标识，不用选项正文代替。
- 编程题的语言由用户选择；扩展不推断或切换页面编辑器语言。

启用 AI 复核时，复核结果除满足本契约外，还须与输入题目的数量、ID、题号、题型和顺序一致；失败时保留初稿并阻止自动回填。
