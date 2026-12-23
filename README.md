# 塑膠椅甩尾 · Chair Club

一個可在瀏覽器玩的 3D 街道競速原型。用腳蹬動塑膠椅，在台式店面、騎樓與機車之間跑完三圈。每場五位車手，空位由 AI 補滿。

## 執行

需要 Node.js 20.19+ 或 22.12+。

```sh
npm install
npm run dev
```

開啟終端顯示的本機網址。正式打包：`npm run build`；預覽打包結果：`npm run preview`。

## 多人房間

主選單選「多人連線」並建立房間。朋友可以開另一個分頁輸入房間碼。使用其他裝置時，連上同一個 Wi-Fi，再開啟房間裡顯示的區網邀請網址。房主可隨時開賽，房間最多五位真人，開賽時空位由 AI 補滿。房主也可在完賽後把大家帶回房間。

開發與打包預覽指令都會提供房間伺服器。只將 `dist/` 放到靜態網站時只能玩單人。房間存在伺服器記憶體中，重啟會清除。跨網路遊玩需要另外部署可存取的房間伺服器。連線賽同步車手位置、進度和完賽順序，每個裝置自行處理操作及街道碰撞。

## 操作

| 按鍵 | 動作 |
| --- | --- |
| W / ↑ | 持續蹬地加速 |
| A、D / ←、→ | 轉向 |
| J + 轉向 | 甩尾集氣，放開 J 依氣量加速（集滿 100% 額外 +10%） |
| Space | 施放撿到的街頭道具 |
| S / ↓ | 煞車，持續按住可後退 |
| R | 在目前賽道位置扶正並回到路面 |
| Esc | 暫停或繼續 |

手機提供觸控轉向、蹬地、甩尾、衝刺與道具按鈕。音效與角色配音預設開啟，右上角可切換靜音或調整音量。在開始按鈕上方選擇川伯、8+9 男或 8+9 妹後，起跑、超車、衝刺、撞到三角錐與完賽都會播放角色台詞與配音。

## 本版內容與範圍

- 完整 3D 骨架人物、坐姿與交替蹬腿；有開孔椅背的塑膠椅模型。
- 台式街道、招牌、騎樓、鐵捲門、機車、電線及午後光影。
- 加速、側滑、甩尾蓄力、衝刺、路緣與三角錐碰撞、對手推擠。
- 三圈比賽、檢查點、排名、小地圖、計時、結算和本機最佳紀錄。
- 暫停、失去視窗焦點自動暫停、重新起跑及觸控操作。

這是玩法原型，未達先前概念圖的寫實品質。人物暫用現成的便服人物測試骨架，尚未製作阿伯、吊嘎和拖鞋造型。街景與椅子由程式建模；滑行採街機式運動模型，沒有完整布料或人體布娃娃模擬。

## 素材來源

- `public/models/casual-walker.glb`：tevy 的 Casual Walker v1（CC0 1.0），灰色連帽衫、牛仔褲與運動鞋角色。來源與授權：<https://tevy.dev/models/casual-walker>；固定版本：<https://tevy.dev/models/casual-walker/v1/lod0.glb>。
- `public/models/hiker.glb`：tevy 的 Hiker v1（CC0 1.0），作為 8+9 妹的原型模型。<https://tevy.dev/models/hiker>。
- `public/models/dog-walker.glb`：tevy 的 Dog Walker v1（CC0 1.0），作為川伯的暫用長者造型。<https://tevy.dev/models/dog-walker>。
- `public/basis/`：Three.js 隨附的 Basis Universal 貼圖轉碼器，授權說明見該目錄 README 及 JS 檔案開頭。
- 背景音樂 `public/audio/funkorama.mp3`："Funkorama" Kevin MacLeod (incompetech.com)。Licensed under Creative Commons: By Attribution 4.0 License。<https://creativecommons.org/licenses/by/4.0/>。作者來源 <https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100474>。原始錄音以低音量循環播放。這版使用放克曲搭配台式街景與競速音效，尚非另行製作的台灣樂器編曲。
- 椅子、街景、材質貼圖與競速音效由本專案程式產生。音效包含拖鞋蹬地、椅腳側滑、塑膠撞擊、衝刺風切、超車、起跑哨音及完賽提示，不需付費服務。
- 字型：Google Fonts Noto Sans TC（SIL Open Font License）；無網路時使用系統中文字型。
- Three.js（MIT）、Vite（MIT）。

## 驗證

`npm run build` 驗證正式打包。`node scripts/check.mjs` 用 Playwright 操作本機 Chrome，檢查載入、加速、甩尾、暫停、回賽道、重新開始、完整三圈完賽與重玩，並輸出桌面及手機截圖至 `screenshots/`。執行前需在 5173 port 啟動開發伺服器；可透過 `CHROME_PATH` 指定 Chrome 路徑。
