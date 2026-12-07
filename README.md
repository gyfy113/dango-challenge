# 邢学辉是混蛋

[打开游戏](https://gyfy113.github.io/dango-challenge/)

20 秒九宫格小游戏，支持触屏、鼠标和数字键 1–9。桌面侧栏可收起，手机版留言输入框固定在屏幕底部。

## 部署

GitHub Pages 从 `main` 的 `/docs` 目录发布前端。匿名会话和跨设备留言通过 `docs/index.html` 中配置的 API 保存。`server/worker.js` 是留言接口，`server/schema.sql` 定义数据库表。接口的 `DB` 绑定使用 Cloudflare D1。

个人纪录和匿名会话凭证保存在访客当前浏览器。公开留言只显示匿名编号、发送时间和内容。
