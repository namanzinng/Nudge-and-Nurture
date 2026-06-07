# 🌟 Nudge & Nurture (N2N) - Corporate Mentoring Platform

**Nudge & Nurture (N2N)** is a premium, enterprise-grade mentoring and talent-development application. It facilitates seamless collaboration between **HR Administrators, Mentors, and Mentees** through structured programs, automated pairing, and role-based tracking.

---

## 📸 Application Visuals

Here is a preview of the Nudge & Nurture application interface:

### 1. Modern Login Portal
Sleek, secure, and intuitive LDAP-backed authentication portal.
![Login Screen](screenshots/login_page.png)

### 2. HR Administrator Dashboard
Monitor programs, review live mentors, manage active pairings, and run the automated match distribution engine.
![HR Dashboard](screenshots/hr_dashboard.png)

### 3. Mentor Dashboard
Receive and review mentee requests, check rating reviews, and track points allocated to mentorship sessions.
![Mentor Dashboard](screenshots/mentor_dashboard.png)

### 4. Mentee Dashboard
Enroll in active programs, search available mentors, complete profiles, define learning goals, and allocate points/tokens to preferred mentors.
![Mentee Dashboard](screenshots/mentee_dashboard.png)

---

## 🔑 Key Features

### 👥 Role-Based Experience
*   **HR Admin**: Configure mentorship programs (grades, points, capacities), manage participants, run matching algorithms, publish final pairings, and track statistics.
*   **Mentors**: Complete professional profiles (skills, achievements), manage capacity, review pending mentee requests with 100-word reason fields, and accept/decline pairings.
*   **Mentees**: Complete profiles (skills, about me, LinkedIn, profile picture), define learning goals, browse verified mentors, and allocate bidding tokens to select preferred mentors.
*   **Employees**: Default view-only access to browse active programs and update profile details.

### ⚙️ Matching Engine & Algorithmic Pairings
*   Algorithmic matching of mentors and mentees based on allocated points, skills, and mentor capacities.
*   HR review phase (draft/pending statuses) before publishing matchups live to participants.

### 🛡️ Enterprise Security & Core Integrations
*   **LDAP/AD Authentication**: Integrated corporate credential check.
*   **OTP Verification**: Multi-factor authentication (MFA) via email OTP for verified logging.
*   **Oracle Integration**: Automatic synchronization of employee profiles, details, experience, reporting managers, and designations directly from Oracle Cloud.
*   **Structured Logging**: Production logging infrastructure with failure-tolerant rotating logs (specifically designed for Windows IIS environments).

---

## 💻 Tech Stack

### Frontend (SPA & PWA)
*   **Framework**: [React 19](https://react.dev/) + [TypeScript](https://www.typescriptlang.org/) + [Vite](https://vite.dev/)
*   **Styling**: [Tailwind CSS](https://tailwindcss.com/)
*   **Routing**: React Router v7
*   **Capabilities**: Progressive Web App (PWA) setup, responsive layouts, drag-and-drop support (`@dnd-kit`).

### Backend (REST API)
*   **Framework**: [Django](https://www.djangoproject.com/) + [Django REST Framework (DRF)](https://www.django-rest-framework.org/)
*   **Database**: [Microsoft SQL Server](https://www.microsoft.com/en-us/sql-server) (using `django-mssql-backend` & ODBC drivers)
*   **APIs**: Integration with Oracle ExternalReportWSSService SOAP APIs.
*   **API Docs**: OpenAPI/Swagger documentation using `drf-spectacular`.

---

## 🚀 Getting Started

### Prerequisites
*   Node.js (v18+) & npm
*   Python (3.10+)
*   Microsoft SQL Server & ODBC Driver 17 for SQL Server

---

### Backend Setup

1.  **Navigate to backend directory**:
    ```bash
    cd backend
    ```
2.  **Create and activate virtual environment**:
    ```bash
    python -m venv .venv
    source .venv/bin/activate  # On Windows: .venv\Scripts\activate
    ```
3.  **Install dependencies**:
    ```bash
    pip install -r requirements.txt
    ```
4.  **Configure Environment**:
    Copy `n2n_app/.env.example` to `n2n_app/.env` and update credentials (DB, Email, Oracle API):
    ```bash
    cp n2n_app/.env.example n2n_app/.env
    ```
5.  **Run Database Migrations**:
    ```bash
    python n2n_app/manage.py migrate
    ```
6.  **Run server**:
    ```bash
    python n2n_app/manage.py runserver
    ```
    The backend will run on `http://127.0.0.1:8000`.

---

### Frontend Setup

1.  **Navigate to frontend directory**:
    ```bash
    cd frontend
    ```
2.  **Install dependencies**:
    ```bash
    npm install
    ```
3.  **Configure Environment**:
    Create a `.env` file in the frontend root:
    ```env
    VITE_API_BASE_URL=http://localhost:8000
    VITE_APP_NAME=Nudge and Nurture
    ```
4.  **Run developer server**:
    ```bash
    npm run dev
    ```
    The frontend will run on `http://localhost:5173`.

> [!TIP]
> **Offline Mock Mode**: A development mock interceptor is integrated. To run the frontend offline without a running backend, make sure `MOCK_MODE = true` is set in `frontend/src/lib/mockApi.ts`. You can sign in using `hr@essar.com` (HR role), `mentor@essar.com` (Mentor role), or `mentee@essar.com` (Mentee role) with any 6-digit OTP code to navigate the respective dashboards. Set it to `false` when connecting to the live Django REST API.

---

## 📦 Production Deployment

### Django Backend (IIS)
1. Configure `web.config` using FastCGI handler (`handler.fcgi`).
2. Collect static files:
   ```bash
   python n2n_app/manage.py collectstatic
   ```
3. Verify database firewall settings to open port `1433`.

### React Frontend (IIS)
1. Update API URL in `.env.production` before building.
2. Build the production build:
   ```bash
   npm run build
   ```
3. Copy the contents of the generated `dist/` directory directly to the IIS website physical path.

> [!IMPORTANT]
> The API base URL is baked into the minified Javascript files during build time. Changing `.env` on the server does **not** take effect unless you rebuild the frontend locally and re-copy the `dist/` folder.
