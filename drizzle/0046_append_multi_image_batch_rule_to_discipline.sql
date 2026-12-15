UPDATE settings
SET value = value
  || char(10) || char(10)
  || '多图合并发送（{CEO} 2026-12-15 定）：同一位成员同一次交付有多张图片时，必须合并成一次发送，不要一张图一条消息：逐张调用 memberPostMedia 时每张都带同一个 batchKey、都不带 body，全部图片发完后，说明文字只发一条（放在最后一张的 body 里，或随后单独一条 memberPost）。群里会把这批图片渲染成一行可横向滚动的小缩略图、排在说明文字上方，点开可左右切换查看。绝不图片与文字交替发送（一张图配一段话、再一张图再一段话），那会把图片拆散成一条条独立气泡。单张图片照旧一次发完。'
WHERE key = 'discipline'
  AND value NOT LIKE '%多图合并发送%';
