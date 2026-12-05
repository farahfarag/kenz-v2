# ShopPilot

A marketplace and store manager for small online sellers, built as a capstone project at WE School of Applied Technology.
The interface is Arabic (right to left) with an English switch, in a purple and pink theme.

ShopPilot has three parts:

- **Marketplace**: shoppers browse products from many stores, see stock on each card, add to cart and check out.
- **Store**: a seller opens a store, adds products (colors, photos, prices, stock), takes orders and chooses which payment options to offer.
- **Intelligence**: a dashboard that turns the store's orders, expenses and stock into numbers: sales, best sellers, low-stock alerts and daily summaries.

## Stack

| Part | Technology | Status in v1.0.0 |
| --- | --- | --- |
| Web app | React 19, TypeScript, Vite | Done |
| API | Python, FastAPI, SQLAlchemy | Done |
| Database | SQLite locally, PostgreSQL in production | Done |
| Mobile app | Flutter | Planned. `mobile/` only holds a placeholder, there is no app yet |

## Features in v1.0.0

- Sign in with a 6-digit code sent by email (expires in 5 minutes, locks after 5 wrong tries, rate limited). Password sign in also works and locks after 5 failures.
- Arabic and English, switchable at any time.
- Seller store page: products with colors and photos, stock counts, stock movements, expenses.
- Orders: manual orders, status changes, payment status.
- Payment options per store: cash on delivery, deposit, and an online card **demo** (no real payment is taken).
- Marketplace: search, categories, sold-out products stay visible with a "sold out" or "N left" badge, cart, checkout.
- Dashboard: KPIs, latest orders, stock alerts, best sellers, daily summary.
- Profile and settings, a small animated cat that follows the pointer and celebrates a confirmed order.

## Run it on your computer (Windows)

You need Python 3.10+, Node.js 20+ and Git.

1. Put the project in a folder, for example `C:\Users\you\Desktop\shoppilot`.
2. Run `setup.ps1` once. It creates the Python environment, installs packages and builds the web app.
3. Run `start-both.ps1`. It frees ports 5173 and 8000 if an old server is still running, then opens two windows: the API and the web app.
4. Open http://localhost:5173 in Chrome.

API docs open at http://localhost:8000/docs.

### Email codes (optional)

Without email settings, the sign-in code is shown on screen (demo mode). To send real email through Gmail, copy `api/.env.example` to `api/.env` and fill `SMTP_USER` and `SMTP_PASS` (a Gmail App password). `api/.env` is ignored by git. Never commit it or share it.

### Run the tests

```
cd api
python -m pytest -q tests
```

### Use PostgreSQL locally

```
docker compose up -d
set DATABASE_URL=postgresql://shoppilot:shoppilot@localhost:5432/shoppilot
```

## Put it online for free

See [DEPLOY.md](DEPLOY.md).

## Project layout

```
api/      FastAPI app, models, tests
web/      React app
mobile/   Flutter placeholder
```
