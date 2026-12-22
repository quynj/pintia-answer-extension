# 刷题室通用 JSON Plugin

本目录对外提供一个 Agent Skill，用于把 Markdown、纯文本、HTML 或其他可读文档整理成刷题室通用题库/答案 JSON。

## Skill

- [quynj-question-bank-converter](./skills/quynj-question-bank-converter/SKILL.md)：按通用 JSON 契约提取题目、答案、分类、图片和来源链接。

从 GitHub 仓库安装：

```bash
npx skills add https://github.com/quynj/pintia-answer-extension --skill quynj-question-bank-converter --full-depth --agent '*' --yes
```

安装时应保留 `skills/quynj-question-bank-converter/` 的完整目录。Skill 的契约说明和模板均放在该目录内，可独立使用。

## 使用方式

1. 将用户提供的文档或文件交给 Agent。
2. 明确要求“整理成通用题库 JSON”“整理成答案 JSON”或“生成混合 JSON”。
3. Agent 读取 Skill 的契约参考，提取内容并在输出前校验。

Skill 不会从题意、题目顺序或其他题目的答案推断缺失答案，也不会访问隐藏答案或执行代码。
