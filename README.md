<div align="center">

# Mye e-commerce Agent's full process

**从商品素材到上架内容，把生图、设计详情页和制作视频放进同一个工作台。**

[在线体验](https://meiyeai.cn/) · [功能实拍](#功能实拍) · [本地部署](#本地部署) · [参与贡献](#参与贡献) · [MIT 许可证](LICENSE)

</div>

Mye 是面向商品运营、内容团队和独立卖家的开源电商工作台。上传商品图后，可以在同一个项目里做主图和详情图，也可以从参考视频出发复刻拍摄结构，或按短剧带货、口播、促销等场景编写脚本。自部署时，管理员可以自行配置模型渠道、额度、计费、任务和存储。

## 功能实拍

### 工作台与生图

**图 1 · 电商首页** — 从参考图或一段描述出发，切换图片和视频，直接进入灵犀中枢、深度复刻或常用图像工具。

![图 1　电商工作台首页](docs/screenshots/01-workspace.png)

| 图 2 · 生图工具 | 图 3 · 生成记录 |
| --- | --- |
| ![图 2　对话生图和换装等工具面板](docs/screenshots/02-image-tools.png) | ![图 3　按日期和功能归档的生成记录](docs/screenshots/03-generation-history.png) |
| 对话生图、模特三视图、精细化换装、换背景和印花提取集中在同一个入口。 | 按功能、日期和布局回看产出，选中已有结果可以继续编辑。 |

**图 4 · 图像对照台** — 放大查看细节，对照原图和结果，继续裁剪、放大、重绘或下载。

![图 4　图像对照台和素材列表](docs/screenshots/04-image-comparison.png)

### 页面设计与视频制作

**图 5 · 商品主图与详情图** — 支持主图、详情图和自动套餐。按平台、屏数、画幅和语言规划整页，也可以单独修改其中一屏。

**[V10.2 详情页升级](CHANGELOG.md)** · 开启「电商联网」后可多选平台，参考同类商品的卖点与分屏结构。生成和改图时优先保留原商品的比例、包装与文字。支持买家分享拼图、跨屏背景过渡，以及 ZIP 和 JPEG 长图导出。

![图 5　商品详情图工作台](docs/screenshots/05-product-detail.png)

| 图 6 · 商品视频复刻 | 图 7 · 电商剧本创作 |
| --- | --- |
| ![图 6　视频复刻与精准商品工作区](docs/screenshots/06-video-replication.png) | ![图 7　电商剧本与分段视频工作区](docs/screenshots/07-script-studio.png) |
| 以参考视频为起点，选择精准商品、精准人物或组合替换，配置画幅、分辨率和音频处理。 | 按短剧带货、口播、促销等用途制作脚本，组织商品图、模特图和音视频参考，并管理各段产出。 |

**图 8 · 电商作品库** — 将图片和视频集中在一处，按功能筛选、收藏、下载或批量管理。

![图 8　电商作品库](docs/screenshots/08-works.png)

图片展示的是已有作品的工作界面。新部署实例从空作品库开始，页面状态随模型与素材配置变化。

## 本地部署

安装 Git、Docker 和 Docker Compose 后执行：

```sh
git clone https://github.com/WMRBYY/Mye-e-commerce-Agents-full-process.git
cd Mye-e-commerce-Agents-full-process
docker compose up -d --build
```

1. 打开 [本地注册页](http://localhost:3000/register) 创建首个管理员。登录后从 `/shop` 进入电商首页，顶部的「生图 / 视频」是电商工作台内的功能切换。
2. 在 [渠道与模型](http://localhost:3000/admin/channels) 添加自己的服务地址和密钥，按需启用文本、图片和视频模型。
3. 在 [电商 Agent 配置](http://localhost:3000/admin/ecommerce/agent) 与 [电商视频 Agent](http://localhost:3000/admin/video-agent/overview) 选择各阶段的模型，随后打开 [电商工作台](http://localhost:3000/shop)。
4. 需要调整功能范围时，可以在 [电商功能管理](http://localhost:3000/admin/ecommerce/features) 和 [功能开放](http://localhost:3000/admin/settings/features) 保存本实例的设置。

可选的「电商联网」使用火山引擎 Web 搜索。在项目根目录的本地 `.env` 中填写自己的 `VOLC_WEB_SEARCH_API_KEY`，执行 `docker compose up -d backend` 让配置生效。留空时可继续使用本地商品资料策划详情页。

首次启动使用独立 SQLite 数据卷。可按需要接入 PostgreSQL、Redis、对象存储与支付插件。模型服务、素材许可和商户资料由部署者自行配置。配置项见 [环境变量示例](.env.example)。

<details>
<summary>查看全新自部署实例的实拍</summary>

![自部署电商首页实拍，左侧为七个电商入口](docs/screenshots/self-hosted-workspace.png)

</details>

<details>
<summary>常用入口与源码目录</summary>

| 入口或目录 | 职责 |
| --- | --- |
| `/shop/image`、`/shop/detail` | 生图记录、主图、详情图及自动套餐 |
| `/shop/canvas` | 电商画布与可复用工作流 |
| `/shop/video`、`/shop/script`、`/shop/works` | 复刻、编写剧本、查看产出 |
| `/admin` | 模型、渠道、价格、用户、权限、任务和运营 |
| `web/src/pages/shop`、`web/src/pages/ecommerce` | 电商页面与交互 |
| `backend/internal/app`、`backend/internal/handler` | 业务服务、任务与 API |
| `plugin-packages`、`backend/internal/provider` | 模型协议、供应商集成和支付适配 |

</details>

## 参与贡献

欢迎提交问题、改进建议和 Pull Request。遇到 Bug 时，请附上部署版本、相关页面、复现步骤和脱敏后的日志或截图。后续会根据社区反馈持续修复并迭代电商工作流，进度会记录在更新日志里。

[反馈 Bug 或建议](https://github.com/WMRBYY/Mye-e-commerce-Agents-full-process/issues/new) · [贡献指南](CONTRIBUTING.md) · [更新日志](CHANGELOG.md) · [安全报告](SECURITY.md)

### 维护者与交流

项目由 [WMRBYY](https://github.com/WMRBYY) 维护。欢迎开发者、卖家和内容创作者交流实际工作流，分享需求和使用反馈。

联系邮箱：[449282092@qq.com](mailto:449282092@qq.com)

<details>
<summary>微信交流二维码</summary>

<img src="docs/community/wechat.png" alt="Mye 维护者微信二维码" width="200">

</details>

## 许可证

本项目基于 Open AI Canvas 二次开发，采用 MIT 协议。项目特有代码的版权归 **Mye 贡献者**所有。上游版权声明随附保留，第三方组件按各自附带的许可证和版权声明使用。 [MIT 许可证](LICENSE) · [版权及第三方声明](NOTICE) · [Open AI Canvas](https://github.com/ddcat-ai/open-ai-canvas)
