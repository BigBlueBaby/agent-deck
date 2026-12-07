# AgentDeck 错题本与自进化记录（LESSONS.md）

> 本文件专门记录真实发生过的三类问题：**修完又返工的、不该引入/不该合并的、验证不够扎实的**。  
> 写代码、审社区 PR、执行发版前，均须先快速扫一遍本清单，避免在不同会话里反复踩同一个坑。

## 转正机制（`Seen 3×` 规则）

- 每次发生返工、线上事故或审出典型问题，在下方新增一条记录并标 `Seen 1× (YYYY-MM-DD)`；若同类问题在不同日期再次出现，累加计数 `Seen 2×`、`Seen 3×`。
- **一旦任意条目达到 `Seen 3×`**，必须从错题本升格为：
  1. [AGENTS.md](AGENTS.md) 中的永久硬规范，**或**
  2. `scripts/smoke-test.mjs` / `scripts/ui-e2e-test.mjs` / `.github/workflows/ci.yml` 中的自动化拦截测试，用程序替代人脑记忆。

---

## 历史真实教训清单

### L-001 · Windows 运行态严禁对插件顶层目录做 `fs.renameSync` 整目录替换
- **频次**：`Seen 1× (2026-12-02)` · **修复提交**：`cf580af`
- **事故经过**：`v2.3.0 → v2.4.0` 真机一键自更新在 Windows 上报错「升级文件写入失败」。取证发现下载、校验、解压和备份全部成功，唯独最后对 `src/`、`dist/` 等顶层目录执行 `fs.renameSync` 时，因宿主文件监视器握着目录句柄触发 `EPERM`。
- **正确做法（Done right）**：升级覆盖必须采用「文件级全量备份 → 逐文件复制写入（遇 `EBUSY`/`EPERM`/`EACCES` 短暂退避重试）→ 仅删除已废弃旧文件 → 失败逐文件完整回滚」，并保留 `smoke-test.mjs` 中的真实 Windows 目录占锁回归测试。

### L-002 · 严禁拿 E2E 回归测试的 1x 脏数据截图当 README 配图
- **频次**：`Seen 1× (2026-12-07)` · **修复提交**：`519ad85`
- **事故经过**：旧版 README 直接复用 `ui-e2e-test.mjs` 截图，出现 `1440×900` 1x 模糊、旧版本号 `v2.2.0`、设置页滚偏截断顶部核心卡片、角落叠 4 条测试 Toast、虚构未发布功能、以及英文 README 混用中文截图等问题。
- **正确做法（Done right）**：测试截图与展示截图严格分离；凡更新 README 界面图，必须运行 `npm run capture:readme` 以 **2x Retina + 精致展示框** 分别生成纯中文（`docs/screenshots/`）与纯英文（`docs/screenshots/en/`）两套纯净截图，并逐张目视审验。

### L-003 · GitHub 同名覆盖图片必撞 CDN / 浏览器缓存，必须带版本参数并线上实访
- **频次**：`Seen 1× (2026-12-07)` · **修复提交**：`466c12c`
- **事故经过**：更新同名 `docs/screenshots/*.png` 推送后，访客立即打开 GitHub 主页时部分图片仍命中 5 分钟 CDN/浏览器缓存显示旧图。
- **正确做法（Done right）**：`README.md`、`README.en.md` 与外部宣传帖引用图片必须带 `?v=<当前版本号>` 防缓存参数；推送后必须用真实浏览器实访线上中英文主页逐图确认加载最新图，不得只看本地文件或 CI。

### L-004 · 升级包新增顶层文件前必须核对上一版本的 `RELEASE_ENTRIES` 兼容白名单
- **频次**：`Seen 1× (2026-12-07)` · **修复提交**：`519ad85`
- **事故经过**：将 `README.zh-CN.md` 改为 `README.en.md` 时，如直接把 `README.en.md` 打进升级包，已安装 `v2.4.1` 的旧版更新器因白名单不认识该顶层文件会直接拒收升级包。
- **正确做法（Done right）**：`scripts/pack-release.mjs` 只打包插件运行必需文件；若未来确需新增顶层目录/文件，必须先发一版扩展 `src/core/updater.mjs` 白名单过渡，再在下一版打包该顶层项。

### L-005 · 开源仓库代码与注释严禁泄露个人真实姓名或私密路径
- **频次**：`Seen 1× (2026-12-07)` · **修复提交**：`cef883d`
- **事故经过**：AI 编写注释时受全局个人规范影响，在开源源码中写入了个人真实姓名 `@author` 注释。
- **正确做法（Done right）**：本仓库开源代码注释统一署名 `@author BigBlueBaby & AgentDeck Contributors`，Git 局部身份保持 `BigBlueBaby`；每次发版提交前执行仓库隐私扫描，确保零真实姓名、零本机绝对路径、零密钥。

### L-006 · SQLite 历史迁移表禁止按可能为 `NULL` 的 `id` 排序，缺失额度严禁造假 `0%`
- **频次**：`Seen 1× (2026-12-02)` · **修复提交**：`8f61983`
- **事故经过**：从旧表迁移的 `usage_ledger` 记录 `id IS NULL`，导致「最近轮次」倒序错乱；同时 `COALESCE(..., 0)` 把未采集到的 `5h/7d` 额度虚构成 `0%`，造成账本与工单明细不一致。
- **正确做法（Done right）**：统一按 `ORDER BY created_at DESC, rowid DESC` 排序；未观测额度保持 `null`（界面显示 `—`），且执行器、遥测、数据库与检查器四处口径严格一致。

### L-007 · macOS 临时目录 `/var` 指向 `/private/var`，测试路径比对须用 `fs.realpathSync`
- **频次**：`Seen 1× (2026-12-07)` · **发现渠道**：三平台 CI 矩阵首次运行 `macos-latest`
- **事故经过**：`smoke-test.mjs` 模拟自更新写盘失败时，用未 `realpath` 的 `os.tmpdir()` 路径比对 `updater.mjs` 内部已 `realpathSync` 的目标路径，在 macOS 上因 `/var → /private/var` 软链接不相等导致故障注入未命中。
- **正确做法（Done right）**：任何基于 `os.tmpdir()` 的跨平台路径断言或桩函数匹配，统一先做 `fs.realpathSync` 归一化，并通过 GitHub Actions 三平台 CI 矩阵持续守门。
