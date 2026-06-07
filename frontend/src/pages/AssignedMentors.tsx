import { useState, useEffect } from 'react';
import { Layout } from '@/components/Layout';
import { apiClient } from '@/lib/api';
import type { MentorMenteePairing } from '@/lib/api';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { UserCircle, CheckCircle2, Target, Briefcase, Building2, Calendar, Eye } from 'lucide-react';
import { GridSkeleton, StatsSkeleton } from '@/components/ui/skeleton';
import { EmployeeProfileModal } from '@/components/EmployeeProfileModal';
import { formatName } from '@/lib/utils';

export const AssignedMentors = () => {
  const [assignedMentors, setAssignedMentors] = useState<MentorMenteePairing[]>([]);
  const [loading, setLoading] = useState(true);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileEmployee, setProfileEmployee] = useState<{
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
  } | null>(null);
  const [mentorPhoto, setMentorPhoto] = useState<string | null>(null);

  useEffect(() => {
    loadAssignedMentors();
  }, []);

  useEffect(() => {
    if (assignedMentors.length === 0) {
      setMentorPhoto(null);
      return;
    }
    const pairing = assignedMentors[0];
    apiClient
      .getMentor(pairing.mentor)
      .then((mentor) => {
        const photoUrl = mentor.profile_photo_url ?? mentor.user?.profile_photo_url;
        if (photoUrl) {
          setMentorPhoto(photoUrl);
        } else if (mentor.has_profile_photo) {
          setMentorPhoto(apiClient.getMentorPhotoUrl(pairing.mentor));
        } else {
          setMentorPhoto(null);
        }
      })
      .catch(() => setMentorPhoto(null));
  }, [assignedMentors]);

  const loadAssignedMentors = async () => {
    try {
      const mentors = await apiClient.getAssignedMentors();
      const finalMentor = mentors
        .filter((p: MentorMenteePairing) => p.is_published && (p.status === 'ACCEPTED' || p.status === 'PENDING'))
        .sort((a, b) => {
          const dateA = a.published_at ? new Date(a.published_at).getTime() : new Date(a.created_at).getTime();
          const dateB = b.published_at ? new Date(b.published_at).getTime() : new Date(b.created_at).getTime();
          return dateB - dateA;
        })
        .slice(0, 1);
      setAssignedMentors(finalMentor);
    } catch (error) {
      console.error('Error loading assigned mentors:', error);
    } finally {
      setLoading(false);
    }
  };

  const openMentorProfile = async (pairing: MentorMenteePairing) => {
    try {
      const mentor = await apiClient.getMentor(pairing.mentor);
      const user = mentor.user;
      setProfileEmployee({
        name: user?.name ?? formatName(pairing.mentor_name) ?? 'Mentor',
        designation: user?.designation ?? pairing.mentor_designation,
        department: user?.department ?? pairing.mentor_department,
        business_unit: user?.business_unit ?? pairing.mentor_business_unit,
        location: user?.location,
        email: user?.email,
        contact_no: user?.contact_no,
        band: user?.band,
        essar_experience: user?.essar_experience,
        qualifications: user?.qualifications,
        profile_photo_url: mentor.profile_photo_url ?? user?.profile_photo_url ?? (mentor.has_profile_photo ? apiClient.getMentorPhotoUrl(pairing.mentor) : undefined),
      });
      setProfileOpen(true);
    } catch {
      setProfileEmployee({
        name: formatName(pairing.mentor_name) ?? 'Mentor',
        designation: pairing.mentor_designation,
        department: pairing.mentor_department,
        business_unit: pairing.mentor_business_unit,
      });
      setProfileOpen(true);
    }
  };

  if (loading) {
    return (
      <Layout title="Assigned Mentors">
        <div className="space-y-6 container-responsive py-6 animate-fade-in">
          <div className="mb-8">
            <div className="h-10 w-64 bg-slate-200/60 rounded animate-pulse mb-2" />
            <div className="h-6 w-96 bg-slate-200/60 rounded animate-pulse" />
          </div>
          <StatsSkeleton count={3} />
          <div>
            <div className="mb-4">
              <div className="h-8 w-48 bg-slate-200/60 rounded animate-pulse" />
            </div>
            <GridSkeleton items={6} cols={3} />
          </div>
        </div>
      </Layout>
    );
  }

  return (
    <Layout title="Assigned Mentors">
      <div className="space-y-8 animate-fade-in">
        {/* Page Header */}
        <div className="mb-6 animate-slide-up">
          <div className="flex items-center gap-4 mb-3">
            <div className="w-12 h-12 rounded-xl bg-green-100 flex items-center justify-center text-green-600 ring-1 ring-green-200">
              <UserCircle className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">Assigned Mentor</h1>
              <p className="text-slate-500 mt-1 text-sm sm:text-base">View your final assigned mentor and pairing details</p>
            </div>
          </div>
        </div>

        {assignedMentors.length === 0 ? (
          <Card className="border-0 shadow-sm bg-slate-50/50 ring-1 ring-slate-100">
            <CardContent className="pt-6 text-center py-12">
              <div className="w-16 h-16 bg-white rounded-full flex items-center justify-center mx-auto mb-4 border border-slate-100 shadow-sm">
                <UserCircle className="w-8 h-8 text-slate-300" />
              </div>
              <h3 className="text-lg font-semibold text-slate-900 mb-1">No Assigned Mentor Yet</h3>
              <p className="text-slate-500 text-sm max-w-sm mx-auto">
                Your assigned mentor will appear here once HR publishes the accepted pairing.
              </p>
            </CardContent>
          </Card>
        ) : (
          assignedMentors.map((pairing) => (
            <Card key={pairing.id} className="border-0 shadow-lg bg-white ring-1 ring-slate-200 overflow-hidden rounded-2xl">
              <div className="h-1 w-full bg-gradient-to-r from-green-500 via-emerald-500 to-teal-500" />
              <CardContent className="p-0">
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-0">
                  {/* Left: Mentor identity & quick info */}
                  <div className="p-6 lg:p-8 bg-gradient-to-br from-slate-50 to-green-50/30 border-b lg:border-b-0 lg:border-r border-slate-100">
                    <div className="flex flex-col items-center lg:items-start text-center lg:text-left">
                      <div className="relative w-20 h-20 rounded-full overflow-hidden border-4 border-white shadow-lg mb-4 bg-gradient-to-br from-green-500 to-emerald-600 flex items-center justify-center">
                        {mentorPhoto ? (
                          <img
                            src={mentorPhoto}
                            alt={formatName(pairing.mentor_name) ?? 'Mentor'}
                            className="w-full h-full object-cover"
                            onError={(e) => {
                              e.currentTarget.style.display = 'none';
                              e.currentTarget.nextElementSibling?.classList.remove('hidden');
                            }}
                          />
                        ) : null}
                        <div
                          className={`absolute inset-0 w-full h-full flex items-center justify-center text-white font-bold text-2xl ${mentorPhoto ? 'hidden' : ''}`}
                        >
                          {formatName(pairing.mentor_name)?.charAt(0).toUpperCase() || 'M'}
                        </div>
                      </div>
                      <h2 className="text-xl font-bold text-slate-900 mb-1">{formatName(pairing.mentor_name)}</h2>
                      <Badge className="mb-4 bg-green-100 text-green-800 border-green-200 gap-1.5 rounded-full px-3 py-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span className="text-xs font-semibold uppercase tracking-wider">Assigned</span>
                      </Badge>
                      {(pairing.mentor_designation || pairing.mentor_department || pairing.mentor_business_unit) && (
                        <div className="space-y-1.5 text-sm text-slate-600">
                          {pairing.mentor_designation && (
                            <p className="flex items-center gap-2">
                              <Briefcase className="w-4 h-4 text-slate-400 shrink-0" />
                              <span>{pairing.mentor_designation}</span>
                            </p>
                          )}
                          {pairing.mentor_department && (
                            <p className="flex items-center gap-2">
                              <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
                              <span>{pairing.mentor_department}</span>
                            </p>
                          )}
                          {pairing.mentor_business_unit && (
                            <p className="flex items-center gap-2">
                              <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
                              <span>{pairing.mentor_business_unit}</span>
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Center: Learning goals & program */}
                  <div className="p-6 lg:p-8 flex flex-col justify-center border-b lg:border-b-0 lg:border-r border-slate-100">
                    <div className="space-y-5">
                      <div>
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                          <Target className="w-3.5 h-3.5 text-[#FF6500]" />
                          Learning goals with this mentor
                        </p>
                        {pairing.learning_goals ? (
                          <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">{pairing.learning_goals}</p>
                        ) : (
                          <p className="text-sm text-slate-500 italic">No learning goals added yet.</p>
                        )}
                      </div>
                      {pairing.program_title && (
                        <div>
                          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Program</p>
                          <p className="text-sm font-semibold text-slate-700">{pairing.program_title}</p>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right: Dates & action */}
                  <div className="p-6 lg:p-8 flex flex-col justify-center bg-slate-50/50">
                    <div className="space-y-4">
                      {pairing.published_at && (
                        <div className="flex items-center gap-2 text-sm text-slate-600">
                          <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
                          <span>
                            Active since{' '}
                            <strong className="text-slate-800">
                              {new Date(pairing.published_at).toLocaleDateString('en-GB', {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                              })}
                            </strong>
                          </span>
                        </div>
                      )}
                      {pairing.created_at && !pairing.published_at && (
                        <div className="flex items-center gap-2 text-sm text-slate-600">
                          <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
                          <span>Pairing created {new Date(pairing.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                        </div>
                      )}
                      <Button
                        variant="outline"
                        className="w-full gap-2 border-slate-200 hover:border-[#FF6500] hover:text-[#C40C0C] hover:bg-orange-50/80"
                        onClick={() => openMentorProfile(pairing)}
                      >
                        <Eye className="w-4 h-4" />
                        View full profile
                      </Button>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>

      <EmployeeProfileModal
        isOpen={profileOpen}
        onClose={() => setProfileOpen(false)}
        showExperience={false}
        employee={profileEmployee}
      />
    </Layout>
  );
};
