import { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Layout } from '@/components/Layout';
import { apiClient, type Program, type Mentor, type MentorMenteePairing } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Users, TrendingUp, Clock, ChevronDown, ChevronUp, Calendar, Eye, List, Grid, User, Save, Building2, Briefcase, MapPin, Award, Mail, Phone, AlertCircle, UserCheck } from 'lucide-react';
import { EmployeeProfileModal } from '@/components/EmployeeProfileModal';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { CardSkeleton, StatsSkeleton, TableSkeleton } from '@/components/ui/skeleton';
import { cn, formatName, formatDate } from '@/lib/utils';

export const HRDashboard = () => {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [activeProgram, setActiveProgram] = useState<Program | null>(null);
  const [mentors, setMentors] = useState<Mentor[]>([]);
  const [mentees, setMentees] = useState<any[]>([]);
  const [pairings, setPairings] = useState<MentorMenteePairing[]>([]);
  const [leaderboard, setLeaderboard] = useState<Array<{
    rank: number;
    mentor_id: number;
    mentor_name: string;
    mentor_designation: string;
    mentor_department: string;
    mentor_business_unit?: string;
    total_points: number;
    mentee_count: number;
    selections: Array<{
      id: number;
      mentee_id: number;
      mentee_name: string;
      mentee_business_unit?: string;
      mentee_department?: string;
      points_allocated: number;
      submitted_at: string;
      learning_goals?: string;
      pairing_id?: number;
      is_sent?: boolean;
    }>;
  }>>([]);
  const [selectedMentorForModal, setSelectedMentorForModal] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [isProgramExpanded, setIsProgramExpanded] = useState(false);
  const [pendingNominationsCount, setPendingNominationsCount] = useState<number>(0);
  const [leaderboardView, setLeaderboardView] = useState<'list' | 'card'>('list');
  const [selectedProfile, setSelectedProfile] = useState<{
    name: string;
    designation?: string;
    department?: string;
    business_unit?: string;
    location?: string;
    email?: string;
    contact_no?: string;
    band?: string;
    essar_experience?: number;
    qualifications?: string;
    profile_photo_url?: string;
    has_profile_photo?: boolean;
  } | null>(null);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [selectedProfileIsMentor, setSelectedProfileIsMentor] = useState(false);
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [userMentee, setUserMentee] = useState<any>(null); // Store mentee record if HR is enrolled
  const [profileData, setProfileData] = useState({
    name: '',
    email: '',
    contact_no: '',
    profile_photo: '',
    // Mentee-specific fields
    skills: '',
    about_me: '',
    linkedin_url: '',
  });
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);


  const openMentorSelectionsModal = (mentorId: number) => {
    setSelectedMentorForModal(mentorId);
  };

  const closeMentorSelectionsModal = () => {
    setSelectedMentorForModal(null);
  };

  const getSelectedMentorEntry = () => {
    if (!selectedMentorForModal) return null;
    return leaderboard.find(entry => entry.mentor_id === selectedMentorForModal);
  };

  // Calculate preference rank for each mentee's mentor selections
  const getPreferenceRank = (menteeId: number, mentorId: number): number | null => {
    const allSelections: Array<{ mentor_id: number; points_allocated: number; submitted_at?: string }> = [];

    leaderboard.forEach(mentorEntry => {
      mentorEntry.selections.forEach(selection => {
        if (selection.mentee_id === menteeId) {
          allSelections.push({
            mentor_id: mentorEntry.mentor_id,
            points_allocated: selection.points_allocated,
            submitted_at: selection.submitted_at
          });
        }
      });
    });

    allSelections.sort((a, b) => {
      if (b.points_allocated !== a.points_allocated) {
        return b.points_allocated - a.points_allocated;
      }
      if (a.submitted_at && b.submitted_at) {
        return new Date(a.submitted_at).getTime() - new Date(b.submitted_at).getTime();
      }
      return 0;
    });

    const rank = allSelections.findIndex(s => s.mentor_id === mentorId) + 1;
    return rank > 0 ? rank : null;
  };

  const formatPreferenceRank = (rank: number | null): string => {
    if (!rank) return '';
    const suffixes = ['th', 'st', 'nd', 'rd'];
    const v = rank % 100;
    return rank + (suffixes[(v - 20) % 10] || suffixes[v] || suffixes[0]) + ' Preference';
  };

  useEffect(() => {
    loadData();
  }, [user]);

  // Check for edit profile flag on mount and location changes
  useEffect(() => {
    const shouldOpen = window.location.hash === '#edit-profile' || sessionStorage.getItem('openEditProfile') === 'true';
    if (shouldOpen) {
      setShowEditProfile(true);
      window.history.replaceState(null, '', window.location.pathname);
      sessionStorage.removeItem('openEditProfile');
    }
  }, [location]);

  // Populate profile data when user is loaded and edit modal is opened
  useEffect(() => {
    if (user && showEditProfile) {
      if (userMentee) {
        // HR user is enrolled as mentee - show mentee profile form
        const existingPhoto = userMentee.profile_photo_url || user.profile_photo_url || null;
        setProfileData({
          name: user.name || '',
          email: user.email || '',
          contact_no: user.contact_no || '',
          profile_photo: '',
          skills: userMentee.skills || '',
          about_me: userMentee.about_me || '',
          linkedin_url: (userMentee as any).linkedin_url || '',
        });
        if (existingPhoto) {
          setPhotoPreview(existingPhoto);
        } else {
          setPhotoPreview(null);
        }
      } else {
        // HR user is not enrolled as mentee - show employee profile form
        setProfileData({
          name: user.name || '',
          email: user.email || '',
          contact_no: user.contact_no || '',
          profile_photo: '',
          skills: '',
          about_me: '',
          linkedin_url: '',
        });

        // Load profile photo if available
        if (user.profile_photo_url) {
          setPhotoPreview(user.profile_photo_url);
        }
      }
    }
  }, [user, userMentee, showEditProfile]);

  const loadData = async () => {
    try {
      // Phase 1: Critical data for above-the-fold (program, leaderboard, mentors, pairings) – show UI when done
      const [activeProgramData, mentorsData, pairingsData, leaderboardData] = await Promise.all([
        apiClient.getActiveProgram(),
        apiClient.getMentors(),
        apiClient.getPairings(),
        apiClient.getLeaderboard().catch(() => ({ success: false, leaderboard: [], total_mentors: 0 })),
      ]);
      setActiveProgram(activeProgramData);
      const publishedMentors = mentorsData.filter((m: Mentor) => m.status === 'PUBLISHED');
      setMentors(publishedMentors);
      setPairings(pairingsData);
      if (leaderboardData.success) {
        const publishedMentorIds = new Set(publishedMentors.map((m: Mentor) => m.id));
        const publishedLeaderboard = leaderboardData.leaderboard.filter((entry: any) =>
          publishedMentorIds.has(entry.mentor_id)
        );
        setLeaderboard(publishedLeaderboard);
      }
      setLoading(false);

      // Phase 2: Secondary data (mentees, pending nominations) – load in background
      const [menteesData, pendingNominationsData] = await Promise.all([
        apiClient.getMentees().catch(() => []),
        apiClient.getPendingNominations().catch(() => ({ success: false, count: 0, requests: [] })),
      ]);
      setMentees(menteesData);
      if (pendingNominationsData.success) {
        setPendingNominationsCount(pendingNominationsData.count || pendingNominationsData.requests?.length || 0);
      } else {
        setPendingNominationsCount(0);
      }
      if (user && menteesData && menteesData.length > 0) {
        const currentUserMentee = menteesData.find((m: any) => m.user?.id === user.id || m.user_id === user.id);
        setUserMentee(currentUserMentee || null);
      }
    } catch (error) {
      console.error('Error loading data:', error);
    } finally {
      setLoading(false);
    }
  };


  const openProfile = (employee: {
    name: string;
    designation?: string;
    department?: string;
    business_unit?: string;
    location?: string;
    email?: string;
    contact_no?: string;
    band?: string;
    essar_experience?: number;
    qualifications?: string;
    profile_photo_url?: string;
    has_profile_photo?: boolean;
  }, isMentor: boolean) => {
    setSelectedProfile(employee);
    setSelectedProfileIsMentor(isMentor);
    setIsProfileModalOpen(true);
  };

  const handleSaveProfile = async () => {
    if (!user) return;

    try {
      if (userMentee) {
        // HR user is enrolled as mentee - update mentee profile
        const menteeUpdateData: any = {
          skills: profileData.skills,
          about_me: profileData.about_me,
          linkedin_url: profileData.linkedin_url,
        };

        // Handle profile photo if changed
        if (profileData.profile_photo) {
          menteeUpdateData.profile_photo = profileData.profile_photo;
        }

        await apiClient.updateMenteeProfile(userMentee.id, menteeUpdateData);
        await loadData(); // Reload to get updated mentee data
        setShowEditProfile(false);
        setPhotoPreview(null);
        alert('Mentee profile updated successfully!');
      } else {
        // HR user is not enrolled as mentee - update employee profile
        const updateData: any = {
          name: profileData.name,
          email: profileData.email,
          contact_no: profileData.contact_no,
        };

        // Handle profile photo if changed
        if (profileData.profile_photo) {
          updateData.profile_photo = profileData.profile_photo;
        }

        await apiClient.updateUser(user.id, updateData);

        // Refresh user data
        window.location.reload();
      }
    } catch (error: any) {
      console.error('Error updating profile:', error);
      alert(`Error updating profile: ${error.message || 'Unknown error'}`);
    }
  };

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        const base64String = reader.result as string;
        setProfileData({ ...profileData, profile_photo: base64String });
        setPhotoPreview(base64String);
      };
      reader.readAsDataURL(file);
    }
  };

  if (loading) {
    return (
      <Layout>
        <div className="space-y-6 container-responsive py-6 animate-fade-in">
          {/* Stats Skeleton */}
          <StatsSkeleton count={4} />

          {/* Program Card Skeleton */}
          <CardSkeleton className="h-48" />

          {/* Leaderboard Skeleton */}
          <div>
            <div className="mb-4">
              <div className="h-6 w-48 bg-slate-200/60 rounded animate-pulse"></div>
            </div>
            <TableSkeleton rows={8} cols={5} />
          </div>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="space-y-6 container-responsive py-6 animate-fade-in">
        {/* Active Program Section */}
        <Card className="border-0 shadow-sm bg-gradient-to-br from-white to-teal-50/30 ring-1 ring-slate-100 card-hover">
          <CardHeader className="pb-4 pt-4">
            <div className="flex justify-between items-start">
              <div className="flex-1">
                <div className="flex items-center gap-3 mb-1">
                  <div className="w-10 h-10 rounded-xl bg-teal-100/50 flex items-center justify-center text-teal-600 ring-1 ring-teal-200/50">
                    <Users className="w-5 h-5" />
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center justify-between">
                      <div>
                        <CardTitle className="text-lg font-bold text-slate-800">
                          {activeProgram ? activeProgram.title : 'Active Program'}
                        </CardTitle>
                        <CardDescription className="text-slate-500 mt-0.5 text-xs">
                          {activeProgram ? 'Current mentorship program details and configuration' : 'No active program available'}
                        </CardDescription>
                      </div>
                      {activeProgram && (
                        <Button
                          onClick={() => setIsProgramExpanded(!isProgramExpanded)}
                          variant="ghost"
                          size="sm"
                          className="gap-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 h-7 px-2 text-xs"
                        >
                          {isProgramExpanded ? (
                            <>
                              <ChevronUp className="w-3.5 h-3.5" />
                              Collapse
                            </>
                          ) : (
                            <>
                              <ChevronDown className="w-3.5 h-3.5" />
                              Expand
                            </>
                          )}
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </CardHeader>
          {isProgramExpanded && (
            <CardContent>
              {activeProgram ? (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-4 border-t border-slate-100">
                    <div className="flex items-start gap-4 p-4 rounded-lg bg-slate-50 border border-slate-100">
                      <div className="w-10 h-10 rounded-lg bg-white flex items-center justify-center flex-shrink-0 border border-slate-100">
                        <Calendar className="w-5 h-5 text-teal-600" />
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">Start Date</p>
                        <p className="text-base font-bold text-slate-700">{formatDate(activeProgram.start_date)}</p>
                      </div>
                    </div>
                    <div className="flex items-start gap-4 p-4 rounded-lg bg-slate-50 border border-slate-100">
                      <div className="w-10 h-10 rounded-lg bg-white flex items-center justify-center flex-shrink-0 border border-slate-100">
                        <Users className="w-5 h-5 text-purple-600" />
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">Eligible Grades</p>
                        <p className="text-base font-bold text-slate-700">
                          {Array.isArray(activeProgram.mentee_grades)
                            ? activeProgram.mentee_grades.join(', ')
                            : activeProgram.mentee_grades}
                        </p>
                      </div>
                    </div>
                  </div>

                  {activeProgram.description && (
                    <>
                      <div className="pt-6 border-t border-slate-100">
                        <div className="flex items-center gap-3 mb-3">
                          <div className="w-8 h-8 rounded-lg bg-teal-50 flex items-center justify-center">
                            <Users className="w-4 h-4 text-teal-600" />
                          </div>
                          <div>
                            <h3 className="text-lg font-bold text-slate-800">Program Description</h3>
                          </div>
                        </div>
                        <div className="prose prose-slate max-w-none">
                          <div className="text-sm text-slate-600 leading-relaxed">
                            {(() => {
                              const parts = activeProgram.description.split('\n\n');
                              return parts.map((paragraph, idx) => {
                                const trimmed = paragraph.trim();
                                if (!trimmed) return null;

                                // Check if paragraph is a heading (starts with ** or is short line without period)
                                if (trimmed.startsWith('**') && trimmed.endsWith('**')) {
                                  const heading = trimmed.replace(/\*\*/g, '');
                                  return (
                                    <h4 key={idx} className="text-base font-bold text-slate-800 mt-5 mb-2 first:mt-0">
                                      {heading}
                                    </h4>
                                  );
                                }
                                
                                // Check if it's a heading (short line, no period, likely a title)
                                if (trimmed.length < 80 && !trimmed.includes('.') && trimmed.length > 0 && !trimmed.includes('\n')) {
                                  return (
                                    <h4 key={idx} className="text-base font-bold text-slate-800 mt-5 mb-2 first:mt-0">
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
                                      <ul key={idx} className="list-disc list-inside space-y-1.5 mt-3 mb-3 ml-4">
                                        {listItems.map((item, itemIdx) => {
                                          const cleanItem = item.replace(/^[-•]\s*|\d+\.\s*/, '').trim();
                                          return (
                                            <li key={itemIdx} className="text-sm text-slate-600">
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
                                  <p key={idx} className="mb-3 text-sm text-slate-600 leading-relaxed whitespace-pre-line">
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

                      <div className="pt-6 border-t border-slate-100">
                        <h3 className="text-lg font-semibold text-slate-800 mb-4">Program Configuration</h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                          <div className="p-4 rounded-lg bg-slate-50 border border-slate-100">
                            <p className="text-xs font-semibold text-teal-600 uppercase tracking-wide mb-1">Token Points</p>
                            <p className="text-xl font-bold text-slate-800">{activeProgram.token_points}</p>
                            <p className="text-xs text-slate-500 mt-1">Total points to allocate</p>
                          </div>
                          <div className="p-4 rounded-lg bg-slate-50 border border-slate-100">
                            <p className="text-xs font-semibold text-sky-600 uppercase tracking-wide mb-1">Max allocation per Mentor</p>
                            <p className="text-xl font-bold text-slate-800">{activeProgram.max_points_per_mentor}</p>
                            <p className="text-xs text-slate-500 mt-1">Points per mentor</p>
                          </div>
                          <div className="p-4 rounded-lg bg-slate-50 border border-slate-100">
                            <p className="text-xs font-semibold text-purple-600 uppercase tracking-wide mb-1">Mentor Selection</p>
                            <p className="text-xl font-bold text-slate-800">Min 2 - Max {activeProgram.max_mentor_selection}</p>
                            <p className="text-xs text-slate-500 mt-1">Mentors you can select</p>
                          </div>
                          <div className="p-4 rounded-lg bg-slate-50 border border-slate-100">
                            <p className="text-xs font-semibold text-pink-600 uppercase tracking-wide mb-1">Mentees/Mentor</p>
                            <p className="text-xl font-bold text-slate-800">{activeProgram.max_mentee_per_mentor}</p>
                            <p className="text-xs text-slate-500 mt-1">Max mentees per mentor</p>
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              ) : (
                <div className="py-8 text-center">
                  <p className="text-slate-500 font-medium">No active program. Create one to get started.</p>
                </div>
              )}
            </CardContent>
          )}
        </Card>

        {/* Statistics */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          <Card className="stat-card border border-slate-100 shadow-sm hover:shadow-md transition-all bg-white">
            <CardHeader className="pb-3">
              <CardDescription className="text-xs font-semibold uppercase tracking-wider text-slate-500">Total Mentors</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-3xl font-bold text-slate-800 mb-1">{mentors.length}</p>
                  <p className="text-sm font-medium text-slate-500">
                    <span className="text-emerald-600 font-bold">{mentors.filter(m => m.status === 'PUBLISHED').length}</span> Active
                  </p>
                </div>
                <div className="w-12 h-12 rounded-lg bg-teal-50 flex items-center justify-center">
                  <Users className="w-6 h-6 text-teal-500" />
                </div>
              </div>
            </CardContent>
          </Card>
          <Card className="stat-card border border-slate-100 shadow-sm hover:shadow-md transition-all bg-white">
            <CardHeader className="pb-3">
              <CardDescription className="text-xs font-semibold uppercase tracking-wider text-slate-500">Total Pairings</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-3xl font-bold text-slate-800 mb-1">{pairings.length}</p>
                  <p className="text-sm font-medium text-slate-500">
                    <span className="text-emerald-600 font-bold">{pairings.filter(p => p.status === 'ACCEPTED').length}</span> Accepted
                  </p>
                </div>
                <div className="w-12 h-12 rounded-lg bg-emerald-50 flex items-center justify-center">
                  <TrendingUp className="w-6 h-6 text-emerald-600" />
                </div>
              </div>
            </CardContent>
          </Card>
          <Card className="stat-card border border-slate-100 shadow-sm hover:shadow-md transition-all bg-white">
            <CardHeader className="pb-3">
              <CardDescription className="text-xs font-semibold uppercase tracking-wider text-slate-500">Pending Actions</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-3xl font-bold text-slate-800 mb-1">
                    {pairings.filter(p => p.status === 'PENDING').length}
                  </p>
                  <p className="text-sm font-medium text-slate-500">Awaiting response</p>
                </div>
                <div className="w-12 h-12 rounded-lg bg-teal-50 flex items-center justify-center">
                  <Clock className="w-6 h-6 text-teal-500" />
                </div>
              </div>
            </CardContent>
          </Card>
          <Card 
            className="stat-card border border-slate-100 shadow-sm hover:shadow-md transition-all bg-white cursor-pointer hover:border-purple-200"
            onClick={() => navigate('/mentor-requests')}
          >
            <CardHeader className="pb-3">
              <CardDescription className="text-xs font-semibold uppercase tracking-wider text-slate-500">Pending Mentor Requests</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-3xl font-bold text-slate-800 mb-1">{pendingNominationsCount}</p>
                  <p className="text-sm font-medium text-slate-500">Awaiting approval</p>
                </div>
                <div className="w-12 h-12 rounded-lg bg-purple-50 flex items-center justify-center">
                  <UserCheck className="w-6 h-6 text-purple-600" />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Mentor Leaderboard */}
        <Card className="border-0 shadow-sm bg-white ring-1 ring-slate-100">
          <CardHeader className="pb-4 pt-4 border-b border-slate-50">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-teal-50 flex items-center justify-center text-teal-600 ring-1 ring-teal-100">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <CardTitle className="text-lg font-bold text-slate-800">Mentor Leaderboard</CardTitle>
                <CardDescription className="text-slate-500 text-xs">Mentors selected by mentees (after submission)</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="pt-4">
            <div className="w-full">
              <div className="flex justify-between items-center mb-4">
                <div className="flex gap-1 bg-slate-100/50 p-1 rounded-lg">
                  <Button
                    variant={leaderboardView === 'list' ? 'default' : 'ghost'}
                    size="sm"
                    onClick={() => setLeaderboardView('list')}
                    className={cn(
                      "gap-2 h-7 text-xs font-medium",
                      leaderboardView === 'list' ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-900 hover:bg-slate-200/50"
                    )}
                  >
                    <List className="w-3.5 h-3.5" />
                    List
                  </Button>
                  <Button
                    variant={leaderboardView === 'card' ? 'default' : 'ghost'}
                    size="sm"
                    onClick={() => setLeaderboardView('card')}
                    className={cn(
                      "gap-2 h-7 text-xs font-medium",
                      leaderboardView === 'card' ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-900 hover:bg-slate-200/50"
                    )}
                  >
                    <Grid className="w-3.5 h-3.5" />
                    Card
                  </Button>
                </div>
              </div>
              {(() => {
                // Only show mentors who have at least one mentee selection (after submission)
                const leaderboardWithSelections = leaderboard
                  .filter(
                    (entry) => entry.mentee_count > 0 || entry.total_points > 0 || (entry.selections && entry.selections.length > 0)
                  )
                  .sort((a, b) => (b.total_points ?? 0) - (a.total_points ?? 0));
                if (leaderboardWithSelections.length === 0) {
                  return (
                    <div className="py-10 text-center">
                      <Users className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                      <p className="text-slate-600 font-medium text-sm">No mentor selections yet</p>
                      <p className="text-slate-400 text-xs mt-1">The list will appear here after mentees submit their mentor selections.</p>
                    </div>
                  );
                }
                return leaderboardView === 'list' ? (
                  <div className="space-y-2">
                    {leaderboardWithSelections.map((mentorEntry) => (
                      <div key={mentorEntry.mentor_id} className="group border border-slate-100 rounded-lg hover:border-teal-200 hover:shadow-md transition-all duration-200 bg-white">
                        <div
                          className="px-4 py-3 cursor-pointer"
                          onClick={() => mentorEntry.selections.length > 0 && openMentorSelectionsModal(mentorEntry.mentor_id)}
                        >
                          <div className="flex items-center justify-between gap-4">
                            <div className="flex items-center gap-3 flex-1 min-w-0">
                              {(() => {
                                const mentor = mentors.find(m => m.id === mentorEntry.mentor_id);
                                const hasPhoto = mentor?.has_profile_photo || mentor?.profile_photo_url;
                                const photoSrc = mentor?.profile_photo_url || (mentor?.has_profile_photo ? apiClient.getMentorPhotoUrl(mentorEntry.mentor_id) : null);
                                return (
                                  <div className="relative w-10 h-10 rounded-full flex-shrink-0 overflow-hidden border border-slate-200 bg-slate-100">
                                    {hasPhoto && photoSrc ? (
                                      <img
                                        src={photoSrc}
                                        alt={formatName(mentorEntry.mentor_name)}
                                        className="w-full h-full object-cover"
                                        loading="lazy"
                                        onError={(e) => {
                                          e.currentTarget.style.display = 'none';
                                          e.currentTarget.nextElementSibling?.classList.remove('hidden');
                                        }}
                                      />
                                    ) : null}
                                    <div className={cn(
                                      "absolute inset-0 w-full h-full flex items-center justify-center text-slate-600 font-semibold text-sm",
                                      hasPhoto && photoSrc ? "hidden" : ""
                                    )}>
                                      {formatName(mentorEntry.mentor_name).charAt(0).toUpperCase()}
                                    </div>
                                  </div>
                                );
                              })()}
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <h3 className="text-sm font-bold text-slate-900 group-hover:text-teal-600 transition-colors">{formatName(mentorEntry.mentor_name)}</h3>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-5 w-5 p-0 text-slate-400 hover:text-teal-500"
                                    onClick={async (e) => {
                                      e.stopPropagation();
                                      const mentor = mentors.find(m => m.id === mentorEntry.mentor_id);
                                      if (!mentor?.user) return;
                                      const photoUrl = mentor.profile_photo_url || mentor.user.profile_photo_url || (mentor.has_profile_photo ? apiClient.getMentorPhotoUrl(mentorEntry.mentor_id) : undefined);
                                      openProfile({
                                        name: formatName(mentor.user.name),
                                        designation: mentor.user.designation,
                                        department: mentor.user.department,
                                        business_unit: mentor.user.business_unit,
                                        location: mentor.user.location,
                                        email: mentor.user.email,
                                        contact_no: mentor.user.contact_no,
                                        band: mentor.user.band,
                                        essar_experience: mentor.user.essar_experience,
                                        qualifications: mentor.user.qualifications ?? mentor.qualifications,
                                        profile_photo_url: photoUrl
                                      }, true);
                                    }}
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                  </Button>
                                </div>
                                <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
                                  {mentorEntry.mentor_designation && <span className="truncate max-w-[150px]">{mentorEntry.mentor_designation}</span>}
                                  {mentorEntry.mentor_department && (
                                    <>
                                      <span className="text-slate-300">•</span>
                                      <span className="truncate max-w-[150px]">{mentorEntry.mentor_department}</span>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-4 flex-shrink-0">
                              <div className="text-right">
                                <div className="flex items-center justify-end gap-1.5 mb-1">
                                  <Badge variant="secondary" className="bg-teal-50 text-teal-700 hover:bg-teal-100 border-teal-100 font-semibold text-[10px] px-1.5 py-0">
                                    {mentorEntry.total_points} pts
                                  </Badge>
                                </div>
                                <p className="text-[10px] font-medium text-slate-400">{mentorEntry.mentee_count} {mentorEntry.mentee_count === 1 ? 'Mentee' : 'Mentees'}</p>
                              </div>
                              <ChevronDown className="w-4 h-4 text-slate-300 group-hover:text-slate-500 transition-colors" />
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {leaderboardWithSelections.map((mentorEntry) => (
                      <div
                        key={mentorEntry.mentor_id}
                        className="group border border-slate-100 rounded-lg hover:border-teal-200 hover:shadow-md transition-all duration-200 bg-white cursor-pointer relative overflow-hidden"
                        onClick={() => mentorEntry.selections.length > 0 && openMentorSelectionsModal(mentorEntry.mentor_id)}
                      >
                        <div className="p-4">
                          <div className="flex items-start justify-between mb-3">
                            {(() => {
                              const mentor = mentors.find(m => m.id === mentorEntry.mentor_id);
                              const hasPhoto = mentor?.has_profile_photo || mentor?.profile_photo_url;
                              const photoSrc = mentor?.profile_photo_url || (mentor?.has_profile_photo ? apiClient.getMentorPhotoUrl(mentorEntry.mentor_id) : null);
                              return (
                                <div className="relative w-10 h-10 rounded-full flex-shrink-0 overflow-hidden border border-slate-200 bg-slate-100">
                                  {hasPhoto && photoSrc ? (
                                    <img
                                      src={photoSrc}
                                      alt={formatName(mentorEntry.mentor_name)}
                                      className="w-full h-full object-cover"
                                      loading="lazy"
                                      onError={(e) => {
                                        e.currentTarget.style.display = 'none';
                                        e.currentTarget.nextElementSibling?.classList.remove('hidden');
                                      }}
                                    />
                                  ) : null}
                                  <div className={cn(
                                    "absolute inset-0 w-full h-full flex items-center justify-center text-slate-600 font-bold border border-slate-100 bg-gradient-to-br from-slate-50 to-slate-100",
                                    hasPhoto && photoSrc ? "hidden" : ""
                                  )}>
                                    {formatName(mentorEntry.mentor_name).charAt(0).toUpperCase()}
                                  </div>
                                </div>
                              );
                            })()}
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-6 w-6 p-0 text-slate-400 hover:text-teal-500"
                              onClick={(e) => {
                                e.stopPropagation();
                                const mentor = mentors.find(m => m.id === mentorEntry.mentor_id);
                                if (!mentor?.user) return;
                                const photoUrl = mentor.profile_photo_url || mentor.user.profile_photo_url || (mentor.has_profile_photo ? apiClient.getMentorPhotoUrl(mentorEntry.mentor_id) : undefined);
                                openProfile({
                                  name: formatName(mentor.user.name),
                                  designation: mentor.user.designation,
                                  department: mentor.user.department,
                                  business_unit: mentor.user.business_unit,
                                  location: mentor.user.location,
                                  email: mentor.user.email,
                                  contact_no: mentor.user.contact_no,
                                  band: mentor.user.band,
                                  essar_experience: mentor.user.essar_experience,
                                  qualifications: mentor.user.qualifications ?? mentor.qualifications,
                                  profile_photo_url: photoUrl
                                }, true);
                              }}
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </Button>
                          </div>

                          <h3 className="text-sm font-bold text-slate-900 mb-1 group-hover:text-teal-600 transition-colors line-clamp-1">{formatName(mentorEntry.mentor_name)}</h3>

                          <div className="space-y-1 text-xs text-slate-500 mb-4 h-8">
                            {mentorEntry.mentor_designation && <p className="truncate">{mentorEntry.mentor_designation}</p>}
                            {mentorEntry.mentor_department && <p className="truncate opacity-75">{mentorEntry.mentor_department}</p>}
                          </div>

                          <div className="flex items-center justify-between pt-3 border-t border-slate-50">
                            <div className="flex flex-col">
                              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Points</span>
                              <span className="text-sm font-bold text-slate-900">{mentorEntry.total_points}</span>
                            </div>
                            <div className="flex flex-col items-end">
                              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Mentees</span>
                              <span className="text-sm font-bold text-slate-900">{mentorEntry.mentee_count}</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          </CardContent>
        </Card>

      </div>
      <Dialog open={showEditProfile} onOpenChange={(open) => {
        if (!open) {
          setShowEditProfile(false);
          setPhotoPreview(null);
        }
      }}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-teal-600 to-emerald-500 flex items-center justify-center shadow-md">
                <User className="w-5 h-5 text-white" />
              </div>
              <div>
                <DialogTitle className="text-2xl font-bold text-slate-900">
                  {userMentee ? 'Edit Profile' : 'View Profile'}
                </DialogTitle>
                <DialogDescription className="text-slate-600 mt-1">
                  {userMentee ? 'Update your mentee profile information' : 'View your organizational profile details'}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>
          <div className="space-y-6 py-4">
            {userMentee ? (
              // Mentee Profile Edit Form
              <>
                {/* Profile Information (Read-only) */}
                {user && (
                  <div className="space-y-4 p-4 bg-slate-50 rounded-lg border border-slate-200">
                    <h3 className="text-lg font-semibold text-slate-900 mb-3">Profile Information</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Name</Label>
                        <p className="text-sm font-medium text-slate-900 mt-1">{formatName(user.name) || 'N/A'}</p>
                      </div>
                      <div>
                        <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Employee Code</Label>
                        <p className="text-sm font-medium text-slate-900 mt-1">{user.employee_code || 'N/A'}</p>
                      </div>
                      <div>
                        <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Email</Label>
                        <p className="text-sm font-medium text-slate-900 mt-1">{user.email || 'N/A'}</p>
                      </div>
                      <div>
                        <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Designation</Label>
                        <p className="text-sm font-medium text-slate-900 mt-1">{user.designation || 'N/A'}</p>
                      </div>
                      <div>
                        <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Department</Label>
                        <p className="text-sm font-medium text-slate-900 mt-1">{user.department || 'N/A'}</p>
                      </div>
                      <div>
                        <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Business Unit</Label>
                        <p className="text-sm font-medium text-slate-900 mt-1">{user.business_unit || 'N/A'}</p>
                      </div>
                    </div>
                  </div>
                )}

                {/* Editable Fields */}
                <div className="space-y-5 pt-4 border-t border-slate-200">
                  <h3 className="text-lg font-semibold text-slate-900 mb-3">Editable Information</h3>

                  <div className="space-y-2.5">
                    <Label htmlFor="skills-edit-modal" className="text-sm font-semibold text-slate-700">Skills</Label>
                    <Textarea
                      id="skills-edit-modal"
                      value={profileData.skills}
                      onChange={(e) => setProfileData({ ...profileData, skills: e.target.value })}
                      rows={4}
                      placeholder="Enter your skills and areas of expertise..."
                      className="input-focus"
                    />
                  </div>

                  <div className="space-y-2.5">
                    <Label htmlFor="about-edit-modal" className="text-sm font-semibold text-slate-700">About Me</Label>
                    <Textarea
                      id="about-edit-modal"
                      value={profileData.about_me}
                      onChange={(e) => setProfileData({ ...profileData, about_me: e.target.value })}
                      rows={5}
                      placeholder="Tell us about yourself, your background, and your goals..."
                      className="input-focus"
                    />
                  </div>

                  <div className="space-y-2.5">
                    <Label htmlFor="photo-edit-modal" className="text-sm font-semibold text-slate-700">Profile Photo</Label>
                    <input
                      id="photo-edit-modal"
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoChange}
                      className="w-full px-4 py-2.5 border border-slate-200 rounded-lg bg-white text-sm file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-orange-50 file:text-[#FF6500] hover:file:bg-orange-100 transition-colors input-focus"
                    />
                    {photoPreview && (
                      <div className="mt-3 p-3 border border-slate-200 rounded-lg bg-slate-50 inline-block">
                        <img src={photoPreview} alt="Preview" className="w-32 h-32 object-cover rounded-lg border-2 border-slate-200 shadow-sm" />
                      </div>
                    )}
                  </div>

                  <div className="space-y-2.5">
                    <Label htmlFor="linkedin-edit-modal" className="text-sm font-semibold text-slate-700">LinkedIn URL (Optional)</Label>
                    <input
                      id="linkedin-edit-modal"
                      type="url"
                      value={profileData.linkedin_url}
                      onChange={(e) => setProfileData({ ...profileData, linkedin_url: e.target.value })}
                      placeholder="https://www.linkedin.com/in/yourprofile"
                      className="w-full px-4 py-2.5 border border-slate-200 rounded-lg bg-white text-sm input-focus"
                    />
                  </div>
                </div>
              </>
            ) : (
              // Employee Profile View (Read-only with Organizational Details)
              <>
                {/* Profile Header */}
                {user && (
                  <div className="flex items-start gap-6 pb-6 border-b">
                    <div className="w-24 h-24 rounded-full bg-gradient-to-br from-[#C40C0C] to-[#FF6500] flex items-center justify-center text-white text-3xl font-bold flex-shrink-0">
                      {user.profile_photo_url ? (
                        <img
                          src={user.profile_photo_url}
                          alt={user.name}
                          className="w-full h-full rounded-full object-cover"
                        />
                      ) : (
                        user.name.charAt(0).toUpperCase()
                      )}
                    </div>
                    <div className="flex-1">
                      <h2 className="text-2xl font-bold text-slate-900 mb-2">{user.name}</h2>
                      {user.designation && (
                        <p className="text-lg text-slate-600 mb-1">{user.designation}</p>
                      )}
                      <div className="flex flex-wrap gap-4 mt-3 text-sm text-slate-500">
                        {user.email && (
                          <div className="flex items-center gap-2">
                            <Mail className="w-4 h-4" />
                            <span>{user.email}</span>
                          </div>
                        )}
                        {user.contact_no && (
                          <div className="flex items-center gap-2">
                            <Phone className="w-4 h-4" />
                            <span>{user.contact_no}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Organizational Details Grid */}
                {user && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Designation - Always show */}
                    <div className="flex items-start gap-3 p-4 rounded-lg bg-orange-50 border border-orange-100">
                      <Award className="w-5 h-5 text-orange-600 mt-0.5 flex-shrink-0" />
                      <div>
                        <p className="text-xs font-semibold text-orange-700 uppercase tracking-wide mb-1">Designation</p>
                        <p className="text-sm font-medium text-slate-900">{user.designation || 'N/A'}</p>
                      </div>
                    </div>

                    {/* Business Unit - Always show */}
                    <div className="flex items-start gap-3 p-4 rounded-lg bg-blue-50 border border-blue-100">
                      <Building2 className="w-5 h-5 text-blue-600 mt-0.5 flex-shrink-0" />
                      <div>
                        <p className="text-xs font-semibold text-blue-700 uppercase tracking-wide mb-1">Business Unit</p>
                        <p className="text-sm font-medium text-slate-900">{user.business_unit || 'N/A'}</p>
                      </div>
                    </div>

                    {/* Department - Always show */}
                    <div className="flex items-start gap-3 p-4 rounded-lg bg-indigo-50 border border-indigo-100">
                      <Briefcase className="w-5 h-5 text-indigo-600 mt-0.5 flex-shrink-0" />
                      <div>
                        <p className="text-xs font-semibold text-indigo-700 uppercase tracking-wide mb-1">Department</p>
                        <p className="text-sm font-medium text-slate-900">{user.department || 'N/A'}</p>
                      </div>
                    </div>

                    {/* Employee Code */}
                    {user.employee_code && (
                      <div className="flex items-start gap-3 p-4 rounded-lg bg-slate-50 border border-slate-200">
                        <User className="w-5 h-5 text-slate-600 mt-0.5 flex-shrink-0" />
                        <div>
                          <p className="text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1">Employee Code</p>
                          <p className="text-sm font-medium text-slate-900">{user.employee_code}</p>
                        </div>
                      </div>
                    )}

                    {user.location && (
                      <div className="flex items-start gap-3 p-4 rounded-lg bg-purple-50 border border-purple-100">
                        <MapPin className="w-5 h-5 text-purple-600 mt-0.5 flex-shrink-0" />
                        <div>
                          <p className="text-xs font-semibold text-purple-700 uppercase tracking-wide mb-1">Location</p>
                          <p className="text-sm font-medium text-slate-900">{user.location}</p>
                        </div>
                      </div>
                    )}

                    {user.band && (
                      <div className="flex items-start gap-3 p-4 rounded-lg bg-pink-50 border border-pink-100">
                        <Award className="w-5 h-5 text-pink-600 mt-0.5 flex-shrink-0" />
                        <div>
                          <p className="text-xs font-semibold text-pink-700 uppercase tracking-wide mb-1">Band</p>
                          <p className="text-sm font-medium text-slate-900">{user.band}</p>
                        </div>
                      </div>
                    )}

                    {user.essar_experience !== undefined && user.essar_experience !== null && (
                      <div className="flex items-start gap-3 p-4 rounded-lg bg-teal-50 border border-teal-100">
                        <Award className="w-5 h-5 text-teal-600 mt-0.5 flex-shrink-0" />
                        <div>
                          <p className="text-xs font-semibold text-teal-700 uppercase tracking-wide mb-1">Essar Experience</p>
                          <p className="text-sm font-medium text-slate-900">{user.essar_experience} years</p>
                        </div>
                      </div>
                    )}

                    {user.reporting_manager_name && (
                      <div className="flex items-start gap-3 p-4 rounded-lg bg-green-50 border border-green-100">
                        <User className="w-5 h-5 text-green-600 mt-0.5 flex-shrink-0" />
                        <div>
                          <p className="text-xs font-semibold text-green-700 uppercase tracking-wide mb-1">Reporting Manager</p>
                          <p className="text-sm font-medium text-slate-900">
                            {user.reporting_manager_name}
                            {user.reporting_manager_ecode && (
                              <span className="text-slate-600 font-normal ml-2">({user.reporting_manager_ecode})</span>
                            )}
                          </p>
                        </div>
                      </div>
                    )}

                    {user.employee_id && (
                      <div className="flex items-start gap-3 p-4 rounded-lg bg-slate-50 border border-slate-200">
                        <User className="w-5 h-5 text-slate-600 mt-0.5 flex-shrink-0" />
                        <div>
                          <p className="text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1">Employee ID</p>
                          <p className="text-sm font-medium text-slate-900">{user.employee_id}</p>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Qualifications */}
                {user && user.qualifications && (
                  <div className="pt-4 border-t">
                    <h3 className="text-sm font-semibold text-slate-700 uppercase tracking-wide mb-3">Qualifications</h3>
                    <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-wrap">{user.qualifications}</p>
                  </div>
                )}
              </>
            )}
          </div>
          <DialogFooter>
            {userMentee ? (
              // Show Save/Cancel buttons for mentee edit
              <>
                <Button
                  variant="outline"
                  onClick={() => {
                    setShowEditProfile(false);
                    setPhotoPreview(null);
                  }}
                >
                  Cancel
                </Button>
                <Button
                  onClick={handleSaveProfile}
                  className="bg-gradient-to-r from-[#C40C0C] to-[#FF6500] hover:from-[#A00A0A] hover:to-[#E55A00] text-white"
                >
                  <Save className="w-4 h-4 mr-2" />
                  Save Changes
                </Button>
              </>
            ) : (
              // Show only Close button for view-only profile
              <Button
                onClick={() => {
                  setShowEditProfile(false);
                  setPhotoPreview(null);
                }}
                className="bg-gradient-to-r from-[#C40C0C] to-[#FF6500] hover:from-[#A00A0A] hover:to-[#E55A00] text-white"
              >
                Close
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog >

      <EmployeeProfileModal
        isOpen={isProfileModalOpen}
        onClose={() => setIsProfileModalOpen(false)}
        showExperience={!selectedProfileIsMentor}
        employee={selectedProfile}
      />

      {/* Mentor Selections Modal */}
      <Dialog open={selectedMentorForModal !== null} onOpenChange={(open) => !open && closeMentorSelectionsModal()}>
        <DialogContent className="max-w-3xl max-h-[80vh] overflow-y-auto">
          {(() => {
            const mentorEntry = getSelectedMentorEntry();
            if (!mentorEntry) return null;

            return (
              <>
                <DialogHeader>
                  <DialogTitle>{mentorEntry.mentor_name}</DialogTitle>
                  <DialogDescription>
                    {mentorEntry.mentor_designation && <span>{mentorEntry.mentor_designation}</span>}
                    {mentorEntry.mentor_department && <span> • {mentorEntry.mentor_department}</span>}
                    {mentorEntry.mentor_business_unit && <span> • {mentorEntry.mentor_business_unit}</span>}
                    <span className="block mt-2">
                      Total: {mentorEntry.total_points} pts • {mentorEntry.mentee_count} {mentorEntry.mentee_count === 1 ? 'Mentee' : 'Mentees'}
                    </span>
                  </DialogDescription>
                </DialogHeader>

                {mentorEntry.selections.length > 0 ? (
                  <div className="space-y-3 mt-4">
                    <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 rounded-t-lg">
                      <p className="text-xs font-semibold text-slate-600 uppercase tracking-wider">Mentee Selections</p>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {mentorEntry.selections.map((selection) => (
                        <div key={selection.id} className="px-3 py-3 hover:bg-slate-50 transition-colors">
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-start gap-2 flex-1 min-w-0">
                              <div className="w-1.5 h-1.5 rounded-full bg-teal-500 mt-1.5 flex-shrink-0"></div>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap mb-1">
                                  <span className="text-sm font-medium text-slate-900">{selection.mentee_name}</span>
                                  {(() => {
                                    const preferenceRank = getPreferenceRank(selection.mentee_id, mentorEntry.mentor_id);
                                    return preferenceRank ? (
                                      <Badge className="bg-gradient-to-r from-purple-500 to-pink-600 text-white font-semibold text-xs px-2 py-0.5">
                                        {formatPreferenceRank(preferenceRank)}
                                      </Badge>
                                    ) : null;
                                  })()}
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-5 px-1.5 gap-1"
                                    onClick={async () => {
                                      const mentee = mentees.find(m => m.id === selection.mentee_id);
                                      if (mentee?.user) {
                                        openProfile({
                                          name: mentee.user.name,
                                          designation: mentee.user.designation,
                                          department: mentee.user.department,
                                          business_unit: mentee.user.business_unit,
                                          location: mentee.user.location,
                                          email: mentee.user.email,
                                          contact_no: mentee.user.contact_no,
                                          band: mentee.user.band,
                                          essar_experience: mentee.user.essar_experience,
                                          qualifications: mentee.user.qualifications,
                                          profile_photo_url: mentee.profile_photo_url || mentee.user?.profile_photo_url || (mentee.has_profile_photo ? apiClient.getMenteePhotoUrl(mentee.id) : undefined)
                                        }, false);
                                        return;
                                      }
                                      try {
                                        const full = await apiClient.getMentee(selection.mentee_id);
                                        if (full?.user) {
                                          openProfile({
                                            name: full.user.name,
                                            designation: full.user.designation,
                                            department: full.user.department,
                                            business_unit: full.user.business_unit,
                                            location: full.user.location,
                                            email: full.user.email,
                                            contact_no: full.user.contact_no,
                                            band: full.user.band,
                                            essar_experience: full.user.essar_experience,
                                            qualifications: full.user.qualifications,
                                            profile_photo_url: full.profile_photo_url || full.user?.profile_photo_url || (full.has_profile_photo ? apiClient.getMenteePhotoUrl(full.id) : undefined)
                                          }, false);
                                        }
                                      } catch {
                                        openProfile({
                                          name: formatName(selection.mentee_name),
                                          designation: undefined,
                                          department: selection.mentee_department,
                                          business_unit: selection.mentee_business_unit
                                        }, false);
                                      }
                                    }}
                                  >
                                    <Eye className="w-3 h-3" />
                                  </Button>
                                </div>
                                <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
                                  {selection.mentee_business_unit && <span>{selection.mentee_business_unit}</span>}
                                  {selection.mentee_department && <span>• {selection.mentee_department}</span>}
                                </div>
                                {selection.submitted_at && (
                                  <div className="text-xs text-slate-500 mb-1">
                                    Submitted: {new Date(selection.submitted_at).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                                  </div>
                                )}
                                {selection.learning_goals && (
                                  <div className="mt-2 p-2 bg-orange-50 border-l-2 border-[#FF6500] rounded-r text-xs">
                                    <p className="font-semibold text-[#C40C0C] mb-0.5">Learning Goals:</p>
                                    <p className="text-slate-700">{selection.learning_goals}</p>
                                  </div>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-2 flex-shrink-0">
                              <Badge className="bg-teal-100 text-teal-800 font-semibold text-xs px-2 py-0.5">
                                {selection.points_allocated} pts
                              </Badge>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="py-8 text-center">
                    <p className="text-sm text-slate-500">No mentees have selected this mentor yet.</p>
                  </div>
                )}
              </>
            );
          })()}
        </DialogContent>
      </Dialog>
    </Layout >
  );
};
