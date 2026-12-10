# 「极」主题 v5 生图提示词

2026-12-10。目标：把 `apps/web/public/ji/` 的 v3/v4 素材整体换成一套同风格的油画/档案摄影，
落在 `apps/web/public/ji/v5/`，由 `theme-ji.css` 引用。

- 模型：Seedream 5.5（`doubao-seedream-5-5-261028`，方舟 cn-beijing）。
- 统一风格基调（各条提示词已内嵌）：painterly oil on linen, thick impasto, visible bristle strokes,
  cracked aged varnish, muted palette of deep teal-black / burnt umber / bone white / rust orange,
  cinematic low-key lighting, fine 35mm film grain, melancholic retro-futurist noir mood,
  no text, no letters, no watermark, no signature.
- 负面词（模型不支持单独 negative 时写进正向句尾）：no people（封面）、no readable text、no logo、no border。
- 全部输出 jpg。印章原计划透明底，但当前 `generate_image` 只在 openai 系 provider 允许 `background=transparent`；Seedream 改为纯黑底生成，CSS 用 `mix-blend-mode: screen` 去底。其余 jpg。

## 1. 封面 `cover.jpg`（2048×1152，16:9）

> Cinematic wide oil painting for a melancholic detective board-game lobby. A vast nocturnal sea
> under a huge bone-white full moon, torn clouds, a faint distant lighthouse beam, one tiny
> rust-orange rowboat drifting on black-teal water. The left third is almost entirely deep shadow
> with subtle umber haze, leaving clean negative space for typography; the moon and boat sit right
> of center. Thick impasto oil on linen, visible bristle strokes, cracked varnish, muted palette of
> deep teal-black, burnt umber, bone white and rust orange, fine film grain, low-key lighting.
> Painterly retro-futurist noir mood, no people, no text, no letters, no watermark.

用途：`.pv-hero` 全幅背景；左侧压暗后放标题，所以左 1/3 必须没有主体。

## 2. 宝丽来 `photo.jpg`（1536×2048，3:4）

> A grainy 35mm photograph tucked inside a case file: a lone figure in a dark trench coat stands on
> a wet black pebble beach, back to the camera, facing a vast night sea; a single rust-orange rowboat
> far out on the water; a full moon behind torn clouds; slight camera shake, expired-film colors,
> dust and scratches, deep teal shadows, a faint warm sodium haze on the horizon. Documentary
> snapshot, melancholic, no text, no letters, no watermark.

用途：`.pv-art` 宝丽来。要像被人随手拍下、塞进档案袋的照片，不要油画感。生成后缩到 1200×1600。

## 3. 嫌疑人证件照 `portrait.jpg`（1536×2048，3:4）

> Expressionist oil portrait, head and shoulders, of a fictional weathered detective in their late
> forties, androgynous, tired pale eyes, a thin scar through the left eyebrow, dark tousled hair,
> high collar of a salt-stained trench coat, three-quarter view looking just past the viewer.
> Background of deep teal darkness with a faint rust-orange window glow. Thick impasto, cracked
> varnish, muted palette, psychological noir, no text, no letters, no watermark.

用途：`.pv-suspect` 证件照。不要画成名人；疲惫、克制、像被审问的人。生成后缩到 1200×1600。

## 4. 印章 `stamp.jpg`（2048×2048，1:1，纯黑底）

> A distressed circular rubber-stamp impression in burnt-orange ink: an all-seeing eye at the center
> of a compass rose, two thin orbit rings, small tick marks, eroded and blotchy edges, uneven ink
> coverage, on a pure solid black background, centered with generous margin; graphic, high
> contrast, no letters, no numbers, no border box, no watermark.

用途：`.pv-rooms::before` 水印。黑底 + `mix-blend-mode: screen` 去底；生成后缩到 1024、q88。

## 5. 证据墙 `board.jpg`（2048×1152，16:9）

> Overhead photograph of an evidence board in a dim archive room: an aged corkboard covered with
> overlapping manila folders, yellowed photographs with blurred faces, out-of-focus typed report
> sheets, red string connecting brass pins, wax seals, coffee rings, cigarette burns; a single
> tungsten lamp from the upper left, deep shadows in the corners, dust, film grain, muted umber and
> teal. No readable text, no letters, no logos, no watermark.

用途：`.pv-rooms` 背景。CSS 压到 0.72/0.88 暗罩，让软木板和红线露出来但不抢卡片文字。

## 6. 纸纹 `paper.jpg`（1024×1024，1:1）

> Extreme close-up of aged dark brown file-folder paper: fibrous grain, faint coffee rings, foxing
> spots, soft creases, subtle burnt-umber and umber-black mottling, raking warm light, shallow
> depth, fine film grain, seamless texture, no text, no letters, no objects.

用途：棋种卡/房间卡的纸纹叠加（低透明度），可平铺。
