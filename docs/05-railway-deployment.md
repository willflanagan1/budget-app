# Deploying Ledger to Railway

This app is packaged as a **single Docker container** (`Dockerfile` + `railway.json`) that serves both the Hono API (`/api/*`) and the compiled Vite PWA frontend on the same HTTPS origin, with a persistent Railway Volume for SQLite (`/data/budget.db`) and a built-in **6-hour auto-sync scheduler**.

---

## 1. Push Repository to a Private GitHub Repo

Make sure `data/` and `.env` remain gitignored (check `.gitignore` — secrets and `budget.db` must never be committed):

```bash
git init
git add .
git commit -m "Initial production-ready Ledger Flex Budget"
# Create a private GitHub repo, then push:
git remote add origin https://github.com/<your-username>/budget-app.git
git push -u origin main
```

---

## 2. Create Service & Persistent Volume on Railway

1. Open **railway.app** → **New Project → Deploy from GitHub repo** → select your private `budget-app` repo.
2. Railway automatically detects `railway.json` and `Dockerfile`.
3. Add a **Volume** to the service:
   - **Mount Path:** `/data`
4. Generate a public HTTPS domain under **Settings → Networking → Generate Domain** (e.g. `https://ledger-production.up.railway.app`).

---

## 3. Configure Environment Variables on Railway

Under **Variables**, add:

| Variable | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `DATABASE_URL` | `file:/data/budget.db` |
| `ENCRYPTION_KEY` | Your 64-char hex key from local `data/.dev-encryption-key` *(keeps all existing encrypted SimpleFIN/Gmail/Gemini tokens decryptable!)* |
| `AUTH_MODE` | `google` |
| `ALLOWED_OWNER_EMAIL` | `willflanman@gmail.com` |
| `GOOGLE_CLIENT_ID` | Your Google Cloud OAuth Client ID |
| `GOOGLE_CLIENT_SECRET` | Your Google Cloud OAuth Client Secret |
| `AUTO_SYNC_ENABLED` | `true` |
| `AUTO_SYNC_INTERVAL_HOURS` | `6` |

---

## 4. Add Your Railway Redirect URIs in Google Cloud Console

In **Google Cloud Console → APIs & Services → Credentials → your OAuth 2.0 Web Client**, add both Authorized Redirect URIs (replacing with your actual Railway domain):

1. `https://<your-railway-domain>/api/auth/google/callback` *(for owner sign-in)*
2. `https://<your-railway-domain>/api/connections/gmail/callback` *(for Gmail receipt OAuth)*

---

## 5. Copy Your Existing Local Database to Railway (Keep All History & Connections)

So you keep all 1,218 historical transactions, 128 Amazon receipts, rules, plans, and connected SimpleFIN/Gmail/Gemini credentials without re-linking anything:

1. Install Railway CLI (`npm i -g @railway/cli`), run `railway login`, and `railway link` inside this folder.
2. Stream your local SQLite DB into the mounted `/data/budget.db` volume (using PowerShell):

```powershell
$b64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes("data/budget.db"))
$b64 | railway ssh "base64 -d > /data/budget.db"
```

3. Restart the Railway deployment once so SQLite opens the seeded `/data/budget.db`.

---

## 6. Install as Mobile PWA

Open your Railway HTTPS URL in **Safari (iOS)** → **Share → Add to Home Screen** (or Chrome on Android → **Install App**). Your signed 30-day session cookie keeps you signed in smoothly.
