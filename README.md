# WhatsApp OTP Gateway

Same idea as smart-otp-api, but OTPs go out over WhatsApp (Baileys) instead of Gmail.
Gmail senders -> linked WhatsApp numbers (QR), with round-robin rotation.

## Run
    npm install
    cp .env.example .env   # set OTP_SECRET, ADMIN_EMAIL
    node server.js         # open http://localhost:3000

First registered account (or ADMIN_EMAIL) becomes admin.
Panel -> WhatsApp tab -> Add sender -> scan QR -> use the API key.

## API (x-api-key header)
POST /api/otp/send    {recipient, digits?, expiry?, campaignName?}
POST /api/otp/verify  {recipient, otp}

## Deploy notes
- Keep DATA_DIR on a persistent disk (stores db.json + WhatsApp sessions in auth/). Without it you must re-scan QR after every restart.
- Needs a long-running Node host (Render paid disk, VPS). Vercel serverless will NOT work.
- Unofficial WhatsApp API: use separate numbers, keep volume low, ban risk is real.
