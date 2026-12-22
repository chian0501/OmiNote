# O-Ne Tools

O-Ne 字卡工具入口與編輯器集合。

## 目前可使用
- 一般卡 V1.2.1
- 觸發卡 V1.0.2
- 常駐卡 V1.1.2 READY：任務文字與進度字級由使用者手動調整；只有按下「暫存目前內容」才保留最近 5 次不同內容，並可輸出／載入 JSON 在其他瀏覽器或裝置還原。
- 效果卡 V0.3.1 READY：保留粉紅泡泡既有透明度；薄荷綠暈眩、猩紅陷阱、電光震擊、夢幻棉花糖、金色歡慶以 40% 疊圖透明度呈現，共 6 款 1920×1080 真透明滿版氛圍。
- 移動卡 V1.0.7
- 選項卡 V1.0.1
- 挑戰卡 V0.1.1 READY：沿用固定卡正式「接受／放棄」PSD 外觀；同一工具可切換接受／放棄與 YES／NO 選取，主句三段文字與左右按鈕可修改。
- 對話卡 V1.3.8
- 評分卡 V1.3.1
- 焦點內容卡 V0.6.0：混合中英標題與各列都用 Canvas 實際量字，高度與元件預覽會依換行向下增加；圖片仍可完整顯示、固定 16:9 或自由拉框裁切。
- 縮圖品牌框 V1.2.6
- 說明卡單一編輯 V3.5（工具版本 V0.4.9）：一般說明與純圖片卡在同一編輯器切換，主標／副標／內文預設為 7／3／4 級。
- 片尾結算卡 V0.1.3 READY：QST-03／FORMAL V1.1＋Omi 核准擴充，支援 1–8 列自由增減、Icon 替換、欄位名稱預設／自訂、左側觀眾互動問題／下一影片模式。

## 縮圖手調台 V1.2.0（2026-12-22）

`thumbnail-css.html`：整張縮圖用圖層和真的字排，適合京都款這種三層字邊、重點字放大的大標。入口在首頁「縮圖品牌框」那張卡上；它是縮圖品牌框的搭配頁，不算第 14 個字卡工具，兩邊檔案不互通。

- 檔案格式 `o-ne.thumbnail-css.v1`，每份匯出檔最前面帶欄位說明；改稿用 `o-ne.thumbnail-css-patch.v1`。給 AI 看的用法在 `thumbnail-css-for-ai.md`，由 `node thumbnail-css-core-v1.js guide` 產生，不要直接改。
- 「存專案 ZIP」含設定、圖片、預覽和說明；「貼上 AI 改稿」收 patch 或整份 JSON，格式錯整份不套用並寫出哪層哪欄。
- `thumbnail-css-core-v1.js` 是格式、檢查、patch、ZIP 的唯一正本，瀏覽器和 node 共用，可用 `check`、`patch`、`pack` 指令。
- 字下弧線用文字層的 `line`（俐落弧、筆刷、雙弧、回勾），外形由 core 的 `linePath` 產生，會跟著字寬和斜度走。一字一圈是 `box.shape: "dots"`。對話框是 `box.shape: "bubble"`，尖端位置寫在 `box.tail`。畫面上的把手可旋轉、拉寬拉高、拉斜、整體縮放，記在 `rotate`、`stretch`、`skew`。字兩旁的撇線是 `ticks`。陰影可加在字、底色塊、圖片，去背圖可加 `outline`。
- 內建模板在 `thumbnail-css-templates-v1.json`，新效果加一筆 `layouts`；`images` 是模板自帶的圖，`preview` 是按鈕小圖。勾著「連模板的圖一起換」就整組換，換過自己的圖會自動取消勾選。開頁範本在 `thumbnail-css-setup-v1.json`。
- 這裡是公開頁，不放人物照片；有人物的縮圖用專案 ZIP 保存。
- 測試：`tests/thumbnail-css-regression.cjs`、`tests/thumbnail-css.browser.spec.cjs`。

## 縮圖檢查器 V1（第一步，2026-12-19）

`thumbnail-check-v1.js` 是縮圖品牌框的檢查器純函式，瀏覽器和 node 都能跑，還沒接上 `thumbnail-frame.html` 畫面。格式在 `thumbnail-check.schema.json`，測試在 `tests/thumbnail-check-regression.cjs`。

- 檢查：160×90 可讀（只提醒）、溢字、安全區（離邊、角標、右下片長區）、人物合計 ≤ 1/3、主標不重複影片標題、字不蓋臉、爆炸框與對話框各最多 1、CI 六色（含藍 #3F8FB7）、逐字比對、交付 1280×720 且 < 2MB、不認得的欄位。
- 每則錯誤列 `layerId／field／got／expected`，能自動修的附 `patch`（`{op:"update",layerId,set}`），`applyPatch` 套上去。`autoFix` 會自修，同一個錯連 2 輪還在就停下來轉給人。
- 門檻與擋／提醒都能用第三個參數調；待 Omi 確認的暫定值寫在檔頭。
- CLI：`node O-Ne-Tools/thumbnail-check-v1.js 專案.json [meta.json]`，可直接吃專案包 JSON 或 AI 給的 THUMBNAIL-FRAME 設定。
- 第二步（12/19）接進縮圖品牌框：預覽下方顯示檢查結果（⛔ 錯誤、⚠ 提醒）和「🔧 一鍵修正」；有錯誤就不輸出 PNG／分層 PNG／交付圖。字框用畫面實際量到的、主體用去背後不透明範圍。預覽右下虛線框是片長區留空提示，不會進輸出。新增「交付圖 1280×720」，PNG 超過 2MB 自動改 JPG 降畫質。主體「放在字前面」目前只提醒，第五步改貼圖預設後再改成擋。

- 第三步（12/19）圖層 JSON＋patch：AI 改稿只交 patch，人物和底圖一個數字都不動。
- 第四步（12/19）局部改字：在文字框選幾個字，按「套用到選取的字」改成填色（頻道色＋大小 50～200%）、白框字或白底色塊；大標、小標、標籤、對話框都能用。白框字＝奶油白取代那幾個字的內層深咖啡描邊（粗細一樣），色環照整行一起畫所以連續不斷，字心深咖啡。改字時局部設定會跟著字走。存在字層的 `spans`：`[{"start":3,"end":5,"mode":"whiteOutline"}]`，start／end 是 text 的字位置（換行也算一個字），mode 省略＝填色，`color` 寫頻道色代號，`scale` 50～200。
- 第五步（12/20）拖移與頭像：點人、圖案、獎品就能直接拖；選中的圖四個角（左上是鏡射）都能拖著縮放，桌機滾輪縮放、方向鍵微移（Shift 一次 20）、Delete 清掉選中的主體格、Esc 取消選取，都能按「上一步」。選中的人被字蓋住時，按著字拖會拖人、只點一下會選字；字已選中時再點一下會換選字下面的圖。主體設定多了「⭕ 圓形頭像」（照片裁成圓、米白外圈＋咖啡描邊）。貼圖預設改放在字後面；勾「蓋在字上面」會被檢查擋（附一鍵修正）。人物面積改用去背後實際像素量。
- 第六步（12/20）範例庫與分層：「📚 範例庫（頻道真圖）」列出已上架 14 支的縮圖（直接讀 YouTube 公開縮圖）和拆解（鉤子、主角佔比、表情視線、標籤層數、片名與主標、為什麼有效、不要學什麼），可依 8 類篩（暫分，待 Omi 確認；資料在 `thumbnail-examples-v1.json`，分類可以直接改），空的類別會寫缺什麼。觀看數前五的共同點做成一鍵樣板「數字鉤子（前五）」。CTR 待 Studio 補（不放進公開檔）。新增「只輸出字層 PNG」：只有字的透明圖，底圖、人物、框都另外一層。

### AI 改縮圖：圖層 JSON 與 patch（第三步）

工具「輸出圖層 JSON（給 AI 改）」會給一份 `o-ne.thumbnail-layers.v1`，`layers` 由下往上固定是 背景 → 主體 → 字 → 活動 → 框，不含圖片。AI 看完回一份 patch，貼進「檔案 → AI」或「匯入 JSON」就套上；套錯可以按上一步。整份圖層 JSON 匯回來也可以，匯出再匯入不會掉東西。

patch 格式：`{"schema":"o-ne.thumbnail-patch.v1","patches":[…]}`，或直接一個陣列。每一個依 `layerId` 做一件事：

| op | 寫法 | 做什麼 |
|---|---|---|
| update | `{"op":"update","layerId":"title","set":{"text":"免排隊秘技"}}` | 改欄位，只寫要改的 |
| add | `{"op":"add","kind":"tag","set":{"text":"出發必看"}}` | 加一層：kind＝title／subtitle／tag／bubble 會找空的字層；kind＝sticker 會找空格放內建圖案（`set.sticker` 必填，人物照片要在工具裡放）；也可以直接寫 `layerId` |
| move | `{"op":"move","layerId":"tag1","dx":-80}` | 換位置：`x`、`y` 是新位置，`dx`、`dy` 是移多少 |
| remove | `{"op":"remove","layerId":"bubble1"}` | 字層清空、主體格清空、活動層關掉 |

- `layerId`：字層 `title` 大標、`subtitle` 小標、`tag1`～`tag3` 標籤、`bubble1`～`bubble2` 對話框；`subject1`～`subject10` 主體與圖案（第 1～3 格是人物）；`activity` 活動層；`background` 底圖擺放（`mode`、`zoom`、`positionX`、`positionY`、`backgroundColor`）。
- 字層欄位跟原本的設定 JSON 一樣（`text`、`highlight`、`style` A／B／C、`size`、`x`、`y`、`tilt`、`skew`、`boxColor`、`hotColor`、`edge`、`hotSize`、`frame`、`shape`、`tail`、`font`、`weight`、`align`）；顏色只寫頻道色代號 brown／cream／gold／red／teal／blue。
- 主體與圖案欄位：`scale`、`x`、`y`、`rot`、`flip`、`outline`、`front`、`sticker`、`avatar`。`front`、`flip`、`avatar` 只能寫 true／false；`front` 要是 false（主體在字後面，true 會被擋）；`avatar` true＝圓形頭像（只給人物照片，圖案不行）。`x`、`y` 是圖的中心；`scale` 100＝圖高等於畫面高，小圖案建議 15～30。
- 選項欄位只能寫這些（寫錯會報錯）：`style` none／A 金圈／B 紅橘圈／C 青綠圈；`shape` talk 對話／think 想法／shout 爆炸框／ribbon 警告條；`tail` bl／br／l／r／tl／tr／none；`align` left／center／right；`font` round 圓體／black 黑體／soft 柔黑。
- 內建圖案 `sticker`：emo-sweat 汗滴、emo-sweat-fly 飛汗、emo-gloom 三條線、emo-worry 煩惱圈圈、emo-anger 生氣青筋、emo-shock 驚嚇線、emo-exclaim 驚嘆號、emo-question 問號、emo-sparkle 閃亮、emo-heart 愛心、emo-cloud 烏雲、emo-idea 靈光燈泡、emo-music 音符；頻道貼紙 cp-check 高CP值、quest-bar、hp-bar、gift-lottery 抽好禮。
- 字：`text` 換第二行寫 `\n`（最多兩行）；`highlight` 是 text 裡要變色的那幾個字，顏色寫在 `hotColor`，大小 `hotSize` 50～200（%）。字層 `x` 是字的中心（align center 時）、`y` 是字的頂端。新加的字層沒寫 `style` 會用 A，沒寫的欄位用工具預設。
- 活動層（抽獎角標）：開關用 `{"op":"update","layerId":"activity","set":{"on":true,"badge":"抽好禮"}}`；`badge` 是角標字（最多 8 字），關掉用 remove。
- 底圖擺放：`positionX`、`positionY` 是 -100～100（0＝置中），`positionX` 越大圖往左、`positionY` 越大圖往上；`zoom` 20～220（%）。
- 臉、人物和片長區的位置由工具量，AI 不用算：先照意思擺，套上後檢查會指出壓到臉或出界，並附修正 patch。
- 不能做的會直接報錯，並寫出第幾個 patch、哪一層、哪個欄位：`frame`（品牌框、角標）是標準層不能改；大標不能刪；不認得的欄位、op、layerId；已經有字的層用 add；空的層用 update。
- 套上後照樣跑檢查，有錯就看預覽下方的錯誤和「🔧 一鍵修正」。程式端用 `OneThumbCheck.applyPatch(存檔或圖層 JSON 或專案包, patch)`，丟什麼格式進去就回什麼格式。

## 使用方式
1. 開啟 `index.html`。
2. 在入口頁選想表達的情境或搜尋，開到要製作的字卡。
3. 編輯內容並確認右側預覽；各工具可直接輸出 PNG。
4. 在頂部按「暫存」保留目前內容；從「檔案」使用專案、暫存紀錄、批次輸出與 AI。PNG 輸出與「存專案 ZIP／開專案 ZIP」放在預覽下方。

## 共用編輯介面 V1.3

一般、觸發、常駐、效果、移動、選項、挑戰、對話、評分、焦點內容、縮圖品牌框與片尾結算共 12 個工具，採用說明卡的操作區配置：頂部儲存與專案入口、左側內容設定、右側預覽與底部 PNG 輸出。說明卡維持其原有編輯器。

- 頂部有「← 工具入口」「換卡種」「暫存」「檔案」「？」；卡名下方一行寫這張用在哪，有過往範例時可直接開。清單與用途都來自 `one-tools-registry-v1.json`，讀不到時這兩處不顯示，工具照常可用。換卡種時若有未暫存的修改會先問。
- 「檔案」視窗固定五個分頁：專案、暫存紀錄、批次輸出、AI、說明。AI 分頁可直接貼上 AI 給的 JSON，走的是工具原本的匯入流程，錯誤訊息相同。
- 統一用語集中在 `card-workspace-v1.js` 的 `TERMS` 與 `RELABEL`：輸出 PNG、輸出全部 PNG（N 張）、只輸出目前畫面、存專案 ZIP、開專案 ZIP、匯出 JSON、匯入 JSON、重設內容。工具 HTML 鎖雜湊不改，舊字樣由外框換掉。
- 說明卡保留自己的直接編輯畫面，由 `explanation-frame-v1.js` 換上同樣的用語、換卡種、這張用在與檔案分頁；舊 `.onecard` 仍放在「專案」分頁。只有經 `explanation-card.html` 開啟才套用，單檔離線版維持原樣。
- 常駐卡有「多條件任務」：輸入任務與條件，標達成或失敗，一次輸出全部畫面的 ZIP。失敗的條件算進行過，但不加達成數。條件只存在這台裝置，不進專案 ZIP；畫卡仍由 `persistent-card.html` 負責。
- 工具網址加 `open=ai` 會直接開到 AI 分頁，也可用 `project`、`history`、`batch`、`help`。首頁的「AI 助手」都連到這裡。舊的 `ai-card.html` 改成轉址，原頁面保留為 `ai-card-v1.html`。
- 「內容設定」可暫時收起整個側欄；較長的設定群組可個別展開。版型／狀態選單集中在左側「內容與設定」頂部。評分卡的項目名稱獨占一行，顯示方式與分數在下一行，文字結果使用完整寬度。
- 點字卡上的可編輯文字可直接改字，與左側原生欄位同步；支援中文輸入法、完成與取消。單行按 Enter 完成，多行按 Ctrl／Cmd + Enter 完成，Esc 取消。
- 焦點內容卡使用卡面原位編輯與浮動文字工具列：標題、內文、項目和步驟可直接輸入，調整標題／內文共用字級、字色，或選字套用既有【強調】語法。取消會還原文字與格式；常用標籤加入 COST，標題前方標籤對齊第一行文字中心。
- 評分卡與片尾結算卡新建／重設時預設透明背景；載入 JSON、專案 ZIP 或手動暫存時，仍依該專案保存的背景設定還原。
- 評分卡可點預覽的左／右圖片直接換圖，鍵盤 Tab＋Enter 也可操作；圖片各自保留比例完整呈現，換圖會一併存進原有完整專案包。標籤與店家標題、評分項目、價格與心得預設收合，影像設定預設展開。
- 評分卡另有「左側上下雙圖／右側上下雙圖」：上圖、下圖沿用兩個獨立來源，等高版位以 contain 完整呈現，間隔 24px；單張隱藏時另一張使用整欄，切換版型保留來源。JSON 保存 stack-left／stack-right 和 vertical 設定，ZIP 含兩張原圖；舊 left／right／both／none 專案仍可載入。
- 對話卡的左右角色設定並排顯示，交換按鈕位於上方；短字卡使用 220px 高預覽區，桌面加寬設定欄，窄螢幕改上下配置。
- 全部預覽最多 100% 原尺寸；預設「適合畫面」只縮小，不放大。焦點內容卡也使用相同縮放規則，保留元件／影片預覽切換；說明卡的既有直接編輯預覽同樣限制最大 100%。
- 選項卡的主要按鈕「輸出整組 PNG」一次下載 ZIP：全部暗 1 張，加上每個選項各自亮 1 張。5 個選項共 6 張，輸出期間保留目前畫面與編輯狀態；「僅下載目前畫面 PNG」仍可單張輸出。
- `card-workspace-v1.js` 與 `card-workspace-v1.css` 整理編輯器介面；`card-direct-edit-v1.js` 追蹤原生文字及圖片座標並操作既有欄位。Canvas 正式樣式、輸出像素尺寸、JSON schema、本機暫存鍵值與原生事件處理保持相容。
- `embed=1` 保留既有嵌入介面。載入共用介面失敗時，原始工具仍可操作。

程式驗證：`tests/card-workspace-regression.cjs` 已以 Node.js 24、`jsdom@30.0.1` 與 `@napi-rs/canvas@0.1.100` 執行。依賴可安裝到外部暫存目錄並透過 `NODE_PATH` 載入，正式網頁不需要 npm。執行 `node O-Ne-Tools/tests/card-workspace-regression.cjs` 會比較 12 個工具更新前後的原生控制項、Canvas PNG、編輯、暫存快照、還原與下載事件；基準提交預設為 `07e37a9`，可用 `ONE_WORKSPACE_BASE_REF` 指定。這項測試不取代實際瀏覽器的桌面／窄螢幕畫面檢查。

畫面驗收：根目錄執行 `npm ci`、`npm run dev`，開啟開發伺服器會進入 `tests/workspace-preview.html`。可切換 12 個工具，使用 1920 × 1080、1366 × 900、390 × 844 的 iframe 視窗檢查排版及操作。Vite 與驗收頁僅供開發，正式 GitHub Pages 仍直接使用既有靜態 HTML。

入口頁只讀 `one-tools-registry-v1.json`；`registry.json` 僅保留相容指標，不再複製一份舊工具清單。
O-Ne 工作台 V1.3（Command Center）也會讀取同一份 canonical registry，並顯示全部 13 個可用工具，避免入口數量與導覽內容不同步。頁面目前顯示 10 個影片專案、68 個專案快捷。依 Omi 明確核准的例外，專案頁直接提供母專案、企劃卡與 01～04 Drive／Docs 入口，不再要求每台瀏覽器匯入；Google 權限仍是內容存取的唯一判定。USJ 尚無已核對的唯一企劃卡入口，因此目前提供 5 個，其餘每案 6 個。正式白名單優先於舊 localStorage；本機資料只能補尚未提供的欄位與備份相容，不能覆蓋已核對網址。

## 最近 5 次編輯與載入 JSON

- 目前 13 個可用／候選工具都只有按「暫存目前內容」才新增紀錄；平常輸入、切換選項、還原版本與載入 JSON 都不會暗中儲存。
- 每個工具只保留同一瀏覽器最近 5 次不同內容；相同內容重複按暫存不會新增一筆。
- 未按暫存就重新整理或關閉時，會回到最後一筆已暫存內容；載入 JSON 後也要再按一次「暫存目前內容」才會寫入紀錄。
- 關閉視窗或重新開機不會刪除暫存；清除該網站的瀏覽器資料、無痕模式結束或換裝置則不會保留。
- 共用介面的「暫存紀錄」內提供最近編輯，匯入 JSON 放在「檔案 → 專案」。從暫存清單選一筆後按「還原」，即可回到該次內容。
- 要跨裝置備份時，可繼續使用工具原有的 Native JSON；AI 新產生或 AI 編修的設定統一使用 Canonical `*.card.json`，兩者都由同一工具載入入口驗證。
- 載入檔限制 1 MB，且必須是同一工具的 JSON。格式錯誤、工具不符或欄位無效時會拒絕載入，畫面目前內容不會被覆蓋。
- 評分卡、焦點卡、說明卡、縮圖品牌框與片尾結算卡的單獨 JSON 只保存文字與圖片調整設定，不直接嵌入圖片位元；若要連圖片一起搬移，優先使用「專案檔案」的 ZIP 專案包。說明卡仍保留 `.onecard` 載入／下載，供既有專案相容使用。

共用行為由 `edit-backup-v1.js` V1.3.1 與 `one-tools-ui-v1.js` V1.3.3 提供；各工具仍保留自己的正式 Native JSON schema 與驗證規則。Canonical 只作 AI exchange contract，不取代 renderer contract。常駐卡沿用既有本機暫存鍵值，其餘工具也不更換原鍵值，因此升級前的最近紀錄不會被清除。

## 智慧檔名與完整 ZIP 專案包

- PNG、JSON 與專案 ZIP 統一使用「卡片分類-標題-狀態」，不再加入 `O-Ne` 前綴，例如：`焦點卡-道頓堀觀光船-步驟-含字.png`、`常駐卡-大阪城任務-成功.json`。
- 狀態會依目前卡片變體自動判定，例如成功／失敗、可愛、白色／橘色、接受／放棄、含字／空框；同標題的不同版本因此可直接區分。
- 檔名中的 `/ \\ : * ? " < > |` 與控制字元會自動清理；標題空白時使用「未命名」。
- 13 個可用／候選工具都有「完整專案包」區塊，可下載或載入 `.zip`。
- ZIP 會包含：目前預覽 PNG、專案設定 JSON，以及使用者在該工具置入的圖片檔；圖片放在 `assets/` 子資料夾。說明卡的逐步畫面會依項次收齊每張左圖，並在載入時連同各自裁切／縮放／位置設定一起還原。
- ZIP 專案 JSON 使用 `o-ne.project-package.v1`，會記錄 tool id、標題、生成器版本、設定快照與圖片欄位對應；載入時會拒絕其他工具的專案包。
- 圖片回填使用穩定欄位 ID／名稱／語意位置；焦點卡這類動態左右圖片欄位會先還原版面狀態，再把原圖回填到正確側，最後重新套用裁切／縮放設定。
- 專案包目前上限 200 MB，採自包含 ZIP，不依賴外部 CDN；舊 JSON 與最近 5 次暫存機制維持相容。

共用專案包與檔名由 `project-package-v1.js` V1.3.4 提供。使用共用備份的工具由 `edit-backup-v1.js` 自動接入；常駐卡保留既有暫存資料格式。共用編輯介面將既有完成後區塊移入「專案檔案」視窗，不重建原生控制項。

片尾結算卡的欄位與安全框定義另見 `settlement-card-mapping.json`；挑戰卡四個 state 與正式 PSD／PNG 對照見 `challenge-card-mapping.json`。正式 PSD 只作來源，生成器不會覆蓋 Drive 母檔。

## 同卡種批次出圖

- 使用 `batch-render-v1.js` V1.3.1 的工具，每頁只建立一個完成後區塊；共用編輯介面從「檔案 → 批次輸出」開啟。
- 同一次批次只接受目前工具的檔案，最多 20 份、總量 200 MB；可混選 `.json` 與 `.zip`。
- 純文字工具可直接批次讀取原本 JSON；評分卡、焦點卡、說明卡、縮圖品牌框、片尾結算卡等圖片型工具，批次模式要求使用 ZIP 專案包，避免輸出缺少置入圖片的殘缺 PNG。
- ZIP 若含專案包內建 PNG，批次會直接取用該 PNG；沒有 PNG 時才開啟隱藏同頁工作器重新套用設定並渲染，不會覆蓋目前正在編輯的畫面。
- 批次前會逐份驗證卡種與格式，顯示「可輸出／請改 ZIP／格式錯誤／卡種不符」；錯誤檔不會混入輸出。
- 完成後只下載一個 `字卡名稱-批次輸出-YYYYMMDD.zip`，裡面是依「卡片分類-標題-狀態」命名的 PNG；同名檔自動加 `-02`、`-03`。
- 可按「停止」中止後續處理；已完成的 PNG 仍會打包下載。

## 首頁

`index.html` 依情境選卡，資料都來自 `card_guide.situations` 與各工具的 `guide`。前一版首頁保留在 `index-v2.html` 可回復，`index-next.html` 轉址到首頁。工具網址可加 `mode=COST` 這類參數直接開到該模式，未知值會被忽略，也不影響已暫存內容。卡片樣圖在 `assets/card-samples/`，由 `tests/generate-card-samples.cjs` 從工具畫布產生，不另外重畫。

## 卡種判斷

- 該用哪張字卡，以 `one-tools-registry-v1.json` 為唯一正本：`card_guide` 放判斷順序與容易選錯時的規則，各工具的 `guide` 放用途、別名、欄位、限制、範例與過往參考片，`tool_id` 是 Canonical 名稱。
- 這份檔案公開，只放判斷規則與已上架影片連結，不放內部路徑或企劃內容。`tests/card-guide-regression.cjs` 會檢查 13 個工具的欄位，以及常用詞能找到對的卡。

## 給 AI 的 JSON 格式提示

- 共用 `ai-json-guide-v1.js` V1.4.1 的工具，可從「檔案 → AI」開啟「給 AI 的 JSON 格式」；13 種卡型都使用唯一 AI exchange schema：`o-ne.card.canonical.v1`，JSON 範例預設折疊。
- AI 不再記 13 套 Native 頂層格式。Canonical JSON 會依 `tool_id` 經 adapter 轉成對應工具既有 Native settings，再交給原生 importer／renderer；既有 Native JSON 仍可直接載入，兩層不得混為同一 schema。
- AI 新產出的 `meta.status` 固定 `DRAFT`，不得自行寫 `FORMAL`／`APPROVED`；建議檔名使用 `*.card.json`。
- 每張卡提供「複製完整 AI 指令」「複製 JSON 範例」「下載 JSON 範例」；完整 AI 指令會要求 AI 回傳 UTF-8 `.json` 檔，若介面不能建立附件則只回 raw JSON，不加 Markdown 程式碼框或解說。
- 一般卡的 `card.component_id` 由工具依 `card.mode` 自動帶入（HERE-01／COL-02／RWD-01，CUSTOM 無對應），AI 改 mode 時不必改它。
- 說明區會列出固定 component、重要 enum、陣列數量與相依規則；移動卡會檢查站點／路段，累積卡以 `sequence` 綁定，格式錯誤或卡種不符會拒絕套用，不覆蓋目前畫面。
- 評分卡、焦點卡、說明卡、縮圖品牌框與片尾結算卡的 Canonical JSON 不包含圖片位元；需要連圖片與可編輯設定一起交付時使用 `project.zip`。`.onecard` 僅保留 Legacy 相容。
- `tests/card-canonical-import.browser.spec.cjs` 已透過 13 個真實工具的 JSON 載入入口驗證 Canonical → Native → 原生 importer，Gate 為 PASS 13/13。

## 全工具視覺硬規則
- **主底板／卡體底色固定 80% 透明度（opacity = 0.80）。**
- 只有底板底色套用 80%；**不是整張卡片一起 80%**。
- 外框、狀態標籤、識別色條、圖示、文字、選項列與其他前景元件維持各自正式透明度，不得跟著整體變淡。
- 新增任何字卡工具時，必須先檢查此規則再標示可使用。

## 工具入口整理原則
- 一個功能只留一個入口。
- 移動卡不另拆跨國版，跨國需求用每段實線／虛線處理。
- 選項卡不另拆 2 項版；可自由增減選項，每一項可獨立切換亮／暗，允許同時亮多項。
- 挑戰卡不拆接受／放棄頁；接受／放棄與 YES／NO 選取都在 `challenge-card.html` 內切換。
- 觸發卡 EVENT／DONE!／FAIL 在同一編輯器切換。
- 常駐卡 MISSION／DONE!／FAIL 在同一編輯器切換；任務文字與進度字級由使用者手動控制，超出正式安全寬度時阻擋輸出並提示調整；JSON 可備份並載入還原。
- 對話卡已確認為正式卡，後續整合 Omi／涅特／Kuma／Nomi／NPC／雙人與表情選擇。
- 玩家 1 為移動卡同系藍色，玩家 2 為紅色。

## 共用編輯介面瀏覽器驗收

GitHub Actions 的 `Card workspace browser QA` 使用鎖定版本 Chromium／Playwright。Canonical 驗收已拆成獨立「Run 13-tool Canonical import Gate」，逐一打開 13 個真實工具並從實際 JSON 載入入口匯入 Canonical；既有視覺／互動測試則另跑，不讓舊 baseline 問題混淆 Canonical Gate。

既有視覺 QA 包含 12 個共用工具的桌面／窄螢幕版面與鍵盤、編輯、JSON／ZIP／PNG 往返、直接改字、評分與焦點圖片裁切、說明卡 gallery／project.zip、焦點卡累積輸出與底部專案快捷等檢查。固定 artwork baseline 仍由既有核准流程管理，不得為了讓 CI 變綠而默默改成候選版。

流程僅有 `contents: read`，不含發布權限或密鑰，保留 30 天截圖、下載樣本、失敗 trace 與 HTML／JSON 報告。**Canonical Gate 全綠不等於視覺核准，也不等於可部署**：合併前仍須檢查既有視覺 QA 與 artifact；合併 main／GitHub Pages 部署維持 Niete Gate。

## 維護規則
- 後續新工具或版本更新，直接更新 `O-Ne-Tools/` 內對應檔案。
- 新增工具時只更新 canonical `one-tools-registry-v1.json`；入口頁會自動讀取。
- 公開 HTML／JS／JSON 原則上只能使用 HERE-01、COL-02、QST-03 等語意代號，不得寫入 Drive／Docs URL 或檔案 ID。例外只有 Omi 已核准的 O-Ne 工作台兩支檔案：`command-center-project-links-direct-v1.js` 與 `command-center-v1-data.js`；它們只可放工作台要用的 Drive／Docs 入口，不得包含正文、權限資料、憑證或自動化設定。新增連結前要確認對方資料夾沒有開放公開編輯。`tests/public-boundary-regression.cjs` 會鎖定這兩支例外，並阻擋其他檔案出現 Drive／Docs 連結；這支測試已排進 CI。
- 不另建平行工具包。
- `assets/NotoSansTC-O-Ne.woff` 依 SIL Open Font License 1.1 使用；授權文字見 `assets/OFL-NotoSansTC.txt`。

## 圖片與文字編輯 V1.4

- 焦點卡與評分卡分開選擇「圖片在左／右」及「單張／上下兩張／並排兩張」，也保留左右各一張。切換排列保留兩張原圖與各自裁切。
- 縮圖旁按「編輯裁切」開啟共用圖片視窗，支援完整圖、自由裁切、1:1／16:9／3:4，拖曳選取框、邊角、方向鍵或百分比欄位；取消不更動卡面。PNG 套用裁切，ZIP 保存原圖與裁切設定。
- 焦點卡設定整理為圖片、文字、標籤、版面字級、附加文字；後三組預設收合。開啟標籤時側邊色條跟隨標籤底色。
- 評分卡點卡面文字可直接編輯及調字級，個別評分列各自保存；背景設定移至最下方並預設收合，背景維持預設透明。
- 既有 JSON schema 不變。評分新增可選 text_styles、各評分列 text_styles、圖片 crop；缺少新欄位時使用原字級與完整圖片。
- 新增 3 組 Chromium 驗收包含同側雙圖、獨立裁切、鍵盤／拖曳、取消還原、原圖 ZIP、字級設定、色條同步及窄螢幕視窗；仍須查看實際截圖後才能合併。
