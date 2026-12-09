# Git 上手指南(组员版)

> 面向第一次协作的新组员。读这一篇就能开始干活:配置 → 拿代码 → 日常循环 →
> 出问题怎么救。提交信息规范、入库红线与仓库《代码与提交规范》一致。

---

## 0. 一次性配置(装好 Git 后只做一次)

```bash
git config --global user.name  "你的名字"        # 署名,会用在你所有提交上
git config --global user.email "你的邮箱"        # 建议用注册 GitHub 的邮箱
```

验证:`git config --global --list`

## 1. 拿到代码

```bash
# 第一次:克隆到本地
git clone --branch feature_chen https://github.com/aaf12329/wheerchair_mediapipe.git
cd wheerchair_mediapipe

# 以后每次开始干活前:拉取最新代码
git pull
```

## 2. 分支规则 ★(本仓库约定)

| 分支 | 谁用 | 规则 |
|---|---|---|
| `main` | 两条开发线的集成分支 | 由仓库所有者维护和合并 |
| `feature_chen` | Chen 开发主线，含小程序、服务和 STM32 工程 | 推送由仓库所有者执行 |
| `feature_huang` | 初建开发分支，含连续驾驶、倒车与急停 | 推送由仓库所有者执行 |

```bash
# 切到 Chen 开发分支
git switch feature_chen

# 看看当前在哪个分支、本地有哪些分支
git branch -a
```

早期的 `huang` 和 `chen` 见[原仓库分支记录](PROJECT.md#原仓库分支--original-repository-branches)。

## 3. 日常循环(每天就是这一套)

```bash
git status                    # ① 看改了什么(红=未跟踪/删除,绿=待提交)
git add 文件名                 # ② 挑要提交的文件(add . = 全部,慎用)
git commit                    # ③ 提交(信息怎么写见第 4 节)
git pull                      # ④ 拉别人的更新(在 main 上时尤其重要)
```

建议**小步提交**:一个逻辑单元一次 commit,别攒三天一起提。

### 所有者推送

先用 `git remote -v` 和 `git status --short --branch` 确认 fork 和当前分支。从上面的克隆命令取得仓库时，`origin` 指向 fork。如果本地把 fork 命名为 `fork`，用对应的远程名。

```bash
git push origin feature_chen:feature_chen
```

该命令将本地 `feature_chen` 的提交更新到 fork 的同名分支。未提交的文件改动仍保留在本地。

## 4. 提交信息怎么写 ★(中英双语,本仓库格式)

一行说清"做了什么",中文在前,`CH:`/`EN:` 各一行:

```text
CH:新增串口输出层与美化界面(默认模拟模式),README 同步更新
EN:Add serial output layer and restyled UI (simulated by default); README updated accordingly
```

标题 ≤ 72 字符;细节(怎么验证的、影响哪些文档)放正文空行之后。

## 5. 红线:这些东西永远不要 `git add`

- 密钥、API key、`.env` 等凭据文件
- `myvenv/` 等虚拟环境目录(已被 .gitignore 挡住,别硬塞)
- `__pycache__/` 等缓存与生成物
- 大体积原始数据、视频和训练中间产物。仓库已有的 `.task` 模型和 `models/gesture_best.onnx` 随源码管理。
- `deploy/settings.local.json` 和启动器生成的小程序本地配置

> 不确定要不要提交?看 `.gitignore`,或者直接问。

## 6. 出问题了怎么救

```bash
# 改乱了工作区,想丢弃某个文件的未提交修改(不可恢复,慎用)
git restore 文件名

# commit 完发现少加/多加了东西,想撤回最近一次提交(改动保留在工作区)
git reset --soft HEAD~1

# 看提交历史(图形化分支线)
git log --oneline --graph --all -15

# 远程有新提交时先获取更新并解决冲突，再按上节推送
git pull

# 拉取时提示冲突:打开冲突文件,找 <<<<<<< 标记,手动改完保留正确内容后
git add 文件名
git commit
```

> 冲突不可怕:它只是"两个人改了同一处"。改不动就 `git merge --abort` 退出合并,
> 到群里喊人。

## 7. 速查表

| 想做什么 | 命令 |
|---|---|
| 看当前状态 | `git status` |
| 看改动内容 | `git diff` / `git diff --staged` |
| 看历史 | `git log --oneline --graph --all -15` |
| 切分支 | `git switch 分支名` |
| 新建并切换 | `git switch -c 新分支名` |
| 查看远程地址与上游分支 | `git remote -v` / `git branch -vv` |
| 推送 Chen 开发分支（所有者） | `git push origin feature_chen:feature_chen`（确认 `origin` 指向 fork） |
| 撤销最近一次 commit(保留改动) | `git reset --soft HEAD~1` |
| 丢弃某文件未提交的改动 | `git restore 文件名` |
