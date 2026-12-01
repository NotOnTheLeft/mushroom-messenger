# 蘑菇信使形象

通过内置 imagegen 生成，真实透明 PNG，保留原始图层透明度。
项目素材：`mushroom-sprites.png`，1536 × 1024，3 列 × 2 行。
依次为待命、写字、送信、等确认、异常、抱信等待。

## 最终生成提示词

A polished transparent sprite sheet for a desktop mascot Mushroom Messenger: six matching full-body poses of one cute cream mushroom courier with coral red cap with ivory dots, olive-green mail satchel, tiny brown boots, dark brown outlines, warm hand-drawn sticker style with gentle watercolor texture. Landscape canvas 1536x1024, exactly 3 equal columns by 2 equal rows, one isolated sprite centered in each cell, consistent scale, lots of transparent padding, no grid or cell labels or text. Top row: idle standing; writing a letter at a tiny wooden desk; happily offering a sealed envelope. Bottom row: holding a mustard question-mark sign; concerned holding a crumpled red envelope; sitting patiently hugging a stack of mail. Same character design in all six cells. Actual transparent background, no backdrop, no watermark, each full pose and its props entirely contained in its own cell.


## 1.1.0 新增动作素材

使用内置 imagegen，以原角色图片作为身份与画风参考生成 `messenger-idle-actions.png`（1122 × 1402，四列五行、20 个关键姿态）。
原图保持不变；运行时使用校正过的源图矩形、帽子中心与落脚位置播放各帧。
五行依次为盖邮戳、整理邮包、坐着晃脚、折纸飞机、吃饼干。

### 生成提示词

Use the attached image ONLY as the exact character/style reference. Create a NEW production animation sprite sheet of the SAME Mushroom Messenger: coral red spotted cap, cream body, olive satchel, tiny brown boots, dark warm outlines, watercolor-paper hand-drawn sticker finish. Keep identity and style matching exactly. True transparent background, no backdrop, no labels, no grid lines, no words. IMPORTANT layout: exactly FOUR columns and FIVE rows of equal-sized cells, 20 sprites total, ideally 1024 x 1280 pixels. Every pose completely isolated inside its cell with generous transparent padding, same scale and floor baseline within each row. Each ROW is a four-keyframe action sequence, left-to-right chronological, with clearly changing hands, limbs and props, NOT four copies. Row 1 STAMPING MAIL: 1 holding wooden rubber stamp above a cream envelope on tiny wooden desk, 2 lifting stamp higher, 3 pressing stamp onto envelope, 4 lifting stamp to reveal a small red seal and smiling. Row 2 SORTING SATCHEL: 1 opening green mail satchel, 2 pulling out three envelopes, 3 aligning and stacking envelopes in hands, 4 tucking tidy stack into satchel and patting it. Row 3 SITTING AND SWINGING BOOTS: character seated on a tiny low wooden stool throughout; 1 both boots down, 2 left boot forward right boot back, 3 both boots down, 4 right boot forward left boot back. Row 4 FOLDING PAPER AIRPLANE: 1 holding a plain cream paper sheet, 2 folding paper with both hands, 3 holding finished small paper airplane pointed up-right, 4 arm extended releasing paper airplane just above hand (entire plane still inside cell). Row 5 SNEAKING A COOKIE: 1 taking round cookie out of satchel, 2 raising cookie to mouth, 3 taking a bite with a little missing wedge on cookie, 4 eyes happily closed chewing and wiping crumbs with one hand. Preserve cap proportions and bag design across all frames. Hands and props visibly articulate. No repeated decorative motion symbols covering the face. Every complete figure fits in its cell. PNG actual alpha transparency everywhere outside sprites.

## 无损发行资源

2.0.1 使用 `mushroom-sprites.webp` 和 `messenger-idle-actions.webp` 作为显示资源。它们由对应 PNG 无损编码得到，尺寸、RGBA 像素和透明度均逐像素校验一致；原 PNG 保留为素材来源。原生构建只复制 WebP，Electron 回退构建仍保留 PNG 供托盘裁切。
