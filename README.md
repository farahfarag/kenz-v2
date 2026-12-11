# Kenz · كنز

Kenz is a platform that helps small merchants run the whole business in one place: a store, products and stock, orders, expenses and profit, plus a marketplace where customers can find and buy from several stores.

Graduation capstone project, WE School of Applied Technology.

## What it does

For the seller:
- Dashboard with sales, orders and profit
- Products with colour variants and a photo per colour
- Stock that shows the last piece and turns sold out live
- Orders recorded automatically from the site, entered by hand for Instagram and WhatsApp sales
- Expenses and a profit breakdown
- Cash on delivery, deposit, and a demo online payment screen; each store chooses the methods it accepts
- Settings: Arabic and English, light and dark themes, profile and password
- Store profile page with logo, description and products

For the customer:
- Marketplace to browse stores, search products and check out
- Colour swatches that switch the product photo
- Order confirmation after checkout

Shared:
- Email verification code at signup and login
- Seller and buyer accounts
- In-app assistant, team page and plan pages

## Stack

- web: React, TypeScript, Vite
- api: Python, FastAPI
- database: PostgreSQL
- mobile: Flutter, not started yet

## Run it locally

You need Node.js, Python 3 and PostgreSQL.

API, in one terminal:

    cd api
    .\.venv\Scripts\Activate.ps1
    uvicorn main:app --reload

Web, in a second terminal:

    cd web
    npm install
    npm run dev

Then open http://localhost:5173. The API runs on http://127.0.0.1:8000.

The API reads its settings from api/.env (the database connection and the mail account used to send the login codes). That file is not in this repository.

## Tests

    cd api
    python -m pytest

26 tests cover the API.

## Status

Runs locally on Windows. No hosted deployment yet. The mobile app has not been started.