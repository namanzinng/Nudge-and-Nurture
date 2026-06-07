# Frontend Setup - LMS Application

## ✅ What's Been Implemented

### 1. **API Integration**
- ✅ API client with full TypeScript types (`src/lib/api.ts`)
- ✅ Token-based authentication
- ✅ All backend endpoints integrated
- ✅ Error handling

### 2. **Authentication**
- ✅ Auth context with React Context API
- ✅ Login page with LDAP authentication
- ✅ Token management (localStorage)
- ✅ Protected routes with role-based access
- ✅ Auto-logout on token expiration

### 3. **Routing**
- ✅ React Router setup
- ✅ Protected route component
- ✅ Role-based route guards
- ✅ Navigation structure

### 4. **Role-Based Dashboards**

#### HR Dashboard (`HRDashboard.tsx`)
- ✅ View active program
- ✅ Create/manage programs
- ✅ View all mentors with status
- ✅ Publish and make mentors live
- ✅ Run matching engine
- ✅ Release pairings to mentors
- ✅ View statistics and pairings

#### Mentor Dashboard (`MentorDashboard.tsx`)
- ✅ View pending mentee requests
- ✅ Accept/Decline mentees
- ✅ Decline reason input (max 100 words)
- ✅ View accepted mentees
- ✅ Statistics dashboard

#### Mentee Dashboard (`MenteeDashboard.tsx`)
- ✅ View active program
- ✅ Enroll in program
- ✅ Complete profile (skills, about me)
- ✅ Select mentors with points allocation
- ✅ Learning goals submission
- ✅ Validation (max points, max mentors, etc.)

#### Employee Dashboard (`EmployeeDashboard.tsx`)
- ✅ View-only dashboard
- ✅ Display user information

### 5. **UI Components**
- ✅ Layout component with navigation
- ✅ Protected route component
- ✅ Button component (shadcn/ui style)
- ✅ Loading states
- ✅ Error handling

## 🚀 Getting Started

### 1. Install Dependencies
```bash
cd lms-frontend
npm install
```

### 2. Environment Configuration
Create a `.env` file in the `lms-frontend` directory:
```
VITE_API_BASE_URL=http://localhost:8000
VITE_APP_NAME=LMS - Learning Management System
```

### 3. Start Development Server
```bash
npm run dev
```

The app will be available at `http://localhost:5173`

### 4. Build for Production
```bash
npm run build
npm run preview
```

### 5. Deploy to IIS (nudgeandnurture.essar.com) – critical
The API URL (`VITE_API_BASE_URL`) is **baked into the minified JS** at build time. It is not read from `.env` on the server.

**Whenever you change `VITE_API_BASE_URL` in `.env` or `.env.production`:**
1. Run **`npm run build`** on your machine.
2. Copy the **entire `dist/`** folder to the IIS physical path where the frontend is hosted (nudgeandnurture.essar.com).

If you only change `.env.production` on the server without rebuilding and redeploying `dist/`, the site will still use the old API URL. See **DEPLOYMENT.md** for the full checklist.

## 📁 Project Structure

```
lms-frontend/
├── src/
│   ├── components/
│   │   ├── dashboards/
│   │   │   ├── HRDashboard.tsx
│   │   │   ├── MentorDashboard.tsx
│   │   │   ├── MenteeDashboard.tsx
│   │   │   └── EmployeeDashboard.tsx
│   │   ├── Layout.tsx
│   │   ├── ProtectedRoute.tsx
│   │   └── ui/
│   │       └── button.tsx
│   ├── contexts/
│   │   └── AuthContext.tsx
│   ├── lib/
│   │   └── api.ts
│   ├── pages/
│   │   ├── Login.tsx
│   │   └── Dashboard.tsx
│   ├── App.tsx
│   └── main.tsx
├── .env
└── package.json
```

## 🔑 Key Features

### Authentication Flow
1. User enters credentials on login page
2. API calls LDAP authentication endpoint
3. Token stored in localStorage
4. User data and role stored in context
5. Redirected to role-specific dashboard

### Role-Based Access
- **HR**: Full access to all features
- **Mentor**: Can accept/decline mentees
- **Mentee**: Can enroll, complete profile, select mentors
- **Employee**: View-only access

### API Integration
All API calls are centralized in `src/lib/api.ts`:
- Automatic token injection
- Error handling
- TypeScript types for all responses
- Easy to extend

## 🎨 Styling

- **Tailwind CSS** for utility-first styling
- **Responsive design** with mobile-first approach
- **Modern UI** with clean, professional look

## 📝 Next Steps (Optional Enhancements)

1. **Program Management UI** - Full CRUD for HR
2. **Mentor Search & Add** - Search employees and add mentors
3. **Profile Photo Upload** - Image upload functionality
4. **Notifications** - Real-time updates
5. **Reports & Analytics** - Dashboard charts
6. **Email Notifications** - Integration with email service
7. **File Uploads** - Document sharing
8. **Calendar Integration** - Schedule meetings

## 🐛 Troubleshooting

### CORS Issues
Make sure the backend has CORS configured to allow requests from `http://localhost:5173`

### API Connection
Check that:
- Backend server is running on port 8000
- `.env` file has correct `VITE_API_BASE_URL`
- Network requests are not blocked

### TypeScript Errors
Run `npm run build` to check for TypeScript errors before deploying.

## 📚 API Endpoints Used

- `POST /api/login/` - Authentication
- `GET /api/programs/` - List programs
- `GET /api/programs/active/` - Get active program
- `GET /api/mentors/` - List mentors
- `GET /api/mentees/` - List mentees
- `POST /api/mentees/enroll/` - Enroll in program
- `GET /api/pairings/` - List pairings
- `POST /api/pairings/{id}/accept/` - Accept pairing
- `POST /api/pairings/{id}/decline/` - Decline pairing
- And more...

See `src/lib/api.ts` for complete API client implementation.
