import { useState, useEffect, useMemo, useCallback } from 'react';
import { Layout } from '@/components/Layout';
import { apiClient, type MentorMenteePairing, type Mentee, type Mentor } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { CheckCircle2, Globe, List, Grid, Eye, Send, UserPlus, Search, Loader2 } from 'lucide-react';
import { EmployeeProfileModal } from '@/components/EmployeeProfileModal';
import { CardSkeleton, TableSkeleton } from '@/components/ui/skeleton';
import { cn, formatName } from '@/lib/utils';

export const PairingsReadyForPublish = () => {
  const [pairings, setPairings] = useState<MentorMenteePairing[]>([]);
  const [mentees, setMentees] = useState<Mentee[]>([]);
  const [mentors, setMentors] = useState<Mentor[]>([]);
  const [loading, setLoading] = useState(true);
  const [pairingsView, setPairingsView] = useState<'list' | 'card'>('list');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMentorId, setFilterMentorId] = useState<number | ''>('');
  const [filterStatus, setFilterStatus] = useState<'' | 'ready' | 'published'>('');
  const [publishingPairingId, setPublishingPairingId] = useState<number | null>(null);
  const [bulkPublishing, setBulkPublishing] = useState(false);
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
  } | null>(null);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [pairingsData, menteesData, mentorsData] = await Promise.all([
        apiClient.getPairings(),
        apiClient.getMentees().catch(() => []),
        apiClient.getMentors().catch(() => []),
      ]);
      setPairings(pairingsData);
      setMentees(menteesData);
      setMentors(mentorsData);
    } catch (error) {
      console.error('Error loading data:', error);
    } finally {
      setLoading(false);
    }
  }, []);

  // Memoize filtered pairings to avoid recalculating on every render
  // Must be defined before callbacks that use them
  const readyToPublishPairings = useMemo(() => {
    return pairings.filter(
      p => p.status === 'ACCEPTED' || p.status === 'PENDING'
    );
  }, [pairings]);

  const unpublishedPairings = useMemo(() => {
    return readyToPublishPairings.filter(p => !p.is_published);
  }, [readyToPublishPairings]);

  const publishedPairings = useMemo(() => {
    return readyToPublishPairings.filter(p => p.is_published);
  }, [readyToPublishPairings]);

  // Filter pairings by search, mentor, and status
  const filteredPairings = useMemo(() => {
    let list = readyToPublishPairings;
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter(
        p =>
          formatName(p.mentee_name).toLowerCase().includes(q) ||
          formatName(p.mentor_name).toLowerCase().includes(q) ||
          (p.mentee_designation ?? '').toLowerCase().includes(q) ||
          (p.mentee_department ?? '').toLowerCase().includes(q) ||
          (p.mentor_designation ?? '').toLowerCase().includes(q) ||
          (p.mentor_department ?? '').toLowerCase().includes(q)
      );
    }
    if (filterMentorId !== '') {
      list = list.filter(p => p.mentor === filterMentorId);
    }
    if (filterStatus === 'ready') {
      list = list.filter(p => !p.is_published);
    } else if (filterStatus === 'published') {
      list = list.filter(p => p.is_published);
    }
    return list;
  }, [readyToPublishPairings, searchQuery, filterMentorId, filterStatus]);

  const handleBulkPublish = useCallback(async () => {
    if (!confirm(`Publish all ${unpublishedPairings.length} pairings?`)) {
      return;
    }
    setBulkPublishing(true);
    try {
      let successCount = 0;
      let failCount = 0;
      for (const pairing of unpublishedPairings) {
        try {
          await apiClient.publishPairing(pairing.id);
          successCount++;
        } catch (error) {
          failCount++;
        }
      }
      await loadData();
      alert(`Bulk publish completed: ${successCount} published, ${failCount} failed`);
    } catch (error: any) {
      alert(`Error during bulk publish: ${error.message || 'Unknown error'}`);
    } finally {
      setBulkPublishing(false);
    }
  }, [unpublishedPairings, loadData]);

  const handlePublishPairing = useCallback(async (pairingId: number) => {
    setPublishingPairingId(pairingId);
    try {
      await apiClient.publishPairing(pairingId);
      await loadData();
      alert('Pairing published successfully! Mentee can now see this mentor.');
    } catch (error: any) {
      alert(error.message || 'Failed to publish pairing');
    } finally {
      setPublishingPairingId(null);
    }
  }, [loadData]);

  const openProfile = useCallback((employee: {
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
  }) => {
    setSelectedProfile(employee);
    setIsProfileModalOpen(true);
  }, []);

  if (loading) {
    return (
      <Layout title="Pairings Ready for Publish">
        <div className="space-y-6 container-responsive py-6 animate-fade-in">
          {/* Header Skeleton */}
          <div className="mb-8">
            <div className="h-10 w-64 bg-slate-200/60 rounded animate-pulse mb-2"></div>
            <div className="h-6 w-96 bg-slate-200/60 rounded animate-pulse"></div>
          </div>

          {/* Stats Skeleton */}
          <CardSkeleton className="h-32" />

          {/* List Skeleton */}
          <div>
            <div className="mb-4 flex justify-between">
              <div className="h-8 w-48 bg-slate-200/60 rounded animate-pulse"></div>
              <div className="h-10 w-32 bg-slate-200/60 rounded animate-pulse"></div>
            </div>
            <TableSkeleton rows={8} cols={5} />
          </div>
        </div>
      </Layout>
    );
  }

  return (
    <Layout title="Pairings Ready for Publish">
      <div className="space-y-6 animate-fade-in">
        {/* Page Header */}
        <div className="mb-6 animate-slide-up">
          <div className="flex items-center gap-4 mb-3">
            <div className="w-12 h-12 rounded-xl bg-teal-50 flex items-center justify-center text-teal-600 ring-1 ring-teal-200">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">Pairings Ready for Publish</h1>
              <p className="text-slate-500 mt-1 text-sm sm:text-base">Review and publish mentor-mentee pairings</p>
            </div>
          </div>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Ready to Publish Card */}
          <Card className="border-0 shadow-sm bg-white ring-1 ring-slate-100">
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">Ready to Publish</p>
                  <p className="text-2xl font-bold text-slate-900">{unpublishedPairings.length}</p>
                </div>
                <div className="w-10 h-10 rounded-lg bg-green-50 flex items-center justify-center ring-1 ring-green-100">
                  <Globe className="w-5 h-5 text-green-600" />
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Published Card */}
          <Card className="border-0 shadow-sm bg-white ring-1 ring-slate-100">
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">Published</p>
                  <p className="text-2xl font-bold text-slate-900">{publishedPairings.length}</p>
                </div>
                <div className="w-10 h-10 rounded-lg bg-blue-50 flex items-center justify-center ring-1 ring-blue-100">
                  <CheckCircle2 className="w-5 h-5 text-blue-600" />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Pairings List */}
        <Card className="border-0 shadow-sm ring-1 ring-slate-100">
          <CardHeader className="pb-4 border-b border-slate-100 mb-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-emerald-50 flex items-center justify-center ring-1 ring-emerald-100">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                </div>
                <div>
                  <CardTitle className="text-xl font-bold text-slate-900">Pairings</CardTitle>
                  <CardDescription className="text-slate-500">
                    {searchQuery.trim() || filterMentorId !== '' || filterStatus !== ''
                      ? `${filteredPairings.length} of ${readyToPublishPairings.length} pairings`
                      : `${readyToPublishPairings.length} total pairings`}
                  </CardDescription>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex gap-1 bg-slate-100 p-1 rounded-lg">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setPairingsView('list')}
                    className={cn(
                      "gap-2 px-3 h-8 text-xs font-medium transition-all",
                      pairingsView === 'list'
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-500 hover:text-slate-900 hover:bg-slate-200/50"
                    )}
                  >
                    <List className="w-3.5 h-3.5" />
                    List
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setPairingsView('card')}
                    className={cn(
                      "gap-2 px-3 h-8 text-xs font-medium transition-all",
                      pairingsView === 'card'
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-500 hover:text-slate-900 hover:bg-slate-200/50"
                    )}
                  >
                    <Grid className="w-3.5 h-3.5" />
                    Card
                  </Button>
                </div>
                {unpublishedPairings.length > 0 && (
                  <Button
                    size="sm"
                    onClick={handleBulkPublish}
                    disabled={bulkPublishing}
                    className="gap-1 h-9 text-sm font-semibold bg-green-600 hover:bg-green-700 text-white shadow-sm disabled:opacity-70 disabled:pointer-events-none"
                  >
                    {bulkPublishing ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Publishing...
                      </>
                    ) : (
                      <>
                        <Send className="w-4 h-4" />
                        Bulk Publish All
                      </>
                    )}
                  </Button>
                )}
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {/* Search and Filter by Mentor */}
            {readyToPublishPairings.length > 0 && (
              <div className="flex flex-col sm:flex-row gap-3 mb-4 p-3 bg-slate-50/80 rounded-lg border border-slate-100">
                <div className="relative flex-1 min-w-0">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                  <input
                    type="text"
                    placeholder="Search by mentee or mentor name, designation, department..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full h-9 pl-9 pr-3 text-sm border border-slate-200 rounded-md bg-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-400"
                  />
                </div>
                <div className="flex items-center gap-2 min-w-0 sm:w-auto">
                  <label htmlFor="pairings-mentor-filter" className="text-xs font-medium text-slate-500 whitespace-nowrap">
                    Mentor:
                  </label>
                  <select
                    id="pairings-mentor-filter"
                    value={filterMentorId === '' ? '' : filterMentorId}
                    onChange={(e) => setFilterMentorId(e.target.value === '' ? '' : Number(e.target.value))}
                    className="h-9 px-3 text-sm border border-slate-200 rounded-md bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-400 min-w-[180px]"
                  >
                    <option value="">All mentors</option>
                    {mentors
                      .filter((m) => readyToPublishPairings.some((p) => p.mentor === m.id))
                      .sort((a, b) => formatName(a.user?.name).localeCompare(formatName(b.user?.name)))
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {formatName(m.user?.name)}
                        </option>
                      ))}
                  </select>
                </div>
                <div className="flex items-center gap-2 min-w-0 sm:w-auto">
                  <label htmlFor="pairings-status-filter" className="text-xs font-medium text-slate-500 whitespace-nowrap">
                    Status:
                  </label>
                  <select
                    id="pairings-status-filter"
                    value={filterStatus}
                    onChange={(e) => setFilterStatus((e.target.value || '') as '' | 'ready' | 'published')}
                    className="h-9 px-3 text-sm border border-slate-200 rounded-md bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-400 min-w-[160px]"
                  >
                    <option value="">All statuses</option>
                    <option value="ready">Ready to Publish</option>
                    <option value="published">Published</option>
                  </select>
                </div>
              </div>
            )}

            {readyToPublishPairings.length > 0 ? (
              pairingsView === 'list' ? (
                <div className="space-y-3">
                  {filteredPairings.length > 0 ? (
                    filteredPairings.map((pairing) => {
                    const mentee = mentees.find(m => m.id === pairing.mentee);
                    const mentor = mentors.find(m => m.id === pairing.mentor);
                    const menteePhoto = mentee?.profile_photo_url || mentee?.user?.profile_photo_url || (mentee?.has_profile_photo ? apiClient.getMenteePhotoUrl(pairing.mentee) : null);
                    const mentorHasPhoto = mentor?.has_profile_photo || mentor?.profile_photo_url || mentor?.user?.profile_photo_url;
                    const mentorPhotoSrc = mentor?.profile_photo_url || mentor?.user?.profile_photo_url || (mentor?.has_profile_photo ? apiClient.getMentorPhotoUrl(pairing.mentor) : null);
                    return (
                      <div key={pairing.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 bg-white rounded-xl border border-slate-100 hover:border-teal-200 hover:shadow-lg transition-all group">
                        {/* Pairing: Mentee — Mentor with photos */}
                        <div className="flex items-center gap-4 flex-1 min-w-0">
                          <div className="flex items-center gap-3 flex-1 min-w-0">
                            <div className="relative w-12 h-12 rounded-full flex-shrink-0 overflow-hidden border-2 border-white shadow-md bg-gradient-to-br from-sky-400 to-teal-500">
                              {menteePhoto ? (
                                <img src={menteePhoto} alt={formatName(pairing.mentee_name)} className="w-full h-full object-cover" onError={(e) => { e.currentTarget.style.display = 'none'; e.currentTarget.nextElementSibling?.classList.remove('hidden'); }} />
                              ) : null}
                              <div className={cn("absolute inset-0 flex items-center justify-center text-white font-bold text-lg", menteePhoto ? "hidden" : "")}>
                                {formatName(pairing.mentee_name)?.charAt(0).toUpperCase() || 'M'}
                              </div>
                            </div>
                            <div className="min-w-0">
                              <p className="text-[10px] font-bold text-slate-400 uppercase">Mentee</p>
                              <p className="text-sm font-bold text-slate-900 truncate">{formatName(pairing.mentee_name)}</p>
                              {(pairing.mentee_designation || pairing.mentee_department) && (
                                <p className="text-xs text-slate-500 truncate">{[pairing.mentee_designation, pairing.mentee_department].filter(Boolean).join(' • ')}</p>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 text-teal-600 flex-shrink-0">
                            <div className="w-6 h-0.5 bg-teal-300 rounded" />
                            <UserPlus className="w-4 h-4" />
                            <div className="w-6 h-0.5 bg-teal-300 rounded" />
                          </div>
                          <div className="flex items-center gap-3 flex-1 min-w-0">
                            <div className="relative w-12 h-12 rounded-full flex-shrink-0 overflow-hidden border-2 border-white shadow-md bg-gradient-to-br from-teal-500 to-emerald-600">
                              {mentorHasPhoto && mentorPhotoSrc ? (
                                <img src={mentorPhotoSrc} alt={formatName(pairing.mentor_name)} className="w-full h-full object-cover" onError={(e) => { e.currentTarget.style.display = 'none'; e.currentTarget.nextElementSibling?.classList.remove('hidden'); }} />
                              ) : null}
                              <div className={cn("absolute inset-0 flex items-center justify-center text-white font-bold text-lg", mentorHasPhoto && mentorPhotoSrc ? "hidden" : "")}>
                                {formatName(pairing.mentor_name)?.charAt(0).toUpperCase() || 'M'}
                              </div>
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-[10px] font-bold text-slate-400 uppercase">Mentor</p>
                              <p className="text-sm font-bold text-slate-900 truncate">{formatName(pairing.mentor_name)}</p>
                              {(pairing.mentor_designation || pairing.mentor_department) && (
                                <p className="text-xs text-slate-500 truncate">{[pairing.mentor_designation, pairing.mentor_department].filter(Boolean).join(' • ')}</p>
                              )}
                            </div>
                          </div>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 w-7 p-0 rounded-full text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 flex-shrink-0"
                            onClick={() => mentee?.user && openProfile({
                              name: mentee.user.name,
                              designation: mentee.user.designation,
                              department: mentee.user.department,
                              business_unit: mentee.user.business_unit,
                              location: mentee.user.location,
                              email: mentee.user.email,
                              contact_no: mentee.user.contact_no,
                              band: mentee.user.band,
                              essar_experience: mentee.user.essar_experience,
                              profile_photo_url: mentee.user.profile_photo_url || mentee.profile_photo_url || (mentee.has_profile_photo ? apiClient.getMenteePhotoUrl(mentee.id) : undefined)
                            })}
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                        <div className="flex items-center gap-3 flex-shrink-0">
                          <Badge className="bg-teal-50 text-teal-700 border-teal-100 font-semibold text-[10px] px-2 py-0.5">
                            {pairing.points_allocated} pts
                          </Badge>
                          {pairing.is_published ? (
                            <Badge className="bg-green-50 text-green-700 border-green-100 gap-1 text-[10px] px-2 py-0.5">
                              <Globe className="w-3 h-3" />
                              Published
                            </Badge>
                          ) : (
                            <Button
                              size="sm"
                              onClick={() => handlePublishPairing(pairing.id)}
                              disabled={publishingPairingId !== null || bulkPublishing}
                              className="gap-1.5 h-8 text-xs bg-white text-slate-700 border border-slate-200 hover:bg-teal-50 hover:text-teal-800 hover:border-teal-200 shadow-sm disabled:opacity-70 disabled:pointer-events-none"
                            >
                              {publishingPairingId === pairing.id ? (
                                <>
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                  Publishing...
                                </>
                              ) : (
                                <>
                                  <Globe className="w-3 h-3" />
                                  Publish
                                </>
                              )}
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                    })
                  ) : (
                    <div className="py-10 text-center rounded-xl border border-dashed border-slate-200 bg-slate-50/50">
                      <Search className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                      <p className="text-slate-600 font-medium text-sm">No pairings match your search or filter</p>
                      <p className="text-xs text-slate-400 mt-1">Try a different search term or select another mentor.</p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {filteredPairings.length > 0 ? (
                    filteredPairings.map((pairing) => {
                    const mentee = mentees.find(m => m.id === pairing.mentee);
                    const mentor = mentors.find(m => m.id === pairing.mentor);
                    const menteePhoto = mentee?.profile_photo_url || mentee?.user?.profile_photo_url || (mentee?.has_profile_photo ? apiClient.getMenteePhotoUrl(pairing.mentee) : null);
                    const mentorHasPhoto = mentor?.has_profile_photo || mentor?.profile_photo_url || mentor?.user?.profile_photo_url;
                    const mentorPhotoSrc = mentor?.profile_photo_url || mentor?.user?.profile_photo_url || (mentor?.has_profile_photo ? apiClient.getMentorPhotoUrl(pairing.mentor) : null);
                    return (
                      <div key={pairing.id} className="group relative bg-white border border-slate-100 rounded-xl overflow-hidden hover:shadow-lg transition-all hover:border-teal-200 border-l-4 border-l-teal-500">
                        {/* Pairing strip: Mentee — Mentor with photos */}
                        <div className="p-5 pb-4 bg-gradient-to-r from-teal-50/80 via-emerald-50/50 to-sky-50/80 border-b border-slate-100">
                          <p className="text-[10px] font-bold text-teal-700 uppercase tracking-wider text-center mb-4">Mentorship Pairing</p>
                          <div className="flex items-center justify-center gap-4">
                            <div className="flex flex-col items-center text-center min-w-0 flex-1">
                              <div className="relative w-14 h-14 rounded-full border-2 border-white shadow-md overflow-hidden bg-gradient-to-br from-sky-400 to-teal-500 flex-shrink-0">
                                {menteePhoto ? (
                                  <img src={menteePhoto} alt={formatName(pairing.mentee_name)} className="w-full h-full object-cover" onError={(e) => { e.currentTarget.style.display = 'none'; e.currentTarget.nextElementSibling?.classList.remove('hidden'); }} />
                                ) : null}
                                <div className={cn("absolute inset-0 flex items-center justify-center text-white font-bold text-xl", menteePhoto ? "hidden" : "")}>
                                  {formatName(pairing.mentee_name)?.charAt(0).toUpperCase() || 'M'}
                                </div>
                              </div>
                              <p className="text-[10px] font-bold text-slate-500 uppercase mt-1.5">Mentee</p>
                              <p className="text-xs font-bold text-slate-900 truncate w-full mt-0.5">{formatName(pairing.mentee_name)}</p>
                              {pairing.mentee_designation && <p className="text-[10px] text-slate-500 truncate w-full">{pairing.mentee_designation}</p>}
                            </div>
                            <div className="flex items-center gap-1 text-teal-600 flex-shrink-0">
                              <div className="w-4 h-0.5 bg-teal-300 rounded" />
                              <UserPlus className="w-5 h-5" />
                              <div className="w-4 h-0.5 bg-teal-300 rounded" />
                            </div>
                            <div className="flex flex-col items-center text-center min-w-0 flex-1">
                              <div className="relative w-14 h-14 rounded-full border-2 border-white shadow-md overflow-hidden bg-gradient-to-br from-teal-500 to-emerald-600 flex-shrink-0">
                                {mentorHasPhoto && mentorPhotoSrc ? (
                                  <img src={mentorPhotoSrc} alt={formatName(pairing.mentor_name)} className="w-full h-full object-cover" onError={(e) => { e.currentTarget.style.display = 'none'; e.currentTarget.nextElementSibling?.classList.remove('hidden'); }} />
                                ) : null}
                                <div className={cn("absolute inset-0 flex items-center justify-center text-white font-bold text-xl", mentorHasPhoto && mentorPhotoSrc ? "hidden" : "")}>
                                  {formatName(pairing.mentor_name)?.charAt(0).toUpperCase() || 'M'}
                                </div>
                              </div>
                              <p className="text-[10px] font-bold text-slate-500 uppercase mt-1.5">Mentor</p>
                              <p className="text-xs font-bold text-slate-900 truncate w-full mt-0.5">{formatName(pairing.mentor_name)}</p>
                              {pairing.mentor_designation && <p className="text-[10px] text-slate-500 truncate w-full">{pairing.mentor_designation}</p>}
                            </div>
                          </div>
                          <div className="flex items-center justify-center gap-3 mt-3 pt-3 border-t border-teal-100/80">
                            <Badge className="bg-white/90 text-teal-700 border-teal-200 font-semibold text-[10px] px-2 py-0.5">
                              {pairing.points_allocated} pts
                            </Badge>
                          </div>
                        </div>

                        <div className="p-4 pt-3">
                          <div className="flex items-center justify-between">
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 text-xs text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 gap-1"
                              onClick={() => mentee?.user && openProfile({
                                name: mentee.user.name,
                                designation: mentee.user.designation,
                                department: mentee.user.department,
                                business_unit: mentee.user.business_unit,
                                location: mentee.user.location,
                                email: mentee.user.email,
                                contact_no: mentee.user.contact_no,
                                band: mentee.user.band,
                                essar_experience: mentee.user.essar_experience,
                                profile_photo_url: mentee.user.profile_photo_url || mentee.profile_photo_url || (mentee.has_profile_photo ? apiClient.getMenteePhotoUrl(mentee.id) : undefined)
                              })}
                            >
                              <Eye className="w-3 h-3" />
                              View Mentee
                            </Button>
                            {pairing.is_published ? (
                              <Badge className="bg-green-50 text-green-700 border-green-100 gap-1 text-[10px] px-2 py-0.5">
                                <Globe className="w-3 h-3" />
                                Published
                              </Badge>
                            ) : (
                              <Button
                                size="sm"
                                onClick={() => handlePublishPairing(pairing.id)}
                                disabled={publishingPairingId !== null || bulkPublishing}
                                className="gap-1.5 h-8 text-xs bg-teal-600 hover:bg-teal-700 text-white shadow-sm disabled:opacity-70 disabled:pointer-events-none"
                              >
                                {publishingPairingId === pairing.id ? (
                                  <>
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                    Publishing...
                                  </>
                                ) : (
                                  <>
                                    <Globe className="w-3 h-3" />
                                    Publish
                                  </>
                                )}
                              </Button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                    })
                  ) : (
                    <div className="py-10 text-center rounded-xl border border-dashed border-slate-200 bg-slate-50/50">
                      <Search className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                      <p className="text-slate-600 font-medium text-sm">No pairings match your search or filter</p>
                      <p className="text-xs text-slate-400 mt-1">Try a different search term or select another mentor.</p>
                    </div>
                  )}
                </div>
              )
            ) : (
              <div className="py-12 text-center bg-slate-50/50 rounded-xl border border-dashed border-slate-200">
                <div className="w-12 h-12 bg-white rounded-full flex items-center justify-center mx-auto mb-3 shadow-sm ring-1 ring-slate-100">
                  <CheckCircle2 className="w-6 h-6 text-slate-300" />
                </div>
                <p className="text-slate-900 font-semibold">No pairings ready for publish</p>
                <p className="text-sm text-slate-500 mt-1">Pairings will appear here after sending to mentors</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
      <EmployeeProfileModal
        isOpen={isProfileModalOpen}
        onClose={() => setIsProfileModalOpen(false)}
        employee={selectedProfile}
      />
    </Layout>
  );
};
