# 第三方技能来源

| 技能 | 锁定版本 | 上游 | 许可 |
| --- | --- | --- | --- |
| spot-before-after-sketch | `d018100cf2d479b226f9514b685d9d8281645811` | [hopkinson/before-after-sketch](https://github.com/hopkinson/before-after-sketch) | [MIT](spot-before-after-sketch/LICENSE) |
| spot-ponytail、spot-ponytail-review | 插件 `5.4.0` | [DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail) · [npm](https://www.npmjs.com/package/@dietrichgebert/ponytail) | [MIT](spot-ponytail/LICENSE) |
| spot-diagnosing-bugs | `4ae2317ddb22b046e26455e4f9c9b3aaaf62212d` | [mattpocock/skills](https://github.com/mattpocock/skills) | [MIT](spot-diagnosing-bugs/LICENSE) |
| spot-grilling | `295a2de07ad67c3a37665d2784377a030dcffac4` | [mattpocock/skills](https://github.com/mattpocock/skills) | [MIT](spot-grilling/LICENSE) |
| spot-communicating-concisely | `952b150a16b9cf9c702022ea779bcc6750b0d48d` | [ganyuanran/aegis](https://github.com/ganyuanran/aegis) | [MIT](spot-communicating-concisely/LICENSE) |
| spot-verification-before-completion | `9473a5da7ccbdaf0ef60a3d4080a6ddfe1e4c8fc`（`v2.17.0`） | [ganyuanran/aegis](https://github.com/ganyuanran/aegis) | [MIT](spot-verification-before-completion/LICENSE) |
| spot-impeccable | `84135a5b29be4f4fe939fe72f95debf03b286ded`（`skill-v4.13.17`，引擎 0.1.52） | [pbakaus/impeccable](https://github.com/pbakaus/impeccable) | [Apache-2.0](spot-impeccable/LICENSE) |
| spot-design-taste-frontend | `f6b76575f949707b4e3c37cd86cb44b0b98643e8`（`v2.5.1`） | [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill) | [MIT](spot-design-taste-frontend/LICENSE) |

Spotter 本地修复了 Impeccable 的文件名处理、问答提交和快捷方式保护。Design Taste 2.5 自带 finish gate 与检查器，不再需要旧的共用预览服务适配。升级这些副本时需保留对应的行为和回归测试。

Design Taste 2.5 收窄为专业公司网站：旧的 Page/`--app` 双管线、`draw.mjs`、`inspect.mjs`、`lint.mjs` 全部移除，Dashboard 与 App Screen 改由 `spot-impeccable` 承接（`rules/AGENTS.md` 与 `skills/spot-plan` 已同步改写）。打包 29.7MB、安装后约 39MB，其中约 35MB 是 `assets/` 的图像与页面素材，随 npm 包一起分发。

Impeccable 4.10 已由上游吸收其中两项：Rust 检测器内置了同一套 JS 注释剥离，问答页改用 Host + Origin 白名单。Spotter 仍保留的适配是随包布局下的 `scripts/spot-pin.mjs`（快捷方式创建/撤销与自定义内容保护），以及 4.10 引擎未识别的 hooks 接线——本副本沿用 4.0.4 的 `hook*.mjs` 运行器，`reference/hooks.md` 因此保持该运行器的措辞而不随上游改写。引擎首次运行需联网下载到 `~/.impeccable/bin/`，按 `scripts/engine-checksums.txt` 校验；离线可用 `IMPECCABLE_BIN` 指定。升级时保留这两处适配并回放 pin/hooks 场景。

4.13.8 起上游把 Foundations 移出技能（本地剧本与命令元数据一并删除），随包副本跟随移除；`SKILL.md` 的 Utilities 段改写为本副本的 `spot-pin.mjs` 与 `hook-admin.mjs`。移植时按 Codex 变量渲染（`$` 命令前缀、Codex 提问措辞），删除 `<!-- rule -->` 标记、`<claude>` 区块和 `<codex>` 标签外壳。

升级到 4.13.17 时只合并 `SKILL.md` 与参考文件，`reference/hooks.md` 保持旧版措辞：上游新版描述 per-edit 扫描加 `Stop` 深度扫描两层规则，本副本仍用 4.0.4 的 `hook*.mjs` 运行器，尚不支持该分层。引擎校验和随之升到 0.1.52；hook 相关适配留到下次移植时一并处理。

Design Taste 2.5 的 `SKILL.md` 移除了上游的 `hooks:` 段：Spotter 不由技能注册 Claude `Stop` 钩子，命令里的 plugin 路径也不适用于随包布局；gate 仍通过 `scripts/gate.mjs` 手动调用。素材未做裁剪（照片库、kit 组件与 demo 页都在运行时被引用），改由测试守住体积上限。

Impeccable 另外适配了用户级安装：hook 和项目快捷方式可引用全局辅助文件，脚本执行仍保持业务项目工作目录，保留项目级安装路径优先和自定义内容保护。

Before After Sketch 保留生成好的 README 配图，重制工具留在上游。验证技能通过目标项目配置调用可选的 Aegis 工作区工具。Spotter 另在随包副本新增 `scripts/render.mjs` 与「按需出图（PNG）」段（按需把界面/流程草图渲染到 `~/.spotter/visuals/`，只留最近 20 张）；升级时保留这两处调整及该脚本、该段。

验证技能新增 `Evidence Display` 段：默认 3 行（你能看到画成极简草图、我跑了、遗留），命令与退出码只在失败、关键缺口、断言强度验证或高风险改动时展开，与 `rules/AGENTS.md`「证据展示」一致。升级时保留该段并同步两处措辞。

随包副本保留脚本、参考资料和许可，目录名和 `SKILL.md` 的 `name` 加 `spot-`。`spot-impeccable` 适配了辅助文件的安装路径，快捷方式由当前项目的已安装脚本管理，直接读取项目内的随包工作流。Ponytail 只打包两项技能，工作流和权限约束由 Spotter 规则提供。Git 来源用 `git ls-remote <上游地址> HEAD` 检查，Ponytail 用 `npm view @dietrichgebert/ponytail version`。
