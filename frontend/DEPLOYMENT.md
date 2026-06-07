# Frontend deployment (IIS – nudgeandnurture.essar.com)

## Critical: API URL is baked into the build

**Vite embeds `VITE_API_BASE_URL` (and other `VITE_*` env vars) into the minified JS at build time.**  
The API URL is **not** read at runtime from `.env` on the server.

So whenever you change the API URL (e.g. in `.env` or `.env.production`):

1. **Rebuild locally**
   ```bash
   npm run build
   ```
2. **Deploy the new build**
   - Copy the **entire contents** of the `dist/` folder to the IIS folder where the frontend is hosted (nudgeandnurture.essar.com).
   - Replace existing files so the new JS (with the updated API URL) is served.

If you only update `.env.production` on the server and do **not** rebuild and redeploy `dist/`, the browser will keep using the old API URL from the previous build.

## Quick checklist

- [ ] Update `VITE_API_BASE_URL` in `.env.production` (or `.env`) if the API URL changed.
- [ ] Run `npm run build` on your machine (or CI).
- [ ] Copy `dist/*` to the IIS site physical path for nudgeandnurture.essar.com.
- [ ] (Optional) Restart the app pool or clear CDN cache if used.

---

## How the production build talks to the backend

### Hardcoded API URL

In the minified JS (e.g. `dashboard-*.js`), the API base URL appears as a constant (e.g. `"https://nudgeandnurtureapi.essar.com"`). It comes from `VITE_API_BASE_URL` at build time and must match your IIS API binding. If it were different, the frontend would call the wrong host.

### API endpoint mapping

The frontend ApiService calls these Django endpoints (among others):

| Frontend use        | Django URL              |
|---------------------|-------------------------|
| OTP request         | `POST /api/otp/request/` |
| Login               | `POST /api/login/`      |
| Mentors / Mentees   | `/api/mentors/`, `/api/mentees/` |
| Oracle profile      | Returned in login response as `oracle_profile` |

### Authentication

The client uses **Django Token Authentication**: it sends `Authorization: Token <token>` on API requests. The backend must have `rest_framework.authtoken` in `INSTALLED_APPS` and `TokenAuthentication` in `REST_FRAMEWORK` (as in `settings_prod.py`).

### Why a 500 on `/api/otp/request/` happened (and how to fix it)

A 500 from `POST /api/otp/request/` means Django raised an exception before returning a response. Common causes:

- **.env.production not loaded** → `DB_*` / `EMAIL_*` are `None`; fix by placing `.env.production` next to `manage.py` and restarting the app pool.
- **DB unreachable or wrong credentials** → fix `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` and connectivity.
- **Missing migrations** → run `python manage.py migrate` on the server.

Once the backend loads env correctly and can reach the DB and SMTP, the same frontend call (`requestOTP(email)` → `POST /api/otp/request/` with `{ email }`) will succeed. The frontend code does not need to change for that.
