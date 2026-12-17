# 贡献指南

本文是贡献者的操作流程；项目规则见 [AGENTS.md](./AGENTS.md)，开发文档按[索引](./docs/README.md)选择性查阅。仓库包含扩展和独立刷题室，运行命令必须在对应目录执行。

## 开始工作

1. Fork 仓库并克隆自己的副本，配置 `origin` 指向 Fork、`upstream` 指向 `quynj/pintia-answer-extension`。
2. 了解改动范围：用户操作读 [README](./README.md)；扩展按需读需求/契约；刷题室改动读其 [README](./practice-room/README.md)、[Agent 约定](./practice-room/AGENTS.md) 和 [SDD](./practice-room/docs/SDD.md)。
3. 从最新 `main` 创建描述任务的分支，不直接在 `main` 上开发：

   ```bash
   git fetch upstream
   git switch main
   git pull --ff-only upstream main
   git push origin main
   git switch -c feat/short-description
   ```

   按改动使用 `feat/`、`fix/`、`docs/` 或 `chore/` 前缀。较大的行为变化建议先确认 Issue 范围。

## 修改与验证

保持改动聚焦。发现消息、存储、权限、答案或导出格式变化时，检查所有读写方、相关测试和权威文档；不要提交密钥、题库、答案或无关构建产物。

| 改动 | 在哪里运行 |
| --- | --- |
| 扩展源码 | 仓库根目录：`npm test`、`npm run typecheck`、`npm run build`、`git diff --check` |
| 刷题室 | `practice-room/`：`npm test`、`npm run typecheck`、`npm run build`；根目录运行 `git diff --check` |
| 仅文档 | 仓库根目录运行 `git diff --check` |

扩展 PR 对 `src/`、`tests/`、构建脚本或清单的改动会由 [Extension checks](./.github/workflows/ci.yml) 自动运行测试、类型检查和构建。扩展代码变更还需在 Chrome/Edge 验证相关页面。PR 中只报告实际完成的检查和手动验证。

## 提交 Pull Request

推送工作分支并向上游 `main` 创建 PR。说明改动目的、行为/数据兼容性、实际运行的检查及相关 Issue；界面变化可附截图。根据 CI 与审查意见在同一分支更新。

扩展源码或构建产物变更需递增 `manifest.json` 版本，并在 `CHANGELOG.md` 添加中英文说明。合并后 Release 工作流负责构建和发布。刷题室在其相关改动合并到 `main` 后构建，并同步到 `quynj.github.io` 仓库的 `practice/` 目录。

coding agent 未获明确授权时不得创建提交或推送。不要绕过失败检查或审查要求。
