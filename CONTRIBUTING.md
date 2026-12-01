# 贡献指南（Contributing）

欢迎提交 Issue 与 PR。本仓库采用零构建（zero-build）Node.js ESM 结构，运行与测试依赖 **Node.js 22+** 与 **Git**。

## 仓库结构

| 目录 / 文件 | 职责 |
| :--- | :--- |
| `rules/AGENTS.md` | 所有客户端共用的核心协作规范（回复风格、风险路径、三级验证、统一收尾）。 |
| `skills/spot-*/` | 对外注册的 11 个斜杠命令入口及其辅助脚本。 |
| `bundled-skills/` | 不在菜单注册的内部辅助能力（如诊断、草图、评审、前端规范）；来源与许可见 `bundled-skills/SOURCES.md`。 |
| `scripts/install*.mjs` | 全局与项目级安装、更新、卸载及中断恢复脚本。 |
| `scripts/spot-hint.mjs` | 本地文件膨胀与未审计阈值检查脚本（`npm run hint` / `pre-commit`）。 |
| `tests/` | `node --test` 自动化测试套件与 `workflow-replay.md` 人工回放用例。 |

## 运行测试

```bash
npm test
```

> 说明：部分全局安装、本地 HTTP 预览与 npm 隔离测试需要读写临时目录、本地回环端口或 `~/.npm` 缓存；若在受限沙盒中运行，请放开对应权限或单独运行单测。

## 修改规则与技能时的注意事项

1. **关注静态文案断言**：`tests/spotter.test.mjs` 对 `rules/AGENTS.md`、`skills/` 和 `bundled-skills/` 的关键约束词句有正则校验（如边界维度、草图格式、测试证据口径、`spot-audit --ux` 等）。调整规则或技能文案后，务必运行 `npm test` 确认未误删受检关键字。
2. **保持收尾流转一致**：涉及多步清单（`spot-audit`、`spot-refactor`、`spot-trace`）或审查收尾（`spot-review`）的改动，需同步核对 `rules/AGENTS.md` 与 `docs/WORKFLOW_SPEC.md` 中的【下一步操作】模板。
3. **验证行为变化**：修改工作流行为时，建议对照 `tests/workflow-replay.md` 走查关键对话分支。
