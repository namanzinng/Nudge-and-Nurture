import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Layout } from '@/components/Layout';
import { useAuth } from '@/contexts/AuthContext';
import { apiClient, type Mentee } from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Calendar, Users, AlertCircle, CheckCircle } from 'lucide-react';
import { EmployeeProfileModal } from '@/components/EmployeeProfileModal';
import { formatDate } from '@/lib/utils';

export const EmployeeDashboard = () => {
  const { user, oracleProfile, activeProgram, setRole, setRoles, role, roles } = useAuth();
  const navigate = useNavigate();
  const [isEnrolling, setIsEnrolling] = useState(false);
  const [enrollmentError, setEnrollmentError] = useState<string | null>(null);
  const [isEnrolled, setIsEnrolled] = useState(false);
  const [menteeProfile, setMenteeProfile] = useState<Mentee | null>(null);
  const [showViewProfile, setShowViewProfile] = useState(false);

  // Check if user is eligible and already enrolled
  useEffect(() => {
    const checkEnrollment = async () => {
      if (!activeProgram || !user) return;

      try {
        const mentees = await apiClient.getMentees();
        const enrolled = mentees.find(m => m.program === activeProgram.id);
        if (enrolled) {
          setIsEnrolled(true);
          setMenteeProfile(enrolled);
        }
      } catch (error) {
        // User might not be enrolled yet, which is fine
        console.log('Enrollment check:', error);
      }
    };

    checkEnrollment();
  }, [activeProgram, user]);

  // Expose function to open profile modal (for Layout.tsx to call directly)
  useEffect(() => {
    // Store the open function globally so Layout can call it
    (window as any).openEmployeeViewProfile = () => {
      console.log('openEmployeeViewProfile called directly');
      setShowViewProfile(true);
    };

    return () => {
      delete (window as any).openEmployeeViewProfile;
    };
  }, []);

  // Check if we should open View Profile modal (from Layout.tsx)
  useEffect(() => {
    // Check sessionStorage immediately on mount
    const checkAndOpenProfile = () => {
      const shouldOpenProfile = sessionStorage.getItem('openEditProfile') || sessionStorage.getItem('openViewProfile');
      if (shouldOpenProfile === 'true') {
        console.log('Opening View Profile from sessionStorage', { user: !!user, oracleProfile: !!oracleProfile });
        setShowViewProfile(true);
        sessionStorage.removeItem('openEditProfile');
        sessionStorage.removeItem('openViewProfile');
        return true;
      }
      return false;
    };

    // Check immediately
    const alreadyOpened = checkAndOpenProfile();

    // Listen for custom event (for when already on Employee Dashboard)
    const handleOpenViewProfile = () => {
      console.log('Opening View Profile from custom event', { user: !!user, oracleProfile: !!oracleProfile, showViewProfile });
      setShowViewProfile(true);
      sessionStorage.removeItem('openViewProfile');
    };

    window.addEventListener('openViewProfile', handleOpenViewProfile);

    // Check sessionStorage periodically when component is mounted (as fallback)
    // Only if modal hasn't been opened yet
    let checkInterval: number | null = null;
    if (!alreadyOpened) {
      checkInterval = setInterval(() => {
        const shouldOpen = sessionStorage.getItem('openViewProfile');
        if (shouldOpen === 'true') {
          console.log('Opening View Profile from interval check', { user: !!user, oracleProfile: !!oracleProfile });
          setShowViewProfile(true);
          sessionStorage.removeItem('openViewProfile');
          if (checkInterval) clearInterval(checkInterval);
        }
      }, 100);

      // Clean up after 2 seconds (enough time for event/listener to work)
      setTimeout(() => {
        if (checkInterval) clearInterval(checkInterval);
      }, 2000);
    }

    return () => {
      window.removeEventListener('openViewProfile', handleOpenViewProfile);
      if (checkInterval) clearInterval(checkInterval);
    };
  }, [user, oracleProfile]); // Re-run when user/oracleProfile changes

  // Check if user's band is eligible: only if band is in program's mentee_grades (strict list match)
  const isEligible = () => {
    if (!activeProgram) return false;
    const userBand = oracleProfile?.band || user?.band;
    if (!userBand) return false;

    const menteeGrades = Array.isArray(activeProgram.mentee_grades)
      ? activeProgram.mentee_grades
      : activeProgram.mentee_grades ? [activeProgram.mentee_grades] : [];

    if (menteeGrades.length === 0) return false;

    // Normalize for comparison (strip, uppercase; M-4 and M4 both become "M4" or "M-4" depending on list format)
    const normalizedUserBand = String(userBand).trim().toUpperCase().replace(/^M-?(\d+)$/i, (_, n) => `M-${n}`);
    const normalizedGrades = menteeGrades.map((g: string) =>
      String(g).trim().toUpperCase().replace(/^M-?(\d+)$/i, (_, n) => `M-${n}`)
    );

    return normalizedGrades.includes(normalizedUserBand);
  };

  const getUserBand = () => {
    return oracleProfile?.band || user?.band || 'N/A';
  };

  const handleEnroll = async () => {
    if (!activeProgram) return;

    setIsEnrolling(true);
    setEnrollmentError(null);

    try {
      const mentee = await apiClient.enrollInProgram();
      setIsEnrolled(true);
      setMenteeProfile(mentee);

      // Update role immediately to MENTEE so Dashboard shows MenteeDashboard
      if (setRole) {
        setRole('MENTEE');
      }

      // Update roles array to include MENTEE
      if (setRoles) {
        // Get current roles from localStorage or use empty array
        const storedRoles = localStorage.getItem('user_roles');
        const currentRoles = storedRoles ? JSON.parse(storedRoles) : [];
        const updatedRoles = currentRoles.includes('MENTEE')
          ? currentRoles
          : [...currentRoles, 'MENTEE'];
        setRoles(updatedRoles);
        localStorage.setItem('user_roles', JSON.stringify(updatedRoles));
      }

      // Update user in localStorage with new role
      if (user) {
        const updatedUser = { ...user, role: 'MENTEE' };
        localStorage.setItem('user', JSON.stringify(updatedUser));
      }

      // Redirect to Mentee Dashboard where they will complete their profile
      // The Mentee Dashboard will automatically show profile completion form
      // if mentee status is 'ENROLLED'
      navigate('/dashboard/mentee');
    } catch (error: any) {
      console.error('Enrollment error:', {
        message: error?.message,
        originalMessage: error?.originalMessage,
        status: error?.status,
        data: error?.data,
        timestamp: new Date().toISOString()
      });
      const apiMessage = error?.message || error?.originalMessage || error?.data?.message;
      setEnrollmentError(apiMessage || 'Something went wrong, try again.');
    } finally {
      setIsEnrolling(false);
    }
  };


  return (
    <Layout title="Employee Dashboard">
      <div className="space-y-4 sm:space-y-5 lg:space-y-6 animate-fade-in">
        {/* Page Header */}
        {/* <div className="mb-8 animate-slide-up">
          <div className="flex items-center gap-4 mb-3">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-emerald-500 via-teal-600 to-cyan-600 flex items-center justify-center shadow-lg shadow-teal-500/30">
              <Users className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-3xl sm:text-4xl font-extrabold gradient-text tracking-tight">Employee Dashboard</h1>
              <p className="text-slate-600 mt-1 text-lg">View program details and manage enrollment</p>
            </div>
          </div>
        </div> */}

        {/* Active Program Card */}
        {activeProgram && (
          <Card className="border-l-4 border-l-teal-500 shadow-xl shadow-teal-500/10 card-hover animate-slide-up stagger-1">
            <CardHeader className="pb-4">
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <div className="flex items-center gap-4 mb-2">
                    <div className="w-14 h-14 rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 flex items-center justify-center shadow-lg shadow-teal-500/30">
                      <Users className="w-7 h-7 text-white" />
                    </div>
                    <div>
                      <CardTitle className="text-3xl font-bold text-slate-900">{activeProgram.title}</CardTitle>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 ml-4">
                  {isEnrolled && (
                    <Badge variant="default" className="gap-1.5 px-4 py-2 font-semibold shadow-md text-sm">
                      <CheckCircle className="w-4 h-4" />
                      Enrolled
                    </Badge>
                  )}
                  <Badge variant="secondary" className="gap-1.5 px-4 py-2 font-semibold text-sm">
                    <Users className="w-4 h-4" />
                    Active
                  </Badge>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6 pt-4 border-t border-slate-100">
                <div className="flex items-start gap-4 p-5 rounded-xl bg-gradient-to-br from-teal-50 to-emerald-50/50 border-2 border-teal-100 hover:shadow-md transition-all duration-300 animate-scale-in stagger-1">
                  <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-teal-100 to-emerald-100 flex items-center justify-center flex-shrink-0 shadow-md">
                    <Calendar className="w-6 h-6 text-teal-600" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-teal-700 uppercase tracking-wider mb-2">Start Date</p>
                    <p className="text-lg font-extrabold text-slate-900">{formatDate(activeProgram.start_date)}</p>
                  </div>
                </div>
                <div className="flex items-start gap-4 p-5 rounded-xl bg-gradient-to-br from-purple-50 to-pink-50/50 border-2 border-purple-100 hover:shadow-md transition-all duration-300 animate-scale-in stagger-2">
                  <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-purple-100 to-pink-100 flex items-center justify-center flex-shrink-0 shadow-md">
                    <Users className="w-6 h-6 text-purple-600" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-purple-700 uppercase tracking-wider mb-2">Eligible Grades</p>
                    <p className="text-lg font-extrabold text-slate-900">
                      {Array.isArray(activeProgram.mentee_grades)
                        ? activeProgram.mentee_grades.join(', ')
                        : activeProgram.mentee_grades}
                    </p>
                  </div>
                </div>
              </div>

              {/* Not eligible: user's band is not in program mentee_grades */}
              {!isEnrolled &&
               !isEligible() &&
               role === 'EMPLOYEE' &&
               (oracleProfile?.band || user?.band) &&
               !(roles && roles.includes('HR')) &&
               !(roles && roles.includes('MENTOR')) && (
                <div className="pt-6 border-t border-slate-200">
                  <div className="flex items-center gap-3 text-sm text-amber-700 bg-gradient-to-r from-amber-50 to-orange-50 border-l-4 border-amber-500 p-4 rounded-r-lg">
                    <AlertCircle className="w-10 h-10 flex-shrink-0 text-amber-600" />
                    <div>
                      <p className="font-semibold text-amber-900">Not eligible for enrollment</p>
                      <p className="text-amber-700 mt-0.5">
                        Your band ({getUserBand()}) is not in the eligible grades for this program ({Array.isArray(activeProgram.mentee_grades) ? activeProgram.mentee_grades.join(', ') : activeProgram.mentee_grades}).
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Enrollment Section - Only show to eligible EMPLOYEE users (not HR, not MENTOR) */}
              {!isEnrolled && 
               isEligible() && 
               role === 'EMPLOYEE' && 
               !(roles && roles.includes('HR')) && 
               !(roles && roles.includes('MENTOR')) && (
                <div className="pt-6 border-t border-slate-200">
                  <div className="space-y-4">
                    <div className="flex items-center gap-3 text-sm text-green-700 bg-gradient-to-r from-green-50 to-emerald-50 border-l-4 border-green-500 p-4 rounded-r-lg">
                      <div className="w-10 h-10 rounded-full bg-green-100 flex items-center justify-center flex-shrink-0">
                        <CheckCircle className="w-5 h-5 text-green-600" />
                      </div>
                      <div>
                        <p className="font-semibold text-green-900">Eligible for Enrollment</p>
                        <p className="text-green-700 mt-0.5">
                          Your band ({getUserBand()}) qualifies for this program
                        </p>
                      </div>
                    </div>
                    {enrollmentError && (
                      <div className="bg-red-50 border-l-4 border-red-500 text-red-700 text-sm p-4 rounded-r-lg flex items-start gap-3">
                        <AlertCircle className="w-5 h-5 mt-0.5 flex-shrink-0" />
                        <div>
                          <p className="font-semibold text-red-900">Enrollment Error</p>
                          <p className="text-red-700 mt-0.5">{enrollmentError}</p>
                        </div>
                      </div>
                    )}
                    <Button
                      onClick={handleEnroll}
                      disabled={isEnrolling}
                      className="w-full sm:w-auto h-11 px-6 font-semibold shadow-lg shadow-teal-500/20 hover:shadow-xl transition-all bg-teal-600 hover:bg-teal-700"
                      size="lg"
                    >
                      {isEnrolling ? (
                        <span className="flex items-center gap-2">
                          <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                          Enrolling...
                        </span>
                      ) : (
                        'Enroll in Program'
                      )}
                    </Button>
                  </div>
                </div>
              )}

              {isEnrolled && menteeProfile && (
                <div className="pt-6 border-t border-slate-200">
                  <div className="bg-gradient-to-r from-teal-50 to-sky-50 border-l-4 border-teal-500 p-5 rounded-r-lg">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-teal-100 flex items-center justify-center flex-shrink-0">
                        <CheckCircle className="w-5 h-5 text-teal-600" />
                      </div>
                      <div>
                        <p className="font-bold text-teal-700 mb-1">
                          Enrollment Status: {menteeProfile.status.replace('_', ' ')}
                        </p>
                        <p className="text-sm text-teal-600">
                          Enrolled on: {new Date(menteeProfile.enrolled_at).toLocaleDateString('en-GB')}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Program Description */}
              {activeProgram.description && (
                <>
                  <div className="pt-6 border-t border-slate-200">
                    <div className="flex items-center gap-3 mb-4">
                      <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 flex items-center justify-center shadow-md">
                        <Users className="w-5 h-5 text-white" />
                      </div>
                      <div>
                        <h3 className="text-xl font-bold text-slate-900">Program Description</h3>
                        <p className="text-sm text-slate-600 mt-0.5">Learn more about this mentorship program</p>
                      </div>
                    </div>
                    <div className="prose prose-slate max-w-none">
                      <div className="text-base text-slate-700 leading-relaxed">
                        {(() => {
                          const parts = activeProgram.description.split('\n\n');
                          return parts.map((paragraph, idx) => {
                            const trimmed = paragraph.trim();
                            if (!trimmed) return null;

                            // Check if paragraph is a heading (starts with ** or is short line without period)
                            if (trimmed.startsWith('**') && trimmed.endsWith('**')) {
                              const heading = trimmed.replace(/\*\*/g, '');
                              return (
                                <h4 key={idx} className="text-lg font-bold text-slate-900 mt-6 mb-3 first:mt-0">
                                  {heading}
                                </h4>
                              );
                            }
                            
                            // Check if it's a heading (short line, no period, likely a title)
                            if (trimmed.length < 80 && !trimmed.includes('.') && trimmed.length > 0 && !trimmed.includes('\n')) {
                              return (
                                <h4 key={idx} className="text-lg font-bold text-slate-900 mt-6 mb-3 first:mt-0">
                                  {trimmed}
                                </h4>
                              );
                            }

                            // Check if it contains list items (lines starting with -, •, or numbers)
                            const lines = trimmed.split('\n').map(l => l.trim()).filter(l => l);
                            const hasListItems = lines.some(line => 
                              line.match(/^[-•]\s/) || 
                              line.match(/^\d+\.\s/) ||
                              (line.startsWith('-') && line.length > 1)
                            );

                            if (hasListItems) {
                              const listItems = lines.filter(line => 
                                line.match(/^[-•]\s/) || 
                                line.match(/^\d+\.\s/) ||
                                (line.startsWith('-') && line.length > 1)
                              );
                              
                              if (listItems.length > 0) {
                                return (
                                  <ul key={idx} className="list-disc list-inside space-y-2 mt-4 mb-4 ml-4">
                                    {listItems.map((item, itemIdx) => {
                                      const cleanItem = item.replace(/^[-•]\s*|\d+\.\s*/, '').trim();
                                      return (
                                        <li key={itemIdx} className="text-base text-slate-700">
                                          {cleanItem}
                                        </li>
                                      );
                                    })}
                                  </ul>
                                );
                              }
                            }

                            // Regular paragraph - preserve line breaks within paragraph
                            return (
                              <p key={idx} className="mb-4 text-base text-slate-700 leading-relaxed whitespace-pre-line">
                                {trimmed}
                              </p>
                            );
                          });
                        })()}
                      </div>
                    </div>
                    {/* Warning about mentor selection submission */}
                    <div className="mt-6 bg-amber-50 border-l-4 border-amber-500 p-4 rounded-r-lg">
                      <div className="flex items-start gap-3">
                        <AlertCircle className="w-5 h-5 text-amber-600 mt-0.5 flex-shrink-0" />
                        <div>
                          <p className="text-sm font-semibold text-amber-900 mb-1">Important Notice</p>
                          <p className="text-sm text-amber-800">
                            Once mentor selection has been submitted, it cannot be changed. Please review your selections carefully before submitting.
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Program Configuration */}
                  <div className="pt-6 border-t border-slate-200">
                    <h3 className="text-lg font-semibold text-slate-900 mb-4">Program Configuration</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                      <div className="p-4 rounded-lg bg-gradient-to-br from-teal-50 to-emerald-50 border border-teal-100">
                        <p className="text-xs font-semibold text-teal-700 uppercase tracking-wide mb-1">Token Points</p>
                        <p className="text-2xl font-bold text-slate-900">{activeProgram.token_points}</p>
                        <p className="text-xs text-slate-600 mt-1">Total points to allocate</p>
                      </div>
                      <div className="p-4 rounded-lg bg-gradient-to-br from-sky-50 to-blue-50 border border-sky-100">
                        <p className="text-xs font-semibold text-sky-700 uppercase tracking-wide mb-1">Max allocation per Mentor</p>
                        <p className="text-2xl font-bold text-slate-900">{activeProgram.max_points_per_mentor}</p>
                        <p className="text-xs text-slate-600 mt-1">Points per mentor</p>
                      </div>
                      <div className="p-4 rounded-lg bg-gradient-to-br from-purple-50 to-pink-50 border border-purple-100">
                        <p className="text-xs font-semibold text-purple-700 uppercase tracking-wide mb-1">Mentor Selection</p>
                        <p className="text-2xl font-bold text-slate-900">Min 2 - Max {activeProgram.max_mentor_selection}</p>
                        <p className="text-xs text-slate-600 mt-1">Mentors you can select</p>
                      </div>
                      <div className="p-4 rounded-lg bg-gradient-to-br from-pink-50 to-rose-50 border border-pink-100">
                        <p className="text-xs font-semibold text-pink-700 uppercase tracking-wide mb-1">Mentees/Mentor</p>
                        <p className="text-2xl font-bold text-slate-900">{activeProgram.max_mentee_per_mentor}</p>
                        <p className="text-xs text-slate-600 mt-1">Max mentees per mentor</p>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        )}

        {/* View Profile Modal for Employees */}
        {showViewProfile && (
          <EmployeeProfileModal
            isOpen={showViewProfile}
            onClose={() => {
              console.log('Closing View Profile modal');
              setShowViewProfile(false);
            }}
            employee={user ? {
              name: user.name || '',
              designation: oracleProfile?.designation || user.designation || '',
              department: oracleProfile?.department || user.department || '',
              business_unit: oracleProfile?.business_unit || user.business_unit || '',
              location: oracleProfile?.location || user.location || '',
              email: user.email || '',
              contact_no: user.contact_no || '',
              band: oracleProfile?.band || user.band || '',
              essar_experience: oracleProfile?.essar_experience || user.essar_experience || undefined,
              qualifications: oracleProfile?.qualifications || user.qualifications || '',
              profile_photo_url: user.profile_photo_url
            } : null}
          />
        )}
      </div>
    </Layout>
  );
};
