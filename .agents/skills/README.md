# 本仓库的 Agent Skills

本仓库提供以下 Agent Skill，可由支持 Agent Skills 的 coding agent 安装和使用：

- [Pintia 题库转复习 Markdown](./pintia-review-markdown/SKILL.md)：将 Pintia 题库 JSON 整理为可阅读、可复习的 Markdown；可选合并「我的答案」和平台判定状态。
- [通用题库 JSON 转换](./quynj-question-bank-converter/SKILL.md)：将 Markdown、纯文本、HTML 或 PDF 文本等文档转换为通用题库/答案 JSON，供[在线静态刷题室](https://quynj.github.io/practice/)导入和练习。

## 安装

将 `<skill-name>` 替换为上方 Skill 的目录名：

```bash
npx skills add https://github.com/quynj/pintia-answer-extension/ --skill <skill-name> -y
```
