import { useState, useEffect, useMemo, useCallback } from 'react';
import { formatName } from '@/lib/utils';
import { Layout } from '@/components/Layout';
import { apiClient, type Mentor, type Mentee, type MentorMenteePairing, type Program } from '@/lib/api';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Users, UserCheck, Clock, Eye, GripVertical, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EmployeeProfileModal } from '@/components/EmployeeProfileModal';
import { CardSkeleton, StatsSkeleton } from '@/components/ui/skeleton';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import {
  DndContext,
  DragOverlay,
  useSensor,
  useSensors,
  PointerSensor,
  closestCenter,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  useDraggable,
  useDroppable,
} from '@dnd-kit/core';

interface MentorWithAssignments extends Mentor {
  assignedMentees: MentorMenteePairing[];
  maxCapacity: number;
}

interface DraggableMenteeProps {
  mentee: Mentee;
  onProfileClick: () => void;
}

function DraggableMentee({ mentee, onProfileClick }: DraggableMenteeProps) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `mentee-${mentee.id}`,
    data: { type: 'mentee', mentee },
  });

  const style = transform
    ? {
      transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`,
    }
    : undefined;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`border border-slate-200 rounded-lg p-4 transition-all bg-white ${isDragging ? 'opacity-50 shadow-lg' : 'hover:shadow-md'
        }`}
    >
      <div className="flex items-start justify-between">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <div
              {...attributes}
              {...listeners}
              className="cursor-grab active:cursor-grabbing text-slate-400 hover:text-slate-600"
            >
              <GripVertical className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-bold text-slate-900">{formatName(mentee.user.name)}</h3>
            <Button
              variant="ghost"
              size="sm"
              className="h-5 px-1.5 gap-0.5"
              onClick={onProfileClick}
            >
              <Eye className="w-3 h-3" />
            </Button>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-600 mb-2">
            {mentee.user.designation && <span className="truncate">{mentee.user.designation}</span>}
            {mentee.user.department && <span className="truncate">• {mentee.user.department}</span>}
          </div>
          {mentee.learning_goals && (
            <div className="mt-1.5 p-1.5 bg-sky-50 border-l-2 border-sky-500 rounded-r text-xs">
              <p className="font-semibold text-sky-700 mb-0.5">Goals:</p>
              <p className="text-slate-700 line-clamp-2">{mentee.learning_goals}</p>
            </div>
          )}
          <div className="mt-1.5">
            <Badge variant="outline" className="text-xs">
              {mentee.status}
            </Badge>
          </div>
        </div>
      </div>
    </div>
  );
}

interface DroppableMentorCardProps {
  mentor: MentorWithAssignments;
  availableSlots: number;
  capacityPercentage: number;
  onProfileClick: () => void;
  onMenteeProfileClick: (pairing: MentorMenteePairing) => void;
  programConfig: Program | null;
  onUnassign?: (pairingId: number) => void;
}

function DroppableMentorCard({
  mentor,
  availableSlots,
  capacityPercentage,
  onProfileClick,
  onMenteeProfileClick,
  programConfig,
  onUnassign,
}: DroppableMentorCardProps) {
  const { setNodeRef, isOver } = useDroppable({
    id: `mentor-${mentor.id}`,
    data: { type: 'mentor', mentor },
  });

  const canAcceptDrop = programConfig?.allow_extra_mentee_pairings || availableSlots > 0;

  return (
    <div
      ref={setNodeRef}
      className={`border rounded-lg p-4 transition-all bg-white ${isOver && canAcceptDrop
        ? 'border-green-500 bg-green-50 shadow-lg ring-2 ring-green-500'
        : isOver && !canAcceptDrop
          ? 'border-red-500 bg-red-50 shadow-lg ring-2 ring-red-500'
          : 'border-slate-200 hover:shadow-md'
        }`}
    >
      {/* Mentor Header */}
      <div className="flex items-start justify-between mb-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <h3 className="text-sm font-bold text-slate-900">{formatName(mentor.user.name)}</h3>
            <Button
              variant="ghost"
              size="sm"
              className="h-5 px-1.5 gap-0.5"
              onClick={onProfileClick}
            >
              <Eye className="w-3 h-3" />
            </Button>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-600 mb-2">
            {mentor.user.designation && <span className="truncate">{mentor.user.designation}</span>}
            {mentor.user.department && <span className="truncate">• {mentor.user.department}</span>}
          </div>
        </div>
      </div>

      {/* Capacity Info - Compact */}
      <div className="mb-3 p-2 bg-gradient-to-br from-teal-50 to-emerald-50 rounded-lg border border-teal-100">
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-xs font-semibold text-teal-700">Capacity</span>
          <Badge
            className={`font-bold text-xs ${mentor.assignedMentees.length >= mentor.maxCapacity
              ? 'bg-red-100 text-red-800'
              : mentor.assignedMentees.length >= mentor.maxCapacity * 0.75
                ? 'bg-amber-100 text-amber-800'
                : 'bg-green-100 text-green-800'
              }`}
          >
            {mentor.assignedMentees.length}/{mentor.maxCapacity}
          </Badge>
        </div>
        <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all ${capacityPercentage >= 100
              ? 'bg-gradient-to-r from-red-500 to-red-600'
              : capacityPercentage >= 75
                ? 'bg-gradient-to-r from-amber-500 to-orange-600'
                : 'bg-gradient-to-r from-teal-500 to-emerald-500'
              }`}
            style={{ width: `${Math.min(capacityPercentage, 100)}%` }}
          ></div>
        </div>
        {isOver && !canAcceptDrop && (
          <div className="mt-2 flex items-center gap-1 text-xs text-red-600">
            <AlertCircle className="w-3 h-3" />
            <span>Mentor at capacity</span>
          </div>
        )}
        {isOver && canAcceptDrop && (
          <div className="mt-2 flex items-center gap-1 text-xs text-green-600">
            <span>Drop here to assign</span>
          </div>
        )}
      </div>

      {/* Assigned Mentees - Compact List */}
      {mentor.assignedMentees.length > 0 && (
        <div className="mt-2 pt-2 border-t border-slate-200">
          <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
            Assigned ({mentor.assignedMentees.length})
          </p>
          <div className="space-y-1">
            {mentor.assignedMentees.map((pairing) => (
              <div
                key={pairing.id}
                className="flex items-center justify-between p-1.5 bg-slate-50 rounded hover:bg-slate-100 transition-colors"
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-medium text-slate-900 truncate">
                      {formatName(pairing.mentee_name)}
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-4 px-1 gap-0.5 flex-shrink-0"
                      onClick={() => onMenteeProfileClick(pairing)}
                    >
                      <Eye className="w-2.5 h-2.5" />
                    </Button>
                    {programConfig?.allow_reassignment && onUnassign && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-5 px-2 gap-0.5 flex-shrink-0 text-red-600 hover:text-red-700 hover:bg-red-50 text-xs font-medium"
                        onClick={() => onUnassign(pairing.id)}
                        title="Unassign mentee"
                      >
                        Unassign
                      </Button>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 truncate">
                    {pairing.mentee_department || pairing.mentee_business_unit}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {mentor.assignedMentees.length === 0 && (
        <div className="mt-2 pt-2 border-t border-slate-200">
          <p className="text-xs text-slate-500 italic text-center py-1">
            {isOver && canAcceptDrop ? 'Drop mentee here' : 'No mentees assigned'}
          </p>
        </div>
      )}
    </div>
  );
}

export const HRVisualizationDashboard = () => {
  const [mentors, setMentors] = useState<Mentor[]>([]);
  const [mentees, setMentees] = useState<Mentee[]>([]);
  const [pairings, setPairings] = useState<MentorMenteePairing[]>([]);
  const [activeProgram, setActiveProgram] = useState<Program | null>(null);
  const [loading, setLoading] = useState(true);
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
  const [selectedProfileIsMentor, setSelectedProfileIsMentor] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<{
    open: boolean;
    mentee: Mentee | null;
    mentor: MentorWithAssignments | null;
    existingPairing: MentorMenteePairing | null;
  }>({
    open: false,
    mentee: null,
    mentor: null,
    existingPairing: null,
  });

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    })
  );

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      setLoading(true);
      const [activeProgramData, mentorsData, menteesData, pairingsData] = await Promise.all([
        apiClient.getActiveProgram(),
        apiClient.getMentors(),
        apiClient.getMentees(),
        apiClient.getPairings(),
      ]);

      setActiveProgram(activeProgramData);
      // Filter to only show PUBLISHED mentors (exclude NOMINATED)
      const publishedMentors = mentorsData.filter(m => m.status === 'PUBLISHED');
      setMentors(publishedMentors);
      setMentees(menteesData);
      setPairings(pairingsData);
    } catch (error) {
      console.error('Error loading data:', error);
    } finally {
      setLoading(false);
    }
  };

  // Memoize expensive computations
  const mentorsWithAssignments = useMemo(() => {
    if (!activeProgram || mentors.length === 0 || pairings.length === 0) {
      return [];
    }

    const maxMenteesPerMentor = activeProgram.max_mentee_per_mentor || 0;

    // Filter pairings to get only assigned ones
    const assignedPairings = pairings.filter(
      (p) => p.is_manual_allocation === true || p.status === 'ACCEPTED'
    );

    // Group pairings by mentor (optimized)
    const mentorMap = new Map<number, MentorMenteePairing[]>();
    for (const pairing of assignedPairings) {
      const existing = mentorMap.get(pairing.mentor);
      if (existing) {
        existing.push(pairing);
      } else {
        mentorMap.set(pairing.mentor, [pairing]);
      }
    }

    // Create mentors with assignments
    const mentorsWithData: MentorWithAssignments[] = mentors.map((mentor) => {
      const assignedMentees = mentorMap.get(mentor.id) || [];
      return {
        ...mentor,
        assignedMentees,
        maxCapacity: maxMenteesPerMentor,
      };
    });

    // Sort by name
    mentorsWithData.sort((a, b) => a.user.name.localeCompare(b.user.name));
    return mentorsWithData;
  }, [mentors, pairings, activeProgram]);

  const pendingMentees = useMemo(() => {
    if (mentees.length === 0 || pairings.length === 0) {
      return [];
    }

    // Filter pairings to get only assigned ones
    const assignedPairings = pairings.filter(
      (p) => p.is_manual_allocation === true || p.status === 'ACCEPTED'
    );

    // Find pending mentees (enrolled but not assigned to any mentor)
    const assignedMenteeIds = new Set(assignedPairings.map((p) => p.mentee));
    const pending = mentees.filter(
      (mentee) => !assignedMenteeIds.has(mentee.id) && mentee.is_active
    );

    // Sort by name
    pending.sort((a, b) => a.user.name.localeCompare(b.user.name));
    return pending;
  }, [mentees, pairings]);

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
  }, isMentor: boolean) => {
    setSelectedProfile(employee);
    setSelectedProfileIsMentor(isMentor);
    setIsProfileModalOpen(true);
  }, []);

  const getAvailableSlots = useCallback((mentor: MentorWithAssignments) => {
    const assignedCount = mentor.assignedMentees.length;
    return Math.max(0, mentor.maxCapacity - assignedCount);
  }, []);

  const handleDragStart = useCallback((event: DragStartEvent) => {
    setActiveId(event.active.id as string);
  }, []);

  const handleDragEnd = useCallback(async (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveId(null);

    if (!over) return;

    const menteeId = (active.id as string).replace('mentee-', '');
    const mentorId = (over.id as string).replace('mentor-', '');

    if (!menteeId || !mentorId) return;

    const mentee = mentees.find((m) => m.id === parseInt(menteeId));
    const mentor = mentorsWithAssignments.find((m) => m.id === parseInt(mentorId));

    if (!mentee || !mentor) return;

    // Check if mentee already has an assignment
    const existingPairing = mentorsWithAssignments
      .flatMap((m) => m.assignedMentees)
      .find((p) => p.mentee === mentee.id && (p.status === 'ACCEPTED' || p.status === 'PENDING'));

    // Check capacity
    const availableSlots = getAvailableSlots(mentor);
    const canAccept = activeProgram?.allow_extra_mentee_pairings || availableSlots > 0;

    if (!canAccept && !activeProgram?.allow_extra_mentee_pairings) {
      alert('Mentor is at full capacity. Enable "Allow extra mentee pairings" in program settings to override.');
      return;
    }

    // Show confirmation dialog
    setConfirmDialog({
      open: true,
      mentee,
      mentor,
      existingPairing: existingPairing || null,
    });
  }, [mentees, mentorsWithAssignments, activeProgram, getAvailableSlots]);

  const handleConfirmPairing = useCallback(async () => {
    if (!confirmDialog.mentee || !confirmDialog.mentor) return;

    try {
      // If mentee has existing pairing, unassign first
      if (confirmDialog.existingPairing) {
        if (!activeProgram?.allow_reassignment) {
          alert('Reassignment is not allowed for this program. Please enable it in program settings.');
          setConfirmDialog({ open: false, mentee: null, mentor: null, existingPairing: null });
          return;
        }

        try {
          await apiClient.unassignMentee(confirmDialog.existingPairing.id);
        } catch (error: any) {
          alert(`Error unassigning existing pairing: ${error.message}`);
          setConfirmDialog({ open: false, mentee: null, mentor: null, existingPairing: null });
          return;
        }
      }

      // Create new pairing
      await apiClient.createManualPairing(confirmDialog.mentor.id, confirmDialog.mentee.id);
      setConfirmDialog({ open: false, mentee: null, mentor: null, existingPairing: null });
      await loadData();
    } catch (error: any) {
      const errorMessage = error.data?.error || error.message || 'Failed to create pairing';
      if (errorMessage.includes('already has an active pairing')) {
        alert('This mentee already has an active pairing. Please unassign them first.');
      } else {
        alert(`Error: ${errorMessage}`);
      }
      setConfirmDialog({ open: false, mentee: null, mentor: null, existingPairing: null });
    }
  }, [confirmDialog, activeProgram]);

  const handleUnassign = useCallback(async (pairingId: number) => {
    if (!activeProgram?.allow_reassignment) {
      alert('Reassignment is not allowed for this program. Please enable it in program settings.');
      return;
    }

    if (!confirm(`Are you sure you want to unassign this mentee?`)) {
      return;
    }

    try {
      await apiClient.unassignMentee(pairingId);
      await loadData();
    } catch (error: any) {
      alert(`Error unassigning mentee: ${error.message || 'Unknown error'}`);
    }
  }, [activeProgram]);

  const draggedMentee = useMemo(() => {
    if (!activeId) return null;
    const menteeId = activeId.replace('mentee-', '');
    return pendingMentees.find((m) => m.id === parseInt(menteeId)) || null;
  }, [activeId, pendingMentees]);

  if (loading) {
    return (
      <Layout title="HR Visualization Dashboard">
        <div className="space-y-6 container-responsive py-6 animate-fade-in">
          {/* Header Skeleton */}
          <div className="mb-8">
            <div className="h-10 w-64 bg-slate-200/60 rounded animate-pulse mb-2"></div>
            <div className="h-6 w-96 bg-slate-200/60 rounded animate-pulse"></div>
          </div>

          {/* Stats Skeleton */}
          <StatsSkeleton count={4} />

          {/* Charts/Content Skeleton */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <CardSkeleton className="h-80" />
            <CardSkeleton className="h-80" />
          </div>
        </div>
      </Layout>
    );
  }

  return (
    <Layout title="HR Visualization Dashboard">
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
      >
        <div className="space-y-4 sm:space-y-5 lg:space-y-6 animate-fade-in">
          {/* Page Header */}
          <div className="mb-6 animate-slide-up">
            <div className="flex items-center gap-4 mb-3">
              <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-teal-600 via-emerald-500 to-sky-500 flex items-center justify-center shadow-lg shadow-teal-500/30">
                <Users className="w-6 h-6 text-white" />
              </div>
              <div>
                <h1 className="text-3xl sm:text-4xl font-extrabold gradient-text tracking-tight">Visualization Dashboard</h1>
                <p className="text-slate-600 mt-1 text-lg">
                  Drag and drop mentees to assign them to mentors
                </p>
              </div>
            </div>
          </div>

          {/* Summary Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
            <Card className="shadow-md border-l-4 border-l-teal-500">
              <CardContent className="pt-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold text-slate-600 mb-1">Total Mentors</p>
                    <p className="text-3xl font-bold text-slate-900">{mentorsWithAssignments.length}</p>
                    <p className="text-xs text-slate-500 mt-1">
                      {mentorsWithAssignments.reduce((sum, m) => sum + m.assignedMentees.length, 0)} mentees assigned
                    </p>
                  </div>
                  <div className="w-12 h-12 rounded-lg bg-teal-100 flex items-center justify-center">
                    <UserCheck className="w-6 h-6 text-teal-600" />
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card className="shadow-md border-l-4 border-l-sky-500">
              <CardContent className="pt-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold text-slate-600 mb-1">Pending Mentees</p>
                    <p className="text-3xl font-bold text-slate-900">{pendingMentees.length}</p>
                    <p className="text-xs text-slate-500 mt-1">Awaiting assignment</p>
                  </div>
                  <div className="w-12 h-12 rounded-lg bg-sky-100 flex items-center justify-center">
                    <Clock className="w-6 h-6 text-sky-600" />
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Mentors Grid */}
          <Card className="shadow-lg card-hover border-l-4 border-l-teal-500">
            <CardHeader className="pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-teal-500 to-emerald-600 flex items-center justify-center shadow-md">
                  <UserCheck className="w-5 h-5 text-white" />
                </div>
                <div>
                  <CardTitle className="text-xl font-bold text-slate-900">Mentors & Assignments</CardTitle>
                  <CardDescription className="text-slate-600">
                    {mentorsWithAssignments.length} mentor{mentorsWithAssignments.length !== 1 ? 's' : ''} available
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {mentorsWithAssignments.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {mentorsWithAssignments.map((mentor) => {
                    const availableSlots = getAvailableSlots(mentor);
                    const assignedCount = mentor.assignedMentees.length;
                    const capacityPercentage = mentor.maxCapacity > 0
                      ? (assignedCount / mentor.maxCapacity) * 100
                      : 0;

                    return (
                      <DroppableMentorCard
                        key={mentor.id}
                        mentor={mentor}
                        availableSlots={availableSlots}
                        capacityPercentage={capacityPercentage}
                        onProfileClick={() => {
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
                            qualifications: mentor.qualifications,
                            profile_photo_url: mentor.profile_photo_url || mentor.user.profile_photo_url || (mentor.has_profile_photo ? apiClient.getMentorPhotoUrl(mentor.id) : undefined),
                          }, true);
                        }}
                        onMenteeProfileClick={(pairing) => {
                          const mentee = mentees.find((m) => m.id === pairing.mentee);
                          if (mentee?.user) {
                            openProfile({
                              name: formatName(mentee.user.name),
                              designation: mentee.user.designation,
                              department: mentee.user.department,
                              business_unit: mentee.user.business_unit,
                              location: mentee.user.location,
                              email: mentee.user.email,
                              contact_no: mentee.user.contact_no,
                              band: mentee.user.band,
                              essar_experience: mentee.user.essar_experience,
                              profile_photo_url: mentee.profile_photo_url || mentee.user.profile_photo_url || (mentee.has_profile_photo ? apiClient.getMenteePhotoUrl(mentee.id) : undefined),
                            }, false);
                          } else {
                            openProfile({
                              name: formatName(pairing.mentee_name) || 'Unknown',
                              designation: pairing.mentee_designation,
                              department: pairing.mentee_department,
                              business_unit: pairing.mentee_business_unit,
                            }, false);
                          }
                        }}
                        programConfig={activeProgram}
                        onUnassign={handleUnassign}
                      />
                    );
                  })}
                </div>
              ) : (
                <div className="py-8 text-center">
                  <UserCheck className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                  <p className="text-slate-500 font-medium">No mentors available</p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Pending Mentees Grid */}
          <Card className="shadow-lg card-hover border-l-4 border-l-sky-500">
            <CardHeader className="pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-sky-500 to-blue-600 flex items-center justify-center shadow-md">
                  <Clock className="w-5 h-5 text-white" />
                </div>
                <div>
                  <CardTitle className="text-xl font-bold text-slate-900">Pending Mentees</CardTitle>
                  <CardDescription className="text-slate-600">
                    {pendingMentees.length} mentee{pendingMentees.length !== 1 ? 's' : ''} awaiting assignment
                    <span className="block mt-1 text-xs">Drag and drop to assign to a mentor</span>
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {pendingMentees.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {pendingMentees.map((mentee) => (
                    <DraggableMentee
                      key={mentee.id}
                      mentee={mentee}
                      onProfileClick={() => {
                        openProfile({
                          name: formatName(mentee.user.name),
                          designation: mentee.user.designation,
                          department: mentee.user.department,
                          business_unit: mentee.user.business_unit,
                          location: mentee.user.location,
                          email: mentee.user.email,
                          contact_no: mentee.user.contact_no,
                          band: mentee.user.band,
                          essar_experience: mentee.user.essar_experience,
                          profile_photo_url: mentee.profile_photo_url || mentee.user.profile_photo_url || (mentee.has_profile_photo ? apiClient.getMenteePhotoUrl(mentee.id) : undefined),
                        }, false);
                      }}
                    />
                  ))}
                </div>
              ) : (
                <div className="py-8 text-center">
                  <Clock className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                  <p className="text-slate-500 font-medium">No pending mentees</p>
                  <p className="text-sm text-slate-400 mt-1">All enrolled mentees have been assigned</p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <DragOverlay>
          {activeId ? (
            (() => {
              const mentee = draggedMentee;
              if (!mentee) return null;
              return (
                <div className="border border-slate-200 rounded-lg p-4 bg-white shadow-xl opacity-90 rotate-2">
                  <div className="flex items-center gap-2 mb-1">
                    <GripVertical className="w-4 h-4 text-slate-400" />
                    <h3 className="text-sm font-bold text-slate-900">{formatName(mentee.user.name)}</h3>
                  </div>
                  <div className="text-xs text-slate-600">
                    {mentee.user.designation} • {mentee.user.department}
                  </div>
                </div>
              );
            })()
          ) : null}
        </DragOverlay>
      </DndContext>

      {/* Confirmation Dialog */}
      <Dialog open={confirmDialog.open} onOpenChange={(open) => {
        if (!open) {
          setConfirmDialog({ open: false, mentee: null, mentor: null, existingPairing: null });
        }
      }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm Pairing Assignment</DialogTitle>
            <DialogDescription>
              {confirmDialog.existingPairing ? (
                <>
                  This mentee already has an assignment with{' '}
                  <strong>{confirmDialog.existingPairing.mentor_name}</strong>.
                  {activeProgram?.allow_reassignment ? (
                    ' They will be unassigned from their current mentor and assigned to the new one.'
                  ) : (
                    ' Reassignment is not enabled for this program.'
                  )}
                </>
              ) : (
                `Assign ${formatName(confirmDialog.mentee?.user.name)} to ${formatName(confirmDialog.mentor?.user.name)}?`
              )}
            </DialogDescription>
          </DialogHeader>
          {confirmDialog.mentee && confirmDialog.mentor && (
            <div className="space-y-4 py-4">
              <div className="p-3 bg-teal-50 rounded-lg">
                <p className="text-sm font-semibold text-teal-700 mb-1">Mentee</p>
                <p className="text-sm text-teal-700">{formatName(confirmDialog.mentee.user.name)}</p>
                <p className="text-xs text-teal-600">
                  {confirmDialog.mentee.user.designation} • {confirmDialog.mentee.user.department}
                </p>
              </div>
              <div className="p-3 bg-green-50 rounded-lg">
                <p className="text-sm font-semibold text-green-900 mb-1">Mentor</p>
                <p className="text-sm text-green-700">{formatName(confirmDialog.mentor.user.name)}</p>
                <p className="text-xs text-green-600">
                  {confirmDialog.mentor.user.designation} • {confirmDialog.mentor.user.department}
                </p>
                <p className="text-xs text-green-600 mt-1">
                  Capacity: {confirmDialog.mentor.assignedMentees.length}/{confirmDialog.mentor.maxCapacity}
                  {getAvailableSlots(confirmDialog.mentor) <= 0 && activeProgram?.allow_extra_mentee_pairings && (
                    <span className="text-amber-600"> (Over capacity allowed)</span>
                  )}
                </p>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmDialog({ open: false, mentee: null, mentor: null, existingPairing: null })}
            >
              Cancel
            </Button>
            <Button
              onClick={handleConfirmPairing}
              disabled={!!(confirmDialog.existingPairing && !activeProgram?.allow_reassignment)}
            >
              {confirmDialog.existingPairing ? 'Unassign & Assign' : 'Confirm Assignment'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <EmployeeProfileModal
        isOpen={isProfileModalOpen}
        onClose={() => setIsProfileModalOpen(false)}
        showExperience={!selectedProfileIsMentor}
        employee={selectedProfile}
      />
    </Layout>
  );
};
