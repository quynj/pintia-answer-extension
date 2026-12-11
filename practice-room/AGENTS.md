# 刷题室 Agent 约定

- 本目录是独立的 Vue 3 + TypeScript + Vite 静态应用。按任务阅读 [README](./README.md)、[SDD](./docs/SDD.md) 和相关源码，不要默认读取全部文档。
- 页面组合放在 `src/App.vue`；功能代码放在 `src/features/<feature>/`；跨功能领域逻辑才放在 `features/common/`。视图不重复实现数据解析或合并。
- 不新增服务端、同步或持久化行为，除非需求明确要求并更新隐私说明与 SDD。导入答案不等同权威标准答案，代码答案不执行。
- 数据、渲染、安全边界改动时更新 SDD；用户操作改动同步 README。测试和类型检查在本目录运行 `npm test`、`npm run typecheck`、`npm run build`。
- 保留已有工作区改动；除非用户明确要求，不创建提交。
