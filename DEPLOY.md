# Put ShopPilot online for free

Three free accounts, about 30 minutes. Nothing here needs a credit card as far as the providers' own docs say, but check each sign-up page.

- **GitHub** holds the code (you will already have it from `git-push.ps1`).
- **Neon** runs the PostgreSQL database.
- **Render** runs the API and hosts the web app.

Never paste passwords or connection strings into chat, README files or the repo. They only go into the Render dashboard.

## 1. Database on Neon

1. Sign up at https://neon.com (you can use your GitHub login).
2. Create a project. Pick the region closest to you.
3. On the project page, copy the **connection string**. It looks like `postgresql://USER:PASSWORD@HOST/DBNAME?sslmode=require`. Keep it private.

## 2. API on Render

1. Sign up at https://render.com with GitHub and allow it to see the repo.
2. New, then **Web Service**, then pick the ShopPilot repo.
3. Fill in:
   - Root Directory: `api`
   - Runtime: Python 3
   - Build Command: `pip install -r requirements.txt`
   - Start Command: `uvicorn main:app --host 0.0.0.0 --port $PORT`
   - Instance Type: **Free**
   - Health Check Path: `/health`
4. Add these environment variables:

   | Name | Value |
   | --- | --- |
   | `DATABASE_URL` | the Neon connection string |
   | `SECRET_KEY` | a long random text (see below) |
   | `PYTHON_VERSION` | `3.12.8` |

   To make a SECRET_KEY, run this in PowerShell and paste the output straight into Render:

   `$b=New-Object byte[] 48;[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b);[Convert]::ToBase64String($b)`

   Do not add `SMTP_USER` or `SMTP_PASS` (see the limits below).
5. Create the service. When it says Live, open `https://YOUR-API-NAME.onrender.com/health`. It should show `"status":"ok"`. The first start can take a few minutes.

## 3. Web app on Render

1. New, then **Static Site**, then the same repo.
2. Fill in:
   - Root Directory: `web`
   - Build Command: `npm ci && npm run build`
   - Publish Directory: `dist`
3. Add one environment variable:

   | Name | Value |
   | --- | --- |
   | `VITE_API_URL` | `https://YOUR-API-NAME.onrender.com` (no slash at the end) |

   It is baked into the build, so if you change it later, redeploy the static site.
4. Create it. Your public link is the `.onrender.com` address Render shows for the static site.

The API already accepts requests from any website, so there is no extra CORS setting.

## Where each variable goes

| Variable | Where | Secret |
| --- | --- | --- |
| `DATABASE_URL` | Render API service | Yes |
| `SECRET_KEY` | Render API service | Yes |
| `PYTHON_VERSION` | Render API service | No |
| `VITE_API_URL` | Render static site | No |
| `SMTP_USER`, `SMTP_PASS` | local `api/.env` only | Yes |

## Free tier limits that affect ShopPilot

- **No email codes online.** Free Render web services block outgoing mail ports 25, 465 and 587, so Gmail SMTP cannot work there. Leave SMTP unset: the app then shows the sign-in code on screen. That is fine for a demo, but it means anyone who types an email can sign in as it. Use demo data only on the live site.
- **The API sleeps after 15 minutes without visitors.** The next visit waits about a minute while it wakes up. Open the site a few minutes before a demo.
- **Do not use SQLite online.** Free Render services lose their local files on every restart. That is why the database lives on Neon.
- **Do not use Render's own free PostgreSQL for this.** It is deleted 30 days after creation. Neon's free database has no such expiry (limits: 1 GB storage, 100 compute hours a month, it pauses after 5 idle minutes and wakes on the next request).
- **Free hours.** Render gives 750 free instance hours a month per account, enough for one always-on service.
- **The mobile app is not part of this.** The live site is the web app only.
- **Not tested here.** The PostgreSQL path was written carefully but never run against a real PostgreSQL server before v1.0.0. If the API fails to start, read the Render logs first.
