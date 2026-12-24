# RakshaPath — Environment Setup

1. Copy `.env.example` to `.env` (backend) and `frontend/.env` (frontend).
2. Set `RAKSHAPATH_ENV=production` and `RAKSHAPATH_MODE=live` for production deployments, or `development` / `hybrid` for local development.
3. Set `RAKSHAPATH_JWT_SECRET` to a 32+ character random secret.
4. **Backend (Python 3.11):**
   ```bash
   PYTHONPATH=backend py -3.11 -m uvicorn raksh_path.api.app:app --host 0.0.0.0 --port 8000
   ```
5. **Frontend (Node/Vite):**
   ```bash
   npm --prefix frontend install
   npm --prefix frontend run dev
   ```
6. **Tests:**
   ```bash
   PYTHONPATH=backend py -3.11 -m pytest -q
   npm --prefix frontend run build
   ```
