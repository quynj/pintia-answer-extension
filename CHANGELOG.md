# 更新日志

## v1.12.0

### 更新日志

- 答案 JSON 导出仅在题集截止后请求标准答案；缺少对应答案时回退到用户最近提交。普通程序、SQL 编程和代码补全题始终使用用户提交。
- 将导出入口从「我的答案」更正为「答案」。

### Change Log

- Answer JSON exports request standard answers only after the problem set deadline, and fall back to the user's latest submission when unavailable. Programming, SQL programming, and code completion always use user submissions.
- Renamed the export action from "My Answers" to "Answers".

## v1.11.0

### 更新日志

- 新增代码补全题（`CODE_COMPLETION`）提取、AI 提示词、作答导出及代码回填支持；兼容题目集合与列表/详情两种接口响应，并固定题目请求参数顺序。
- 兼容 Pintia 更新后的 CodeMirror 编辑器结构，修复编程代码无法定位的问题。
- 改进程序填空控件扫描，支持文本框和文本域并恢复原滚动位置；若页面未呈现全部空位导致控件数与答案数不符，将停止自动回填，该题需手动填写。
- Markdown 导出识别更多 Pintia 题目模板，并保留模板前缀后的真实题干。
- 刷题室题干清理补充更多模板识别，并保留短 SQL 题干及非 SQL 题目中的相似正文。
- 按职责拆分扩展的题目提取、答案回填、助手操作和后台服务模块，改善代码导航与维护体验。
- 精简开发者文档并补充架构导览；新增扩展 PR 自动检查，覆盖测试、类型检查和构建。

### Change Log

- Added `CODE_COMPLETION` extraction, AI prompting, submission export, and code filling. Supports both full collection responses and list/detail endpoints, with canonical request parameter ordering.
- Added support for Pintia's updated CodeMirror structure to fix programming editor detection.
- Improved programming blank control scanning for text inputs and textareas while restoring the original scroll position. If the page does not render every blank and the detected count differs from the answer count, automatic filling stops and that question must be completed manually.
- Recognized more Pintia question templates in Markdown exports while preserving real question stems following template headings.
- Improved practice-room question cleanup for additional templates while preserving short SQL prompts and similar prose in non-SQL questions.
- Reorganized extension modules around question extraction, answer filling, assistant actions, and background services to improve code navigation and maintainability.
- Streamlined developer documentation, added an architecture guide, and introduced pull-request checks for tests, type checking, and builds.

## v1.10.1

### 更新日志

- 三种导出按点击顺序排队并逐个执行，减少并发请求对平台的压力；运行或排队中的同格式任务不会重复加入，排队任务保留点击时的选择和设置。

### Change Log

- Queued the three export formats in click order and run them sequentially to reduce concurrent platform requests. Duplicate exports of the same format are not queued while running or pending, and queued tasks retain the selections and settings made when clicked.

## v1.10.0

### 更新日志

- 导出题目集列表新增作者筛选和当前可见题目集全选，筛选不会改变已隐藏题目集的选择状态。
- 批量导出遇到无权限题目集时会跳过并继续处理其他题目集；同一页面会话内不重复请求已确认无权限的题目集。

### Change Log

- Added owner filtering and select-all for visible problem sets in the export list. Filtering preserves selections for hidden problem sets.
- Batch exports now skip problem sets without permission and continue with the remaining selections. Confirmed permission denials are not requested again during the same page session.

## v1.9.0

### 更新日志

- 刷题室支持 LaTeX 公式、程序填空题题干内作答，并可独立显示或隐藏参考答案；改进练习状态恢复与填空数量处理。
- 扩展支持程序填空题及最近作答记录提取；进度检查可查看截止时间并直接打开题集，同时改善保存按钮兼容性和批量导出间隔。

### Change Log

- Added LaTeX rendering, inline answers for programming fill-in-the-blank questions, and independent reference-answer visibility to the practice room. Improved practice-state restoration and blank-count handling.
- Added extraction of programming fill-in-the-blank questions and recent submissions to the extension. Progress checks now show deadlines and link to problem sets; save-button compatibility and batch-export delay were also improved.

## v1.8.1

### 更新日志

- 修复题库 Markdown 导出中的题干清洗，减少格式噪声并改进导出内容的可读性。

### Change Log

- Fixed question-stem cleaning in review Markdown exports to reduce formatting noise and improve readability.

## v1.8.0

### 更新日志

- 「我的答案 JSON」导出新增按题目 ID 关联的平台评测状态，可用于复习时查看已判定正确、错误或尚未判定的作答；该可选字段不影响答案校验和回填。
- 题库转复习 Markdown skill 可根据答案 JSON 中的平台状态呈现评测结果，并附带独立的数据格式说明，方便单独安装使用。

### Change Log

- Added optional platform grading status to “My Answers JSON” exports, matched by question ID. It distinguishes accepted, incorrect, and not-yet-graded submissions for review without affecting answer validation or filling.
- Updated the review Markdown skill to display platform status from answer JSON and include a standalone data-format reference for independent installation.

## v1.7.0

### 更新日志

- 助手面板新增“活跃题目集答题进度”检查，可按设置间隔自动检查并缓存当前题目集的完成状态，支持手动刷新和最近结果查看。
- 进度检查会汇总未完成、已过期和暂不可用的题目集，并在助手面板中直接展示结果与失败原因，方便快速定位待补做内容。
- 支持在设置中调整进度检查间隔，避免频繁请求影响使用体验。

### Change Log

- Added an “active problem-set progress” check to the assistant panel. It can automatically check and cache completion status at a configured interval, with support for manual refresh and recent result review.
- Progress checks summarize incomplete, expired, and temporarily unavailable problem sets and display the results and failure reasons directly in the assistant panel for faster follow-up.
- Added a configurable progress-check interval in settings to reduce unnecessary requests and improve the experience.

## v1.6.1

### 更新日志

- 项目新增 GPL-3.0-only 许可证；分发本项目或其衍生版本时，须按许可证提供对应源代码。
- 构建后的扩展包现在包含许可证文件。

### Change Log

- Added the GPL-3.0-only license. Distributions of this project or derivative works must provide the corresponding source code under the license terms.
- The built extension package now includes the license file.

## v1.6.0

### 更新日志

- AI 生成答案校验通过后，会按已选「回填题型」自动回填并保存；手动回填也会保存。
- 新增题库转复习 Markdown skill，可将导出的题库 JSON 整理成复习题库；答案 JSON 可选。
- Markdown 作答导出支持展示各题型可关联的最近提交，编程和 SQL 编程作答以代码块显示。

### Change Log

- Validated AI-generated answers are now automatically filled and saved for the selected question types. Manual answer filling also saves changes.
- Added a review Markdown skill that turns exported question-bank JSON into a study/review bank; answer JSON is optional.
- Markdown exports can show the latest associated submissions across question types, with programming and SQL answers displayed as code blocks.

## v1.5.0

### 更新日志

- 新增「我的答案 JSON」导出，可将平台返回且符合答案格式的最近作答直接用于答题页；无可用答案或格式不兼容的题目会略过，不推断标准答案。
- 列表型题目改为逐题加载，已加载题目可立即用于提示词和 AI 生成；题目详情在扩展会话中缓存 10 分钟，手动重新检测会强制刷新。
- 编程题页面新增当前题代码输入框，可将粘贴的代码直接回填到唯一匹配的当前题目。

### Change Log

- Added a “My Answers JSON” export containing the latest platform-submitted answers that match the answer format. Answers can be pasted into the answering panel; unavailable or incompatible answers are skipped, and no correct answers are inferred.
- List-based questions now load incrementally, so loaded questions can be used in prompts and AI generation immediately. Question details are cached for 10 minutes per extension session; manual re-detection forces a refresh.
- Added a code input for the current programming question, allowing pasted code to be filled into the uniquely matched question.

## v1.4.0

- 新增题库 Markdown 导出，可选择是否包含平台返回的最近作答，并显示可识别的评测状态；无法确认时标记为未评测，不推断标准答案。
- 将扩展源码迁移至严格类型检查的 TypeScript，并加入自动化测试、构建脚本和发布前验证。
- 重组项目需求、架构及数据契约文档，明确答案回填与保存行为。

## v1.3.1

- 修复判断题在某些题目中获取不到题干信息的情况
- 移除助手面板顶部多余的当前页面提示

## v1.3.0

- 新增助手全局自动显示控制和题目提取进度提示。
- 新增题目详情请求间隔设置，并将其与多题集导出间隔分开。

## v1.2.0

- 新增程序填空题页面回填：按代码编辑区域中的输入框顺序填写答案，并逐空验证。

## v1.1.0

- 新增程序填空题支持：可提取题目、按空位生成答案并校验答案数量。
- 改进题目页刷新后的题目提取，并完善程序填空题的 Markdown 导出。

## v1.0.7

- 登录后进入任意 Pintia 页面自动打开助手面板；仅在题集概览页和题目页自动识别当前题目集。
- 改进题集识别及 Markdown 导出，可在助手面板中选择并导出多个题目集。
- 优化题目集页面切换时助手面板与当前题集状态的处理。

## v1.0.6

- 新增题库 Markdown 导出：支持从 Pintia 题集页导出题目，并直接下载为 Markdown 文件。
- 完善题目提取与 AI 答案格式校验：强化多选题、填空题、编程题和 SQL 编程题的题型识别和输出规则。
- 修正答案契约与提示词：严格保留 Pintia 原始题型值、problemId、questionNumber 和题目顺序，避免错题、漏题和题型误写。
- 增加 `downloads` 权限，支持浏览器下载导出的 Markdown 文件。

## v1.0.5

- 修复多选题选项未从 Pintia 题目配置中提取的问题。
- 选择题选项缺失时，阻止复制提示词或请求 AI，并显示对应题号。

## v1.0.4

- 新增 GitHub 最新 Release 检查，在扩展弹窗提示可用更新。
- 更新结果缓存 6 小时，并支持手动重新检查。
- 提供 Release 页面入口；本地目录加载的扩展需用户下载、解压并重新加载，不会自动安装更新。
