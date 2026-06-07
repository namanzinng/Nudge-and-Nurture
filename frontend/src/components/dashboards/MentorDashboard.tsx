import { useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { Layout } from '@/components/Layout';
import { apiClient, type MentorMenteePairing, type Mentor, type Program } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { cn, formatName, formatDate } from '@/lib/utils';
import { User, Save, X, Calendar, Users, ChevronDown, ChevronUp, Eye, Briefcase, Target, Trophy, MapPin, Linkedin } from 'lucide-react';
import { CardSkeleton, StatsSkeleton, GridSkeleton } from '@/components/ui/skeleton';

export const MentorDashboard = () => {
  const { user } = useAuth();
  const location = useLocation();
  const [pairings, setPairings] = useState<MentorMenteePairing[]>([]);
  const [mentor, setMentor] = useState<Mentor | null>(null);
  const [activeProgram, setActiveProgram] = useState<Program | null>(null);
  const [loading, setLoading] = useState(true);
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [profileData, setProfileData] = useState({ skills: '', major_achievements: '', profile_photo: '', linkedin_url: '' });
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [isProgramExpanded, setIsProgramExpanded] = useState(false);
  const [mentees, setMentees] = useState<any[]>([]);
  const [viewingMentee, setViewingMentee] = useState<any | null>(null);
  const [showMenteeProfile, setShowMenteeProfile] = useState(false);
  useEffect(() => {
    loadData();
  }, []);

  // Check for edit profile flag on mount and location changes
  useEffect(() => {
    const shouldOpen = window.location.hash === '#edit-profile' || sessionStorage.getItem('openEditProfile') === 'true';
    if (shouldOpen) {
      // Open modal immediately, data will populate when mentor loads
      setShowEditProfile(true);
      window.history.replaceState(null, '', window.location.pathname);
      sessionStorage.removeItem('openEditProfile');
    }
  }, [location]);

  useEffect(() => {
    // When mentor data loads and modal is open, populate the form
    if (!mentor || !showEditProfile) return;

    setProfileData({
      skills: mentor.skills || '',
      major_achievements: mentor.major_achievements || '',
      profile_photo: '',
      linkedin_url: mentor.linkedin_url || ''
    });

    // Photo: Mentor table first, then User table (list API may not include photo, so fetch full profile if needed)
    const existingPhotoUrl = mentor.profile_photo_url || mentor.user?.profile_photo_url;
    if (existingPhotoUrl) {
      setPhotoPreview(existingPhotoUrl);
      return;
    }
    if (mentor.has_profile_photo) {
      setPhotoPreview(apiClient.getMentorPhotoUrl(mentor.id));
      return;
    }
    setPhotoPreview(null);
  }, [mentor, showEditProfile]);

  const loadData = async () => {
    try {
      const [pairingsData, mentorsData, programData, menteesData] = await Promise.all([
        apiClient.getPairings(),
        apiClient.getMentors(),
        apiClient.getActiveProgram().catch(() => null),
        apiClient.getMentees().catch(() => [])
      ]);

      setMentees(menteesData);

      if (programData) {
        setActiveProgram(programData);
      }

      // Get current user's mentor profile FIRST
      const currentMentor = mentorsData.find(m => m.user.id === user?.id);
      if (currentMentor) {
        setMentor(currentMentor);

        // Filter pairings by current mentor ID (mentees shown only when HR has published pairings)
        const filteredPairings = pairingsData.filter(p => p.mentor === currentMentor.id);
        setPairings(filteredPairings);

        console.log('Mentor Dashboard - Loaded data:', {
          mentorId: currentMentor.id,
          mentorName: formatName(currentMentor.user.name),
          totalPairings: filteredPairings.length
        });

        if (showEditProfile) {
          const existingPhotoUrl = currentMentor.profile_photo_url || currentMentor.user?.profile_photo_url || (currentMentor.has_profile_photo ? apiClient.getMentorPhotoUrl(currentMentor.id) : null);
          setProfileData({
            skills: currentMentor.skills || '',
            major_achievements: currentMentor.major_achievements || '',
            profile_photo: '',
            linkedin_url: currentMentor.linkedin_url || ''
          });
          if (existingPhotoUrl) {
            setPhotoPreview(existingPhotoUrl);
          }
        }
      } else {
        console.warn('Mentor Dashboard - No mentor profile found for user:', user?.id);
        setPairings(pairingsData);
      }
    } catch (error) {
      console.error('Error loading data:', error);
    } finally {
      setLoading(false);
    }
  };

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        const base64String = reader.result as string;
        setPhotoPreview(base64String);
        setProfileData({ ...profileData, profile_photo: base64String });
      };
      reader.readAsDataURL(file);
    }
  };

  const handleUpdateProfile = async () => {
    if (!mentor) return;

    // Validate required fields
    if (!profileData.skills || !profileData.skills.trim()) {
      alert('About Me is required. Please fill in this field.');
      return;
    }

    try {
      await apiClient.updateMentorProfile(mentor.id, profileData);
      await loadData();
      setShowEditProfile(false);
      setPhotoPreview(null);
      alert('Profile updated successfully!');
    } catch (error: any) {
      console.error('Update mentor profile error:', {
        message: error?.message,
        originalMessage: error?.originalMessage,
        status: error?.status,
        data: error?.data,
        timestamp: new Date().toISOString()
      });
      const apiMessage = error?.message || error?.originalMessage || error?.data?.message;
      alert(apiMessage || 'Something went wrong, try again.');
    }
  };

  // Derived pairing lists (needed for initial-tab effect and main content)
  const validStatus = (p: MentorMenteePairing) => p.status === 'ACCEPTED' || p.status === 'PENDING';
  const assignedPairings = pairings
    .filter(p => p.mentor === mentor?.id && p.is_published === false && validStatus(p))
    .sort((a, b) => (b.points_allocated || 0) - (a.points_allocated || 0));
  const pairedPairings = pairings
    .filter(p => p.mentor === mentor?.id && p.is_published === true && validStatus(p))
    .sort((a, b) => (b.points_allocated || 0) - (a.points_allocated || 0));
  const allMenteePairings = [...assignedPairings, ...pairedPairings];

  if (loading) {
    return (
      <Layout>
        <div className="space-y-6 container-responsive py-6 animate-fade-in">
          {/* Profile Card Skeleton */}
          <CardSkeleton className="h-48" />

          {/* Stats Skeleton */}
          <StatsSkeleton count={2} />

          {/* Program Card Skeleton */}
          <CardSkeleton className="h-64" />

          {/* Mentees Grid Skeleton */}
          <div>
            <div className="mb-4">
              <div className="h-6 w-48 bg-slate-200/60 rounded animate-pulse"></div>
            </div>
            <GridSkeleton items={6} cols={3} />
          </div>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="space-y-4 animate-fade-in">

        {/* Edit Profile Modal */}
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
                  <DialogTitle className="text-2xl font-bold text-slate-900">Edit Profile</DialogTitle>
                  <DialogDescription className="text-slate-600 mt-1">
                    Update your mentor profile information
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>
            <div className="space-y-6 py-4">
              {/* Profile Information (Read-only) */}
              {mentor && mentor.user && (
                <div className="space-y-4 p-4 bg-slate-50 rounded-lg border border-slate-200">
                  <h3 className="text-lg font-semibold text-slate-900 mb-3">Profile Information</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Name</Label>
                      <p className="text-sm font-medium text-slate-900 mt-1">{formatName(mentor.user.name) || 'N/A'}</p>
                    </div>
                    <div>
                      <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Employee Code</Label>
                      <p className="text-sm font-medium text-slate-900 mt-1">{mentor.user.employee_code || 'N/A'}</p>
                    </div>
                    <div>
                      <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Email</Label>
                      <p className="text-sm font-medium text-slate-900 mt-1">{mentor.user.email || 'N/A'}</p>
                    </div>
                    <div>
                      <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Designation</Label>
                      <p className="text-sm font-medium text-slate-900 mt-1">{mentor.designation || mentor.user.designation || 'N/A'}</p>
                    </div>
                    <div>
                      <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Department</Label>
                      <p className="text-sm font-medium text-slate-900 mt-1">{mentor.department || mentor.user.department || 'N/A'}</p>
                    </div>
                    <div>
                      <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Business Unit</Label>
                      <p className="text-sm font-medium text-slate-900 mt-1">{mentor.business_unit || mentor.user.business_unit || 'N/A'}</p>
                    </div>
                    <div>
                      <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Location</Label>
                      <p className="text-sm font-medium text-slate-900 mt-1">{mentor.location || mentor.user.location || 'N/A'}</p>
                    </div>
                    <div>
                      <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Band</Label>
                      <p className="text-sm font-medium text-slate-900 mt-1">{mentor.band || mentor.user.band || 'N/A'}</p>
                    </div>
                    {mentor.qualifications && (
                      <div>
                        <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Qualifications</Label>
                        <p className="text-sm font-medium text-slate-900 mt-1">{mentor.qualifications}</p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Editable Fields */}
              <div className="space-y-5 pt-4 border-t border-slate-200">
                <h3 className="text-lg font-semibold text-slate-900 mb-3">Editable Information</h3>
                <div className="space-y-2.5">
                  <Label htmlFor="skills-modal" className="text-sm font-semibold text-slate-700">
                    About Me <span className="text-red-500">*</span>
                  </Label>
                  <Textarea
                    id="skills-modal"
                    value={profileData.skills}
                    onChange={(e) => setProfileData({ ...profileData, skills: e.target.value })}
                    rows={4}
                    placeholder="Tell us about yourself, your expertise, and what you can offer as a mentor..."
                    className="input-focus"
                    required
                  />
                </div>
                <div className="space-y-2.5">
                  <Label htmlFor="achievements-modal" className="text-sm font-semibold text-slate-700">Trivia</Label>
                  <Textarea
                    id="achievements-modal"
                    value={profileData.major_achievements}
                    onChange={(e) => setProfileData({ ...profileData, major_achievements: e.target.value })}
                    rows={5}
                    placeholder="Share trivia about yourself..."
                    className="input-focus"
                  />
                </div>
                <div className="space-y-2.5">
                  <Label htmlFor="photo-modal" className="text-sm font-semibold text-slate-700">Profile Photo</Label>
                  <input
                    id="photo-modal"
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoChange}
                    className="w-full px-4 py-2.5 border border-slate-200 rounded-lg bg-white text-sm file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-teal-50 file:text-teal-600 hover:file:bg-teal-100 transition-colors input-focus"
                  />
                  {photoPreview && (
                    <div className="mt-3 p-3 border border-slate-200 rounded-lg bg-slate-50 inline-block">
                      <img src={photoPreview} alt="Preview" className="w-32 h-32 object-cover rounded-lg border-2 border-slate-200 shadow-sm" />
                    </div>
                  )}
                </div>
                <div className="space-y-2.5">
                  <Label htmlFor="linkedin-modal" className="text-sm font-semibold text-slate-700">LinkedIn URL (Optional)</Label>
                  <input
                    id="linkedin-modal"
                    type="url"
                    value={profileData.linkedin_url}
                    onChange={(e) => setProfileData({ ...profileData, linkedin_url: e.target.value })}
                    placeholder="https://www.linkedin.com/in/yourprofile"
                    className="w-full px-4 py-2.5 border border-slate-200 rounded-lg bg-white text-sm input-focus"
                  />
                </div>
              </div>
            </div>
            <DialogFooter className="gap-3">
              <Button
                onClick={() => {
                  setShowEditProfile(false);
                  setPhotoPreview(null);
                }}
                variant="outline"
                className="gap-2 font-semibold"
              >
                <X className="w-4 h-4" />
                Cancel
              </Button>
              <Button
                onClick={handleUpdateProfile}
                className="gap-2 font-semibold shadow-md hover:shadow-lg transition-all"
                disabled={!profileData.skills || !profileData.skills.trim()}
              >
                <Save className="w-4 h-4" />
                Save Changes
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Active Program Card */}
        {activeProgram && (
          <Card className="border-0 shadow-sm bg-gradient-to-br from-white to-teal-50/30 ring-1 ring-slate-100 card-hover animate-slide-up stagger-1">
            <CardHeader className="pb-2 pt-4">
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-1">
                    <div className="w-10 h-10 rounded-xl bg-teal-100/50 flex items-center justify-center text-teal-600 ring-1 ring-teal-200/50">
                      <Users className="w-5 h-5" />
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center justify-between">
                        <div>
                          <CardTitle className="text-lg font-bold text-slate-800">{activeProgram.title}</CardTitle>
                        </div>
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
                      </div>
                    </div>
                  </div>
                </div>
                <Badge variant="secondary" className="gap-1 bg-green-50 text-green-700 hover:bg-green-100 border-green-200 px-2.5 py-0.5 font-medium text-xs">
                  <Users className="w-3 h-3" />
                  Active
                </Badge>
              </div>
            </CardHeader>
            {isProgramExpanded && (
              <CardContent className="pt-2">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-4 pt-3 border-t border-slate-100/50">
                  <div className="flex items-start gap-3 p-3 rounded-lg bg-teal-50/50 border border-teal-100/50">
                    <div className="w-8 h-8 rounded-lg bg-white flex items-center justify-center flex-shrink-0 shadow-sm text-teal-500">
                      <Calendar className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-[10px] font-bold text-teal-600 uppercase tracking-wider mb-0.5">Start Date</p>
                      <p className="text-sm font-semibold text-slate-700">{formatDate(activeProgram.start_date)}</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3 p-3 rounded-lg bg-blue-50/50 border border-blue-100/50">
                    <div className="w-8 h-8 rounded-lg bg-white flex items-center justify-center flex-shrink-0 shadow-sm text-blue-500">
                      <Users className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-[10px] font-bold text-blue-600 uppercase tracking-wider mb-0.5">Eligible Grades</p>
                      <p className="text-sm font-semibold text-slate-700">
                        {Array.isArray(activeProgram.mentee_grades)
                          ? activeProgram.mentee_grades.join(', ')
                          : activeProgram.mentee_grades}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Program Description */}
                {activeProgram.description && (
                  <>
                    <div className="pt-3 border-t border-slate-100/50">
                      <div className="flex items-center gap-2 mb-2">
                        <div className="w-7 h-7 rounded-lg bg-yellow-100/50 flex items-center justify-center text-yellow-600">
                          <Users className="w-3.5 h-3.5" />
                        </div>
                        <div>
                          <h3 className="text-sm font-semibold text-slate-800">Program Description</h3>
                        </div>
                      </div>
                      <div className="prose prose-slate max-w-none">
                        <div className="text-xs text-slate-600 leading-relaxed pl-9">
                          {(() => {
                            const parts = activeProgram.description.split('\n\n');
                            return parts.map((paragraph, idx) => {
                              const trimmed = paragraph.trim();
                              if (!trimmed) return null;

                              // Check if paragraph is a heading (starts with ** or is short line without period)
                              if (trimmed.startsWith('**') && trimmed.endsWith('**')) {
                                const heading = trimmed.replace(/\*\*/g, '');
                                return (
                                  <h4 key={idx} className="text-sm font-bold text-slate-800 mt-4 mb-2 first:mt-0">
                                    {heading}
                                  </h4>
                                );
                              }
                              
                              // Check if it's a heading (short line, no period, likely a title)
                              if (trimmed.length < 80 && !trimmed.includes('.') && trimmed.length > 0 && !trimmed.includes('\n')) {
                                return (
                                  <h4 key={idx} className="text-sm font-bold text-slate-800 mt-4 mb-2 first:mt-0">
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
                                    <ul key={idx} className="list-disc list-inside space-y-1 mt-2 mb-2 ml-2">
                                      {listItems.map((item, itemIdx) => {
                                        const cleanItem = item.replace(/^[-•]\s*|\d+\.\s*/, '').trim();
                                        return (
                                          <li key={itemIdx} className="text-xs text-slate-600">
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
                                <p key={idx} className="mb-2 text-xs text-slate-600 leading-relaxed whitespace-pre-line">
                                  {trimmed}
                                </p>
                              );
                            });
                          })()}
                        </div>
                      </div>
                    </div>

                    {/* Program Configuration */}
                    <div className="pt-3 border-t border-slate-100/50 mt-3">
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100 text-center">
                          <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide mb-0.5">Points</p>
                          <p className="text-lg font-bold text-slate-800">{activeProgram.token_points}</p>
                        </div>
                        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100 text-center">
                          <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide mb-0.5">Max allocation/Mentor</p>
                          <p className="text-lg font-bold text-slate-800">{activeProgram.max_points_per_mentor}</p>
                        </div>
                        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100 text-center">
                          <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide mb-0.5">Selections</p>
                          <p className="text-lg font-bold text-slate-800">Min 2 - Max {activeProgram.max_mentor_selection}</p>
                        </div>
                        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100 text-center">
                          <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide mb-0.5">Mentees</p>
                          <p className="text-lg font-bold text-slate-800">{activeProgram.max_mentee_per_mentor}</p>
                        </div>
                      </div>
                    </div>
                  </>
                )}
              </CardContent>
            )}
          </Card>
        )}

        {/* Statistics: Assigned (pre-publish) and Paired (published) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <Card className="stat-card border-0 shadow-sm bg-white ring-1 ring-slate-100 animate-slide-up stagger-1">
            <CardHeader className="pb-2 pt-3">
              <CardDescription className="text-xs font-bold uppercase tracking-wider text-slate-400">Assigned</CardDescription>
            </CardHeader>
            <CardContent className="pt-0 pb-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-3xl font-light text-slate-800 mb-1">{assignedPairings.length}</p>
                  <p className="text-xs font-medium text-slate-400">HR assigned; visible before publish</p>
                </div>
                <div className="w-10 h-10 rounded-full bg-amber-50 flex items-center justify-center text-amber-500">
                  <User className="w-5 h-5" />
                </div>
              </div>
            </CardContent>
          </Card>
          <Card className="stat-card border-0 shadow-sm bg-white ring-1 ring-slate-100 animate-slide-up stagger-1">
            <CardHeader className="pb-2 pt-3">
              <CardDescription className="text-xs font-bold uppercase tracking-wider text-slate-400">Paired</CardDescription>
            </CardHeader>
            <CardContent className="pt-0 pb-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-3xl font-light text-slate-800 mb-1">{pairedPairings.length}</p>
                  <p className="text-xs font-medium text-slate-400">Published by HR; pairing is live</p>
                </div>
                <div className="w-10 h-10 rounded-full bg-green-50 flex items-center justify-center text-green-500">
                  <Users className="w-5 h-5" />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* My Mentees – list with status Assigned / Paired (no tabs) */}
        <Card className="border-0 shadow-sm bg-white ring-1 ring-slate-100">
          <CardHeader className="pb-2 pt-4 border-b border-slate-50">
            <div>
              <CardTitle className="text-lg font-bold text-slate-800">My Mentees</CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Assigned: HR assigned, not yet published. Paired: published by HR, pairing is live.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="pt-4">
            {allMenteePairings.length > 0 ? (
              <div className="space-y-4">
                {allMenteePairings.map((pairing) => {
                      const menteeDetails = mentees.find(m => m.id === pairing.mentee);
                      const menteeUser = menteeDetails?.user;
                      const menteePhoto = menteeDetails?.profile_photo_url || menteeUser?.profile_photo_url || (menteeDetails?.has_profile_photo ? apiClient.getMenteePhotoUrl(pairing.mentee) : null);
                      const businessUnit = menteeUser?.business_unit || pairing.mentee_business_unit;
                      const department = menteeUser?.department || pairing.mentee_department;
                      const isPaired = !!pairing.is_published;

                      return (
                        <Card key={pairing.id} className="group overflow-hidden border border-slate-200 ring-1 ring-slate-200/60 hover:border-[#CC561E]/40 hover:ring-[#FF6500]/20 shadow-sm hover:shadow-md transition-all duration-300 bg-white rounded-xl">
                          <CardContent className="p-4">
                            {/* Header: Larger Mentee Photo + Name & key info */}
                            <div className="flex gap-4 mb-4">
                              <div className="relative w-16 h-16 rounded-full border-2 border-white ring-2 ring-green-100 shadow-md overflow-hidden shrink-0 bg-gradient-to-br from-green-100 to-green-50">
                                {menteePhoto ? (
                                  <img
                                    src={menteePhoto}
                                    alt={formatName(pairing.mentee_name) || 'Mentee'}
                                    className="w-full h-full object-cover"
                                    onError={(e) => {
                                      e.currentTarget.style.display = 'none';
                                      e.currentTarget.nextElementSibling?.classList.remove('hidden');
                                    }}
                                  />
                                ) : null}
                                <div className={cn(
                                  "absolute inset-0 w-full h-full flex items-center justify-center text-green-700 font-bold text-xl ring-1 ring-green-100",
                                  menteePhoto ? "hidden" : ""
                                )}>
                                  {(formatName(pairing.mentee_name) || 'M').charAt(0).toUpperCase()}
                                </div>
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <h3 className="text-base font-bold text-slate-900 truncate group-hover:text-[#C40C0C] transition-colors">
                                    {formatName(pairing.mentee_name) || 'Unknown Mentee'}
                                  </h3>
                                  <Badge
                                    className={cn(
                                      "text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 pointer-events-none",
                                      isPaired ? "bg-green-100 text-green-800 border-green-200" : "bg-amber-100 text-amber-800 border-amber-200"
                                    )}
                                  >
                                    {isPaired ? 'Paired' : 'Assigned'}
                                  </Badge>
                                </div>
                                {(pairing.mentee_designation || menteeUser?.designation) && (
                                  <p className="text-xs text-slate-600 truncate mt-0.5">{pairing.mentee_designation || menteeUser?.designation}</p>
                                )}
                                {(department || businessUnit) && (
                                  <p className="text-xs text-slate-500 truncate mt-0.5 flex items-center gap-1">
                                    <Briefcase className="w-3 h-3 shrink-0" />
                                    {[department, businessUnit].filter(Boolean).join(' • ')}
                                  </p>
                                )}
                                {menteeUser?.location && (
                                  <p className="text-xs text-slate-500 truncate mt-0.5 flex items-center gap-1">
                                    <MapPin className="w-3 h-3 shrink-0" />
                                    {menteeUser.location}
                                  </p>
                                )}
                                {pairing.points_allocated > 0 && (
                                  <div className="flex items-center gap-2 mt-2 flex-wrap">
                                    <span className="text-xs font-semibold text-slate-600">{pairing.points_allocated} Pts</span>
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* About me - short */}
                            {menteeDetails?.about_me && (
                              <div className="mb-3">
                                <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wide mb-1">About</p>
                                <p className="text-xs text-slate-700 leading-relaxed line-clamp-2">
                                  {menteeDetails.about_me}
                                </p>
                              </div>
                            )}

                            {/* Skills */}
                            {menteeDetails?.skills && (
                              <div className="border-l-4 border-green-500 pl-3 py-2 bg-green-50/50 rounded-r-lg mb-3">
                                <p className="text-[10px] font-bold text-green-700 uppercase tracking-wide mb-1">Skills</p>
                                <p className="text-xs text-slate-700 leading-relaxed line-clamp-2">
                                  {menteeDetails.skills}
                                </p>
                              </div>
                            )}

                            {/* Learning Goals */}
                            {pairing.learning_goals && (
                              <div className="border-l-4 border-sky-400 pl-3 py-2 bg-sky-50/50 rounded-r-lg mb-4">
                                <p className="text-[10px] font-bold text-sky-700 uppercase tracking-wide mb-1">Learning Goals</p>
                                <p className="text-xs text-slate-700 leading-relaxed line-clamp-3">
                                  {pairing.learning_goals}
                                </p>
                              </div>
                            )}

                            {/* View Profile Button */}
                            <Button
                              variant="outline"
                              size="sm"
                              className="w-full gap-2 h-8 text-xs hover:border-green-300 hover:text-green-700 hover:bg-green-50 transition-all duration-200"
                              onClick={() => {
                                setViewingMentee(menteeDetails ? {
                                  ...menteeDetails,
                                  points_allocated: pairing.points_allocated,
                                } : {
                                  id: pairing.mentee,
                                  user: menteeUser || {
                                    name: formatName(pairing.mentee_name) || 'Unknown Mentee',
                                    designation: pairing.mentee_designation,
                                    department: pairing.mentee_department,
                                    business_unit: pairing.mentee_business_unit
                                  },
                                  learning_goals: pairing.learning_goals,
                                  points_allocated: pairing.points_allocated,
                                  status: pairing.status
                                });
                                setShowMenteeProfile(true);
                              }}
                            >
                              <Eye className="w-4 h-4" />
                              View Profile
                            </Button>
                          </CardContent>
                        </Card>
                      );
                    })}
                  </div>
            ) : (
              <div className="py-10 text-center">
                <Users className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                <p className="text-slate-600 font-medium text-sm">No mentees yet</p>
                <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">Mentees will appear here after HR assigns them to you. Assigned: before publish. Paired: after HR publishes.</p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* View Mentee Profile Dialog */}
        <Dialog open={showMenteeProfile} onOpenChange={setShowMenteeProfile}>
          <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-2xl font-bold flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-teal-600 to-emerald-500 flex items-center justify-center">
                  <User className="w-5 h-5 text-white" />
                </div>
                Mentee Profile
              </DialogTitle>
              <DialogDescription>Complete mentee information and profile details</DialogDescription>
            </DialogHeader>

            {viewingMentee && (
              <div className="space-y-6">
                {/* Profile Photo and Header - Matching Mentor Profile Style */}
                <div className="flex items-start gap-6 pb-6 border-b">
                  {(() => {
                    const menteePhoto = viewingMentee.profile_photo_url || viewingMentee.user?.profile_photo_url || (viewingMentee.has_profile_photo ? apiClient.getMenteePhotoUrl(viewingMentee.id) : null);
                    return menteePhoto ? (
                      <img
                        src={menteePhoto}
                        alt={formatName(viewingMentee.user?.name) || 'Mentee'}
                        className="w-24 h-24 rounded-full border-4 border-teal-500 object-cover shadow-lg flex-shrink-0"
                      />
                    ) : (
                      <div className="w-24 h-24 rounded-full bg-gradient-to-br from-teal-500 to-emerald-600 border-4 border-teal-500 flex items-center justify-center shadow-lg flex-shrink-0">
                        <span className="text-4xl font-bold text-white">
                          {formatName(viewingMentee.user?.name)?.charAt(0).toUpperCase() || 'M'}
                        </span>
                      </div>
                    );
                  })()}
                  <div className="flex-1">
                    <h2 className="text-2xl font-bold text-slate-900 mb-1">{formatName(viewingMentee.user?.name) || 'Unknown Mentee'}</h2>
                    {viewingMentee.user?.designation && (
                      <p className="text-base font-medium text-slate-700 mb-2">{viewingMentee.user.designation}</p>
                    )}
                    {(viewingMentee.user?.business_unit || viewingMentee.user?.department) && (
                      <p className="text-sm text-slate-600 mb-2">
                        {viewingMentee.user?.business_unit && <span>{viewingMentee.user.business_unit}</span>}
                        {viewingMentee.user?.business_unit && viewingMentee.user?.department && <span> • </span>}
                        {viewingMentee.user?.department && <span>{viewingMentee.user.department}</span>}
                      </p>
                    )}
                    {viewingMentee.user?.location && (
                      <div className="flex items-center gap-1.5 text-sm text-slate-600">
                        <MapPin className="w-4 h-4 text-sky-500" />
                        <span>{viewingMentee.user.location}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Skills & Expertise - Matching Mentor Profile Style */}
                {viewingMentee.skills && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-lg flex items-center gap-2">
                        <Target className="w-5 h-5 text-teal-600" />
                        Skills & Expertise
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="bg-teal-50 rounded-lg p-4 border border-teal-100">
                        <p className="text-sm text-slate-700 whitespace-pre-wrap">{viewingMentee.skills}</p>
                      </div>
                    </CardContent>
                  </Card>
                )}

                {/* About Me */}
                {viewingMentee.about_me && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-lg flex items-center gap-2">
                        <User className="w-5 h-5 text-sky-600" />
                        About Me
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="bg-sky-50 rounded-lg p-4 border border-sky-100">
                        <p className="text-sm text-slate-700 whitespace-pre-wrap">{viewingMentee.about_me}</p>
                      </div>
                    </CardContent>
                  </Card>
                )}

                {/* Learning Goals */}
                {viewingMentee.learning_goals && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-lg flex items-center gap-2">
                        <Trophy className="w-5 h-5 text-blue-600" />
                        Learning Goals
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="bg-blue-50 rounded-lg p-4 border border-blue-100">
                        <p className="text-sm text-slate-700 whitespace-pre-wrap">{viewingMentee.learning_goals}</p>
                      </div>
                    </CardContent>
                  </Card>
                )}

                {/* Additional Details - Matching Mentor Profile Style */}
                {(viewingMentee.user?.essar_experience || viewingMentee.user?.band || viewingMentee.user?.qualifications || viewingMentee.user?.email || viewingMentee.user?.contact_no || viewingMentee.user?.linkedin_url || viewingMentee.user?.reporting_manager_name || viewingMentee.user?.reporting_manager_ecode || viewingMentee.user?.employee_id) && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-lg">Additional Details</CardTitle>
                    </CardHeader>
                    <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {viewingMentee.user?.essar_experience && (
                        <div>
                          <Label className="text-xs text-slate-500 uppercase tracking-wide font-semibold">ESSAR EXPERIENCE</Label>
                          <p className="text-base font-semibold text-slate-900 mt-1">{viewingMentee.user.essar_experience} years</p>
                        </div>
                      )}
                      {viewingMentee.user?.band && (
                        <div>
                          <Label className="text-xs text-slate-500 uppercase tracking-wide font-semibold">BAND</Label>
                          <p className="text-base font-semibold text-slate-900 mt-1">{viewingMentee.user.band}</p>
                        </div>
                      )}
                      {viewingMentee.user?.qualifications && (
                        <div>
                          <Label className="text-xs text-slate-500 uppercase tracking-wide font-semibold">QUALIFICATIONS</Label>
                          <p className="text-base font-semibold text-slate-900 mt-1">{viewingMentee.user.qualifications}</p>
                        </div>
                      )}
                      {viewingMentee.user?.email && (
                        <div>
                          <Label className="text-xs text-slate-500 uppercase tracking-wide font-semibold">EMAIL</Label>
                          <p className="text-base text-slate-700 mt-1">
                            <a href={`mailto:${viewingMentee.user.email}`} className="text-[#FF6500] hover:text-[#C40C0C] hover:underline flex items-center gap-1">
                              {viewingMentee.user.email}
                            </a>
                          </p>
                        </div>
                      )}
                      {viewingMentee.user?.contact_no && (
                        <div>
                          <Label className="text-xs text-slate-500 uppercase tracking-wide font-semibold">CONTACT NUMBER</Label>
                          <p className="text-base text-slate-700 mt-1">
                            <a href={`tel:${viewingMentee.user.contact_no}`} className="text-blue-600 hover:underline">
                              {viewingMentee.user.contact_no}
                            </a>
                          </p>
                        </div>
                      )}
                      {viewingMentee.user?.linkedin_url && (
                        <div>
                          <Label className="text-xs text-slate-500 uppercase tracking-wide font-semibold">LINKEDIN</Label>
                          <p className="text-base text-slate-700 mt-1">
                            <a
                              href={viewingMentee.user.linkedin_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-blue-600 hover:underline flex items-center gap-1"
                            >
                              <Linkedin className="w-4 h-4" />
                              View Profile
                            </a>
                          </p>
                        </div>
                      )}
                      {viewingMentee.user?.reporting_manager_name && (
                        <div>
                          <Label className="text-xs text-slate-500 uppercase tracking-wide font-semibold">REPORTING MANAGER</Label>
                          <p className="text-base font-semibold text-slate-900 mt-1">
                            {formatName(viewingMentee.user.reporting_manager_name)}
                            {viewingMentee.user.reporting_manager_ecode && (
                              <span className="text-slate-600 font-normal ml-2">({viewingMentee.user.reporting_manager_ecode})</span>
                            )}
                          </p>
                        </div>
                      )}
                      {viewingMentee.user?.employee_id && (
                        <div>
                          <Label className="text-xs text-slate-500 uppercase tracking-wide font-semibold">EMPLOYEE ID</Label>
                          <p className="text-base font-semibold text-slate-900 mt-1">{viewingMentee.user.employee_id}</p>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )}

                {/* Selection/Pairing Details */}
                {(viewingMentee.points_allocated || viewingMentee.submitted_at || viewingMentee.status) && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-lg">Selection Details</CardTitle>
                    </CardHeader>
                    <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {viewingMentee.points_allocated && (
                        <div>
                          <Label className="text-xs text-slate-500 uppercase tracking-wide">Points Allocated</Label>
                          <p className="text-base text-slate-700 font-semibold">{viewingMentee.points_allocated}</p>
                        </div>
                      )}
                      {viewingMentee.submitted_at && (
                        <div>
                          <Label className="text-xs text-slate-500 uppercase tracking-wide">Submitted At</Label>
                          <p className="text-base text-slate-700">
                            {new Date(viewingMentee.submitted_at).toLocaleDateString('en-GB', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit'
                            })}
                          </p>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )}
              </div>
            )}

            <DialogFooter>
              <Button variant="outline" onClick={() => {
                setShowMenteeProfile(false);
                setViewingMentee(null);
              }}>
                Close
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </Layout>
  );
};
