import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Layout } from '@/components/Layout';
import { apiClient } from '@/lib/api';
import type { MentorSelection, Program, Mentor } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ArrowLeft, Target, Users, Clock, CheckCircle, UserPlus, Search, User, Trophy, Linkedin, Briefcase, MapPin, ChevronDown, ChevronUp } from 'lucide-react';
import { GridSkeleton, StatsSkeleton } from '@/components/ui/skeleton';
import { cn, formatName } from '@/lib/utils';

export const SelectedMentors = () => {
  const { activeProgram } = useAuth();
  const navigate = useNavigate();
  const [selections, setSelections] = useState<MentorSelection[]>([]);
  const [mentors, setMentors] = useState<Mentor[]>([]);
  const [loading, setLoading] = useState(true);
  const [program, setProgram] = useState<Program | null>(null);
  const [expandedCardId, setExpandedCardId] = useState<number | null>(null);

  useEffect(() => {
    loadSelections();
  }, []);

  const loadSelections = async () => {
    try {
      // Load only selections + program first so empty state shows quickly when there's no data
      const [selectionsData, programData] = await Promise.all([
        apiClient.getMentorSelections(),
        apiClient.getActiveProgram(),
      ]);
      setSelections(selectionsData);
      setProgram(programData || activeProgram);

      if (selectionsData.length === 0) {
        setMentors([]);
        return;
      }

      // Only fetch full mentors list when we have selections (needed for card details)
      const mentorsData = await apiClient.getMentors();
      setMentors(mentorsData);
    } catch (error) {
      console.error('Error loading selections:', error);
    } finally {
      setLoading(false);
    }
  };

  const getMentorDetails = (mentorId: number) => {
    return mentors.find(m => m.id === mentorId);
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    const day = date.getDate().toString().padStart(2, '0');
    const month = date.toLocaleString('en-GB', { month: 'short' });
    const year = date.getFullYear();
    const time = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
    return `${day}-${month}-${year}, ${time}`;
  };

  const renderMentorCard = (
    selection: MentorSelection,
    mentorDetails: Mentor | undefined,
    source: 'DIRECTORY' | 'FIND_MY_MENTOR'
  ) => {
    const hasPhoto = mentorDetails?.has_profile_photo || mentorDetails?.profile_photo_url || mentorDetails?.user?.profile_photo_url;
    const photoSrc = mentorDetails?.profile_photo_url || mentorDetails?.user?.profile_photo_url || (mentorDetails?.has_profile_photo ? apiClient.getMentorPhotoUrl(selection.mentor) : null);
    const isAvailable = source === 'DIRECTORY';
    const isExpanded = expandedCardId === selection.id;
    const hasDetails = mentorDetails?.skills || mentorDetails?.major_achievements || selection.learning_goals;

    return (
      <CardContent className="p-0">
        {/* Top: Avatar + Name + Role + Points in one clean block */}
        <div className="pt-12 px-5 pb-4">
          <div className="flex gap-4">
            <div className="flex-shrink-0">
              <div className={cn(
                "w-16 h-16 rounded-full border-2 border-white shadow-md overflow-hidden bg-gradient-to-br from-slate-100 to-slate-200",
                isAvailable ? "ring-2 ring-indigo-100" : "ring-2 ring-purple-100"
              )}>
                {hasPhoto && photoSrc ? (
                  <img
                    src={photoSrc}
                    alt={formatName(selection.mentor_name) || 'Mentor'}
                    className="w-full h-full object-cover"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                      e.currentTarget.nextElementSibling?.classList.remove('hidden');
                    }}
                  />
                ) : null}
                <div className={cn(
                  "w-full h-full flex items-center justify-center text-slate-600 font-bold text-xl",
                  hasPhoto && photoSrc ? "hidden" : ""
                )}>
                  {formatName(selection.mentor_name)?.charAt(0).toUpperCase() || 'M'}
                </div>
              </div>
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="text-base font-bold text-slate-900 leading-tight truncate">
                {formatName(selection.mentor_name) || 'Unknown Mentor'}
              </h3>
              <p className={cn(
                "text-xs font-semibold mt-0.5 truncate",
                isAvailable ? "text-indigo-600" : "text-purple-600"
              )}>
                {selection.mentor_designation || mentorDetails?.user?.designation || 'Mentor'}
              </p>
              <p className="text-xs text-slate-500 truncate mt-0.5">
                {selection.mentor_department || mentorDetails?.user?.department || ''}
              </p>
              {(mentorDetails?.user?.business_unit || mentorDetails?.user?.location) && (
                <div className="flex items-center gap-2 mt-1.5 flex-wrap text-[10px] text-slate-500">
                  {mentorDetails?.user?.business_unit && (
                    <span className="inline-flex items-center gap-0.5">
                      <Briefcase className="w-3 h-3 flex-shrink-0" />
                      {mentorDetails.user.business_unit}
                    </span>
                  )}
                  {mentorDetails?.user?.location && (
                    <span className="inline-flex items-center gap-0.5">
                      <MapPin className="w-3 h-3 flex-shrink-0" />
                      {mentorDetails.user.location}
                    </span>
                  )}
                </div>
              )}
            </div>
            <div className={cn(
              "flex-shrink-0 self-start rounded-xl px-3 py-2 text-center ring-1",
              isAvailable ? "bg-indigo-50 ring-indigo-100" : "bg-purple-50 ring-purple-100"
            )}>
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Points</p>
              <p className={cn("text-lg font-bold", isAvailable ? "text-indigo-700" : "text-purple-700")}>
                {selection.points_allocated}
              </p>
            </div>
          </div>
        </div>

        {/* Expandable details */}
        {hasDetails && (
          <>
            <div className="px-5 pb-3">
              <button
                type="button"
                onClick={() => setExpandedCardId(isExpanded ? null : selection.id)}
                className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
              >
                {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                {isExpanded ? 'Hide details' : 'View details'}
              </button>
            </div>
            {isExpanded && (
              <div className="border-t border-slate-100 bg-slate-50/30 px-5 py-4 space-y-4">
                {mentorDetails?.skills && (
                  <div>
                    <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wide mb-1.5 flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5 text-teal-600" />
                      About Mentor
                    </p>
                    <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                      {mentorDetails.skills}
                    </p>
                  </div>
                )}
                {mentorDetails?.major_achievements && (
                  <div>
                    <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wide mb-1.5 flex items-center gap-1.5">
                      <Trophy className="w-3.5 h-3.5 text-amber-600" />
                      Trivia
                    </p>
                    <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                      {mentorDetails.major_achievements}
                    </p>
                  </div>
                )}
                {selection.learning_goals && (
                  <div>
                    <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wide mb-1.5">
                      Learning Goals
                    </p>
                    <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                      {selection.learning_goals}
                    </p>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {/* LinkedIn - always visible at bottom */}
        {mentorDetails?.linkedin_url && (
          <div className="px-5 pb-5 pt-1">
            <a
              href={mentorDetails.linkedin_url.startsWith('http') ? mentorDetails.linkedin_url : `https://${mentorDetails.linkedin_url}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-2 w-full py-2 rounded-lg text-sm font-semibold transition-colors bg-[#0A66C2] text-white hover:bg-[#004182]"
            >
              <Linkedin className="w-4 h-4" />
              LinkedIn
            </a>
          </div>
        )}
      </CardContent>
    );
  };

  if (loading) {
    return (
      <Layout title="Selected Mentors">
        <div className="space-y-6 container-responsive py-6 animate-fade-in">
          {/* Header Skeleton */}
          <div className="mb-8">
            <div className="h-10 w-64 bg-slate-200/60 rounded animate-pulse mb-2"></div>
            <div className="h-6 w-96 bg-slate-200/60 rounded animate-pulse"></div>
          </div>

          {/* Stats Skeleton */}
          <StatsSkeleton count={3} />

          {/* Cards Grid Skeleton */}
          <div>
            <div className="mb-4">
              <div className="h-8 w-48 bg-slate-200/60 rounded animate-pulse"></div>
            </div>
            <GridSkeleton items={6} cols={3} />
          </div>
        </div>
      </Layout>
    );
  }

  if (selections.length === 0) {
    return (
      <Layout title="Selected Mentors">
        <Card className="p-8 text-center">
          <CardHeader>
            <CardTitle>No Mentors Selected</CardTitle>
            <CardDescription>You haven't selected any mentors yet.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={() => navigate('/dashboard')} className="gap-2">
              <ArrowLeft className="w-4 h-4" />
              Go to Dashboard
            </Button>
          </CardContent>
        </Card>
      </Layout>
    );
  }

  const totalPoints = selections.reduce((sum, s) => sum + s.points_allocated, 0);

  return (
    <Layout title="Selected Mentors">
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Selected Mentors</h1>
            <p className="text-slate-500 text-sm mt-0.5">
              {program ? program.title : 'Mentorship Program'}
            </p>
          </div>
          <Button
            onClick={() => navigate('/dashboard')}
            variant="outline"
            size="sm"
            className="gap-2 shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Dashboard
          </Button>
        </div>

        {/* Stats - compact bar */}
        <div className="flex flex-wrap gap-4 mb-8 p-4 rounded-xl bg-slate-50/80 border border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-indigo-100 flex items-center justify-center">
              <Users className="w-5 h-5 text-indigo-600" />
            </div>
            <div>
              <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Total Selected</p>
              <p className="text-lg font-bold text-slate-900">{selections.length}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-teal-100 flex items-center justify-center">
              <Target className="w-5 h-5 text-teal-600" />
            </div>
            <div>
              <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Points Used</p>
              <p className="text-lg font-bold text-slate-900">
                {totalPoints}
                {program && <span className="text-sm font-normal text-slate-400"> / {program.token_points}</span>}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-emerald-100 flex items-center justify-center">
              <Clock className="w-5 h-5 text-emerald-600" />
            </div>
            <div>
              <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Submitted</p>
              <p className="text-sm font-bold text-slate-900">
                {selections[0]?.submitted_at ? formatDate(selections[0].submitted_at) : '—'}
              </p>
            </div>
          </div>
        </div>

        {/* Section: Your Preference */}
        <div className="space-y-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-800">Your preference</h2>
            <span className="text-xs text-slate-500">Ranked by points</span>
          </div>

          {/* Categorize by source */}
          {(() => {
            const directorySelections = selections.filter(s => s.source === 'DIRECTORY');
            const nominatedSelections = selections.filter(s => s.source === 'FIND_MY_MENTOR');
            const allSelections = [...selections].sort((a, b) => b.points_allocated - a.points_allocated);

            return (
              <div className="space-y-6">
                {/* Selected from Available Mentors */}
                {directorySelections.length > 0 && (
                  <div className="space-y-4">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-indigo-50 text-indigo-700 text-sm font-semibold">
                        <Search className="w-4 h-4" />
                        From directory
                      </span>
                      <span className="text-sm text-slate-500">({directorySelections.length})</span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                      {directorySelections
                        .sort((a, b) => b.points_allocated - a.points_allocated)
                        .map((selection) => {
                          const mentorDetails = getMentorDetails(selection.mentor);
                          const globalRank = allSelections.findIndex(s => s.id === selection.id) + 1;

                          return (
                            <Card key={selection.id} className="border-0 shadow-lg bg-white ring-1 ring-slate-200 hover:ring-indigo-200 hover:shadow-xl transition-all overflow-hidden relative group border-l-4 border-l-indigo-500">
                              {/* Rank Badge */}
                              <div className="absolute top-0 right-0 z-10">
                                <div className="bg-slate-800 text-white text-xs font-bold px-3 py-1.5 rounded-bl-xl shadow-md">
                                  #{globalRank}
                                </div>
                              </div>
                              {/* Source Badge */}
                              <div className="absolute top-0 left-0 z-10">
                                <Badge className="bg-indigo-500 text-white text-[10px] px-2.5 py-1 rounded-br-xl rounded-tl-none shadow-sm">
                                  <Search className="w-2.5 h-2.5 mr-1 inline" />
                                  Available
                                </Badge>
                              </div>
                              {renderMentorCard(selection, mentorDetails, 'DIRECTORY')}
                            </Card>
                          );
                        })}
                    </div>
                  </div>
                )}

                {/* Nominated Mentors */}
                {nominatedSelections.length > 0 && (
                  <div className="space-y-4">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-purple-50 text-purple-700 text-sm font-semibold">
                        <UserPlus className="w-4 h-4" />
                        Nominated
                      </span>
                      <span className="text-sm text-slate-500">({nominatedSelections.length})</span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                      {nominatedSelections
                        .sort((a, b) => b.points_allocated - a.points_allocated)
                        .map((selection) => {
                          const mentorDetails = getMentorDetails(selection.mentor);
                          const globalRank = allSelections.findIndex(s => s.id === selection.id) + 1;

                          return (
                            <Card key={selection.id} className="border-0 shadow-lg bg-white ring-1 ring-slate-200 hover:ring-purple-200 hover:shadow-xl transition-all overflow-hidden relative group border-l-4 border-l-purple-500">
                              {/* Rank Badge */}
                              <div className="absolute top-0 right-0 z-10">
                                <div className="bg-slate-800 text-white text-xs font-bold px-3 py-1.5 rounded-bl-xl shadow-md">
                                  #{globalRank}
                                </div>
                              </div>
                              {/* Source Badge */}
                              <div className="absolute top-0 left-0 z-10">
                                <Badge className="bg-purple-500 text-white text-[10px] px-2.5 py-1 rounded-br-xl rounded-tl-none shadow-sm">
                                  <UserPlus className="w-2.5 h-2.5 mr-1 inline" />
                                  Nominated
                                </Badge>
                              </div>
                              {renderMentorCard(selection, mentorDetails, 'FIND_MY_MENTOR')}
                            </Card>
                          );
                        })}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}
        </div>

        {/* Status */}
        <div className="flex items-center gap-3 p-4 rounded-xl bg-emerald-50 border border-emerald-100">
          <CheckCircle className="w-5 h-5 text-emerald-600 shrink-0" />
          <div>
            <p className="text-sm font-semibold text-slate-900">Selection submitted</p>
            <p className="text-xs text-slate-600 mt-0.5">Your preferences have been recorded and are being processed.</p>
          </div>
        </div>
      </div>
    </Layout>
  );
};
