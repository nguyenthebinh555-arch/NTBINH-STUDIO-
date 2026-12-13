# NTBINH BOT Marketplace

Starter website for a digital-file marketplace with separate Creator and Admin areas.

## Requirements
- Node.js 20+
- A host that supports a persistent disk (SQLite database and uploaded files must persist).

## Run locally
1. Install Node.js 20 or newer.
2. Copy `.env.example` to `.env`.
3. Change `SESSION_SECRET`, `ADMIN_USERNAME`, and `ADMIN_PASSWORD`.
4. Run:
   ```bash
   npm install
   npm start
   ```
5. Open `http://localhost:3000`.

The first run creates the SQLite database and the configured admin account.

## Included
- Public product catalog and product detail
- Account registration and login
- Creator dashboard: submit digital products and see their approval status
- Admin dashboard: approve/reject products and inspect orders
- Demo checkout and order tracking
- Protected file downloads after approved order
- Optional Zalo notification webhook bridge

## Important before public launch
- This is a starter/demo marketplace, not a complete real-money payment system.
- Checkout is DEMO only. Do not accept real transfers based on the demo status.
- Add a real payment provider only with server-side webhook signature verification.
- Use HTTPS, a strong session secret, backups, rate limiting, and persistent storage.
- Have a parent/guardian help with any real merchant/payment account setup.
- The Zalo webhook is optional and does not modify your existing bot. See `BOT-INTEGRATION.md`.


## Render: phiên bản Node.js

Dự án đã được cố định dùng Node.js 22.x để tránh lỗi biên dịch `better-sqlite3` trên Node.js 26. Trong Render, đặt Build Command là `npm install` và Start Command là `npm start`. Nếu Render vẫn chọn Node khác, kiểm tra biến môi trường `NODE_VERSION` và đặt thành `22. x` (không có dấu cách: `22.x`) hoặc xóa biến đó để Render đọc `package.json`.
