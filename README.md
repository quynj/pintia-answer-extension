# Pintia 学习辅助工具

Chrome/Edge Manifest V3 扩展，用于识别并导出 Pintia 题目、整理作业回顾，以及在用户确认后生成或回填答案。AI 可能出错；使用前请核对。

## 功能

- 导出题库 JSON、题库 Markdown 和答案 JSON；Markdown 导出会清理已识别的 Pintia 模板提示。
- 使用你配置的模型生成答案；可选复核。
- 校验答案后按题目 ID 精确定位支持的题型；部分 AI 答案可按所选范围自动写入并保存。
- 手动检查活跃题集的已作答比例，并查看 GitHub Release 更新提示。

## 安装与更新

### 安装或更新 Release

首次安装时，从[最新 Release](https://github.com/quynj/pintia-answer-extension/releases/latest) 下载 ZIP 并解压，在 Chrome/Edge 扩展管理页启用「开发者模式」，选择「加载已解压的扩展程序」，载入包含 `manifest.json` 的目录。

之后在扩展目录打开终端（Windows 使用 PowerShell），运行对应命令。也可以在解压目录的上一级运行；如果需要选择安装位置，脚本会提供交互菜单，可选择已有目录、新建子目录、使用空的当前目录或手动输入路径。脚本检查 GitHub 最新版本，只在有更新时下载并替换文件。需要 Node.js 18+ 和 `tar` 命令。

macOS/Linux：

```bash
curl -fsSL https://raw.githubusercontent.com/quynj/pintia-answer-extension/main/scripts/update-release.mjs | node --input-type=module -
```

Windows：

```powershell
curl.exe -fsSL https://raw.githubusercontent.com/quynj/pintia-answer-extension/main/scripts/update-release.mjs | node --input-type=module -
```

也可以在命令末尾直接指定扩展目录路径：

macOS/Linux：

```bash
curl -fsSL https://raw.githubusercontent.com/quynj/pintia-answer-extension/main/scripts/update-release.mjs | node --input-type=module - "/path/to/extension"
```

Windows：

```powershell
curl.exe -fsSL https://raw.githubusercontent.com/quynj/pintia-answer-extension/main/scripts/update-release.mjs | node --input-type=module - "C:\path\to\extension"
```

更新后，在扩展管理页点击「重新加载」，再刷新已打开的网页。

### 从源码构建

需要 Node.js 22 或更新版本。在仓库根目录运行：

```bash
npm ci
npm run build
```

在扩展管理页加载生成的 `dist/`。修改源码后重新运行 `npm run build`，再在扩展管理页点击「重新加载」。

## 快速使用

1. 登录 Pintia 并打开题集概览页或题目页。进入题目页后扩展会读取题目；需要刷新数据时，在扩展弹窗点击「检测题集」。
2. 在助手「导出」页选择题集和格式。其他题集需先点击「加载题目集」。题集截止后，答案 JSON 对程序、SQL 编程和代码补全题使用最近提交；其他题型优先使用可访问的标准答案，缺少时回退到最近提交。
3. 在「答题」页粘贴答案 JSON，选择「回填题型」，校验后点击「校验并回填/输入」。支持题型和 JSON 格式见[答案契约](docs/answer-json-contract.md)。进入可唯一匹配的编程题时，也可粘贴纯代码。
4. 配置 AI 时填写服务商要求的完整接口 URL、模型和 API Key。扩展不会自动补全 API 路径；只有点击「AI 生成答案」后，所选题型的数据才发送到该模型服务。答案复核可选，服务商可能另行处理这些数据。
5. 「生成题型」决定发送哪些题目，「回填题型」决定哪些答案写入页面，两者独立。AI 答案通过校验且命中回填范围时会自动回填并保存；手动回填也会保存。编程题语言需由用户在 Pintia 编辑器手动选择。
6. 「进度」页进入时只显示缓存；点击「手动检查进度」才会请求更新。100% 表示题目均已作答，不代表答案正确；检查不会修改或保存答案。

## 支持的页面回填题型

| 题型 | 回填 |
| --- | --- |
| 单选、多选、判断 | 支持 |
| 填空、程序填空 | 支持 |
| 编程、SQL 编程、代码补全 | 支持；需在 Pintia 选择匹配语言；通常无需手动聚焦，若同一题有多个编辑器则需先聚焦目标编辑器 |
| 主观题和其他未支持类型 | 不支持 |

未列出的题型可能保留在导出数据中，但不会回填。回填会修改并保存当前页面作答，请先确认题集、答案和题型范围符合课程及平台规定。

## 隐私与安全

- AI 配置和 API Key 保存在扩展本地。点击生成时，所选题目会发送到你配置的模型服务。
- 扩展不绕过登录、不读取隐藏答案，也不执行题库中的代码。进度缓存不包含题目或答案。
- 日志不记录题目、答案或密钥。网络/API 错误可在助手「日志」标签页查看。

## 问题排查

- **面板未显示：** 在扩展弹窗切换助手显示，并确认页面已登录 Pintia。
- **没有识别题目：** 打开题集概览页或题目页，确认题目已加载后点击「检测题集」或刷新页面。
- **AI 请求失败：** 检查 API 类型、完整接口 URL、模型、密钥以及浏览器对 API 主机的连接权限。页面 DevTools 不一定显示 Service Worker 的请求，可从扩展管理页打开其检查器。
- **编程答案无法输入：** 进入对应题目页，在 Pintia 编辑器选择相同语言；若同一题有多个编辑器，先聚焦目标编辑器。回填会替换该编辑器已有全文。

## 文档与刷题室

- [开发文档索引](docs/README.md)：按任务查阅需求、架构、契约和设计文档。
- [贡献指南](CONTRIBUTING.md)：协作、验证和发布流程。
- [Agent 工作约定](AGENTS.md)：代码修改边界与最小验证要求。
- [更新日志](CHANGELOG.md)：已发布版本的变化。

仓库还提供独立的[在线刷题室](https://quynj.github.io/practice/)，可导入题库和答案 JSON。刷题室使用与扩展插件无关的通用题库/答案 JSON；无需先通过插件导出题库。可使用[通用 JSON 转换 skill](https://github.com/quynj/practice-room/tree/main/plugin/skills/quynj-question-bank-converter)，将 Markdown、纯文本、HTML 或 PDF 文本整理成通用 JSON，再导入在线刷题室。格式说明见[通用 JSON 契约](https://github.com/quynj/practice-room/blob/main/docs/general-json-contract.md)。

扩展的 Markdown 导出也可配合[题库转复习 Markdown skill](.agents/skills/pintia-review-markdown/SKILL.md)整理；安装和输入要求见该 skill。

## 免责声明与许可证

本工具仅供个人学习与技术交流。使用者应确认使用方式符合课程及平台规定，并自行承担相关后果。

本项目采用 [GNU GPL-3.0-only](LICENSE)。分发修改版本时须遵守许可证要求；仅私下修改或使用无需公开修改。
