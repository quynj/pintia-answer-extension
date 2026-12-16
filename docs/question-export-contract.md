# 题库导出契约

本文规定扩展题库 JSON 的稳定输出字段及题目归一化边界。用户可见导出行为见[产品规格](./product-specification.md)；答案 JSON 见[答案契约](./answer-json-contract.md)；题干清洗见[Pintia 清洗规则](./pintia-question-cleaning-rules.md)。

## 题库 JSON

```json
{
  "title": "作业名称",
  "source": "https://pintia.cn/...",
  "extraction": "api",
  "summaries": {
    "MULTIPLE_CHOICE": { "total": 38, "totalScore": 76 }
  },
  "exportedAt": "2026-09-18T00:00:00.000Z",
  "questions": [
    {
      "number": 1,
      "type": "MULTIPLE_CHOICE_MORE_THAN_ONE_ANSWER",
      "prompt": "题目文本",
      "content": "题目原始 Markdown 内容",
      "options": ["选项 A", "选项 B"],
      "images": [
        {
          "url": "https://images.ptausercontent.com/example.jpg",
          "markdownPath": "~/example.jpg",
          "location": "content",
          "index": 42
        }
      ],
      "apiData": {}
    }
  ]
}
```

## 字段语义

- `extraction` 当前固定为 `api`；`source` 是题集页面地址，`exportedAt` 是导出时间。
- `summaries` 保存平台返回的题型统计。`questions` 按题目顺序保存归一化项目。
- `type` 保持 Pintia 大写题型值；别名 `SINGLE_CHOICE` 和 `TRUE_FALSE` 分别规范为 `MULTIPLE_CHOICE` 和 `TRUE_OR_FALSE`。
- `content` 用于呈现题干，`prompt` 用于提示词；二者可能不同。`apiData` 保留题目 API 原始对象，供兼容和排查使用。
- `options` 是选项字符串数组。选项图片也可出现在 `images` 中。
- `images[]` 汇总题干和选项图片：`url` 是可访问地址，`markdownPath` 是原始路径，`location` 标识来源，`index` 是相对原始文本的字符偏移；选项图片另含 `optionIndex`。
- 填空标记按原始题干及空位配置生成。`blanks[].index` 只有在正文仍对应原始 `content` 时才可使用。

## 提取与转换

题目从当前可访问的 Pintia API 读取。常规题型读取摘要和题目集合；编程、SQL 编程、程序填空、代码补全和主观题按接口返回情况读取题目列表及详情。接口可能返回 JSON 或 Protobuf；接口路径提示规则位于 `src/content/extraction/api-extractor.ts`。

题目结构和字段会随题型变化。归一化需保留原始 `apiData`，将题型和选项转换为扩展内部结构，并把 HTML 图片提取为 `images`。填空题按配置在题干对应位置加入编号标记；程序填空保留代码空位信息。跨扩展与刷题室共享的题干清洗规则只维护在[Pintia 清洗规则](./pintia-question-cleaning-rules.md)。

题库 JSON 和 Markdown 不读取或推断标准答案；答案 JSON 的来源优先级见[答案契约](./answer-json-contract.md)。只有可关联的题目状态才能显示平台评测信息。AI 请求只发送用户主动选择的题目数据，不发送整个 API 原始对象或隐藏测试数据。

## 兼容边界

- 保留题目 ID 与 Pintia 原始题型；答案关联必须按题目 ID，不按题号兜底。
- 新增或更改字段时，更新扩展校验/导出方、刷题室导入方、测试和本契约。
- Pintia 响应不是稳定公共格式。无法判断的内容应保留原始数据或提示复核，不得静默删除或伪造字段。
