import { type ReactNode, useState, useEffect } from 'react';
import { cn, formatName } from '@/lib/utils';
import { useAuth } from '@/contexts/AuthContext';
import { useNavigate, useParams } from 'react-router-dom';
import { Sidebar } from '@/components/Sidebar';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { LogOut, User, Edit, ChevronDown, Eye } from 'lucide-react';

interface LayoutProps {
  children: ReactNode;
  title?: string;
}

export const Layout: React.FC<LayoutProps> = ({ children, title }) => {
  const { user, logout, role, roles } = useAuth();
  const navigate = useNavigate();
  const params = useParams<{ role?: string }>();
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  // Prefetch HR dashboard chunk when user is HR so /dashboard/hr loads faster
  useEffect(() => {
    const isHR = roles?.includes('HR');
    if (!isHR) return;
    import('@/components/dashboards/HRDashboard').catch(() => {});
  }, [roles]);

  useEffect(() => {
    const handleSidebarToggle = () => {
      const sidebar = document.querySelector('aside');
      if (sidebar) {
        // Check if sidebar has collapsed class (w-20) or expanded class (w-64)
        const isCollapsed = sidebar.classList.contains('w-20') ||
          (sidebar.classList.contains('w-64') === false && window.innerWidth >= 1024);
        setIsSidebarCollapsed(isCollapsed);
      }
    };

    // Check initial state
    handleSidebarToggle();

    // Observe sidebar changes
    const observer = new MutationObserver(handleSidebarToggle);
    const sidebar = document.querySelector('aside');
    if (sidebar) {
      observer.observe(sidebar, { attributes: true, attributeFilter: ['class'] });
    }

    // Also listen for window resize
    window.addEventListener('resize', handleSidebarToggle);

    return () => {
      observer.disconnect();
      window.removeEventListener('resize', handleSidebarToggle);
    };
  }, []);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const handleEditProfile = () => {
    // Determine which dashboard to navigate to for edit profile
    const currentRole = params.role?.toUpperCase();
    
    // Debug logging
    console.log('handleEditProfile called', { currentRole, paramsRole: params.role, pathname: window.location.pathname });

    // Check if we're currently on a dashboard that supports edit profile
    if (currentRole === 'HR') {
      // HR dashboard - set flag and add hash to trigger location change
      sessionStorage.setItem('openEditProfile', 'true');
      navigate('/dashboard/hr#edit-profile', { replace: false });
      return;
    } else if (currentRole === 'MENTOR' || currentRole === 'MENTEE') {
      // Already on correct dashboard - set flag and add hash to trigger location change
      sessionStorage.setItem('openEditProfile', 'true');
      // Add hash to force location change detection
      navigate(`/dashboard/${currentRole.toLowerCase()}#edit-profile`, { replace: false });
      return;
    } else if (currentRole === 'EMPLOYEE' || window.location.pathname.includes('/dashboard/employee')) {
      // Already on Employee Dashboard - try multiple methods to open modal
      console.log('Opening View Profile for Employee');
      sessionStorage.setItem('openViewProfile', 'true');
      
      // Method 1: Try direct function call if available
      if ((window as any).openEmployeeViewProfile) {
        console.log('Calling openEmployeeViewProfile directly');
        (window as any).openEmployeeViewProfile();
      }
      
      // Method 2: Dispatch event immediately
      window.dispatchEvent(new CustomEvent('openViewProfile'));
      
      // Method 3: Retry after brief delay
      setTimeout(() => {
        const checkAgain = sessionStorage.getItem('openViewProfile');
        if (checkAgain === 'true') {
          console.log('Retrying openViewProfile event');
          window.dispatchEvent(new CustomEvent('openViewProfile'));
          if ((window as any).openEmployeeViewProfile) {
            (window as any).openEmployeeViewProfile();
          }
        }
      }, 100);
      return;
    }

    // Find a dashboard with edit profile that the user has access to
    // Priority: HR > MENTOR > MENTEE > EMPLOYEE
    let targetRole: string | null = null;
    if (role === 'HR' || (roles && roles.includes('HR'))) {
      targetRole = 'HR';
    } else if (roles && roles.includes('MENTOR')) {
      targetRole = 'MENTOR';
    } else if (roles && roles.includes('MENTEE')) {
      targetRole = 'MENTEE';
    } else if (role === 'MENTOR' || role === 'MENTEE') {
      targetRole = role;
    } else if (role === 'EMPLOYEE' || (roles && roles.includes('EMPLOYEE'))) {
      // For EMPLOYEE users, show View Profile modal on Employee Dashboard
      targetRole = 'EMPLOYEE';
    }

    if (targetRole) {
      // Store a flag in sessionStorage to trigger immediate modal open
      sessionStorage.setItem('openEditProfile', 'true');
      navigate(`/dashboard/${targetRole.toLowerCase()}`);
    } else {
      // Fallback: navigate to employee dashboard for View Profile
      sessionStorage.setItem('openEditProfile', 'true');
      navigate('/dashboard/employee');
    }
  };



  return (
    <div className="min-h-screen bg-[#F8FAFC] flex">
      {/* Sidebar */}
      <Sidebar />

      {/* Main Content Area */}
      <div
        className={cn(
          "flex-1 flex flex-col transition-all duration-300",
          isSidebarCollapsed ? "lg:ml-20" : "lg:ml-64"
        )}
        id="main-content"
      >
        {/* Top Header Bar */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-xl border-b border-slate-200/80 shadow-md shadow-slate-900/5">
          <div className="flex h-full items-center justify-between px-4 sm:px-6 lg:px-8">
            {/* Page Title */}
            <div className="flex-1">
              {title && (
                <h1 className="text-lg font-semibold text-slate-900">{title}</h1>
              )}
            </div>

            {/* Right Side Actions */}
            <div className="flex items-center gap-2">
              {/* User Profile Dropdown */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    className="flex items-center gap-2 px-3 py-2 h-auto hover:bg-slate-100/80 transition-colors"
                  >
                    <div className="w-8 h-8 rounded-full bg-gradient-to-br from-teal-500 to-emerald-600 flex items-center justify-center shadow-sm flex-shrink-0 overflow-hidden border border-white/50">
                      {user?.profile_photo_url ? (
                        <img
                          src={user.profile_photo_url}
                          alt="Profile"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <User className="w-4 h-4 text-white" />
                      )}
                    </div>
                    <div className="hidden sm:block text-left">
                      <p className="text-sm font-semibold text-slate-900 leading-tight">
                        Welcome {formatName(user?.name)}
                      </p>
                      <div className="flex items-center gap-2 mt-0.5">
                        <Badge variant="secondary" className="text-xs font-medium px-1.5 py-0">
                          {role}
                        </Badge>
                        <span className="text-xs text-slate-500 font-medium">
                          {user?.employee_code}
                        </span>
                      </div>
                    </div>
                    <ChevronDown className="w-4 h-4 text-slate-500 ml-1 hidden sm:block" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuLabel className="font-normal">
                    <div className="flex flex-col space-y-1">
                      <p className="text-sm font-semibold text-slate-900">
                        Welcome {formatName(user?.name)}
                      </p>
                      <div className="flex items-center gap-2">
                        <Badge variant="secondary" className="text-xs font-medium">
                          {role}
                        </Badge>
                        <span className="text-xs text-slate-500">
                          {user?.employee_code}
                        </span>
                      </div>
                    </div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={handleEditProfile} className="cursor-pointer">
                    {/* Show Eye icon for View Profile, Edit icon for Edit Profile */}
                    {(role === 'HR' || (roles && roles.includes('HR'))) ||
                     (!(roles && roles.includes('MENTOR')) && 
                      !(roles && roles.includes('MENTEE')))
                      ? <Eye className="w-4 h-4 mr-2" />
                      : <Edit className="w-4 h-4 mr-2" />}
                    {/* Show "View Profile" for HR and employees who haven't enrolled as Mentee and are not Mentor */}
                    {(role === 'HR' || (roles && roles.includes('HR'))) ||
                     (!(roles && roles.includes('MENTOR')) && 
                      !(roles && roles.includes('MENTEE')))
                      ? 'View Profile'
                      : 'Edit Profile'}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={handleLogout} className="cursor-pointer text-red-600 focus:text-red-600">
                    <LogOut className="w-4 h-4 mr-2" />
                    Logout
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1 overflow-y-auto bg-transparent">
          <div className="w-full px-3 sm:px-4 md:px-6 lg:px-8 py-3 sm:py-4 lg:py-5 max-w-[1920px] mx-auto">
            <div className="animate-fade-in-up">
              {children}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
};


