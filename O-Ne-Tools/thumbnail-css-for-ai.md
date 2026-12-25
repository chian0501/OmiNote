# 縮圖手調台：給 AI 看的用法
工具：https://chian0501.github.io/OmiNote/O-Ne-Tools/thumbnail-css.html
格式：`o-ne.thumbnail-css.v1`（改稿 `o-ne.thumbnail-css-patch.v1`），工具版本 1.5.0

縮圖＝一份設定（文字、位置、顏色）＋幾張圖片。字都是真的字，改設定就會重畫，不用重新生圖。

## 專案 ZIP 裡有什麼
- `設定.json`：整張縮圖的設定，要改的是這份。
- `圖片/`：底圖、人物、品牌框等圖層，設定裡的 `src` 指到這裡。
- `預覽.png`：匯出當下的樣子，只給你看，匯入時不會讀。
- `給AI看的說明.md`：這份說明。

## 怎麼改、怎麼交回
1. **只改幾個地方**（換字、換色、移位置）：回一份 patch，圖片不會動。
2. **要換圖或整份重做**：改 `設定.json`、把新圖放進 `圖片/`，重新壓成 ZIP。
3. 使用者在工具按「匯入檔案」選 ZIP／JSON，或按「貼上 AI 改稿」貼文字。格式錯會整份不套用，並寫出哪一層哪一欄錯。

```json
{"schema":"o-ne.thumbnail-css-patch.v1","patches":[
  {"op":"update","layerId":"主標","set":{"text":"$320","fill":"#FDB21C"}},
  {"op":"move","layerId":"小標","dx":-40,"dy":10},
  {"op":"add","above":"主標","layer":{"id":"貼紙","type":"text","text":"必看","x":900,"y":60,"w":180,"h":70,"size":48,"font":"soft","weight":900,"align":"center","fill":"#FFFFFF","box":{"color":"#E0453A","radius":12},"fit":true}},
  {"op":"remove","layerId":"標籤"}
]}
```

| op | 做什麼 |
|---|---|
| update | 改 `set` 裡寫到的欄位，其他不動；寫 `null` 是拿掉那個欄位；`strokes` 要整組重寫 |
| move | `x`、`y` 是新位置，`dx`、`dy` 是移多少 |
| add | 加一層；`above` 寫要放在哪一層上面，不寫就放在品牌框下面 |
| remove | 刪掉一層 |
| css | `set` 是整份自訂 CSS，會換掉原本的 |

## 欄位
| 欄位 | 說明 |
|---|---|
| 座標 | 畫布 1280×720，左上角是 0,0，單位 px。layers 由下往上疊，後面的蓋住前面的。 |
| 共用欄位 | id 圖層名（不能重複）；x、y 左上角；w、h 寬高；rotate 旋轉角度（正數順時針）；stretch 拉寬拉高 {"x":1.2,"y":1}（1＝原樣）；skew 拉斜角度 {"x":-8,"y":0}（x 負的往右倒）；opacity 0–1；visible false＝隱藏；lock true＝畫面上不能拖。 |
| 圖片層 | type:"image"；src 是 ZIP 裡的圖片路徑，例如 圖片/人物.png。寫著「圖片沿用」的不要動。outline 沿著去背輪廓描一圈：{"color":"#FFF6E3","width":4}；shadow 沿輪廓加陰影。 |
| 圖片調色 | tone：{"bright":10,"contrast":0,"vivid":15,"warm":-5,"blur":0}。亮度、對比、鮮豔、冷暖都是 -100～100（0＝原圖，冷暖正的偏暖）；模糊 0～100。原圖不會動，整個 tone 設成 null 就是還原。 |
| 橡皮擦 | erase 是使用者用手指擦掉的地方，一筆一筆記著，不要自己編。整個設成 null 就是全部補回來。複製給 AI 的內容不會帶這一欄，沒寫就是沿用。 |
| 文字層 | type:"text"；text 文字（\n 換行）；font title 思源黑體／soft 昭源圓體／round 圓體；weight 粗細（soft 只有 400、500、700、900 四種）；fat 再加胖幾 px（0–30）；size 字級；lineHeight；letterSpacing；align left／center／right；fill 字色；fit true＝字太長自動縮小塞進 w、h。 |
| strokes | 字邊，由內到外最多三圈：[{"color":"#2A1F17","width":10}]。第一圈跟 fill 同色＝字變胖。 |
| hot | 重點字：{"text":"6","color":"#E0453A","scale":1.4,"edge":1}。scale 大小倍率，edge 字邊粗細倍率。text 是數字時，換成別的數字也會跟著變色。 |
| bend | 字的彎曲和大小：{"arc":40,"grow":30,"sizes":[100,130,100]}。arc 弧度 -100～100（正的往上拱、負的往下彎，字會跟著轉）；grow 遠近感 -100～100（正的右邊大、負的左邊大）；sizes 每個字各自的大小%（30～300），照順序一個字一格，換行不算，沒寫到的是 100。不用就把整個 bend 設成 null。圓圈字（dots）不能用。 |
| shadow | 字或圖片的陰影：{"color":"rgba(0,0,0,0.5)","x":3,"y":6,"blur":10}。blur 0＝邊緣俐落的厚影；x、y 都 0、blur 大＝發光。 |
| box | 字後面的框：{"color":"#E0453A","shape":"round","radius":4,"border":{"color":"#2A1F17","width":3},"shadow":{"color":"rgba(0,0,0,0.5)","x":0,"y":6,"blur":10}}。shape：round 圓角、pill 膠囊、dots 一個字一個圓（"dot":140 圓的大小、"gap":8 圓和圓的距離，都是字級的百分比，gap 負的會疊在一起；字建議不描邊）、bubble 對話框（尖角指向誰寫 "tail":{"x":12,"y":140}，是尖端的位置，用框的寬高百分比算：左上角 0,0、右下角 100,100，要超出框外才看得到；例如 y 140 朝下、y -40 朝上、x -20 朝左、x 120 朝右）。color 寫 transparent＝只留線。text 留空＝純裝飾框。 |
| line | 字下面的弧線，會跟著字的寬度和斜度走：{"style":"swoosh","color":"#1FA59A","width":18,"curve":12,"dy":0}。style：swoosh 俐落弧、brush 筆刷、double 雙弧、hook 回勾；width 粗細；curve 彎度（正的往上拱、負的往下兜）；dy 往下移幾 px；線條不描邊，要乾淨的一筆；真的要外框才加 "edge":{"color":"#2A1F17","width":4}。一張圖只放一條。 |
| ticks | 字兩旁的 \ / 撇線：{"color":"#FFF6E3","width":6,"length":84,"angle":36,"gap":26,"edge":{"color":"#2A1F17","width":4}}。length 是字高的百分比，angle 斜度，gap 離字多遠；不要撇線就把整個 ticks 設成 null。 |
| css | 欄位做不到的效果才寫。用 [data-name="圖層名"] 選圖層，.tx 是整行字、.f 是文字本體、.s1～.s3 是字邊、b 是重點字、img 是圖片。不能用外部網址和 @import。 |

顏色可用 `#RRGGBB` 或 `rgba()`。頻道 CI 色（優先用這幾個）：深咖啡 #2A1F17、奶油白 #FFF6E3、金黃 #F2B632、亮金 #FFCC33（大標重點字）、紅橘 #E0453A、青綠 #1FA59A、藍 #3F8FB7。

## 規矩
- 字一律做成文字層，不要畫進圖片。
- 不要改人物的臉。
- 價格、數字、標題只用使用者給的，不要自己編。
- 品牌框放在最上面一層，不要動它。
- 一張縮圖一個大重點：大標字級建議 90 以上，任何字不要小於 30。
- 先用欄位做，欄位做不到的效果才寫 `css`。

## 交回前自己檢查
有 node 的環境可以跑（檔案在 OmiNote 的 O-Ne-Tools）：
```
node thumbnail-css-core-v1.js check 設定.json
node thumbnail-css-core-v1.js patch 設定.json 改稿.json 新設定.json
node thumbnail-css-core-v1.js patch 專案.zip 改稿.json 新專案.zip
node thumbnail-css-core-v1.js pack 新設定.json 新縮圖.zip
```
沒有 node 就照上面的欄位表核對。檢查只看格式，好不好看、字有沒有壓到臉要自己看預覽。
