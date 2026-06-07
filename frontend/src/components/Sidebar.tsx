import { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { cn } from '@/lib/utils';
import {
  LayoutDashboard,
  UserCheck,
  UserCircle,
  Menu,
  X,
  ChevronRight,
  ChevronLeft,
  Users,
  GraduationCap,
  Briefcase,
  Calendar,
  BarChart3,
  UserPlus,
  CheckCircle2,
  Mail,
} from 'lucide-react';
import { Button } from '@/components/ui/button';

interface NavItem {
  title: string;
  href: string;
  icon: React.ElementType;
  roles?: ('HR' | 'MENTOR' | 'MENTEE' | 'EMPLOYEE')[];
  section?: 'dashboard' | 'manage' | 'menu';
}

const navItems: NavItem[] = [
  {
    title: 'HR Dashboard',
    href: '/dashboard/hr',
    icon: Briefcase,
    roles: ['HR'],
    section: 'dashboard',
  },
  {
    title: 'Manage Mentors',
    href: '/manage-mentors',
    icon: GraduationCap,
    roles: ['HR'],
    section: 'manage',
  },
  {
    title: 'Manage Mentees',
    href: '/manage-mentees',
    icon: Users,
    roles: ['HR'],
    section: 'manage',
  },
  {
    title: 'Manage Programs',
    href: '/manage-programs',
    icon: Calendar,
    roles: ['HR'],
    section: 'manage',
  },
  {
    title: 'Manage Employees',
    href: '/manage-employees',
    icon: Users,
    roles: ['HR'],
    section: 'manage',
  },
  {
    title: 'Email Templates',
    href: '/settings/email-templates',
    icon: Mail,
    roles: ['HR'],
    section: 'manage',
  },
  {
    title: 'Visualization Dashboard',
    href: '/hr-visualization',
    icon: BarChart3,
    roles: ['HR'],
    section: 'menu',
  },
  {
    title: 'Mentor Mentee Pairings',
    href: '/mentor-mentee-pairings',
    icon: UserPlus,
    roles: ['HR'],
    section: 'menu',
  },
  {
    title: 'Pairings Ready for Publish',
    href: '/pairings-ready-for-publish',
    icon: CheckCircle2,
    roles: ['HR'],
    section: 'menu',
  },
  {
    title: 'Mentor Requests',
    href: '/mentor-requests',
    icon: UserCheck,
    roles: ['HR'],
    section: 'menu',
  },
  {
    title: 'Mentor Dashboard',
    href: '/dashboard/mentor',
    icon: GraduationCap,
    roles: ['MENTOR'],
    section: 'dashboard',
  },
  {
    title: 'Mentee Dashboard',
    href: '/dashboard/mentee',
    icon: Users,
    roles: ['MENTEE'],
    section: 'dashboard',
  },
  {
    title: 'Employee Dashboard',
    href: '/dashboard/employee',
    icon: LayoutDashboard,
    roles: ['EMPLOYEE'],
    section: 'dashboard',
  },
  {
    title: 'Selected Mentors',
    href: '/selected-mentors',
    icon: UserCheck,
    roles: ['MENTEE'],
    section: 'menu',
  },
  {
    title: 'Assigned Mentors',
    href: '/assigned-mentors',
    icon: UserCircle,
    roles: ['MENTEE'],
    section: 'menu',
  },
];

export const Sidebar = () => {
  const { roles } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);

  // Filter nav items: show if user has ANY of the required roles
  // Exclude Employee Dashboard if user is enrolled as Mentee
  const filteredNavItems = navItems.filter((item) => {
    // If item has no role requirements, show it
    if (!item.roles) return true;
    
    // If user has no roles, don't show items with role requirements
    if (!roles || roles.length === 0) return false;
    
    // Check if user has any of the required roles
    const hasRequiredRole = item.roles.some(requiredRole => roles.includes(requiredRole));
    
    // If user has MENTEE role, exclude Employee Dashboard
    if (roles.includes('MENTEE') && item.title === 'Employee Dashboard') {
      return false;
    }
    
    return hasRequiredRole;
  });

  const handleNavigation = (href: string) => {
    navigate(href);
    setIsMobileOpen(false);
  };

  return (
    <>
      {/* Mobile menu button */}
      <Button
        variant="ghost"
        size="icon"
        className="lg:hidden fixed top-4 left-4 z-50 bg-white/90 backdrop-blur-sm shadow-lg hover:shadow-xl transition-all duration-200 scale-on-interact"
        onClick={() => setIsMobileOpen(!isMobileOpen)}
      >
        {isMobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
      </Button>

      {/* Sidebar */}
      <aside
        className={cn(
          'fixed left-0 top-0 z-40 h-screen bg-white/98 backdrop-blur-xl border-r border-slate-200/80 shadow-lg transition-all duration-300 ease-out',
          'lg:translate-x-0',
          isMobileOpen ? 'translate-x-0 animate-slide-in-left' : '-translate-x-full',
          isCollapsed ? 'w-20' : 'w-64'
        )}
      >
        <div className="flex h-full flex-col">
          {/* Logo/Brand with Collapse Button */}
          <div className={cn(
            "flex items-center border-b border-slate-200 transition-all duration-300",
            isCollapsed ? "h-16 justify-center px-2" : "h-16 px-6"
          )}>
            {isCollapsed ? (
              <div className="w-10 h-10 flex items-center justify-center flex-shrink-0">
                <img src="/Icon.png" alt="N&N" className="w-full h-full object-contain" />
              </div>
            ) : (
              <div className="h-12 w-auto flex items-center justify-start">
                <img src="/Logo.png" alt="Nudge and Nurture" className="h-full w-auto object-contain" />
              </div>
            )}

            {/* Collapse Button - Desktop Only */}
            <Button
              variant="ghost"
              size="icon"
              className={cn(
                "hidden lg:flex w-7 h-7 hover:bg-teal-50 text-slate-600 hover:text-teal-600 transition-colors",
                !isCollapsed && "ml-auto"
              )}
              onClick={() => setIsCollapsed(!isCollapsed)}
              title={isCollapsed ? "Expand Sidebar" : "Collapse Sidebar"}
            >
              {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            </Button>
          </div>

          {/* Navigation */}
          <nav className="flex-1 space-y-1 px-3 py-4 overflow-y-auto">
            {/* Helper function to render nav items */}
            {(() => {
              const renderNavItem = (item: NavItem) => {
                const Icon = item.icon;
                const isActive = location.pathname === item.href ||
                  (item.href.startsWith('/dashboard/') && location.pathname.startsWith(item.href));

                return (
                  <button
                    key={item.href}
                    onClick={() => handleNavigation(item.href)}
                    className={cn(
                      'w-full flex items-center rounded-lg text-sm font-medium transition-all duration-200 ease-out scale-on-interact',
                      isCollapsed ? 'justify-center px-2 py-2.5' : 'gap-3 px-3 py-2.5',
                      isActive
                        ? 'bg-teal-50 text-teal-700 font-semibold shadow-sm shadow-teal-500/5'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors'
                    )}
                    title={isCollapsed ? item.title : undefined}
                  >
                    <Icon
                      className={cn(
                        'w-5 h-5 flex-shrink-0',
                        isActive ? 'text-teal-600' : 'text-slate-500'
                      )}
                    />
                    {!isCollapsed && (
                      <>
                        <span className="flex-1 text-left">{item.title}</span>
                        {isActive && (
                          <ChevronRight className="w-4 h-4 text-teal-600" />
                        )}
                      </>
                    )}
                  </button>
                );
              };

              const dashboardItems = filteredNavItems.filter(item => item.section === 'dashboard' || (!item.section && item.href.startsWith('/dashboard/')));
              const manageItems = filteredNavItems.filter(item => item.section === 'manage');
              const menuItems = filteredNavItems.filter(item => item.section === 'menu' || (!item.section && !item.href.startsWith('/dashboard/') && item.section !== 'manage'));

              return (
                <>
                  {/* Dashboard section */}
                  {dashboardItems.length > 0 && (
                    <>
                      {!isCollapsed && (
                        <div className="px-3 py-2">
                          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Dashboards</p>
                        </div>
                      )}
                      {dashboardItems.map(renderNavItem)}
                    </>
                  )}

                  {/* Manage section */}
                  {manageItems.length > 0 && (
                    <>
                      {!isCollapsed && (
                        <div className="px-3 py-2 mt-4">
                          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Manage</p>
                        </div>
                      )}
                      {manageItems.map(renderNavItem)}
                    </>
                  )}

                  {/* Menu section */}
                  {menuItems.length > 0 && (
                    <>
                      {!isCollapsed && (
                        <div className="px-3 py-2 mt-4">
                          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Menu</p>
                        </div>
                      )}
                      {menuItems.map(renderNavItem)}
                    </>
                  )}
                </>
              );
            })()}
          </nav>

          {/* Footer */}
          {!isCollapsed && (
            <div className="border-t border-slate-200 p-4">
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-3 px-3 py-2 rounded-lg bg-slate-50">
                  <div className="w-8 h-8 rounded-full bg-gradient-to-br from-teal-500 to-emerald-600 flex items-center justify-center overflow-hidden border border-white/50 shrink-0">
                    {useAuth().user?.profile_photo_url ? (
                      <img
                        src={useAuth().user!.profile_photo_url!}
                        alt="Profile"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <UserCircle className="w-4 h-4 text-white" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-slate-900">Roles</p>
                    <p className="text-xs text-slate-500 truncate">
                      {roles && roles.length > 0
                        ? (() => {
                          // Display roles in hierarchy: HR > MENTOR > MENTEE > EMPLOYEE
                          const roleOrder = ['HR', 'MENTOR', 'MENTEE', 'EMPLOYEE'];
                          const sortedRoles = roles
                            .filter(r => roleOrder.includes(r))
                            .sort((a, b) => roleOrder.indexOf(a) - roleOrder.indexOf(b));
                          return sortedRoles.join(' / ');
                        })()
                        : 'User'}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Mobile overlay */}
        {isMobileOpen && (
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-sm z-30 lg:hidden animate-fade-in"
            onClick={() => setIsMobileOpen(false)}
          />
        )}
      </aside>
    </>
  );
};
