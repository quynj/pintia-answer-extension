# 题间（个人刷题室）SDD

本文是 `practice-room/` 的行为、数据与安全基准。应用为纯前端单页；实现细节以代码和测试为准。用户操作见 [README](../README.md)，日常改动约定见 [AGENTS.md](../AGENTS.md)。

## 产品边界

- 读取随站点发布的题库目录，或导入用户选择的题库/答案 JSON；所有用户数据仅在当前页面内存中处理，刷新后需重新导入。
- 不访问 Pintia API、不向 Pintia 提交作答、不上传导入数据、不自动保存，也不执行导入的代码。
- 导入答案可能是平台标准答案、用户最近提交或两者合并；刷题室不推断答案来源。仅在导入答案带可识别状态且题型可可靠比对时显示判定；主观题和程序题不自动判分。
- 仅支持本项目识别的 JSON 格式，不承诺兼容任意题库导出。

## 用户行为

### 题库管理

- 从 `public/question-banks/catalog.json` 读取题库，最多并发加载 6 组；单项失败不阻止其他有效项显示，失败原因汇总提示。
- 用户可多选导入 JSON。答案先按 `problemSetId` 配对；无法唯一匹配时才按规范化文件名/标题配对。歧义不自动配对，允许单独导入答案。
- 答案以 `problemId` 关联题目；不以题号兜底。题集 ID 冲突、重复答案 ID、格式错误或类型不符时明确报错。
- 合并至少两份题库，按所选顺序拼接；仅非空重复题目 ID 去重，保留第一次出现的题目与答案。无 ID 题目不去重。
- 题库列表可按分类和标题筛选；筛选隐藏项不清除已选合并项，“全选当前结果”只切换可见项。

### 练习与作答

- 可按题型筛选、随机抽题、抽取标记为平台错误的题目、打乱顺序并恢复，或返回完整题库。
- 题库切换时在内存保留各自的练习快照；不跨刷新持久化。
- 单选与判断选择后完成并自动显示该题参考答案；多选、填空、程序填空、主观题和编程题提交后自动显示参考答案。修改已提交答案会清除其完成状态。
- 支持未作答、作答中、正确、错误、部分正确、待判定和需自行核对等状态。仅单选、多选、判断及精确匹配的填空可自动比较；主观题和程序题需自行核对。
- 参考答案可按题目独立显示/隐藏；顶部背题模式显示当前题组全部答案，退出后恢复逐题显示状态。程序代码只作为文本编辑和展示，不会执行；代码编辑器支持 C++、Java、Python、JavaScript、TypeScript、SQL、HTML、CSS 和 JSON。

### 内容与外部请求

- Markdown 和代码块用于展示题干、选项及参考答案；程序填空按 API 描述偏移对齐题干空位，并将残留下划线占位转换为交互输入框。空位标记在语法高亮前保护，随后渲染为输入框。原始 HTML 禁用，渲染结果用 DOMPurify 净化。公式用 KaTeX 渲染。
- 图片仅接受 HTTPS，且不发送 referrer；载入图片会向图片主机发出请求。Pintia 外链必须通过域名和题集路径校验。
- 复制题目或代码只在用户操作后写入系统剪贴板。应用不将作答、题库或答案发送至远端。

## 架构

Vue 3 + TypeScript + Vite，无服务端、路由、全局状态库或存储层。页面按功能组织：

| 位置 | 职责 |
| --- | --- |
| `src/App.vue` | 页面组合、题库选择、会话快照和全局提示。 |
| `src/features/library/` | 题库目录载入、文件解析/配对、列表和合并。 |
| `src/features/practice/` | 练习视图、题组、作答和会话状态。 |
| `src/features/common/practice-data.ts` | 跨功能题库/答案解析、校验、规范化与合并。 |
| `src/components/`、`src/utils/` | 共享展示组件与通用 Markdown 能力。 |
| `src/styles/`、`public/question-banks/` | 全局样式、静态题库目录和数据。 |

视图发出操作意图，不重复实现 JSON 解析、校验或合并。题库内容和练习状态不写入 `localStorage`、`sessionStorage`、Cookie 或服务端。

## 数据契约

所有输入顶层必须为 JSON 对象；未知额外字段可忽略。

### 题库文件

必须含非空 `questions` 数组。每题必须有非空字符串 `type`，并有可用题干字段或有效 HTTPS 图片。

- 题目 ID 从 `id` 或 `problemId` 读取，答案按该 ID 关联；题号优先取 `number`、`questionNumber`，否则按位置生成。
- 题干候选顺序为 `content`、`apiData.description`、`prompt`、`title`；Pintia 模板、填空标记、图片和选项按共享规则处理。
- 图片只导入 HTTPS URL；Pintia 链接只接受受支持域名和题集路径。
- 总分优先使用摘要提供值；否则仅在题目分值均有效时汇总。

题干清洗的跨项目规则只维护在[仓库清洗规则](../../docs/pintia-question-cleaning-rules.md)。

### 答案文件

```json
{
  "problemSetId": "set-id",
  "answers": [
    {
      "problemId": "problem-id",
      "questionNumber": 1,
      "type": "MULTIPLE_CHOICE",
      "answer": "A",
      "problemStatus": "PROBLEM_ACCEPTED"
    }
  ]
}
```

- `problemSetId` 必须为字符串或 `null`；`answers` 必须为数组。
- 每项需有唯一非空 `problemId`、`questionNumber`（数字或 `null`）、非空 `type` 和与题型匹配的 `answer`。
- 单选/编程答案为非空字符串；多选为不重复字符串数组；判断为布尔值；填空为字符串数组；主观题为字符串。
- 可选 `problemStatus` 是导入的状态信息，可用于展示、筛选和可靠的题型判定，但不标识答案来源；`PROBLEM_ACCEPTED` 会作为正确答案基准。

### 题库目录

```json
{
  "categories": [{ "id": "language.java", "name": "Java" }],
  "banks": [
    {
      "id": "java-course-1",
      "categoryIds": ["language.java"],
      "questionBankUrl": "java/questions.json",
      "answerUrl": "java/answers.json"
    }
  ]
}
```

`categories` 和 `categoryIds` 可省略以兼容旧目录。分类 ID 必须唯一，引用必须存在；题库/答案地址可为相对地址或 HTTPS（本地开发允许同源 HTTP）。

## 验证与维护

从 `practice-room/` 执行 `npm test`、`npm run typecheck`、`npm run build`。解析或状态逻辑变化应补充相应 `tests/` 用例。变更用户行为、数据契约、隐私或发布流程时，同步更新本文和 README；纯内部重构只在架构说明确实过时时更新。
