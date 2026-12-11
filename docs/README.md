# 开发文档索引

按任务阅读对应文档即可，不要把整个文档集作为每次修改的必读材料。实现行为与文档不符时，先核实代码，再修正文档。

| 任务 | 必读/权威文档 |
| --- | --- |
| 了解扩展模块、运行上下文或修改入口 | [项目导览](./project-guide.md) |
| 改变用户可见行为 | [产品规格](./product-specification.md)，并更新根目录 [README](../README.md) |
| 改变答案 JSON 字段或校验 | [答案契约](./answer-json-contract.md) |
| 改变题库/作业导出或 Pintia 题目清洗 | [导出契约](./question-export-contract.md)、[清洗规则](./pintia-question-cleaning-rules.md) |
| 改变答案定位、注入或保存 | [回填设计](./answer-fill-design.md) |
| 修改刷题室 | [刷题室 README](../practice-room/README.md)、[刷题室 Agent 约定](../practice-room/AGENTS.md)、[刷题室 SDD](../practice-room/docs/SDD.md) |
| 贡献、验证或发布代码 | [贡献指南](../CONTRIBUTING.md) |

## 文档职责

- `README.md`：面向使用者的教程与操作指南。
- `product-specification.md`：扩展需求和可验收的用户行为。
- `project-guide.md`：扩展架构、数据流和代码入口。
- `*-contract.md`：跨模块、导入导出的稳定格式。
- `*-design.md`：需要说明的关键流程与安全约束。
- `practice-room/docs/SDD.md`：独立刷题室的行为、架构和数据约束。

同一事实只维护一份权威说明；新增文档前先判断能否扩展现有文档。Agent 规则集中在根目录 `AGENTS.md` 和 `practice-room/AGENTS.md`。
