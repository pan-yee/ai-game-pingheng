# 《千万别倒！万物支撑物理思考题》全平台发布与商店资料手册 (`v1.0.0`)

> 参照《喵塔叠叠乐》与《梁山花牌局》9 端全平台发布体系构建，完整集成 20 关 Matter.js 自动化物理校验、4MB 小游戏主包预算控制、微信深度加固与 CI 上传脚本，以及 OhMyGame Studio `game_use` 试玩桥接。  
> 在线试玩：**[GitHub Pages](https://pan-yee.github.io/ai-game-pingheng/)** · **[Netlify](https://pingheng-panyee.netlify.app/)** · **[Cloudflare Pages](https://ai-game-pingheng.pages.dev/)** · **[itch.io](https://pan-yee.itch.io/dont-fall-physics-puzzle)** · **[Game Jolt](https://gamejolt.com/games/dont-fall-physics-puzzle/1125223)**  
> 仓库与发布包：**[GitHub Repository](https://github.com/pan-yee/ai-game-pingheng)** · **[GitHub Release v1.0.0](https://github.com/pan-yee/ai-game-pingheng/releases/tag/v1.0.0)** · **[更新日志](../CHANGELOG.md)**  
> 配套宣发文档：**[海内外一键推广文案包](SOCIAL_PROMO_KIT.md)** · **[10 天全平台内容日历](TEN_POST_CONTENT_CALENDAR.md)**

---

## 1. 全平台发布总览（9 端矩阵）

| 平台 | 产物 / 标识 | 体积 | 当前状态 | 交付/上架方式 |
| :--- | :--- | :--- | :--- | :--- |
| **GitHub Pages** | `gh-pages` 分支 (`dist/`) | 1.74 MB | **已上线（HTTP 200 实测通过）** | https://pan-yee.github.io/ai-game-pingheng/ （已配 OpenGraph/SEO 与仓库 Topics） |
| **Netlify** | `pingheng-panyee` | 1.74 MB | **已上线（HTTP 200 实测通过）** | https://pingheng-panyee.netlify.app/ （公开免登录 + 静态资产强缓存） |
| **Cloudflare Pages** | `ai-game-pingheng` | 1.74 MB | **已上线（HTTP 200 实测通过）** | https://ai-game-pingheng.pages.dev/ （全球边缘节点 + 双源容灾） |
| **微信小游戏** | `minigame/` + `release/wechat-minigame-1.0.0.zip` | **1.74 MB / 4.00 MB**（ZIP 1.59 MB） | **打包校验通过（含深度加固配置）** | 微信开发者工具导入 `minigame/` 或填写真实 `appid` 后执行 `npm run upload:wechat` |
| **抖音小游戏** | `douyin-minigame/` + `release/douyin-minigame-1.0.0.zip` | **1.74 MB / 4.00 MB**（ZIP 1.59 MB） | **打包校验通过（含 `tt` 自动录屏分享）** | 字节开发者工具导入 `douyin-minigame/` 或上传 ZIP |
| **小红书小游戏** | `dist-platforms/xiaohongshu/` + `release/xiaohongshu-minigame-1.0.0.zip` | **1.74 MB / 4.00 MB**（ZIP 1.59 MB） | **打包校验通过** | 执行 `npm run build:xiaohongshu` / `npm run upload:xiaohongshu` |
| **TapTap 小游戏** | App `1124796` + `release/taptap-h5-1.0.0.zip`（包体 ID `687828`） | **1.59 MB** | **全资料/高清素材/协议/包体 100% 完成（待配额冷却一键提审）** | https://developer.taptap.cn/v3/550617/app/1124796/store/update （滚动 24h 配额重置后点击「提交审核」） |
| **itch.io** | Game ID `5507134` (`dont-fall-h5-1.0.0.zip`) | **1.59 MB** | **已公开发布上线（Public · 内嵌试玩实测通过）** | https://pan-yee.itch.io/dont-fall-physics-puzzle （`450×800` 网页直玩 + 封面 + 5 张截图） |
| **Game Jolt** | Game ID `1125223` (`dont-fall-h5-1.0.0.zip`) | **1.59 MB** | **已公开发布上线（Published · HTML5 Play 激活）** | https://gamejolt.com/games/dont-fall-physics-puzzle/1125223 （`450×800` HTML5 构建 + 全年龄分级） |
| **CrazyGames** | Draft `c0ddc337`（52 项零子目录扁平 HTML5 散文件） | **1.70 MB** | **Step 1 上传 + Step 2 QA 预览通过（草稿已保存）** | https://developer.crazygames.com/games/c0ddc337-1824-42ce-9f09-dfcda56583e2 （普通 Chrome 放行弹窗点 `Go to QA -> Continue` 解锁 Step 3） |

---

## 2. 一键构建、测试与上传命令

```powershell
# 1. 一键构建微信、抖音、小红书、TapTap、海外 H5 与 CrazyGames 全部 6 端包体与 ZIP（自动校验 ≤ 4MB 预算）
npm run build:all

# 2. 运行跨端自动化测试（20/20 物理回归 + 版本一致性 + 小游戏 4MB 预算 + CrazyGames 扁平化校验）
npm test

# 3. 本地试玩服务 (http://127.0.0.1:4173)
npm start

# 4. 微信小游戏 CI 密钥上传（先在 minigame/project.config.json 填入真实 AppID）
$env:WECHAT_UPLOAD_KEY = "你的私密路径\private.<appid>.key"
npm run upload:wechat

# 5. 微信小游戏二级深度加固（需登记专用加固公钥配置 id_rsa.conf）
$env:WECHAT_FORTIFY_SECRET = "你的私密路径\id_rsa.conf"
npm run fortify:wechat

# 6. 小红书小游戏 CLI 上传
$env:XHS_APPID = "你的小红书AppID"
$env:XHS_UPLOAD_TOKEN = "你的小红书Token"
npm run upload:xiaohongshu
```

---

## 3. 商业商店资料库（国内过审零风险 / 海外高 CTR 文案）

### 国内平台（微信小游戏 / 抖音小游戏 / 小红书 / TapTap）
- **推荐过审名称**：`千万别倒`（备选：`万物支撑物理题` / `牛顿稳住啊`）
- **一句话简介（≤30 字）**：`爆笑物理支撑闯关！一指选道具撑住翠竹、杯塔与终极泡面斜塔`
- **推荐类目**：`休闲益智` / `物理解谜`
- **推荐标签**：`物理解谜`、`烧脑思考题`、`休闲解压`、`搞笑魔性`、`单机闯关`、`一指操作`
- **完整游戏简介**：
  > 《千万别倒！（万物支撑物理思考题）》是一款基于真实 2D 刚体物理引擎打造的创意支撑平衡闯关游戏：
  > - **20 关脑洞物理危机**：从庭院斜倒翠竹、宴会厅香槟杯塔、22°镜面冰坡冰箱，到狂风霓虹灯牌、超导强磁车间、悬空热气球，一路挑战终极 Boss《第 20 关：比萨泡面斜塔》！
  > - **9 大真实物理特性道具**：高摩擦三角木楔、打滑方砖、弹飞弹簧座、吸能缓冲气垫、50kg 铸铁配重、滑轮推车、大气压真空吸盘顶杆、抗风抗磁橡胶轮胎与氦气浮力气球。
  > - **过关点赞、翻车爆笑**：每一次成功或翻车都附带通俗有趣的「牛顿力学诊断」，通关可解锁 9 大道具物理图鉴并一键生成专属《牛顿物理段位证书》分享给好友！
- **开发者的话（TapTap 智能预审 0 风险模板）**：
  > 大家好，我是《千万别倒！》的独立开发者。平时刷到各种“眼看就要倒下却被巧妙撑住”的搞笑物理名场面时，总想把摩擦力、力矩、缓冲吸能、大气压强与电磁感应做成一秒看懂的趣味思考题。本作全部 20 关都经过真实物理仿真反复打磨，既有单指轻松选道具的爽感，也有选错道具后“弹簧弹上天、铁块被强磁吸飞”的解压喜剧效果。感谢每一位试玩体验的朋友，欢迎反馈更多脑洞关卡灵感！

### 海外平台（itch.io / Game Jolt / CrazyGames / Poki）
- **Title**: `Don't Fall! — 20-Level Physics Support Brain Puzzle`
- **Short Tagline**: `Stop falling bamboo, champagne towers, runaway fridges & the Pisa Noodle Tower using real physics props!`
- **Tags (10)**: `physics`, `puzzle`, `casual`, `cartoon`, `html5`, `singleplayer`, `brain-teaser`, `balance`, `indie`, `funny`

---

## 4. 商店宣发图包清单 (`release/promo/`)

1. `og-cover.jpg`（`1200×630`）：GitHub Pages OpenGraph / CrazyGames / Game Jolt 横版主封面
2. `itch-cover.jpg`（`630×500`）：itch.io 标准封面
3. `icon-512.png`（`512×512`）：微信 / 抖音 / 小红书 / TapTap 方形应用图标
4. `xhs-cover.jpg`（`900×1200`）：小红书 3:4 竖版图文封面
5. `screenshots/01-title.png` ~ `05-newton-certificate.png`：5 张高清实机截图（主界面、第 1 关斜倒翠竹、三星牛顿点赞结算、第 20 关 Boss《比萨泡面斜塔》实机稳住瞬间、牛顿物理宗师段位证书）
