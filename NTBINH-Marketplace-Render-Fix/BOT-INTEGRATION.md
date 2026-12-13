# Optional Zalo bot notification bridge

The marketplace can POST event notifications to `ZALO_BOT_WEBHOOK_URL` with:
- Header: `x-marketplace-secret: <ZALO_BOT_WEBHOOK_SECRET>`
- JSON body: `{ "event": "product_submitted|product_approved|order_created", "message": "...", "data": {...} }`

This project does NOT log into Zalo and does NOT contain your Zalo cookies, QR, or tokens.
To connect it to your existing bot, add a separate, authenticated listener/bridge in the bot project.
The bridge should verify the shared secret and then call your existing `global.api.sendMessage(...)` using a configured admin thread.
Do not expose the bot's raw API or Zalo credentials to the public internet.
