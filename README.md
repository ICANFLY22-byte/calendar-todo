# 待办清单（Calendar Todo）

一款参考语雀暗色月历风格的跨端待办清单应用，支持 **PC 端（Web / PWA 独立桌面窗口）** 与 **手机端（Android 原生 APK）** 实时云端同步。

## 核心功能

- **4 套精选皮肤与氛围感界面**
  - 内置 `极光暗夜`（默认）、`星云暮紫`、`静谧晨光`、`清风薄荷` 4 套皮肤，右上角调色盘一键切换。
  - **PC 端**：可折叠左侧仪表盘（本月完成率环形进度图 + `今日` / `高优先` / `重复项` 统计卡 + 当日聚焦快速记录），悬浮毛玻璃月历网格与动态色光弹窗；支持快捷键 `N` 新建、`T` 今天、`[` 上月、`]` 下月、`Esc` 关闭弹窗。
  - **手机端**：原生双页架构，底部毛玻璃导航栏一键切换 **「当日计划」**（单行周日历 + 大屏舒适任务卡 + 底部快输）与 **「全屏月历」**（每日直显迷你标题条，点击直达当天），彻底告别拥挤。
- **重复待办与优先级**
  - **重复待办**：支持每天、工作日（周一至周五）、每周、每月重复及可选截止日期，按日独立勾选完成，删除时可选「仅删当天」或「删除全部系列」。
  - **任务优先级**：支持高 / 中 / 低 / 无四档优先级，高优先级自动置顶显示，并支持快速筛选。
- **多端实时同步、隐私保护与远程升级**
  - 基于 **Supabase**（免费层）：邮箱密码登录 + PostgreSQL RLS 行级安全隔离 + Realtime 实时推送（并发竞态防护 + 稳定单条 WebSocket）。
  - Android 客户端启用固定正式签名密钥，内置远程版本检测与超时回退，后续发版自动弹窗提示**免卸载覆盖升级**。
  - 内置 **本地预览模式** 与全局错误边界保护；配置云端后支持一键将本地待办导入云端。

## 技术栈

- React 19 + TypeScript + Vite 6 + Tailwind CSS v4
- PWA (`vite-plugin-pwa`) — PC 浏览器一键安装为独立桌面应用
- Capacitor 7 — Android 原生工程壳（通过 GitHub Actions 云端自动编译 APK）
- Supabase — PostgreSQL + Auth + RLS + Realtime

---

## 本地运行

```bash
npm install
npm run dev
```

打开终端提示的地址即可进入**本地预览模式**（如需连接云端，可复制 `.env.example` 为 `.env.local` 并填入密钥，或在界面右上角「云同步设置」中直接粘贴）。

常用命令：

```bash
npm run typecheck   # TypeScript 类型检查
npm run test        # 运行单元测试 (Vitest)
npm run build       # 构建生产包 (dist/)
npm run cap:sync    # 构建并同步到 android/ 工程
```

---

## 第 1 步：配置免费 Supabase 云端同步

1. 打开 [Supabase](https://supabase.com/) 并免费创建一个新项目（记住数据库密码，区域选离你较近的如 Singapore/Tokyo）。
2. 在左侧菜单进入 **SQL Editor** → **New query**，将本项目的 [supabase/schema.sql](supabase/schema.sql) 全部复制进去并点击 **Run**。
   - 会自动创建 `public.todos` 表、索引、`updated_at` 触发器、RLS 数据隔离策略，并开启 `supabase_realtime` 实时同步。
3. 在左侧菜单进入 **Project Settings** → **API**，复制以下两个值：
   - **Project URL**（类似 `https://xxxx.supabase.co`）
   - **anon public key**（一段较长的 `eyJ...` 字符串）
4. （可选但推荐，锁定为个人私用）
   - 先用自己的邮箱在应用里注册并登录 1 次（如开启了邮箱验证，请先点击邮件链接完成验证，或在 Supabase **Authentication → Providers → Email** 关闭 *Confirm email*）。
   - 然后在 Supabase **Authentication → Providers → Email** 关闭 **Allow new users to sign up**，这样别人即使拿到地址也无法注册。

---

## 第 2 步：部署 PC 端（Web + PWA）

### 方式 A：GitHub Pages（推荐，免手机号验证）
本仓库已内置 `.github/workflows/deploy-pages.yml` 自动部署工作流：
1. 推送代码到 GitHub 仓库（免费账号需设为 Public 仓库）。
2. 在 GitHub 仓库 **Settings → Pages** 中将 Build and deployment Source 设为 **GitHub Actions**。
3. 在 **Settings → Secrets and variables → Actions** 中添加：
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. 触发 **Deploy to GitHub Pages** 工作流后，访问 `https://<你的用户名>.github.io/<仓库名>/` 即可；用 Chrome / Edge 点击地址栏右侧 **「安装应用」** 可固定到桌面。

### 方式 B：Vercel（备选）
1. 将本项目推送到你的 GitHub 仓库。
2. 登录 [Vercel](https://vercel.com/) → **Add New Project** → 选择该仓库。
3. 在 **Environment Variables** 中添加两个变量：
   - `VITE_SUPABASE_URL` = 你的 Project URL
   - `VITE_SUPABASE_ANON_KEY` = 你的 anon public key
4. 点击 **Deploy**。
5. 部署完成后，用 Chrome / Edge 打开你的 Vercel 网址，点击地址栏右侧的 **「安装应用」** 图标，即可将它固定到 PC 桌面/任务栏，像独立软件一样无地址栏运行！

---

## 第 3 步：获取 Android 原生 APK（GitHub 云端自动编译）

本仓库已内置完整的 `android/` Capacitor 工程与 GitHub Actions 工作流（`.github/workflows/build-android-apk.yml`），**无需在本地安装几 GB 的 Android Studio / SDK**。

1. 推送代码到 GitHub 仓库的 `main` 或 `master` 分支。
2. （推荐）在 GitHub 仓库 **Settings → Secrets and variables → Actions** 中添加同样的两个 Secret：
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   > 如果不想在 GitHub Secrets 预置也没关系：APK 安装到手机后，直接点击右上角「云同步设置」手动粘贴 URL 和 Anon Key 同样可永久生效！
3. 进入 GitHub 仓库的 **Actions** 页面，等待 **Build Android APK** 工作流运行完成（首次约 3–5 分钟）。
4. 配置了正式签名密钥后，直接从仓库 **Releases → `latest`** 下载 `daiban-todo.apk`（或带版本号的 `daiban-todo-v<version>.apk`）发送到手机安装即可（支持后续免卸载覆盖升级）。若未配置签名密钥，CI 仅将未签名的 debug APK 保存为 Actions Artifact，不会覆盖 `latest` Release。

---

## 如何发布新版本（远程升级）

手机端内置远程版本检查（启动后自动静默检查，设置页也支持手动点击「检查更新」）；PC/网页端 PWA 使用无感提示刷新机制。后续每次发版同步更新以下三个文件：

1. [public/version.json](public/version.json)：
   - `version`：递增版本号（如 `"1.9.1"`）
   - `versionCode`：递增整数（如 `12`，**每次发版必须比上一版大**）
   - `downloadUrl`：指向带版本号的 APK（如 `.../releases/download/latest/daiban-todo-v1.9.1.apk`）
   - `releaseNotes`：填写本次更新说明
2. [package.json](package.json) 中的 `version` 与 [vitest.config.ts](vitest.config.ts) 中的 `__APP_VERSION__` / `__APP_VERSION_CODE__`。
3. 将代码推送到 `main` 分支：
   - **Android 端**：`build-android-apk.yml` 先使用固定签名密钥构建 Release APK，上传带版本号与兼容名两个 APK 到 `latest` Release，再更新 `release-manifest` 分支并自动触发 GitHub Pages 刷新。
   - **PC / 网页端**：`deploy-pages.yml` 自动部署更新并同步 `release-manifest` 中的 `version.json`，确保线上版本清单不会早于 APK 发布。

> 本地签名密钥备份位于 `android-release.keystore`（已加入 `.gitignore`，请勿提交到公开仓库，并妥善保存）。

---

## 目录结构

```text
.
├── .github/workflows/
│   ├── build-android-apk.yml                # GitHub 云端自动打包并原子发布 APK
│   └── deploy-pages.yml                     # GitHub Pages 自动部署与版本清单同步
├── android/                                 # Capacitor Android 原生工程
├── public/                                  # 图标、version.json 与 PWA 静态资源
├── src/
│   ├── components/                          # 月历、移动端面板、弹窗、登录页、云设置
│   ├── hooks/                               # useTheme / useAuth / useTodos / useAppUpdate / useIsMobile
│   ├── lib/                                 # 日期工具 / 重复规则 / Supabase / 数据仓库 / pwaUpdate
│   ├── types/                               # 类型与 5 色主题样式令牌
│   ├── App.tsx
│   ├── index.css
│   └── main.tsx
├── supabase/schema.sql                      # 一键建表 + RLS + Realtime SQL
├── capacitor.config.ts
├── vercel.json
└── vite.config.ts
```
