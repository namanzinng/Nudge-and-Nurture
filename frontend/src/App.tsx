import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { Toaster } from 'sonner';
import './App.css';
import { ManageEmployees } from '@/pages/ManageEmployees';

// Lazy load all route components for code splitting
const Login = lazy(() => import('@/pages/Login').then(m => ({ default: m.Login })));
const Dashboard = lazy(() => import('@/pages/Dashboard').then(m => ({ default: m.Dashboard })));
const SelectedMentors = lazy(() => import('@/pages/SelectedMentors').then(m => ({ default: m.SelectedMentors })));
const AssignedMentors = lazy(() => import('@/pages/AssignedMentors').then(m => ({ default: m.AssignedMentors })));
const ManageMentors = lazy(() => import('@/pages/ManageMentors').then(m => ({ default: m.ManageMentors })));
const ManageMentees = lazy(() => import('@/pages/ManageMentees').then(m => ({ default: m.ManageMentees })));
const ManagePrograms = lazy(() => import('@/pages/ManagePrograms').then(m => ({ default: m.ManagePrograms })));
const MentorMenteePairings = lazy(() => import('@/pages/MentorMenteePairings').then(m => ({ default: m.MentorMenteePairings })));
const PairingsReadyForPublish = lazy(() => import('@/pages/PairingsReadyForPublish').then(m => ({ default: m.PairingsReadyForPublish })));
const HRVisualizationDashboard = lazy(() => import('@/components/dashboards/HRVisualizationDashboard').then(m => ({ default: m.HRVisualizationDashboard })));
const MentorRequests = lazy(() => import('@/pages/MentorRequests').then(m => ({ default: m.MentorRequests })));
const EmailTemplates = lazy(() => import('@/pages/EmailTemplates').then(m => ({ default: m.EmailTemplates })));

// Loading component for Suspense fallback
const PageLoader = () => (
  <div className="flex items-center justify-center min-h-screen bg-gradient-to-br from-slate-50 via-teal-50/30 to-sky-50/40">
    <div className="text-center space-y-4">
      <div className="relative">
        <div className="w-16 h-16 border-4 border-slate-200 rounded-full"></div>
        <div className="w-16 h-16 border-4 border-teal-500 border-t-transparent rounded-full animate-spin absolute top-0 left-0"></div>
      </div>
      <p className="text-sm text-slate-600 font-medium animate-pulse">Loading...</p>
    </div>
  </div>
);

function AppRoutes() {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gradient-to-br from-slate-50 via-teal-50/30 to-sky-50/40">
        <div className="text-center space-y-4">
          <div className="relative">
            <div className="w-16 h-16 border-4 border-slate-200 rounded-full"></div>
            <div className="w-16 h-16 border-4 border-teal-500 border-t-transparent rounded-full animate-spin absolute top-0 left-0"></div>
          </div>
          <p className="text-sm text-slate-600 font-medium animate-pulse">Loading...</p>
        </div>
      </div>
    );
  }

  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route
          path="/login"
          element={isAuthenticated ? <Navigate to="/dashboard" replace /> : <Login />}
        />
        <Route
          path="/dashboard/:role"
          element={
            <ProtectedRoute>
              <Dashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <Dashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/selected-mentors"
          element={
            <ProtectedRoute allowedRoles={['MENTEE']}>
              <SelectedMentors />
            </ProtectedRoute>
          }
        />
        <Route
          path="/assigned-mentors"
          element={
            <ProtectedRoute allowedRoles={['MENTEE']}>
              <AssignedMentors />
            </ProtectedRoute>
          }
        />
        <Route
          path="/manage-mentors"
          element={
            <ProtectedRoute allowedRoles={['HR']}>
              <ManageMentors />
            </ProtectedRoute>
          }
        />
        <Route
          path="/manage-mentees"
          element={
            <ProtectedRoute allowedRoles={['HR']}>
              <ManageMentees />
            </ProtectedRoute>
          }
        />
        <Route
          path="/manage-programs"
          element={
            <ProtectedRoute allowedRoles={['HR']}>
              <ManagePrograms />
            </ProtectedRoute>
          }
        />
        <Route
          path="/manage-employees"
          element={
            <ProtectedRoute allowedRoles={['HR']}>
              <ManageEmployees />
            </ProtectedRoute>
          }
        />
        <Route
          path="/hr-visualization"
          element={
            <ProtectedRoute allowedRoles={['HR']}>
              <HRVisualizationDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/mentor-mentee-pairings"
          element={
            <ProtectedRoute allowedRoles={['HR']}>
              <MentorMenteePairings />
            </ProtectedRoute>
          }
        />
        <Route
          path="/pairings-ready-for-publish"
          element={
            <ProtectedRoute allowedRoles={['HR']}>
              <PairingsReadyForPublish />
            </ProtectedRoute>
          }
        />
        <Route
          path="/mentor-requests"
          element={
            <ProtectedRoute allowedRoles={['HR']}>
              <MentorRequests />
            </ProtectedRoute>
          }
        />
        <Route
          path="/settings/email-templates"
          element={
            <ProtectedRoute allowedRoles={['HR']}>
              <EmailTemplates />
            </ProtectedRoute>
          }
        />
        <Route
          path="/unauthorized"
          element={
            <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
              <div className="text-center max-w-md">
                <h1 className="text-xl font-bold text-slate-800">Access denied</h1>
                <p className="text-slate-600 mt-2">You do not have permission to view this page.</p>
                <a href="/dashboard" className="inline-block mt-4 text-teal-600 font-medium hover:underline">Go to Dashboard</a>
              </div>
            </div>
          }
        />
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </Suspense>
  );
}

function App() {
  return (
    <AuthProvider>
      <Toaster position="top-right" richColors />
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
