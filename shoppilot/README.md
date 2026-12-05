# ShopPilot
- api/    FastAPI:  cd api && pip install -r requirements.txt && uvicorn main:app --reload   (docs: http://localhost:8000/docs)
          tests:    cd api && python -m pytest -q tests
          DB: SQLite by default (no setup). PostgreSQL: docker compose up -d, then
          set DATABASE_URL=postgresql+psycopg://shoppilot:shoppilot@localhost:5432/shoppilot
- web/    React + Vite:  cd web && npm install && npm run dev   (http://localhost:5173)
- mobile/ Flutter: see mobile/README.md
