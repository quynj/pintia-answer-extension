# 项目导览

本文只介绍仓库根目录的 Chrome/Edge 扩展。用户行为以[产品规格](./product-specification.md)为准，字段格式见对应[契约](./README.md)。个人刷题室是独立项目，见 [`practice-room/`](../practice-room/) 和其 [SDD](../practice-room/docs/SDD.md)。

## 架构与目录

扩展使用 Manifest V3、严格 TypeScript 和 esbuild，不依赖前端框架。Service Worker、内容脚本、弹窗和设置页是不同的浏览器上下文；源码按上下文分区，再在上下文内按功能组织。

```text
manifest.json
src/
  background/       Service Worker 入口与后台服务
    ai-request-service.ts       AI 请求、超时、复核和取消
    question-cache-service.ts   题目缓存读写、校验和过期清理
    review-export-service.ts    题库导出消息与 Markdown 下载
    update-check-service.ts     Release 版本检查与缓存
  content/          Pintia 页面脚本
    answer/         回填编排、编程编辑器注入、验证与保存
      save-manager.ts           保存按钮定位、点击和失败检测
    assistant/      面板编排、题目校验、拖动、导出与进度
      assistant-answer-actions.ts   提示词生成、AI 请求与答案回填操作
    extraction/     API 编排、Protobuf 题目解码、提交记录和进度提取
      listed-question-fetcher.ts    题目分页、详情、缓存和进度回调
  popup/            工具栏弹窗
  settings/         AI 设置页
  shared/           跨上下文共享的类型、契约和纯逻辑
scripts/            构建和测试入口
tests/              扩展回归测试
dist/               生成目录，不手工编辑
practice-room/      独立 Vue/Vite 应用，有自己的依赖和验证命令
```

不要为了目录对称跨运行上下文移动代码。按稳定职责拆分模块，并通过窄接口组合；不要仅为满足文件行数阈值机械拆分。只有确实被多个上下文复用的无副作用代码才放入 `src/shared/`；新增入口或移动静态资源前检查 `manifest.json`、`scripts/build.mjs` 和所有引用方。

## 运行与数据流

- **Pintia 页面：** `src/content/content.ts` 协调题集识别、页面消息和提取流程；`extraction/` 读取并归一化题目、提交记录和进度。结果提供给助手界面或导出功能。
- **AI 与答案：** `content/assistant/assistant-panel.ts` 编排助手界面；`content/assistant/assistant-answer-actions.ts` 负责提示词生成、AI 请求及回填操作；后台入口 `background/service-worker.ts` 将 AI 请求交给 `background/ai-request-service.ts`。`shared/answer-contract.ts` 校验答案；`content/answer/answer-runner.ts` 按题目 ID 定位页面控件，协调题型注入、验证并按用户操作保存；编程编辑器的焦点跟踪和逐字注入位于 `content/answer/programming-answer-injector.ts`。
- **弹窗与设置：** `popup/` 和 `settings/` 通过 Runtime 消息与后台通信；API Key 只保存在扩展本地配置中，不发送给页面脚本。
- **构建与验证：** 后台、内容脚本、弹窗和设置页是独立入口，构建后输出到 `dist/`。浏览器加载构建产物，不直接加载 `src/`；扩展 PR 由 [CI 工作流](../.github/workflows/ci.yml)运行测试、类型检查和构建。

## 必须维护的边界

- Runtime 消息、扩展存储、答案 JSON 和导出 JSON 都是接口；修改时搜索全部读写方并维护兼容性。
- 浏览器 API、网络响应、题目数据和 DOM 均是不可信输入；在边界校验并保留可诊断的失败原因。
- 权限最小化；不得读取隐藏答案、绕过登录或把题目、答案、密钥写入日志。
- 回填只按唯一 `problemId` 定位。外部请求、答案修改和保存必须保持清晰的用户触发边界。
- 目录职责和文件摆放遵循本项目既有上下文边界；开发、测试和发布流程见 [AGENTS](../AGENTS.md) 与[贡献指南](../CONTRIBUTING.md)。

## 修改入口

| 修改内容 | 主要入口 | 文档 |
| --- | --- | --- |
| 页面识别、题目提取与进度 | `src/content/content.ts`、`src/content/extraction/` | [题库导出契约](./question-export-contract.md)、[产品规格](./product-specification.md) |
| 助手面板和生成流程 | `src/content/assistant/`、`src/background/service-worker.ts` | [产品规格](./product-specification.md)、[答案契约](./answer-json-contract.md) |
| AI 配置和 Prompt | `src/shared/ai-config.ts`、`src/shared/prompt-builder.ts`、`src/background/service-worker.ts` | [答案契约](./answer-json-contract.md) |
| 答案校验、定位、回填与保存 | `src/shared/answer-contract.ts`、`src/content/answer/` | [答案契约](./answer-json-contract.md)、[回填设计](./answer-fill-design.md) |
| 弹窗、设置、构建入口 | `src/popup/`、`src/settings/`、`manifest.json`、`scripts/` | [贡献指南](../CONTRIBUTING.md) |

不要把本页当作实现细节清单；选择对应契约或设计文档即可，无需通读全部文档。
