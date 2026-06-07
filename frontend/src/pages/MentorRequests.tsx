import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { cn, formatName, formatDate } from '@/lib/utils';
import { Layout } from '@/components/Layout';
import { apiClient } from '@/lib/api';
import type { MentorNominationRequest } from '@/lib/api';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AlertCircle, CheckCircle2, RefreshCw, UserCheck, Eye, Edit, X, XCircle } from 'lucide-react';
import { EmployeeProfileModal } from '@/components/EmployeeProfileModal';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

export const MentorRequests = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [loadingRejected, setLoadingRejected] = useState(false);
  const [approvingId, setApprovingId] = useState<number | null>(null);
  const [rejectingId, setRejectingId] = useState<number | null>(null);
  const [requests, setRequests] = useState<MentorNominationRequest[]>([]);
  const [rejectedRequests, setRejectedRequests] = useState<MentorNominationRequest[]>([]);
  const [error, setError] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'pending' | 'rejected'>('pending');

  // Profile Modal State
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [selectedProfile, setSelectedProfile] = useState<any>(null);
  const [profileShowExperience, setProfileShowExperience] = useState(true);

  // Reject Dialog State
  const [rejectDialogOpen, setRejectDialogOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [currentRejectRequest, setCurrentRejectRequest] = useState<MentorNominationRequest | null>(null);

  const loadPending = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.getPendingNominations();
      setRequests(res.requests || []);
    } catch (e: any) {
      setError(e?.message || 'Failed to load mentor requests');
    } finally {
      setLoading(false);
    }
  };

  const loadRejected = async () => {
    setLoadingRejected(true);
    setError('');
    try {
      const res = await apiClient.getRejectedNominations();
      console.log('Rejected nominations response:', res);
      
      // Check if backend returned a message (e.g., fields don't exist)
      if (res.message) {
        setError(res.message);
      }
      
      setRejectedRequests(res.requests || []);
      if (res.requests && res.requests.length > 0) {
        console.log('Loaded rejected requests:', res.requests.length);
      } else {
        console.log('No rejected requests found in response. Count:', res.count);
        // If backend says count is 0 but we expect data, show info message
        if (res.count === 0 && !res.message) {
          console.warn('Backend returned 0 rejected requests. Check if database fields exist.');
        }
      }
    } catch (e: any) {
      console.error('Failed to load rejected requests:', e);
      const errorMessage = e?.message || e?.data?.message || e?.data?.error || 'Failed to load rejected requests';
      setError(`Error loading rejected requests: ${errorMessage}`);
      // Set empty array on error to prevent UI issues
      setRejectedRequests([]);
    } finally {
      setLoadingRejected(false);
    }
  };

  const load = async () => {
    await Promise.all([loadPending(), loadRejected()]);
  };

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    // Load rejected requests when switching to rejected tab
    if (activeTab === 'rejected' && rejectedRequests.length === 0 && !loadingRejected) {
      void loadRejected();
    }
  }, [activeTab]);

  const sortedRequests = useMemo(() => {
    return [...requests].sort((a, b) => new Date(b.submitted_at).getTime() - new Date(a.submitted_at).getTime());
  }, [requests]);

  const sortedRejectedRequests = useMemo(() => {
    return [...rejectedRequests].sort((a, b) => {
      const dateA = a.rejected_at ? new Date(a.rejected_at).getTime() : 0;
      const dateB = b.rejected_at ? new Date(b.rejected_at).getTime() : 0;
      return dateB - dateA; // Most recently rejected first
    });
  }, [rejectedRequests]);

  const handleApprove = async (req: MentorNominationRequest) => {
    setApprovingId(req.id);
    setError('');
    
    try {
      // Check if mentee already has any pairing (published or unpublished, accepted or pending)
      const pairingCheck = await apiClient.checkMenteePairing(req.mentee.id);
      
      if (pairingCheck.has_pairing && pairingCheck.pairing) {
        const existingMentorName = pairingCheck.pairing.mentor_name || 'another mentor';
        const pairingStatus = pairingCheck.pairing.status === 'ACCEPTED' ? 'accepted' : 'pending';
        const pairingPublished = pairingCheck.pairing.is_published ? 'published' : 'unpublished';
        setError(`Cannot approve: Mentee ${formatName(req.mentee_name)} already has a ${pairingStatus} (${pairingPublished}) pairing with mentor ${formatName(existingMentorName)}. Please reject this request instead.`);
        setApprovingId(null);
        return;
      }

      // Proceed with approval
      const res = await apiClient.approveNomination(req.id);
      if (res.success) {
        setRequests(prev => prev.filter(r => r.id !== req.id));
        // Reload rejected requests in case this was previously rejected and now approved
        if (activeTab === 'rejected') {
          void loadRejected();
        }
      } else {
        setError((res as any)?.message || 'Failed to approve request');
      }
    } catch (e: any) {
      // Check if error is about existing pairing
      if (e?.data?.error === 'Mentee already has an assigned mentor' || e?.message?.includes('already has')) {
        const existingMentorName = e?.data?.existing_mentor_name || 'another mentor';
        const pairingStatus = e?.data?.pairing_status === 'ACCEPTED' ? 'accepted' : e?.data?.pairing_status === 'PENDING' ? 'pending' : '';
        const pairingPublished = e?.data?.is_published ? 'published' : 'unpublished';
        const statusText = pairingStatus ? `${pairingStatus} (${pairingPublished})` : pairingPublished;
        setError(`Cannot approve: Mentee ${formatName(req.mentee_name)} already has a ${statusText} pairing with mentor ${formatName(existingMentorName)}. Please reject this request instead.`);
      } else if (e?.data?.error === 'Mentor profile is incomplete. Cannot approve and assign.' && Array.isArray(e?.data?.validation_errors)) {
        const msg = e?.data?.message || e?.message || 'Mentor profile is incomplete.';
        setError(`${msg} Missing: ${e.data.validation_errors.join(', ')}`);
      } else {
        setError(e?.message || e?.data?.message || 'Failed to approve request');
      }
    } finally {
      setApprovingId(null);
    }
  };

  const handleRejectClick = (req: MentorNominationRequest) => {
    setCurrentRejectRequest(req);
    setRejectReason('');
    setRejectDialogOpen(true);
  };

  const handleRejectConfirm = async () => {
    if (!currentRejectRequest || !rejectReason.trim()) {
      setError('Please provide a rejection reason');
      return;
    }

    setRejectingId(currentRejectRequest.id);
    setError('');
    
    try {
      const res = await apiClient.rejectNomination(currentRejectRequest.id, rejectReason.trim());
      if (res.success) {
        setRequests(prev => prev.filter(r => r.id !== currentRejectRequest.id));
        // Reload rejected requests to show the newly rejected one
        void loadRejected();
        setRejectDialogOpen(false);
        setRejectReason('');
        setCurrentRejectRequest(null);
      } else {
        setError((res as any)?.message || 'Failed to reject request');
      }
    } catch (e: any) {
      setError(e?.message || 'Failed to reject request');
    } finally {
      setRejectingId(null);
    }
  };

  const handleViewMentorProfile = (req: MentorNominationRequest) => {
    const mentorUser = req.mentor.user;
    setProfileShowExperience(false);
    setSelectedProfile({
      name: formatName(mentorUser.name),
      designation: mentorUser.designation,
      department: mentorUser.department,
      business_unit: mentorUser.business_unit,
      location: mentorUser.location,
      email: mentorUser.email,
      contact_no: mentorUser.contact_no,
      band: mentorUser.band,
      essar_experience: mentorUser.essar_experience,
      qualifications: mentorUser.qualifications || req.mentor.qualifications,
      profile_photo_url: mentorUser.profile_photo_url || req.mentor.profile_photo_url || (req.mentor.has_profile_photo ? apiClient.getMentorPhotoUrl(req.mentor.id) : undefined),
    });
    setProfileModalOpen(true);
  };

  const handleViewMenteeProfile = (req: MentorNominationRequest) => {
    const menteeUser = req.mentee.user;
    setProfileShowExperience(true);
    setSelectedProfile({
      name: formatName(menteeUser.name),
      designation: menteeUser.designation,
      department: menteeUser.department,
      business_unit: menteeUser.business_unit,
      location: menteeUser.location,
      email: menteeUser.email,
      contact_no: menteeUser.contact_no,
      band: menteeUser.band,
      essar_experience: menteeUser.essar_experience,
      qualifications: menteeUser.qualifications,
      profile_photo_url: menteeUser.profile_photo_url || req.mentee.profile_photo_url || (req.mentee.has_profile_photo ? apiClient.getMenteePhotoUrl(req.mentee.id) : undefined),
    });
    setProfileModalOpen(true);
  };

  const handleEditMentorProfile = (req: MentorNominationRequest) => {
    // Navigate to Manage Mentors page and open edit dialog for this mentor
    // Store mentor ID in sessionStorage so ManageMentors can open the edit dialog
    sessionStorage.setItem('editMentorId', req.mentor.id.toString());
    navigate('/manage-mentors#edit-mentor');
  };

  return (
    <Layout>
      <div className="space-y-6">
        <Card className="border-l-4 border-l-teal-500 shadow-lg bg-gradient-to-br from-teal-50/30 via-white to-sky-50/30">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-teal-600 to-emerald-500 flex items-center justify-center shadow-md shadow-teal-500/30">
                  <UserCheck className="w-6 h-6 text-white" />
                </div>
                <div>
                  <CardTitle className="text-xl font-bold text-slate-900">Mentor Requests</CardTitle>
                  <CardDescription className="text-slate-600 text-sm">
                    Approve mentee-submitted “Find My Mentor” nominations
                  </CardDescription>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Badge variant="outline" className="bg-teal-100 text-teal-700 border-teal-300">
                  Pending: {sortedRequests.length}
                </Badge>
                {rejectedRequests.length > 0 && (
                  <Badge variant="outline" className="bg-red-100 text-red-700 border-red-300">
                    Rejected: {rejectedRequests.length}
                  </Badge>
                )}
                <Button onClick={load} variant="outline" className="gap-2" disabled={loading || loadingRejected}>
                  <RefreshCw className={`w-4 h-4 ${loading || loadingRejected ? 'animate-spin' : ''}`} />
                  Refresh
                </Button>
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            {error && (
              <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-red-700 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                <div className="text-sm flex-1">
                  <div className="font-semibold mb-1">Error:</div>
                  <div>{error}</div>
                  {error.includes('migration') && (
                    <div className="mt-2 text-xs text-red-600">
                      Please run the database migration or SQL script to add rejection tracking fields.
                    </div>
                  )}
                </div>
              </div>
            )}

            <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as 'pending' | 'rejected')}>
              <TabsList className="grid w-full max-w-md grid-cols-2">
                <TabsTrigger value="pending">
                  Pending ({sortedRequests.length})
                </TabsTrigger>
                <TabsTrigger value="rejected">
                  Rejected ({rejectedRequests.length})
                </TabsTrigger>
              </TabsList>

              <TabsContent value="pending" className="mt-4">
                {loading ? (
                  <div className="py-10 text-center text-slate-600">Loading requests…</div>
                ) : sortedRequests.length === 0 ? (
                  <div className="py-10 text-center text-slate-600">No pending mentor requests.</div>
                ) : (
                  <div className="space-y-3">
                    {sortedRequests.map((req) => {
                      const mentor = req.mentor;
                      const hasPhoto = mentor?.has_profile_photo || mentor?.profile_photo_url || mentor?.user?.profile_photo_url;
                      const photoSrc = mentor?.profile_photo_url || mentor?.user?.profile_photo_url || (mentor?.has_profile_photo ? apiClient.getMentorPhotoUrl(mentor.id) : null);
                      const mentorInitials = (req.mentor_name || 'M').split(/\s+/).map(s => s[0]).slice(0, 2).join('').toUpperCase();
                      return (
                  <div
                    key={req.id}
                    className="p-4 rounded-xl border border-teal-200 bg-white shadow-sm hover:shadow-md transition-shadow"
                  >
                    <div className="flex items-start justify-between gap-4 flex-wrap">
                      <div className="min-w-[240px]">
                        <div className="flex items-center gap-2">
                          <div className="relative w-10 h-10 rounded-full overflow-hidden flex-shrink-0 bg-teal-100 border border-teal-200 flex items-center justify-center">
                            {hasPhoto && photoSrc ? (
                              <>
                                <img src={photoSrc} alt={formatName(req.mentor_name)} className="w-full h-full object-cover" onError={(e) => { e.currentTarget.style.display = 'none'; e.currentTarget.nextElementSibling?.classList.remove('hidden'); }} />
                                <div className={cn("absolute inset-0 flex items-center justify-center text-teal-700 font-bold text-sm", hasPhoto && photoSrc ? "hidden" : "")}>{mentorInitials}</div>
                              </>
                            ) : (
                              <span className="text-teal-700 font-bold text-sm">{mentorInitials}</span>
                            )}
                          </div>
                          <div className="text-sm font-bold text-slate-900">
                            Mentor: {formatName(req.mentor_name)} ({req.mentor_employee_code})
                          </div>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 text-slate-400 hover:text-teal-600"
                            onClick={() => handleViewMentorProfile(req)}
                            title="View Mentor Profile"
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 text-slate-400 hover:text-blue-600"
                            onClick={() => handleEditMentorProfile(req)}
                            title="Edit Mentor Profile"
                          >
                            <Edit className="h-4 w-4" />
                          </Button>
                        </div>
                        <div className="flex items-center gap-2 mt-1">
                          <div className="text-xs text-slate-600">
                            Requested by: {formatName(req.mentee_name)} ({req.mentee_employee_code})
                          </div>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 text-slate-400 hover:text-teal-600"
                            onClick={() => handleViewMenteeProfile(req)}
                            title="View Mentee Profile"
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                        </div>
                        <div className="text-xs text-slate-500 mt-1">
                          Points: <span className="font-semibold">{req.points_allocated}</span>
                        </div>
                      </div>

                      <div className="flex-1 min-w-[260px]">
                        <div className="text-xs font-semibold text-slate-500 uppercase">Learning Goals</div>
                        <div className="text-sm text-slate-800 mt-1 whitespace-pre-wrap">
                          {req.learning_goals || '—'}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className="bg-teal-50 text-teal-700 border-teal-300">
                          {req.mentor_status}
                        </Badge>
                        <div className="flex flex-col gap-2">
                          <Button
                            onClick={() => handleApprove(req)}
                            className="gap-2 bg-gradient-to-r from-teal-600 to-emerald-600 text-white hover:opacity-90"
                            disabled={approvingId === req.id || rejectingId === req.id}
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            {approvingId === req.id ? 'Approving…' : 'Approve & Assign'}
                          </Button>
                          <Button
                            onClick={() => handleRejectClick(req)}
                            variant="outline"
                            className="gap-2 border-red-300 text-red-600 hover:bg-red-50"
                            disabled={approvingId === req.id || rejectingId === req.id}
                          >
                            <X className="w-4 h-4" />
                            {rejectingId === req.id ? 'Rejecting…' : 'Reject'}
                          </Button>
                        </div>
                      </div>
                    </div>
                  </div>
                    );})}
                  </div>
                )}
              </TabsContent>

              <TabsContent value="rejected" className="mt-4">
                {loadingRejected ? (
                  <div className="py-10 text-center text-slate-600">Loading rejected requests…</div>
                ) : rejectedRequests.length === 0 ? (
                  <div className="py-10 text-center text-slate-600">No rejected mentor requests.</div>
                ) : (
                  <div className="space-y-3">
                    {sortedRejectedRequests.map((req) => {
                      const mentor = req.mentor;
                      const hasPhoto = mentor?.has_profile_photo || mentor?.profile_photo_url || mentor?.user?.profile_photo_url;
                      const photoSrc = mentor?.profile_photo_url || mentor?.user?.profile_photo_url || (mentor?.has_profile_photo ? apiClient.getMentorPhotoUrl(mentor.id) : null);
                      const mentorInitials = (req.mentor_name || 'M').split(/\s+/).map(s => s[0]).slice(0, 2).join('').toUpperCase();
                      return (
                      <div
                        key={req.id}
                        className="p-4 rounded-xl border border-red-200 bg-red-50/30 shadow-sm"
                      >
                        <div className="flex items-start justify-between gap-4 flex-wrap">
                          <div className="min-w-[240px]">
                            <div className="flex items-center gap-2">
                              <div className="relative w-10 h-10 rounded-full overflow-hidden flex-shrink-0 bg-teal-100 border border-teal-200 flex items-center justify-center">
                                {hasPhoto && photoSrc ? (
                                  <>
                                    <img src={photoSrc} alt={formatName(req.mentor_name)} className="w-full h-full object-cover" onError={(e) => { e.currentTarget.style.display = 'none'; e.currentTarget.nextElementSibling?.classList.remove('hidden'); }} />
                                    <div className={cn("absolute inset-0 flex items-center justify-center text-teal-700 font-bold text-sm", hasPhoto && photoSrc ? "hidden" : "")}>{mentorInitials}</div>
                                  </>
                                ) : (
                                  <span className="text-teal-700 font-bold text-sm">{mentorInitials}</span>
                                )}
                              </div>
                              <div className="text-sm font-bold text-slate-900">
                                Mentor: {formatName(req.mentor_name)} ({req.mentor_employee_code})
                              </div>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-6 w-6 text-slate-400 hover:text-teal-600"
                                onClick={() => handleViewMentorProfile(req)}
                                title="View Mentor Profile"
                              >
                                <Eye className="h-4 w-4" />
                              </Button>
                            </div>
                            <div className="flex items-center gap-2 mt-1">
                              <div className="text-xs text-slate-600">
                                Requested by: {formatName(req.mentee_name)} ({req.mentee_employee_code})
                              </div>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-6 w-6 text-slate-400 hover:text-teal-600"
                                onClick={() => handleViewMenteeProfile(req)}
                                title="View Mentee Profile"
                              >
                                <Eye className="h-4 w-4" />
                              </Button>
                            </div>
                            <div className="text-xs text-slate-500 mt-1">
                              Points: <span className="font-semibold">{req.points_allocated}</span>
                            </div>
                            {req.rejected_at && (
                              <div className="text-xs text-slate-500 mt-2">
                                Rejected on: <span className="font-semibold">{formatDate(req.rejected_at)}</span>
                                {req.rejected_by_name && (
                                  <> by {formatName(req.rejected_by_name)}</>
                                )}
                              </div>
                            )}
                          </div>

                          <div className="flex-1 min-w-[260px]">
                            <div className="text-xs font-semibold text-slate-500 uppercase">Learning Goals</div>
                            <div className="text-sm text-slate-800 mt-1 whitespace-pre-wrap">
                              {req.learning_goals || '—'}
                            </div>
                            {req.rejection_reason && (
                              <div className="mt-3 pt-3 border-t border-red-200">
                                <div className="text-xs font-semibold text-red-600 uppercase">Rejection Reason</div>
                                <div className="text-sm text-red-800 mt-1 whitespace-pre-wrap bg-red-100/50 p-2 rounded">
                                  {req.rejection_reason}
                                </div>
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-2">
                            <Badge variant="outline" className="bg-red-50 text-red-700 border-red-300">
                              <XCircle className="w-3 h-3 mr-1" />
                              Rejected
                            </Badge>
                          </div>
                        </div>
                      </div>
                    );})}
                  </div>
                )}
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      </div>

      <EmployeeProfileModal
        isOpen={profileModalOpen}
        onClose={() => setProfileModalOpen(false)}
        showExperience={profileShowExperience}
        employee={selectedProfile}
      />

      {/* Reject Dialog */}
      <Dialog open={rejectDialogOpen} onOpenChange={setRejectDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reject Mentor Request</DialogTitle>
            <DialogDescription>
              Please provide a reason for rejecting this mentor nomination request.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            {currentRejectRequest && (
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <p className="text-sm text-slate-600">
                  <span className="font-semibold">Mentee:</span> {formatName(currentRejectRequest.mentee_name)} ({currentRejectRequest.mentee_employee_code})
                </p>
                <p className="text-sm text-slate-600 mt-1">
                  <span className="font-semibold">Mentor:</span> {formatName(currentRejectRequest.mentor_name)} ({currentRejectRequest.mentor_employee_code})
                </p>
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="rejection-reason" className="text-sm font-semibold">
                Rejection Reason <span className="text-red-500">*</span>
              </Label>
              <Textarea
                id="rejection-reason"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Enter the reason for rejecting this request..."
                rows={4}
                className="resize-none"
                required
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setRejectDialogOpen(false);
                setRejectReason('');
                setCurrentRejectRequest(null);
              }}
              disabled={rejectingId !== null}
            >
              Cancel
            </Button>
            <Button
              onClick={handleRejectConfirm}
              className="bg-red-600 text-white hover:bg-red-700"
              disabled={!rejectReason.trim() || rejectingId !== null}
            >
              {rejectingId ? 'Rejecting…' : 'Confirm Rejection'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Layout>
  );
};

