# Troubleshooting: OTP Request 500 (Production)

When the frontend gets **500 Internal Server Error** on `POST /api/otp/request/`, the backend is catching an exception and returning a generic message. The **real cause** is in the server logs.

## 1. Find the actual error

On the **production server**, check (in order):

1. **Django / app logs**  
   - `D:\Applications\Webservices\n2n_app\logs\`  
   - Look for: `lms_error.log`, `lms_info.log`, `lms_requests.log`  
   - Search for: `otp_employee_check_error`, `otp_rate_limit_check_error`, `otp_request_error`  
   - These log the full exception and traceback.

2. **wfastcgi log**  
   - Path set in `web_prod.config`: e.g. `D:\Applications\Webservices\n2n_app\logs\wfastcgi.log`  
   - May show Python tracebacks if the error happens before Django returns a response.

3. **IIS / Windows Event Viewer**  
   - Application or System logs for the app pool / site.

## 2. Common causes and fixes

| Cause | What you see in logs | Fix |
|-------|----------------------|-----|
| **.env not loaded** | `PRODUCTION: False` or DB/EMAIL settings `None` | Put `.env.production` in the same folder as `manage.py` (e.g. `n2n_app\`). Restart the app pool. |
| **DB: Login failed for user 'SRHOUSE\\\\...$'** | `InterfaceError: Login failed for user 'SRHOUSE\\ESSCSGYOTSRV045$'` | **.env.production is not loaded** or `DB_USER`/`DB_PASSWORD` are missing. ODBC then uses Windows auth (app pool identity), which SQL Server rejects. Fix: place `.env.production` in project root (e.g. `D:\Applications\Webservices\n2n_app\.env.production`) with `DB_USER=...` and `DB_PASSWORD=...`, then restart the IIS app pool. |
| **DB connection** | `OperationalError`, `InterfaceError`, connection timeout | Check `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` in `.env.production`. Ensure SQL Server is reachable from the app server (firewall, ODBC driver). |
| **Employee / OTP table missing** | `ProgrammingError`, "Invalid object name" | Run migrations on production: `python manage.py migrate`. |
| **Email (SMTP)** | Only if send runs before response; usually OTP returns 200 then email fails in thread | Check `EMAIL_SMTP_SERVER`, `EMAIL_USERNAME`, `EMAIL_PASSWORD`, `EMAIL_FROM_EMAIL` and SMTP access from the server. |

## 3. Quick checks on the server

- **Which settings module**  
  - Production uses **settings.py** with `DJANGO_PRODUCTION=True` (set in web.config). DB and other config are read from **.env.production** when PRODUCTION is True.  
  - `settings_prod.py` is a reference/backup only; the live app uses `n2n_app.settings`.

- **Env file present**  
  - `.env.production` must be in the **project root** (same folder as `manage.py`), e.g. `D:\Applications\Webservices\n2n_app\.env.production`.  
  - It must contain `DJANGO_PRODUCTION=True`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST`, and Email/OTP vars.

- **DB from command line**  
  - From `n2n_app` folder:  
    `python manage.py dbshell`  
  - If this fails, fix DB settings or connectivity before OTP will work.

- **OTP tables exist**  
  - `python manage.py showmigrations n2n_api`  
  - Apply any pending: `python manage.py migrate`.

## 4. Code changes that help

- **Employee check**  
  - The OTP view now uses `work_email__iexact` / `assignment_type__iexact` instead of `Lower(Trim(...))` to avoid MSSQL function issues.

- **Logging**  
  - Each OTP request logs `otp_request_start`; 500 paths log `otp_employee_check_error`, `otp_rate_limit_check_error`, or `otp_request_error` with full traceback. Use these to pinpoint the failing step.

After fixing config or DB, restart the IIS app pool (or the process that runs the Django app) so new env and code are loaded.

## 5. If .env.production is not found on the server

**Error:** `Login failed for user 'SRHOUSE\ESSCSGYOTSRV045$'` (or similar machine account).

**Cause:** `.env.production` is not being loaded, so `DB_USER` and `DB_PASSWORD` are empty. The MSSQL driver then uses Windows authentication (IIS app pool identity), which SQL Server rejects.

**Fix (choose one):**

1. **Use .env.production (recommended)**  
   - Copy `.env.production` to the **project root** on the server:  
     `D:\Applications\Webservices\n2n_app\.env.production`  
     (same folder as `manage.py`, not inside `n2n_app\`).  
   - Ensure it contains at least:  
     `DB_USER=db_NudNurture`  
     `DB_PASSWORD=...`  
   - Restart the IIS app pool.  
   - Ensure **python-dotenv** is installed in the app’s venv:  
     `D:\Applications\Webservices\n2n_app\venv\Scripts\pip install python-dotenv`

2. **Set DB credentials in IIS instead**  
   - In IIS, open the app pool → Advanced Settings, or add in `web.config` under `<appSettings>` (if your setup passes them as env):  
     `DB_USER` = your SQL user  
     `DB_PASSWORD` = your SQL password  
   - Restart the app pool so Django reads these from the environment.
