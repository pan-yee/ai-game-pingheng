# 千万别倒！（万物支撑物理思考题）

> 20 关高精 Cel-Shaded 2D 物理支撑闯关游戏 · 参照《喵塔叠叠乐》9 端全平台商业化发布体系构建  
> **在线试玩**：[GitHub Pages](https://pan-yee.github.io/ai-game-pingheng/) · [Netlify](https://pingheng-panyee.netlify.app/) · [Cloudflare Pages](https://ai-game-pingheng.pages.dev/) · [itch.io](https://pan-yee.itch.io/dont-fall-physics-puzzle) · [Game Jolt](https://gamejolt.com/games/dont-fall-physics-puzzle/1125223)  
> **发布与商店手册**：[docs/RELEASE_AND_PROMOTION.md](docs/RELEASE_AND_PROMOTION.md) · [docs/SOCIAL_PROMO_KIT.md](docs/SOCIAL_PROMO_KIT.md) · [CHANGELOG.md](CHANGELOG.md)

![千万别倒！封面](og-cover.jpg)

## 核心特性
- **4 大章节 · 20 关完整闯关**：斜倒翠竹、香槟杯塔、失衡杠杆、22°镜面冰坡、多米诺书架、狂风霓虹灯牌、强磁车间钢梁、十层瓷盘塔、断绳三角琴、油污斜坡滚桶（双槽）、压弯独木桥、猫爬架、不等臂青铜鼎天平、钟摆古董钟、暴雪巨冰柱（双槽）、悬空热气球救援、三连水泥管、强磁风暴服务器（双槽禁金属）、山体双滚石（双槽），以及终极 Boss **《第20关：比萨泡面斜塔》**。
- **9 大真实物理特性道具 + 黄金千斤顶**：三角木楔、光滑方砖、高弹弹簧座、充气缓冲气垫、铸铁配重块、四轮滑板车、真空吸盘顶杆、防滑橡胶轮胎墩、彩色浮力气球束，以及商业激励神器「黄金千斤顶」。
- **100% 自动化物理验证保障**：`npm test` 内置全量 20 关无头 Matter.js 回归测试（空置必倒、正解含 ±10px 拖动微调必稳、陷阱必翻车、黄金千斤顶必过）及 4MB 主包预算校验。
- **全平台 9 端就绪**：GitHub Pages / Netlify / Cloudflare Pages / 微信小游戏（`1.74 MB / 4 MB`，含深度加固配置）/ 抖音小游戏（含 `tt` 自动录屏分享）/ 小红书小游戏 / TapTap H5 / itch.io & Game Jolt / CrazyGames 零子目录扁平包。

## 开发、全平台打包与发布
```powershell
npm install
npm run dev              # 本地开发热更新 http://127.0.0.1:5173
npm run build:all        # 一键构建微信/抖音/小红书/TapTap/海外H5/CrazyGames 全平台包与 ZIP
npm test                 # 运行 20 关物理回归 + 版本一致性 + 4MB 预算 + 扁平包全量校验
npm start                # 启动生产包静态试玩服 http://127.0.0.1:4173

# 微信小游戏 CI 上传（先填写真实 appid）
$env:WECHAT_UPLOAD_KEY = "私密路径\private.<appid>.key"
npm run upload:wechat

# 微信二级深度加固
$env:WECHAT_FORTIFY_SECRET = "私密路径\id_rsa.conf"
npm run fortify:wechat

# 小红书小游戏上传
$env:XHS_APPID = "小红书AppID"
$env:XHS_UPLOAD_TOKEN = "小红书Token"
npm run upload:xiaohongshu
```
