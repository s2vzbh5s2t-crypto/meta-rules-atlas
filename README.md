# Meta Rules Atlas · 规则集合图鉴

面向 [MetaCubeX/meta-rules-dat](https://github.com/MetaCubeX/meta-rules-dat) 的静态 Web 应用：用中文界面浏览、筛选、对比全部 GeoSite / GeoIP / ASN 规则集合，并在浏览器内直接验证某个域名、IP / CIDR 网段或 ASN 是否被任意集合收录。

技术栈：React 18 + TypeScript + Vite + Semi Design（`@douyinfe/semi-ui` + `@douyinfe/semi-icons`），产物为纯静态站点，可零配置部署到 **Cloudflare Pages** 或 **Cloudflare Workers（静态资源）**，不需要任何 Node 后端。

## 功能

- **总览 `/`**：快照统计（集合数、规则条数、体积与压缩后体积）、GeoSite / GeoIP / ASN 分类概览、热门集合、更新信息与快捷验证入口。
- **集合浏览 `/collections`**：
  - GeoSite / GeoIP / ASN 三个标签页；ASN 目录（8.4 万条）在切换到该标签时才懒加载。
  - 关键词搜索（名称、中文说明、`@属性`）、版本（完整版 / Lite）、分组、属性、最少规则数、排序方式筛选，全部同步到 URL 查询参数。
  - 点击任意集合打开详情抽屉（`?c=<集合 id>`，可分享、可刷新，按 `Esc` 或点击遮罩关闭）：规模统计、中英文说明、原始链接（GitHub Raw / jsDelivr）、YAML 配置片段、规则预览、同组相关集合。
- **包含验证 `/check`**：
  - 域名：按 mihomo 语义匹配 GeoSite —— 普通行精确匹配，`+.domain` 匹配自身及全部子域；同一集合内精确命中优先于通配。
  - IP / CIDR：同时在 GeoIP 与 ASN 集合中查询，CIDR 列表按网段包含关系匹配（查询网段必须被集合中的某条规则完整覆盖）；可关闭「同时检查 ASN」。
  - ASN：`AS13335` 或 `13335`，直接定位对应的 ASN 集合并可打开详情抽屉。
  - 结果按集合类型分组、可一键复制命中清单；支持 `?q=…&type=domain|ip|asn` 深链。
- **使用说明 `/about`**：数据来源、匹配语义、文件格式、部署方式与常见问题。

## 目录结构

```
public/
  data/                  构建期生成的紧凑快照（静态 JSON），随站点一起发布
  _headers               Cloudflare 静态资源响应头（长缓存带哈希的 /assets/*）
  favicon.svg
scripts/
  build-data.mjs         从 meta-rules-dat `meta` 分支生成 public/data
src/
  lib/                   URL 解析、匹配引擎、Web Worker、格式化、中文标签
  components/            头部、底部、搜索、抽屉、图标等
  pages/                 Home / Collections / Check / About / NotFound
  styles/                app.css：仅少量布局衔接样式，组件外观全部来自 Semi Design 默认主题与 Token
  context/AppContext.tsx 目录加载与全局详情抽屉状态
wrangler.jsonc           Cloudflare Workers 静态资源 + SPA 回退配置
```

## 本地开发

需要 Node.js 20+（开发时使用 Node 26）。

```bash
npm install
npm run dev          # http://localhost:5173
npm test             # vitest：URL 解析与匹配引擎单元测试
npm run build        # 类型检查 + 生产构建，输出到 dist/
npm run preview      # 本地预览 dist/（默认 http://localhost:4173）
npm run preview:workers  # wrangler dev：在本地 Workers 静态资源运行时中预览（http://localhost:8787）
npm run preview:pages    # wrangler pages dev dist：在本地 Pages 运行时中预览（http://localhost:8788）
```

仓库内的 `public/data/` 已经包含一份可用的快照，因此克隆后无需先抓取上游数据即可运行和构建。

### 数据快照

`public/data/` 由 `scripts/build-data.mjs` 生成：

| 文件 | 内容 |
| --- | --- |
| `catalog.json` | 集合元数据、统计与体积（按需随首屏加载） |
| `asn.json` | ASN 目录（编号、规则数、文件体积） |
| `domains.json` | 每个 GeoSite 集合的域名规则行 |
| `ip-geo-v4.json` / `ip-geo-v6.json` | 每个 GeoIP 集合的 IPv4 / IPv6 CIDR 行 |
| `ip-asn-v4.json` / `ip-asn-v6.json` | 每个 ASN 集合的 IPv4 / IPv6 CIDR 行 |
| `build-info.json` | 上游提交、生成时间与各文件体积 |

重新生成快照：

```bash
# 方式一：自动下载上游 `meta` 分支 tarball（需要系统自带 tar）
npm run data:build

# 方式二：从本地 meta-rules-dat 检出目录构建（并读取其 git 提交信息）
node scripts/build-data.mjs --source /path/to/meta-rules-dat

# 可选：--out <dir> 将结果写到其他目录（默认 public/data），便于先在临时目录核对新快照
node scripts/build-data.mjs --source /path/to/meta-rules-dat --out /tmp/data-next
```

当前仓库内快照基于上游 `meta` 分支提交 `65cb85b`（提交时间 2026-12-19T01:30:57Z）：86,411 个集合、2,407,027 条规则（GeoSite 2,063 个 / 含 Lite 24 个，GeoIP 273 个 / 含 Lite 12 个，ASN 84,075 个）。

构建时会自动计算各文件的 gzip 体积并写入总览页与 `build-info.json`，方便评估静态资源开销。文本文件（`.list` / `.yaml`）的体积按上游发布的 LF 行尾统计，因此即使 `--source` 指向 Windows 上的 git 检出（CRLF 行尾），得到的文件大小也与上游线上文件一致；两种构建方式产出的 JSON 除时间戳外完全相同。

### 运行时加载策略

- 首屏只加载 `catalog.json`（约 482 KB，gzip 后约 55 KB）以及样式与脚本；不请求任何第三方资源，也不加载外部字体。
- 进入 `/collections` 的 ASN 标签或打开 ASN 集合详情时才请求 `asn.json`（约 1.2 MB，gzip 后约 0.4 MB）。
- 在 `/check` 首次执行验证时创建 Web Worker，按需请求对应的索引文件：GeoSite 只加载 `domains.json`（gzip 约 1 MB）；IPv4 查询加载 `ip-geo-v4.json` 与 `ip-asn-v4.json`（gzip 合计约 4.8 MB），关闭「同时检查 ASN」时跳过 ASN 文件；IPv6 查询同理只加载 `-v6` 文件。解析后的索引常驻 Worker 内存，同一会话内后续验证不再重复下载。
- 规则预览直接从 `raw.githubusercontent.com` 拉取对应 `.list`，失败时自动回退到 jsDelivr 镜像；这只是增强功能，不影响任何匹配逻辑。

## 部署到 Cloudflare

整个站点只由静态资源组成：`dist/` 里只有 `index.html`、`assets/`（3 个文件）、`data/`（8 个 JSON）、`favicon.svg` 和 `_headers`，没有 Functions、没有 Worker 脚本、没有任何服务端依赖，运行时只发生静态文件请求。两种目标环境都已用 `wrangler dev` / `wrangler pages dev` 在本地实测过深层链接、资源加载与响应头。

### 第 0 步：准备构建产物

无论选哪种方式，先确认本地能构建出 `dist/`（Node.js 20+）：

```bash
npm install
npm test         # 可选：28 个单元测试
npm run build    # tsc --noEmit && vite build，输出到 dist/
```

构建完成后 `dist/` 应包含 14 个文件：`index.html`、`_headers`、`favicon.svg`、`assets/`（index JS、index CSS、matcher.worker JS 共 3 个）、`data/`（`catalog.json`、`asn.json`、`domains.json`、`ip-geo-v4.json`、`ip-geo-v6.json`、`ip-asn-v4.json`、`ip-asn-v6.json`、`build-info.json` 共 8 个）。

### SPA 路由回退（无需配置）

- **Cloudflare Pages**：请求找不到对应静态资源、且构建输出根目录没有 `404.html` 时，Pages 会自动回退到根 `index.html`（参见 [Serving Pages](https://developers.cloudflare.com/pages/configuration/serving-pages/)）。
- **Cloudflare Workers 静态资源**：由 `wrangler.jsonc` 中的 `assets.not_found_handling: "single-page-application"` 提供同样的回退。

项目因此**不包含** `_redirects`：常见的 `/* /index.html 200` 写法在当前的 Pages 与 Workers 运行时里都会被判定为自循环（`.html` 会被规范化重定向到无扩展名路径）并告警忽略。应用自身的 404 页面由前端路由渲染，构建输出也不需要顶层 `404.html`（顶层 404 反而会关闭 Pages 的 SPA 回退）。

### 方式一：Cloudflare Pages（推荐）

#### 1A. 通过 Dashboard 连接 Git（推送即部署）

1. 登录 [Cloudflare Dashboard](https://dash.cloudflare.com/)，进入 **Workers & Pages**，点击 **Create** → 切换到 **Pages** → **Connect to Git**。
2. 授权并选择本仓库，点击 **Begin setup**。
3. 填写构建设置后点击 **Save and Deploy**：

   | 配置项 | 值 |
   | --- | --- |
   | Project name | `meta-rules-atlas`（可自定义） |
   | Production branch | `main`（你的默认分支） |
   | Framework preset | `None`（或 `Vite`） |
   | Build command | `npm run build` |
   | Build output directory | `dist` |
   | 环境变量（可选） | `NODE_VERSION=22`（未设置时 Pages 默认的 Node 版本可能低于 20） |

4. 等待构建日志结束，访问 `https://<项目名>.pages.dev`。之后每次 `git push` 到生产分支都会自动重新构建部署；其他分支会生成预览部署。
5. 需要自己的域名时，在项目 **Custom domains** 中添加即可，无需修改任何代码。

#### 1B. 通过 Wrangler 命令行直接上传

适合不想接 Git，或想在 CI / 本地手动发布的场景：

```bash
# 1) 登录（或在环境中设置 CLOUDFLARE_API_TOKEN）
npx wrangler login

# 2) 首次部署前先创建 Pages 项目（只需执行一次）
npx wrangler pages project create meta-rules-atlas --production-branch main

# 3) 构建并上传 dist/
npm run deploy:pages
# 等价于：npm run build && wrangler pages deploy dist --project-name meta-rules-atlas
```

终端会输出本次部署的预览 URL（`https://<hash>.meta-rules-atlas.pages.dev`）与生产 URL（`https://meta-rules-atlas.pages.dev`）。以后更新只需重复第 3 步。

> 在非交互环境（CI）中设置 `CLOUDFLARE_API_TOKEN` 即可跳过 `wrangler login`；Token 需要 **Cloudflare Pages: Edit** 权限。

### 方式二：Cloudflare Workers 静态资源

Workers 静态资源模式不需要 Worker 脚本入口，`wrangler.jsonc` 已经把 `dist/` 声明为资源目录并提供 SPA 回退：

```jsonc
{
  "name": "meta-rules-atlas",
  "compatibility_date": "2026-12-19",
  "assets": {
    "directory": "./dist",
    "not_found_handling": "single-page-application"
  }
}
```

#### 2A. 通过 Wrangler 命令行部署

```bash
npx wrangler login          # 或在环境中设置 CLOUDFLARE_API_TOKEN
npm run deploy:workers
# 等价于：npm run build && wrangler deploy
```

首次部署会自动创建名为 `meta-rules-atlas` 的 Worker，终端会输出 `https://meta-rules-atlas.<你的子域>.workers.dev`。之后每次更新执行 `npm run deploy:workers` 即可。若要在 CI 中使用，Token 需要 **Workers Scripts: Edit** 权限。

#### 2B. 通过 Dashboard 的 Workers Builds 连接 Git

在 **Workers & Pages** → **Create** → **Workers** 中选择 **Import a repository**（Workers Builds），连接仓库后设置：

| 配置项 | 值 |
| --- | --- |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |
| 环境变量（可选） | `NODE_VERSION=22` |

### 部署后自检

部署完成后（本地可用 `npm run preview:workers` 或 `npm run preview:pages` 模拟），按下面几项确认：

```bash
# 1) 深层链接直接访问 / 刷新应返回 200 的 HTML（而不是 404 或重定向）
curl -I https://<你的域名>/collections?tab=asn
curl -I https://<你的域名>/check?q=8.8.8.8

# 2) 数据文件应为 application/json，并带 ETag 与默认协商缓存
curl -I https://<你的域名>/data/catalog.json
#    cache-control: public, max-age=0, must-revalidate

# 3) 带哈希的 Vite 产物应被长期强缓存
curl -I https://<你的域名>/assets/<index-xxxx.js>
#    cache-control: public, max-age=31536000, immutable
```

再在浏览器里打开首页、`/collections?tab=asn`（会懒加载 `asn.json` 并打开 ASN 抽屉）、`/check?q=google.com` 与 `/check?q=8.8.8.8`，确认命中结果正常、控制台无报错。

### 响应头与缓存

`public/_headers` 会复制到 `dist/_headers`，Pages 与 Workers 都会读取：

- `/assets/*`（Vite 产物，文件名带内容哈希）设置 `Cache-Control: public, max-age=31536000, immutable`；
- `index.html`、`/data/*.json` 等保持 Cloudflare 默认的 `public, max-age=0, must-revalidate` + ETag 协商缓存：新快照部署后立即生效，也避免旧 `catalog.json` 与新索引文件跨批次混用。

### 使用 GitHub Actions 自动刷新数据并部署

仓库附带 `.github/workflows/deploy-pages.yml`，在推送到 `main`、每天 02:30 UTC（北京时间 10:30）以及手动触发（Actions → Run workflow）时执行：

```
npm ci → npm run data:build（重新抓取上游 meta 分支）→ npm test → npm run build → wrangler pages deploy dist --project-name=meta-rules-atlas
```

启用步骤：

1. 先在 Cloudflare Pages 中存在名为 `meta-rules-atlas` 的项目（按方式 1A 或 1B 创建一次即可）。
2. 在 GitHub 仓库 **Settings → Secrets and variables → Actions** 添加两个 Repository secret：
   - `CLOUDFLARE_API_TOKEN`：在 Cloudflare **My Profile → API Tokens** 创建，权限至少包含 **Cloudflare Pages: Edit**（若改用 Workers，则改为 **Workers Scripts: Edit**）。
   - `CLOUDFLARE_ACCOUNT_ID`：在 Dashboard 的 Workers & Pages 概览页右侧或账户 URL 中可以看到。
3. 推送到 `main` 或在 Actions 页手动运行工作流即可。

如果不想每天自动刷新数据，删除工作流中的 `schedule` 触发段落即可；如果部署目标是 Workers，把最后一步的 `command` 改为 `deploy`（并把项目名参数去掉，改由 `wrangler.jsonc` 的 `name` 决定）。

### Cloudflare 平台限制核对

- 单文件最大 25 MiB（Workers 静态资源）；Pages 单个文件上限同为 25 MiB。当前最大的资源是 `ip-asn-v4.json`（约 12.0 MiB）、`ip-geo-v6.json`（约 10.5 MiB）、`ip-geo-v4.json`（约 9.7 MiB）、`ip-asn-v6.json`（约 8.5 MiB），其余文件均小于 5 MiB，全部低于上限。
- 单次部署文件数上限 20,000：当前 `dist/` 共 14 个文件。
- 本项目没有动态 Worker 代码：在 Workers 上，静态资源请求不消耗 Worker 调用额度；两个平台的静态资源都由 Cloudflare 边缘节点直接分发并自动做 gzip / Brotli 压缩。

## 匹配语义说明

| 规则写法 | 含义 |
| --- | --- |
| `example.com` | 仅精确匹配 `example.com` |
| `+.example.com` | 匹配 `example.com` 自身及其任意层级子域 |
| `1.2.3.0/24` | 覆盖整个网段；查询 `1.2.3.4` 或 `1.2.3.0/25` 命中，查询 `1.2.0.0/16` 不命中 |
| `1.2.3.4/32`（及 IPv6 单地址） | 仅匹配该地址，查询更大网段不命中 |

- 域名按小写、去掉末尾的点后比较；支持 IDN（自动转为 Punycode）。
- IP / CIDR 查询会同时给出 GeoIP 集合与 ASN 集合的命中结果；输入单个 IP 时按 `/32` 或 `/128` 处理。
- 同一集合内若既有精确规则又有通配规则命中，只计一次，并标记为精确命中。

## 许可与致谢

- 规则数据来自 [MetaCubeX/meta-rules-dat](https://github.com/MetaCubeX/meta-rules-dat)，版权与许可归上游项目所有。
- 本项目仅提供浏览、统计与验证界面，不修改、不重新分发规则内容。
