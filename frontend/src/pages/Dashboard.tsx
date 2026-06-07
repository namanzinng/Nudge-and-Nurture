import { lazy, Suspense } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { Layout } from '@/components/Layout';
import { StatsSkeleton, CardSkeleton, TableSkeleton } from '@/components/ui/skeleton';

// Lazy load dashboard components - only load the one needed (each in its own chunk)
const HRDashboard = lazy(() => import('@/components/dashboards/HRDashboard').then(m => ({ default: m.HRDashboard })));
const MentorDashboard = lazy(() => import('@/components/dashboards/MentorDashboard').then(m => ({ default: m.MentorDashboard })));
const MenteeDashboard = lazy(() => import('@/components/dashboards/MenteeDashboard').then(m => ({ default: m.MenteeDashboard })));
const EmployeeDashboard = lazy(() => import('@/components/dashboards/EmployeeDashboard').then(m => ({ default: m.EmployeeDashboard })));

// Show app shell + skeletons so the page feels fast while the dashboard chunk loads
const DashboardLoader = () => (
  <Layout>
    <div className="space-y-6 container-responsive py-6 animate-fade-in">
      <StatsSkeleton count={4} />
      <CardSkeleton className="h-48" />
      <div>
        <div className="mb-4">
          <div className="h-6 w-48 bg-slate-200/60 rounded animate-pulse" />
        </div>
        <TableSkeleton rows={8} cols={5} />
      </div>
    </div>
  </Layout>
);

export const Dashboard = () => {
  const { role: roleParam } = useParams<{ role?: string }>();
  const { role, roles } = useAuth();

  // Determine which dashboard to show
  const getDashboardRole = () => {
    // If role is specified in URL, use it (if user has that role)
    if (roleParam) {
      const requestedRole = roleParam.toUpperCase() as 'HR' | 'MENTOR' | 'MENTEE' | 'EMPLOYEE';
      if (roles && roles.includes(requestedRole)) {
        return requestedRole;
      }
    }

    // Otherwise, use primary role based on hierarchy: HR > MENTOR > MENTEE > EMPLOYEE
    if (!roles || roles.length === 0) {
      return role; // Fallback to single role
    }

    // Priority: HR > MENTOR > MENTEE > EMPLOYEE
    if (roles.includes('HR')) {
      return 'HR';
    } else if (roles.includes('MENTOR')) {
      return 'MENTOR';
    } else if (roles.includes('MENTEE')) {
      return 'MENTEE';
    } else if (roles.includes('EMPLOYEE')) {
      return 'EMPLOYEE';
    }

    return role; // Fallback
  };

  const dashboardRole = getDashboardRole();

  if (!dashboardRole) {
    return <Navigate to="/login" replace />;
  }

  // Redirect to role-specific URL if not already there, preserving hash
  if (!roleParam && dashboardRole) {
    const hash = window.location.hash;
    return <Navigate to={`/dashboard/${dashboardRole.toLowerCase()}${hash}`} replace />;
  }

  return (
    <Suspense fallback={<DashboardLoader />}>
      {dashboardRole === 'HR' && <HRDashboard />}
      {dashboardRole === 'MENTOR' && <MentorDashboard />}
      {dashboardRole === 'MENTEE' && <MenteeDashboard />}
      {dashboardRole === 'EMPLOYEE' && <EmployeeDashboard />}
    </Suspense>
  );
};
