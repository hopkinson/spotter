<div align="center">
  <img src="assets/logo.svg" width="120" alt="Spotter logo" />
  <h1>Spotter</h1>
  <p><b>查得清全景，控得住风险，交得出证据。</b></p>
  <p>全景走查 · 只读诊断 · 知识图谱 · 风险分级工作流 · 独立审查与审计 · 经验沉淀</p>
  <p>中文 · <a href="README_EN.md">English</a></p>
  <p>
    <img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT" />
    <img src="https://img.shields.io/badge/node-%E2%89%A522-339933" alt="Node 22+" />
    <img src="https://img.shields.io/badge/Codex%20%7C%20Claude%20Code%20%7C%20Antigravity%20%7C%20Pi-supported-8A2BE2" alt="Supported assistants" />
    <img src="https://img.shields.io/badge/commands-11-orange" alt="11 commands" />
  </p>
</div>

## 为什么需要 Spotter？

> **AI 编程最大的痛点不是写不出代码，而是「代码黑盒与失控」**：传统 AI 回复冗长啰嗦、废话多，且未经确认就乱改代码，导致项目如同黑盒，久而久之无人敢动。

Spotter 为 AI 助手注入了三大核心防线，拒绝客套与黑盒：

1. **默认极简交互（Concise Mode）**：首句直接给结论，严禁“好的/很高兴为您解答”等口水话，杜绝多层嵌套列表，尽量一屏读完；只有你说「展开」才补细节。
2. **按风险确认，先看清再动手**：明确、局部、可逆的轻量改动直接修改并验证；中风险改动先展示草图与最小方案，确认一次再开工；涉及权限、金额、日期口径、持久化、迁移或跨模块写入等高风险改动，分别确认需求和实现后再开工。
3. **真实证据闭环**：按「项目测试 → 类型检查/生产构建 → 零依赖临时探针」三级阶梯验证，必须拿到终端 exit code 0 的真实凭据交付；功能、Bug 与重构完成后自动推荐 `/spot-review` 把关（`[Blocker]` 阻断，`[Nit]` 一键修），绝不口头声明“改好了”。

### 核心能力亮点

- **全链路工作流闭环**：`/spot-plan` / `/spot-bug`（含**固定 6 维边界核对**与直白标签回归清单）→ 终端实测验证 → `/spot-review` 分级审查 → `/spot-release` 多适配器发布（支持 GitHub Actions、原生 Git 与 npm）。
- **真图形前后对照草图**：流程/状态对比直接输出 `mermaid` 流程图（含异常拦截分支），页面布局用无右侧竖线的极简线框 + `[+]`/`[-]`/`[~]` 变化标记，告别肉眼找茬和中文错位。
- **Bug 诊断防盲猜熔断**：多假设排查防锚定，连续 2 次定位失败自动插入 `[DEBUG-xxx]` 临时探针（用完即删），连续 3 次未果建议清空上下文，并反向扫同类调用方与对称路径。
- **个人视角 Git 周报**：`/spot-weekly` 自动按当前 Git 作者过滤提交，排除协作者噪音，聚合成「进展 + 卡点 + 计划」草稿，告别 commit 流水账。
- **本地膨胀与审计阈值巡检**：支持 `npm run hint` 或 `npm run hook:install` 挂载 `pre-commit` 检查，感知单文件 >300 行膨胀与累计提交/改动量（≥10 提交或 +500 行）并提示重构或审计。

### 典型交互：订单列表增加「导出 CSV」（高风险两次确认，`/spot-plan`）

1. **你发令**：
   ```text
   /spot-plan 给订单列表加个「导出 CSV」按钮，支持按当前筛选条件导出
   ```

2. **AI 只读核查，先出改前改后草图与 6 维边界**（绝不擅改业务代码）：
   ```text
   ── 改前 ─────────────────────────────────────
   订单管理  [搜索订单号...]  [状态: 全部 ▾]  [+ 新建订单]
   订单号    客户      金额      状态      操作
   #10042    Acme      ¥1,200    已支付    查看

   ── 改后（建议）──────────────────────────────
   订单管理  [搜索订单号...]  [状态: 全部 ▾]  [+ 导出 CSV]  [+ 新建订单]
   订单号    客户      金额      状态      操作
   #10042    Acme      ¥1,200    已支付    查看
   状态：无权限置灰 ｜ 导出中按钮禁用防连点 ｜ 无匹配时提示「暂无可导出数据」
   ```

   ```text
   固定 6 维边界核对：
   - 输入与数据：沿用列表筛选条件；空结果不生成空文件，直接提示
   - 状态与交互：导出中禁用按钮防连点；接口失败恢复按钮并报错
   - 调用方与兼容：复用现有查询参数，不影响列表分页接口
   - 权限与风控：服务端补齐导出权限与租户隔离校验，越权返回 403
   - 外部依赖与环境：不涉及（纯本地查询与 CSV 响应流生成）
   - 资源与规模：限制单次导出上限或流式输出，避免大数据量内存溢出
   ```

   第 1 次确认需求后（回复「确认需求」），AI 再给出最小核心 diff 与直白标签验证清单（回复「开工」）：
   ```text
   - [正常] 有权限按筛选条件点导出 → 下载仅含当前租户匹配订单的 CSV
   - [无权限] 无导出权限或跨租户请求导出接口 → 拦截返回 403，不返回数据
   - [连点] 导出请求未完成前连续点击 → 仅触发 1 次请求，完成后恢复可点
   - [空列表] 筛选结果为空时点导出 → 提示「暂无可导出数据」，不下载空文件
   ```

3. **确认后实施**：AI 落码并跑通上述回归测试，附终端 `exit code 0` 凭证交付，自动推荐 `/spot-review` 独立把关。

此例涉及数据导出与权限边界，按两次确认处理；日常局部文案或样式微调走轻量路径即可直接修改验证，常规无高危因素的功能则在 `/spot-plan` 下一次确认开工。想看 Bug 排查、只读走查、发布跟踪、周报等更多完整对话例子，见 [工作流全景规范](docs/WORKFLOW_SPEC.md)。

## 快速开始

个人跨项目共用可安装到全局（Codex / Claude Code / Antigravity / Pi）。需要 Node.js 22+ 和 Git；以下命令可从任意目录运行，无需克隆仓库。公共规则和工具统一更新，项目只保留业务要求。详见[全局安装与旧项目迁移](INSTALL.md)。

```bash
# 按使用的客户端选择一条；也可同时指定多个客户端
npx --yes --allow-git=root github:hopkinson/spotter codex --global
npx --yes --allow-git=root github:hopkinson/spotter claude-code --global
npx --yes --allow-git=root github:hopkinson/spotter antigravity-cli --global
npx --yes --allow-git=root github:hopkinson/spotter pi --global
# 后续统一更新
npx --yes --allow-git=root github:hopkinson/spotter --global
```

Codex 与 Antigravity 共用一份工具文件（Antigravity 通过原生 `skills.json` 发现清单接入），Claude Code 使用独立副本。再次运行可追加客户端；如需切换已安装的客户端集合，使用 `--global --replace-tools`。全局安装不会修改业务项目，也不自动接管未受管文件；详见[全局安装与旧项目迁移](INSTALL.md)。

在目标项目根目录按客户端运行（依赖 Node 22+ / Git）：

```bash
# Codex（重启后使用 $spot-plan）
npx --yes --allow-git=root github:hopkinson/spotter codex

# Claude Code / Antigravity CLI（重启后使用 /spot-plan）
npx --yes --allow-git=root github:hopkinson/spotter claude-code
npx --yes --allow-git=root github:hopkinson/spotter antigravity-cli

# Pi（重启后使用 /skill:spot-plan）
npx --yes --allow-git=root github:hopkinson/spotter pi
```

安装后开新会话，确认 `spot-plan` 等入口可见，并请助手核对公共规则和内部辅助文件是否实际加载。入口可见不代表规则已加载。

## 场景与命令速查

> 注：Codex 环境使用 `$` 前缀（如 `$spot-plan`），Pi 环境使用 `/skill:` 前缀（如 `/skill:spot-plan`）。

> [!TIP]
> **更多实战示例与完整流转**：[工作流全景规范（WORKFLOW_SPEC.md）](docs/WORKFLOW_SPEC.md) 收录了 **11 个命令的端到端真实对话示例**（含输入指令、改前改后草图与交付凭据），以及风险分级状态机、三级证据阶梯和统一收尾规则。

| 你想做什么（日常说法） | 对应命令 | 核心交付物（看得到的凭据） |
| :--- | :--- | :--- |
| 加个导出功能 | [`/spot-plan`](skills/spot-plan/SKILL.md) | **改前改后草图** + 拟议核心 diff，确认后开工 |
| 修一下登录超时 | [`/spot-bug`](skills/spot-bug/SKILL.md) | **复现调用链路** + 单点失败回归用例与修复 diff |
| 理一下这个功能 | [`/spot-trace`](skills/spot-trace/SKILL.md) | **交互状态流图** + 精确代码符号清单（只读） |
| 帮我看看改动 | [`/spot-review`](skills/spot-review/SKILL.md) | **`[Blocker]` / `[Nit]` 清单**，指出冗余及最小修复建议（只读） |
| 阶段风险审计 | [`/spot-audit`](skills/spot-audit/SKILL.md) | **隐性漏洞与测试缺口排查**（只读） |
| 代码体检 / 闲置清理 | [`/spot-refactor`](skills/spot-refactor/SKILL.md) | **结构重构、目录归位与闲置清理清单** + 守护测试断言 |
| 准备发布 / 部署 | [`/spot-release`](skills/spot-release/SKILL.md) | **预检凭证**，授权后按 GitHub Actions / 原生 Git / npm 发布并盯状态 |
| 建个代码图谱 | [`/spot-graph`](skills/spot-graph/SKILL.md) | **增量知识图谱**，提交后自动刷新 |
| 沉淀开发经验 | [`/spot-learn`](skills/spot-learn/SKILL.md) | **可复用规则草案**，确认后写入项目规则或全局偏好 |
| 写本周周报 | [`/spot-weekly`](skills/spot-weekly/SKILL.md) | **进度周报草稿**，按自然周或 `--limit` 天数汇总 Git 进展 |
| 升级随包技能 | [`/spot-update`](skills/spot-update/SKILL.md) | **上游版本与许可检查**，确认后升级 |

## 更新与移除

按安装方式选择命令；全局操作加 `--global`，项目操作在目标项目根目录执行。

更新已安装的工具：

```bash
# 全局安装
npx --yes --allow-git=root github:hopkinson/spotter --global
# 项目安装
npx --yes --allow-git=root github:hopkinson/spotter
```

移除前先关闭手动启用的图谱刷新、前端 hook 或快捷方式，再运行：

```bash
# 全局安装
npx --yes --allow-git=root github:hopkinson/spotter --global --remove
# 项目安装
npx --yes --allow-git=root github:hopkinson/spotter --remove
```

移除命令仅清理对应安装记录中的工具和规则标记段，保留个人规则正文及项目数据。全局安装不会自动移除旧项目副本；迁移需逐项目核对。指定版本、处理冲突和中断恢复见 [安装说明](INSTALL.md)。

## 参与贡献

欢迎提 Issue 和 PR。`npm test` 检查打包与安装脚本，可用 [工作流回放案例](tests/workflow-replay.md) 检查助手行为。

Spotter 是助手加载的协作规则与工具，执行效果取决于助手是否加载并遵守它们。缺少测试、构建或浏览器条件时，应明确报告验证缺口，不能把未验证的结果说成通过。

## 许可与第三方来源

本项目使用 [MIT 许可证](LICENSE)。`bundled-skills/` 中的第三方技能保留各自原许可，来源和版本见 [第三方技能来源](bundled-skills/SOURCES.md)。
