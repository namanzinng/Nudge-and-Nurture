import { useState, useEffect, useMemo, useCallback } from 'react';
import { cn, formatName } from '@/lib/utils';
import { Layout } from '@/components/Layout';
import { apiClient, type Mentor, type Mentee, type Program, type MentorMenteePairing } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Trophy, UserPlus, Eye, ChevronDown, ChevronUp, Users, GripVertical, AlertCircle, Loader2, Trash2 } from 'lucide-react';
import { EmployeeProfileModal } from '@/components/EmployeeProfileModal';
import { CardSkeleton, StatsSkeleton } from '@/components/ui/skeleton';
import {
  DndContext,
  DragOverlay,
  useSensor,
  useSensors,
  PointerSensor,
  closestCenter,
  type DragEndEvent,
  type DragStartEvent,
  useDraggable,
  useDroppable,
} from '@dnd-kit/core';


interface LeaderboardEntry {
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
}

/** Selected mentor and points for display under an unassigned mentee */
interface SelectedMentorWithPoints {
  mentor_name: string;
  points_allocated: number;
}

interface DraggableUnassignedMenteeProps {
  mentee: Mentee;
  index: number;
  onProfileClick: () => void;
  /** Mentor selection submission date/time (when mentee submitted their choices) */
  mentorSelectionSubmittedAt?: string;
  /** Mentors this mentee selected with points (from leaderboard) */
  selectedMentorsWithPoints?: SelectedMentorWithPoints[];
}

function DraggableUnassignedMentee({ mentee, index, onProfileClick, mentorSelectionSubmittedAt, selectedMentorsWithPoints }: DraggableUnassignedMenteeProps) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `unassigned-mentee-${mentee.id}`,
    data: { type: 'unassigned-mentee', mentee },
  });

  const style = transform
    ? {
      transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`,
    }
    : undefined;

  const totalPoints = selectedMentorsWithPoints?.reduce((sum, s) => sum + s.points_allocated, 0) ?? 0;
  const dateStr = mentorSelectionSubmittedAt
    ? new Date(mentorSelectionSubmittedAt).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : null;

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      className={`p-3 rounded-lg border border-slate-200 transition-all cursor-grab active:cursor-grabbing ${isDragging ? 'opacity-50 shadow-lg' : 'hover:bg-slate-50'
        }`}
    >
      <div className="flex items-start gap-3">
        <div className="flex-shrink-0 w-6 h-6 rounded-full bg-gradient-to-br from-sky-400 to-teal-500 flex items-center justify-center text-white text-xs font-bold">
          {index + 1}
        </div>
        {/* Points and date in front of mentee */}
        <div className="flex-shrink-0 flex flex-col gap-0.5 text-xs">
          {totalPoints > 0 && (
            <span className="font-semibold text-amber-600">{totalPoints} pts</span>
          )}
          {dateStr && (
            <span className="font-medium text-slate-700 whitespace-nowrap">{dateStr}</span>
          )}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-slate-900 truncate">
            {formatName(mentee.user.name)}
          </p>
          {mentee.user.designation && (
            <p className="text-xs text-slate-500 truncate mt-0.5">
              {mentee.user.designation}
            </p>
          )}
          {selectedMentorsWithPoints && selectedMentorsWithPoints.length > 0 && (
            <p className="text-xs text-slate-600 mt-1">
              Selected: {selectedMentorsWithPoints.map((s, i) => (
                <span key={i}>
                  {i > 0 && ', '}
                  <span className="font-semibold text-teal-700">{formatName(s.mentor_name)}</span>
                  {' '}
                  <span className="font-semibold text-amber-600">({s.points_allocated} pts)</span>
                </span>
              ))}
            </p>
          )}
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="h-6 px-2 gap-1 flex-shrink-0"
          onClick={(e) => {
            e.stopPropagation();
            onProfileClick();
          }}
          onMouseDown={(e) => {
            e.stopPropagation();
          }}
        >
          <Eye className="w-3 h-3" />
        </Button>
      </div>
    </div>
  );
}

export const MentorMenteePairings = () => {
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [mentors, setMentors] = useState<Mentor[]>([]);
  const [mentees, setMentees] = useState<Mentee[]>([]);
  const [pairings, setPairings] = useState<MentorMenteePairing[]>([]);
  const [activeProgram, setActiveProgram] = useState<Program | null>(null);
  const [expandedMentors, setExpandedMentors] = useState<Set<number>>(new Set());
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
  const [activeTab, setActiveTab] = useState<'available' | 'filled' | 'all'>('all');
  const [activeId, setActiveId] = useState<string | null>(null);
  /** Filter Unassigned Mentees by mentor (show only mentees who selected this mentor). '' = all */
  const [unassignedFilterMentorId, setUnassignedFilterMentorId] = useState<number | ''>('');
  /** Sort Unassigned Mentees: submission date or points, asc/desc */
  const [unassignedSort, setUnassignedSort] = useState<'submission_asc' | 'submission_desc' | 'points_asc' | 'points_desc'>('submission_asc');
  const [confirmDialog, setConfirmDialog] = useState<{
    open: boolean;
    mentee: Mentee | null;
    mentorId: number | null;
    mentorName: string | null;
    existingPairing: MentorMenteePairing | null;
  }>({
    open: false,
    mentee: null,
    mentorId: null,
    mentorName: null,
    existingPairing: null,
  });
  const [isConfirming, setIsConfirming] = useState(false);
  const [removeDialog, setRemoveDialog] = useState<{
    open: boolean;
    pairing: MentorMenteePairing | null;
    menteeName: string | null;
    mentorName: string | null;
  }>({
    open: false,
    pairing: null,
    menteeName: null,
    mentorName: null,
  });
  const [isRemoving, setIsRemoving] = useState(false);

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

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [mentorsData, menteesData, pairingsData, leaderboardData, programData] = await Promise.all([
        apiClient.getMentors(),
        apiClient.getMentees().catch(() => []),
        apiClient.getPairings(),
        apiClient.getLeaderboard().catch(() => ({ success: false, leaderboard: [], total_mentors: 0 })),
        apiClient.getActiveProgram(),
      ]);
      // Filter mentors to only PUBLISHED (for consistency)
      const publishedMentors = mentorsData.filter(m => m.status === 'PUBLISHED');
      setMentors(publishedMentors);
      setMentees(menteesData);
      setPairings(pairingsData);
      setActiveProgram(programData);
      if (leaderboardData.success) {
        // Filter leaderboard to only include PUBLISHED mentors
        // Backend should already filter, but ensure frontend only shows PUBLISHED mentors
        const publishedMentorIds = new Set(publishedMentors.map(m => m.id));
        const publishedLeaderboard = leaderboardData.leaderboard.filter((entry: LeaderboardEntry) => 
          publishedMentorIds.has(entry.mentor_id)
        );
        setLeaderboard(publishedLeaderboard);
      }
    } catch (error) {
      console.error('Error loading data:', error);
    } finally {
      setLoading(false);
    }
  }, []);

  const toggleMentorExpansion = useCallback((mentorId: number) => {
    setExpandedMentors(prev => {
      const newSet = new Set(prev);
      if (newSet.has(mentorId)) {
        newSet.delete(mentorId);
      } else {
        newSet.add(mentorId);
      }
      return newSet;
    });
  }, []);

  // Memoize assigned mentee IDs
  const assignedMenteeIds = useMemo(() => {
    return new Set(pairings.map(p => p.mentee));
  }, [pairings]);

  // Memoize mentor capacity map
  const mentorCapacityMap = useMemo(() => {
    const capacityMap = new Map<number, number>();
    pairings.forEach(p => {
      if (p.status === 'ACCEPTED') {
        capacityMap.set(p.mentor, (capacityMap.get(p.mentor) || 0) + 1);
      }
    });
    return capacityMap;
  }, [pairings]);

  // Memoize full mentor IDs
  const fullMentorIds = useMemo(() => {
    if (!activeProgram) return new Set<number>();
    const fullMentors = new Set<number>();
    const maxCapacity = activeProgram.max_mentee_per_mentor;
    leaderboard.forEach(mentorEntry => {
      const assignedCount = mentorCapacityMap.get(mentorEntry.mentor_id) || 0;
      if (assignedCount >= maxCapacity) {
        fullMentors.add(mentorEntry.mentor_id);
      }
    });
    return fullMentors;
  }, [leaderboard, mentorCapacityMap, activeProgram]);

  // Memoize preference rank calculations
  const preferenceRankCache = useMemo(() => {
    const cache = new Map<string, number | null>();
    leaderboard.forEach(mentorEntry => {
      if (fullMentorIds.has(mentorEntry.mentor_id)) return;

      mentorEntry.selections.forEach(selection => {
        const key = `${selection.mentee_id}-${mentorEntry.mentor_id}`;
        if (!cache.has(key)) {
          // Collect all selections for this mentee
          const allSelections: Array<{ mentor_id: number; points_allocated: number; submitted_at?: string }> = [];
          leaderboard.forEach(entry => {
            if (fullMentorIds.has(entry.mentor_id)) return;
            entry.selections.forEach(sel => {
              if (sel.mentee_id === selection.mentee_id) {
                allSelections.push({
                  mentor_id: entry.mentor_id,
                  points_allocated: sel.points_allocated,
                  submitted_at: sel.submitted_at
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

          const rank = allSelections.findIndex(s => s.mentor_id === mentorEntry.mentor_id) + 1;
          cache.set(key, rank > 0 ? rank : null);
        }
      });
    });
    return cache;
  }, [leaderboard, fullMentorIds]);

  // Get count of assigned mentees for a mentor (memoized)
  const getAssignedMenteeCount = useCallback((mentorId: number): number => {
    return mentorCapacityMap.get(mentorId) || 0;
  }, [mentorCapacityMap]);

  // Check if mentor has reached max capacity
  const isMentorAtCapacity = useCallback((mentorId: number): boolean => {
    if (!activeProgram) return false;
    const assignedCount = getAssignedMenteeCount(mentorId);
    return assignedCount >= activeProgram.max_mentee_per_mentor;
  }, [activeProgram, getAssignedMenteeCount]);

  // Get which mentor a mentee is assigned to
  const getAssignedMentorForMentee = useCallback((menteeId: number): number | null => {
    const pairing = pairings.find(p => p.mentee === menteeId);
    return pairing ? pairing.mentor : null;
  }, [pairings]);

  // Calculate preference rank (memoized)
  const getPreferenceRank = useCallback((menteeId: number, mentorId: number): number | null => {
    const key = `${menteeId}-${mentorId}`;
    return preferenceRankCache.get(key) || null;
  }, [preferenceRankCache]);

  const formatPreferenceRank = useCallback((rank: number | null): string => {
    if (!rank) return '';
    const suffixes = ['th', 'st', 'nd', 'rd'];
    const v = rank % 100;
    return rank + (suffixes[(v - 20) % 10] || suffixes[v] || suffixes[0]) + ' Preference';
  }, []);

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

  // Calculate counts for each tab
  const tabCounts = useMemo(() => {
    const maxCapacity = activeProgram?.max_mentee_per_mentor || 0;

    const availableCount = leaderboard.filter(mentorEntry => {
      const assignedCount = getAssignedMenteeCount(mentorEntry.mentor_id);
      return assignedCount < maxCapacity;
    }).length;

    const filledCount = leaderboard.filter(mentorEntry => {
      const assignedCount = getAssignedMenteeCount(mentorEntry.mentor_id);
      return assignedCount >= maxCapacity;
    }).length;

    const allCount = leaderboard.length;

    return {
      available: availableCount,
      filled: filledCount,
      all: allCount,
    };
  }, [leaderboard, activeProgram, getAssignedMenteeCount]);

  // Memoize filtered leaderboard
  const filteredLeaderboard = useMemo(() => {
    if (activeTab === 'all') return leaderboard;

    return leaderboard.filter(mentorEntry => {
      const assignedCount = getAssignedMenteeCount(mentorEntry.mentor_id);
      const maxCapacity = activeProgram?.max_mentee_per_mentor || 0;
      const isAtCapacity = assignedCount >= maxCapacity;

      if (activeTab === 'available') {
        return !isAtCapacity;
      } else if (activeTab === 'filled') {
        return isAtCapacity;
      }
      return true;
    });
  }, [leaderboard, activeTab, activeProgram, getAssignedMenteeCount]);

  // Mentee IDs that have submitted at least one mentor selection (only these are available for pairing)
  const menteeIdsWithSelections = useMemo(() => {
    const ids = new Set<number>();
    leaderboard.forEach(entry =>
      entry.selections.forEach(sel => ids.add(sel.mentee_id))
    );
    return ids;
  }, [leaderboard]);

  // Unassigned mentees: only those who have submitted mentor selections (and are not yet assigned)
  const unassignedMentees = useMemo(() => {
    return mentees.filter(
      mentee =>
        mentee.is_active &&
        !assignedMenteeIds.has(mentee.id) &&
        menteeIdsWithSelections.has(mentee.id)
    );
  }, [mentees, assignedMenteeIds, menteeIdsWithSelections]);

  const handleDragStart = useCallback((event: DragStartEvent) => {
    setActiveId(event.active.id as string);
  }, []);

  const handleDragEnd = useCallback(async (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveId(null);

    if (!over) return;

    const menteeId = (active.id as string).replace('unassigned-mentee-', '');
    const mentorId = (over.id as string).replace('mentor-', '');

    if (!menteeId || !mentorId) return;

    const mentee = mentees.find((m) => m.id === parseInt(menteeId));
    const mentorEntry = leaderboard.find((m) => m.mentor_id === parseInt(mentorId));

    if (!mentee || !mentorEntry) return;

    // Check if mentee already has an assignment
    const existingPairing = pairings.find(
      (p) => p.mentee === mentee.id && (p.status === 'ACCEPTED' || p.status === 'PENDING')
    );

    // Check capacity
    const assignedCount = getAssignedMenteeCount(mentorEntry.mentor_id);
    const maxCapacity = activeProgram?.max_mentee_per_mentor || 0;
    const availableSlots = maxCapacity - assignedCount;
    const canAccept = activeProgram?.allow_extra_mentee_pairings || availableSlots > 0;

    if (!canAccept && !activeProgram?.allow_extra_mentee_pairings) {
      alert('Mentor is at full capacity. Enable "Allow extra mentee pairings" in program settings to override.');
      return;
    }

    // Show confirmation dialog
    setConfirmDialog({
      open: true,
      mentee,
      mentorId: mentorEntry.mentor_id,
      mentorName: mentorEntry.mentor_name,
      existingPairing: existingPairing || null,
    });
  }, [mentees, leaderboard, pairings, activeProgram, getAssignedMenteeCount]);

  const handleConfirmPairing = useCallback(async () => {
    if (!confirmDialog.mentee || !confirmDialog.mentorId || isConfirming) return;

    setIsConfirming(true);
    try {
      // If mentee has existing pairing, unassign first
      if (confirmDialog.existingPairing) {
        if (!activeProgram?.allow_reassignment) {
          alert('Reassignment is not allowed for this program. Please enable it in program settings.');
          setConfirmDialog({ open: false, mentee: null, mentorId: null, mentorName: null, existingPairing: null });
          setIsConfirming(false);
          return;
        }

        try {
          await apiClient.unassignMentee(confirmDialog.existingPairing.id);
        } catch (error: any) {
          alert(`Error unassigning existing pairing: ${error.message}`);
          setConfirmDialog({ open: false, mentee: null, mentorId: null, mentorName: null, existingPairing: null });
          setIsConfirming(false);
          return;
        }
      }

      // Create new pairing
      await apiClient.createManualPairing(confirmDialog.mentorId, confirmDialog.mentee.id);

      // Close dialog immediately
      setConfirmDialog({ open: false, mentee: null, mentorId: null, mentorName: null, existingPairing: null });

      // Reload data to reflect changes
      await loadData();

      // Show success message
      alert('Mentee assigned successfully!');
    } catch (error: any) {
      const errorMessage = error.data?.error || error.message || 'Failed to create pairing';
      if (errorMessage.includes('already has an active pairing')) {
        alert('This mentee already has an active pairing. Please unassign them first.');
      } else {
        alert(`Error: ${errorMessage}`);
      }
      // Keep dialog open on error so user can retry
    } finally {
      setIsConfirming(false);
    }
  }, [confirmDialog, activeProgram, loadData, isConfirming]);

  const handleRemoveAssignment = useCallback(async () => {
    if (!removeDialog.pairing || isRemoving) return;

    try {
      setIsRemoving(true);
      await apiClient.unassignMentee(removeDialog.pairing.id);

      // Close dialog and refresh data
      setRemoveDialog({ open: false, pairing: null, menteeName: null, mentorName: null });
      await loadData();

      alert(`Successfully removed ${removeDialog.menteeName} from ${removeDialog.mentorName}`);
    } catch (error: any) {
      const errorMessage = error?.data?.error || error?.message || 'Failed to remove assignment';
      alert(`Error: ${errorMessage}`);
      // Keep dialog open on error so user can retry
    } finally {
      setIsRemoving(false);
    }
  }, [removeDialog, loadData, isRemoving]);

  const handleOpenRemoveDialog = useCallback((pairing: MentorMenteePairing, menteeName: string, mentorName: string) => {
    setRemoveDialog({
      open: true,
      pairing,
      menteeName,
      mentorName,
    });
  }, []);

  const draggedMentee = useMemo(() => {
    if (!activeId) return null;
    const menteeId = activeId.replace('unassigned-mentee-', '');
    return mentees.find((m) => m.id === parseInt(menteeId)) || null;
  }, [activeId, mentees]);

  // Earliest mentor selection submitted_at per mentee (from leaderboard selections)
  const mentorSelectionSubmittedAtByMenteeId = useMemo(() => {
    const map = new Map<number, string>();
    for (const entry of leaderboard) {
      for (const sel of entry.selections) {
        if (sel.submitted_at) {
          const existing = map.get(sel.mentee_id);
          if (!existing || new Date(sel.submitted_at).getTime() < new Date(existing).getTime()) {
            map.set(sel.mentee_id, sel.submitted_at);
          }
        }
      }
    }
    return map;
  }, [leaderboard]);

  // Per mentee: list of selected mentors with points (from leaderboard), sorted by points desc
  const selectedMentorsByMenteeId = useMemo(() => {
    const map = new Map<number, SelectedMentorWithPoints[]>();
    for (const entry of leaderboard) {
      for (const sel of entry.selections) {
        const list = map.get(sel.mentee_id) ?? [];
        list.push({ mentor_name: entry.mentor_name, points_allocated: sel.points_allocated });
        map.set(sel.mentee_id, list);
      }
    }
    map.forEach((list) => list.sort((a, b) => b.points_allocated - a.points_allocated));
    return map;
  }, [leaderboard]);

  // Total points allocated by each mentee (sum across their selections)
  const totalPointsByMenteeId = useMemo(() => {
    const map = new Map<number, number>();
    for (const entry of leaderboard) {
      for (const sel of entry.selections) {
        map.set(sel.mentee_id, (map.get(sel.mentee_id) ?? 0) + sel.points_allocated);
      }
    }
    return map;
  }, [leaderboard]);

  // Filter then sort unassigned mentees (must be before early return to follow Rules of Hooks)
  const filteredThenSortedUnassignedMentees = useMemo(() => {
    let list = unassignedMentees;
    if (unassignedFilterMentorId !== '') {
      const entry = leaderboard.find(e => e.mentor_id === unassignedFilterMentorId);
      const menteeIds = entry ? new Set(entry.selections.map(s => s.mentee_id)) : new Set<number>();
      list = list.filter(m => menteeIds.has(m.id));
    }
    const sorted = [...list].sort((a, b) => {
      if (unassignedSort === 'submission_asc' || unassignedSort === 'submission_desc') {
        const at = mentorSelectionSubmittedAtByMenteeId.get(a.id);
        const bt = mentorSelectionSubmittedAtByMenteeId.get(b.id);
        if (!at && !bt) return a.user.name.localeCompare(b.user.name);
        if (!at) return 1;
        if (!bt) return -1;
        const cmp = new Date(at).getTime() - new Date(bt).getTime();
        return unassignedSort === 'submission_desc' ? -cmp : cmp;
      }
      // points_asc | points_desc
      const ap = totalPointsByMenteeId.get(a.id) ?? 0;
      const bp = totalPointsByMenteeId.get(b.id) ?? 0;
      if (ap !== bp) return unassignedSort === 'points_desc' ? bp - ap : ap - bp;
      return a.user.name.localeCompare(b.user.name);
    });
    return sorted;
  }, [unassignedMentees, unassignedFilterMentorId, unassignedSort, mentorSelectionSubmittedAtByMenteeId, selectedMentorsByMenteeId, totalPointsByMenteeId, leaderboard]);

  if (loading) {
    return (
      <Layout title="Mentor Mentee Pairings">
        <div className="space-y-4 sm:space-y-5 lg:space-y-6 animate-fade-in">
          {/* Header Skeleton */}
          <div className="mb-8">
            <div className="h-10 w-64 bg-slate-200/60 rounded animate-pulse mb-2"></div>
            <div className="h-6 w-96 bg-slate-200/60 rounded animate-pulse"></div>
          </div>

          {/* Stats Skeleton */}
          <StatsSkeleton count={3} />

          {/* Content Skeleton */}
          <div>
            <div className="mb-4">
              <div className="h-8 w-48 bg-slate-200/60 rounded animate-pulse"></div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {Array.from({ length: 6 }).map((_, i) => (
                <CardSkeleton key={i} />
              ))}
            </div>
          </div>
        </div>
      </Layout>
    );
  }

  return (
    <Layout title="Mentor Mentee Pairings">
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
      >
        <div className="space-y-6 animate-fade-in">
          {/* Page Header */}
          <div className="mb-6 animate-slide-up">
            <div className="flex items-center gap-4 mb-3">
              <div className="w-12 h-12 rounded-xl bg-teal-50 flex items-center justify-center text-teal-600 ring-1 ring-teal-200">
                <Users className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">Mentor Mentee Pairings</h1>
                <p className="text-slate-500 mt-1 text-sm sm:text-base">Assign mentees to mentors based on their selections</p>
              </div>
            </div>
          </div>

          {/* Info Card */}
          <Card className="border-0 shadow-sm bg-blue-50/50 ring-1 ring-blue-100">
            <CardContent className="pt-6">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center flex-shrink-0">
                  <AlertCircle className="w-4 h-4 text-blue-600" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-900 mb-1">Assignment Rules</p>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Each mentee can only be assigned to one mentor. Once assigned, they will be removed from other mentors' assignment lists.
                    Mentors at maximum capacity will not show assignable mentees, and preferences will be automatically updated to exclude full mentors.
                    Mentors can still view all mentees who selected them in their own dashboard.
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Grid Layout: Mentor Leaderboard and Unassigned Mentees Side by Side (60:40) */}
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
            {/* Mentor Leaderboard with Assignable Mentees - 60% */}
            <div className="lg:col-span-3">
              <Card className="shadow-lg card-hover">
                <CardHeader className="pb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-teal-600 to-emerald-500 flex items-center justify-center shadow-md">
                      <Trophy className="w-5 h-5 text-white" />
                    </div>
                    <div>
                      <CardTitle className="text-xl font-bold text-slate-900">Mentor Leaderboard</CardTitle>
                      <CardDescription className="text-slate-600">View and assign mentees to mentors</CardDescription>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as 'available' | 'filled' | 'all')} className="mb-4">
                    <TabsList className="grid w-full grid-cols-3">
                      <TabsTrigger value="available">
                        Available Slots ({tabCounts.available})
                      </TabsTrigger>
                      <TabsTrigger value="filled">
                        At Capacity ({tabCounts.filled})
                      </TabsTrigger>
                      <TabsTrigger value="all">
                        All Mentors ({tabCounts.all})
                      </TabsTrigger>
                    </TabsList>
                  </Tabs>
                  {filteredLeaderboard.length > 0 ? (
                    <div className="space-y-2">
                      {filteredLeaderboard.map((mentorEntry) => {
                        const isAtCapacity = isMentorAtCapacity(mentorEntry.mentor_id);

                        // Show mentees that are either:
                        // 1. Not assigned to anyone (assignable)
                        // 2. Assigned to THIS specific mentor (show as assigned)
                        // 3. Exclude mentees if mentor is at capacity (unless already assigned to this mentor)
                        const visibleSelections = mentorEntry.selections.filter(
                          selection => {
                            const assignedMentor = getAssignedMentorForMentee(selection.mentee_id);
                            // If mentor is at capacity, only show already assigned mentees
                            if (isAtCapacity && assignedMentor !== mentorEntry.mentor_id) {
                              return false;
                            }
                            // Show if not assigned OR assigned to this mentor
                            return assignedMentor === null || assignedMentor === mentorEntry.mentor_id;
                          }
                        );

                        // Separate into assignable and assigned
                        const assignableSelections = visibleSelections.filter(
                          selection => !assignedMenteeIds.has(selection.mentee_id)
                        );

                        // Get all assigned mentees for this mentor (from pairings, not just selections)
                        const allAssignedPairings = pairings.filter(
                          p => p.mentor === mentorEntry.mentor_id &&
                            p.status === 'ACCEPTED'
                        );
                        const allAssignedMentees = allAssignedPairings.map(pairing => {
                          const mentee = mentees.find(m => m.id === pairing.mentee);
                          return {
                            pairing,
                            mentee,
                            name: formatName(pairing.mentee_name) || formatName(mentee?.user.name) || 'Unknown',
                            department: pairing.mentee_department || mentee?.user.department,
                            business_unit: pairing.mentee_business_unit || mentee?.user.business_unit,
                            designation: pairing.mentee_designation || mentee?.user.designation,
                            learning_goals: pairing.learning_goals,
                            points_allocated: pairing.points_allocated,
                          };
                        });

                        const DroppableMentorEntry = () => {
                          const { setNodeRef, isOver } = useDroppable({
                            id: `mentor-${mentorEntry.mentor_id}`,
                            data: { type: 'mentor', mentorEntry },
                          });

                          const assignedCount = getAssignedMenteeCount(mentorEntry.mentor_id);
                          const maxCapacity = activeProgram?.max_mentee_per_mentor || 0;
                          const availableSlots = maxCapacity - assignedCount;
                          const canAcceptDrop = activeProgram?.allow_extra_mentee_pairings || availableSlots > 0;

                          return (
                            <div
                              ref={setNodeRef}
                              className={`border rounded-lg overflow-hidden transition-all ${isOver && canAcceptDrop
                                ? 'border-green-500 bg-green-50 shadow-lg ring-2 ring-green-500'
                                : isOver && !canAcceptDrop
                                  ? 'border-red-500 bg-red-50 shadow-lg ring-2 ring-red-500'
                                  : 'border-slate-200 hover:shadow-md'
                                }`}
                            >
                              <div
                                className={`px-4 py-3 border-b border-slate-200 cursor-pointer transition-colors ${isOver && canAcceptDrop
                                  ? 'bg-green-100'
                                  : isOver && !canAcceptDrop
                                    ? 'bg-red-100'
                                    : 'bg-gradient-to-r from-slate-50 to-slate-100 hover:from-slate-100 hover:to-slate-200'
                                  }`}
                                onClick={() => toggleMentorExpansion(mentorEntry.mentor_id)}
                              >
                                <div className="flex items-center justify-between gap-4">
                                  <div className="flex items-center gap-3 flex-1 min-w-0">
                                    {(() => {
                                      const mentor = mentors.find(m => m.id === mentorEntry.mentor_id);
                                      const hasPhoto = mentor?.has_profile_photo || mentor?.profile_photo_url || mentor?.user?.profile_photo_url;
                                      const photoSrc = mentor?.profile_photo_url || mentor?.user?.profile_photo_url || (mentor?.has_profile_photo ? apiClient.getMentorPhotoUrl(mentorEntry.mentor_id) : null);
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
                                        <h3 className="text-sm font-bold text-slate-900">{formatName(mentorEntry.mentor_name)}</h3>
                                        <Button
                                          variant="ghost"
                                          size="sm"
                                          className="h-6 px-2 gap-1"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            const mentor = mentors.find(m => m.id === mentorEntry.mentor_id);
                                            if (mentor?.user) {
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
                                                qualifications: mentor.qualifications || undefined,
                                                profile_photo_url: mentor.profile_photo_url || mentor.user.profile_photo_url || (mentor.has_profile_photo ? apiClient.getMentorPhotoUrl(mentor.id) : undefined)
                                              }, true);
                                            }
                                          }}
                                        >
                                          <Eye className="w-3 h-3" />
                                        </Button>
                                      </div>
                                      <div className="flex items-center gap-3 text-xs text-slate-600 mt-0.5">
                                        {mentorEntry.mentor_designation && <span>{mentorEntry.mentor_designation}</span>}
                                        {mentorEntry.mentor_business_unit && <span>• {mentorEntry.mentor_business_unit}</span>}
                                        {mentorEntry.mentor_department && <span>• {mentorEntry.mentor_department}</span>}
                                      </div>
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-3 flex-shrink-0">
                                    <div className="text-right">
                                      <Badge className="bg-gradient-to-r from-sky-400 to-teal-600 text-white font-bold text-xs px-3 py-1">
                                        {mentorEntry.total_points} pts
                                      </Badge>
                                      <div className="flex items-center gap-2 mt-1">
                                        <Badge
                                          className={`font-bold text-xs px-2 py-0.5 ${assignedCount >= maxCapacity
                                            ? 'bg-red-100 text-red-800'
                                            : assignedCount >= maxCapacity * 0.75
                                              ? 'bg-amber-100 text-amber-800'
                                              : 'bg-green-100 text-green-800'
                                            }`}
                                        >
                                          {assignedCount}/{maxCapacity}
                                        </Badge>
                                        {assignedCount >= maxCapacity && (
                                          <Badge className="bg-red-100 text-red-800 font-semibold text-xs px-2 py-0.5">
                                            At Capacity
                                          </Badge>
                                        )}
                                      </div>
                                      {isOver && !canAcceptDrop && (
                                        <div className="mt-1 flex items-center gap-1 text-xs text-red-600">
                                          <AlertCircle className="w-3 h-3" />
                                          <span>Mentor at capacity</span>
                                        </div>
                                      )}
                                      {isOver && canAcceptDrop && (
                                        <div className="mt-1 text-xs text-green-600">
                                          Drop here to assign
                                        </div>
                                      )}
                                    </div>
                                    {(assignableSelections.length > 0 || allAssignedMentees.length > 0) && (
                                      <div className="flex items-center">
                                        {expandedMentors.has(mentorEntry.mentor_id) ? (
                                          <ChevronUp className="w-4 h-4 text-slate-500" />
                                        ) : (
                                          <ChevronDown className="w-4 h-4 text-slate-500" />
                                        )}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </div>

                              {(assignableSelections.length > 0 || allAssignedMentees.length > 0) && expandedMentors.has(mentorEntry.mentor_id) && (
                                <div className="bg-white">
                                  {/* Assignable Mentees Section */}
                                  {assignableSelections.length > 0 && (
                                    <>
                                      <div className="px-4 py-2 bg-slate-50 border-b border-slate-100">
                                        <p className="text-xs font-semibold text-slate-600 uppercase tracking-wider">
                                          Assignable Mentees ({assignableSelections.length})
                                        </p>
                                      </div>
                                      <div className="divide-y divide-slate-100">
                                        {assignableSelections.map((selection) => {
                                          const preferenceRank = getPreferenceRank(selection.mentee_id, mentorEntry.mentor_id);

                                          return (
                                            <div key={selection.id} className="px-4 py-3 hover:bg-slate-50 transition-colors">
                                              <div className="flex items-start justify-between gap-3">
                                                <div className="flex items-start gap-2 flex-1 min-w-0">
                                                  <div className="w-1.5 h-1.5 rounded-full bg-teal-500 mt-1.5 flex-shrink-0"></div>
                                                  <div className="flex-1 min-w-0">
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                      <span className="text-sm font-medium text-slate-900">{formatName(selection.mentee_name)}</span>
                                                      {preferenceRank && (
                                                        <Badge className="bg-gradient-to-r from-purple-500 to-pink-600 text-white font-semibold text-xs px-2 py-0.5">
                                                          {formatPreferenceRank(preferenceRank)}
                                                        </Badge>
                                                      )}
                                                      <Button
                                                        variant="ghost"
                                                        size="sm"
                                                        className="h-5 px-1.5 gap-1"
                                                        onClick={(e) => {
                                                          e.stopPropagation();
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
                                                              profile_photo_url: mentee.user.profile_photo_url || mentee.profile_photo_url || (mentee.has_profile_photo ? apiClient.getMenteePhotoUrl(mentee.id) : undefined)
                                                            }, false);
                                                          }
                                                        }}
                                                      >
                                                        <Eye className="w-3 h-3" />
                                                      </Button>
                                                    </div>
                                                    <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
                                                      {selection.mentee_business_unit && <span>{selection.mentee_business_unit}</span>}
                                                      {selection.mentee_department && <span>• {selection.mentee_department}</span>}
                                                      {selection.submitted_at && (
                                                        <span>• {new Date(selection.submitted_at).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
                                                      )}
                                                    </div>
                                                    {selection.learning_goals && (
                                                      <div className="mt-2 p-2 bg-teal-50 border-l-2 border-teal-500 rounded-r text-xs">
                                                        <p className="font-semibold text-[#C40C0C] mb-0.5">Learning Goals:</p>
                                                        <p className="text-slate-700 line-clamp-2">{selection.learning_goals}</p>
                                                      </div>
                                                    )}
                                                  </div>
                                                </div>
                                                <div className="flex items-center gap-2 flex-shrink-0">
                                                  <Badge className="bg-amber-100 text-amber-800 font-semibold text-xs px-2 py-0.5">
                                                    {selection.points_allocated} pts
                                                  </Badge>
                                                  {!selection.is_sent && (
                                                    <Button
                                                      size="sm"
                                                      onClick={async (e) => {
                                                        e.stopPropagation();
                                                        try {
                                                          await apiClient.sendToMentor(selection.id);
                                                          await loadData();
                                                          alert('Mentee assigned to mentor successfully!');
                                                        } catch (error: any) {
                                                          alert(error.message || 'Failed to assign mentee to mentor');
                                                        }
                                                      }}
                                                      className="gap-1 h-7 text-xs"
                                                    >
                                                      <UserPlus className="w-3 h-3" />
                                                      Assign
                                                    </Button>
                                                  )}
                                                  {selection.is_sent && (
                                                    <Badge className="bg-green-100 text-green-800 font-semibold text-xs px-2 py-0.5">
                                                      Assigned
                                                    </Badge>
                                                  )}
                                                </div>
                                              </div>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    </>
                                  )}

                                  {/* Assigned Mentees Section */}
                                  {allAssignedMentees.length > 0 && (
                                    <>
                                      {assignableSelections.length > 0 && (
                                        <div className="px-4 py-2 bg-slate-100 border-t border-b border-slate-200">
                                          <p className="text-xs font-semibold text-slate-600 uppercase tracking-wider">
                                            Assigned Mentees ({allAssignedMentees.length})
                                          </p>
                                        </div>
                                      )}
                                      {assignableSelections.length === 0 && (
                                        <div className="px-4 py-2 bg-slate-50 border-b border-slate-100">
                                          <p className="text-xs font-semibold text-slate-600 uppercase tracking-wider">
                                            Assigned Mentees ({allAssignedMentees.length})
                                          </p>
                                        </div>
                                      )}
                                      <div className="divide-y divide-slate-100">
                                        {allAssignedMentees.map((assignedMentee) => {
                                          const selection = mentorEntry.selections.find(s => s.mentee_id === assignedMentee.pairing.mentee);
                                          const preferenceRank = selection ? getPreferenceRank(assignedMentee.pairing.mentee, mentorEntry.mentor_id) : null;

                                          return (
                                            <div key={assignedMentee.pairing.id} className="px-4 py-3 hover:bg-slate-50 transition-colors bg-green-50/30">
                                              <div className="flex items-start justify-between gap-3">
                                                <div className="flex items-start gap-2 flex-1 min-w-0">
                                                  <div className="w-1.5 h-1.5 rounded-full bg-green-500 mt-1.5 flex-shrink-0"></div>
                                                  <div className="flex-1 min-w-0">
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                      <span className="text-sm font-medium text-slate-900">{formatName(assignedMentee.name)}</span>
                                                      {preferenceRank && (
                                                        <Badge className="bg-gradient-to-r from-purple-500 to-pink-600 text-white font-semibold text-xs px-2 py-0.5">
                                                          {formatPreferenceRank(preferenceRank)}
                                                        </Badge>
                                                      )}
                                                      <Button
                                                        variant="ghost"
                                                        size="sm"
                                                        className="h-5 px-1.5 gap-1"
                                                        onClick={(e) => {
                                                          e.stopPropagation();
                                                          if (assignedMentee.mentee?.user) {
                                                            openProfile({
                                                              name: assignedMentee.mentee.user.name,
                                                              designation: assignedMentee.mentee.user.designation,
                                                              department: assignedMentee.mentee.user.department,
                                                              business_unit: assignedMentee.mentee.user.business_unit,
                                                              location: assignedMentee.mentee.user.location,
                                                              email: assignedMentee.mentee.user.email,
                                                              contact_no: assignedMentee.mentee.user.contact_no,
                                                              band: assignedMentee.mentee.user.band,
                                                              essar_experience: assignedMentee.mentee.user.essar_experience,
                                                              profile_photo_url: assignedMentee.mentee.user.profile_photo_url || assignedMentee.mentee.profile_photo_url || (assignedMentee.mentee.has_profile_photo ? apiClient.getMenteePhotoUrl(assignedMentee.mentee.id) : undefined)
                                                            }, false);
                                                          } else {
                                                            openProfile({
                                                              name: formatName(assignedMentee.name),
                                                              designation: assignedMentee.designation,
                                                              department: assignedMentee.department,
                                                              business_unit: assignedMentee.business_unit,
                                                            }, false);
                                                          }
                                                        }}
                                                      >
                                                        <Eye className="w-3 h-3" />
                                                      </Button>
                                                    </div>
                                                    <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
                                                      {assignedMentee.business_unit && <span>{assignedMentee.business_unit}</span>}
                                                      {assignedMentee.department && <span>• {assignedMentee.department}</span>}
                                                    </div>
                                                    {assignedMentee.learning_goals && (
                                                      <div className="mt-2 p-2 bg-teal-50 border-l-2 border-teal-500 rounded-r text-xs">
                                                        <p className="font-semibold text-[#C40C0C] mb-0.5">Learning Goals:</p>
                                                        <p className="text-slate-700 line-clamp-2">{assignedMentee.learning_goals}</p>
                                                      </div>
                                                    )}
                                                  </div>
                                                </div>
                                                <div className="flex items-center gap-2 flex-shrink-0">
                                                  <Badge className="bg-amber-100 text-amber-800 font-semibold text-xs px-2 py-0.5">
                                                    {assignedMentee.points_allocated} pts
                                                  </Badge>
                                                  <Badge className="bg-green-600 text-white font-semibold text-xs px-2 py-0.5">
                                                    Assigned
                                                  </Badge>
                                                  <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    className="h-6 px-2 gap-1 text-red-600 hover:text-red-700 hover:bg-red-50"
                                                    onClick={(e) => {
                                                      e.stopPropagation();
                                                      handleOpenRemoveDialog(
                                                        assignedMentee.pairing,
                                                        formatName(assignedMentee.name),
                                                        formatName(mentorEntry.mentor_name)
                                                      );
                                                    }}
                                                    title="Remove assignment"
                                                  >
                                                    <Trash2 className="w-3 h-3" />
                                                  </Button>
                                                </div>
                                              </div>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    </>
                                  )}
                                </div>
                              )}

                              {assignableSelections.length === 0 && allAssignedMentees.length === 0 && expandedMentors.has(mentorEntry.mentor_id) && (
                                <div className="bg-white px-4 py-6 text-center">
                                  <p className="text-sm text-slate-500">
                                    {mentorEntry.selections.length > 0
                                      ? 'All mentees who selected this mentor have already been assigned to other mentors.'
                                      : 'No mentees have selected this mentor yet.'}
                                  </p>
                                </div>
                              )}
                            </div>
                          );
                        };

                        return <DroppableMentorEntry key={mentorEntry.mentor_id} />;
                      })}
                    </div>
                  ) : (
                    <div className="py-8 text-center">
                      <Trophy className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                      <p className="text-slate-500 font-medium">No mentor selections yet</p>
                      <p className="text-sm text-slate-400 mt-1">Selections will appear here once mentees allocate points to mentors</p>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Unassigned Mentees - 40% */}
            <div className="lg:col-span-2">
              <Card className="shadow-lg card-hover sticky top-6">
                <CardHeader className="pb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-sky-400 to-teal-600 flex items-center justify-center shadow-md">
                      <Users className="w-5 h-5 text-white" />
                    </div>
                    <div>
                      <CardTitle className="text-lg font-bold text-slate-900">Unassigned Mentees</CardTitle>
                      <CardDescription className="text-slate-600">
                        {filteredThenSortedUnassignedMentees.length} {filteredThenSortedUnassignedMentees.length === 1 ? 'mentee' : 'mentees'}
                        {unassignedFilterMentorId !== '' && ` (filtered by mentor)`}
                      </CardDescription>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  {/* Filter by mentor and Sort */}
                  <div className="grid grid-cols-1 gap-2">
                    <div>
                      <Label htmlFor="unassigned-filter-mentor" className="text-xs font-medium text-slate-600">Filter by mentor</Label>
                      <select
                        id="unassigned-filter-mentor"
                        value={unassignedFilterMentorId === '' ? '' : unassignedFilterMentorId}
                        onChange={(e) => setUnassignedFilterMentorId(e.target.value === '' ? '' : parseInt(e.target.value, 10))}
                        className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
                      >
                        <option value="">All mentors</option>
                        {leaderboard.map((e) => (
                          <option key={e.mentor_id} value={e.mentor_id}>{formatName(e.mentor_name)}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <Label htmlFor="unassigned-sort" className="text-xs font-medium text-slate-600">Sort by</Label>
                      <select
                        id="unassigned-sort"
                        value={unassignedSort}
                        onChange={(e) => setUnassignedSort(e.target.value as typeof unassignedSort)}
                        className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
                      >
                        <option value="submission_asc">Submission date (oldest first)</option>
                        <option value="submission_desc">Submission date (newest first)</option>
                        <option value="points_desc">Points (highest first)</option>
                        <option value="points_asc">Points (lowest first)</option>
                      </select>
                    </div>
                  </div>
                  {filteredThenSortedUnassignedMentees.length > 0 ? (
                    <div className="space-y-2 max-h-[calc(100vh-380px)] overflow-y-auto custom-scrollbar">
                      {filteredThenSortedUnassignedMentees.map((mentee, index) => (
                        <DraggableUnassignedMentee
                          key={mentee.id}
                          mentee={mentee}
                          index={index}
                          mentorSelectionSubmittedAt={mentorSelectionSubmittedAtByMenteeId.get(mentee.id)}
                          selectedMentorsWithPoints={selectedMentorsByMenteeId.get(mentee.id)}
                          onProfileClick={() => {
                            if (mentee.user) {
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
                                qualifications: undefined,
                                profile_photo_url: mentee.profile_photo_url || mentee.user.profile_photo_url || (mentee.has_profile_photo ? apiClient.getMenteePhotoUrl(mentee.id) : undefined),
                              }, false);
                            }
                          }}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="py-8 text-center">
                      <Users className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                      <p className="text-slate-500 font-medium">
                        {unassignedFilterMentorId !== ''
                          ? 'No unassigned mentees selected this mentor'
                          : menteeIdsWithSelections.size === 0
                            ? 'No mentor selections yet'
                            : 'All mentees assigned'}
                      </p>
                      <p className="text-sm text-slate-400 mt-1">
                        {unassignedFilterMentorId !== ''
                          ? 'Try another mentor or clear filter'
                          : menteeIdsWithSelections.size === 0
                            ? 'Unassigned mentees will appear here once mentees allocate points to mentors'
                            : 'No unassigned mentees'}
                      </p>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        </div>

        <DragOverlay>
          {activeId ? (
            (() => {
              const mentee = draggedMentee;
              if (!mentee) return null;
              return (
                <div className="p-3 rounded-lg border border-slate-200 bg-white shadow-xl opacity-90 rotate-2">
                  <div className="flex items-start gap-3">
                    <div className="flex-shrink-0 w-6 h-6 rounded-full bg-gradient-to-br from-sky-400 to-teal-500 flex items-center justify-center text-white text-xs font-bold">
                      <GripVertical className="w-3 h-3" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">
                        {formatName(mentee.user.name)}
                      </p>
                      {mentee.user.designation && (
                        <p className="text-xs text-slate-500 truncate mt-0.5">
                          {mentee.user.designation}
                        </p>
                      )}
                    </div>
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
          setConfirmDialog({ open: false, mentee: null, mentorId: null, mentorName: null, existingPairing: null });
        }
      }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm Pairing Assignment</DialogTitle>
            <DialogDescription>
              {confirmDialog.existingPairing ? (
                <>
                  This mentee already has an assignment with another mentor.
                  {activeProgram?.allow_reassignment ? (
                    ' They will be unassigned from their current mentor and assigned to the new one.'
                  ) : (
                    ' Reassignment is not enabled for this program.'
                  )}
                </>
              ) : (
                `Assign ${formatName(confirmDialog.mentee?.user.name)} to ${formatName(confirmDialog.mentorName)}?`
              )}
            </DialogDescription>
          </DialogHeader>
          {confirmDialog.mentee && confirmDialog.mentorName && (
            <div className="space-y-4 py-4">
              <div className="p-3 bg-teal-50 rounded-lg">
                <p className="text-sm font-semibold text-[#C40C0C] mb-1">Mentee</p>
                <p className="text-sm text-[#C40C0C]">{formatName(confirmDialog.mentee.user.name)}</p>
                <p className="text-xs text-[#FF6500]">
                  {confirmDialog.mentee.user.designation} • {confirmDialog.mentee.user.department}
                </p>
              </div>
              <div className="p-3 bg-green-50 rounded-lg">
                <p className="text-sm font-semibold text-green-900 mb-1">Mentor</p>
                <p className="text-sm text-green-700">{formatName(confirmDialog.mentorName)}</p>
                {confirmDialog.mentorId && (() => {
                  const assignedCount = getAssignedMenteeCount(confirmDialog.mentorId);
                  const maxCapacity = activeProgram?.max_mentee_per_mentor || 0;
                  return (
                    <p className="text-xs text-green-600 mt-1">
                      Capacity: {assignedCount}/{maxCapacity}
                      {assignedCount >= maxCapacity && activeProgram?.allow_extra_mentee_pairings && (
                        <span className="text-amber-600"> (Over capacity allowed)</span>
                      )}
                    </p>
                  );
                })()}
              </div>
            </div>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmDialog({ open: false, mentee: null, mentorId: null, mentorName: null, existingPairing: null })}
            >
              Cancel
            </Button>
            <Button
              onClick={handleConfirmPairing}
              disabled={isConfirming || !!(confirmDialog.existingPairing && !activeProgram?.allow_reassignment)}
              className="bg-[#C40C0C] hover:bg-[#A00A0A] text-white"
            >
              {isConfirming ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Processing...
                </>
              ) : (
                confirmDialog.existingPairing ? 'Unassign & Assign' : 'Confirm Assignment'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Remove Assignment Confirmation Dialog */}
      <Dialog open={removeDialog.open} onOpenChange={(open) => {
        if (!open) {
          setRemoveDialog({ open: false, pairing: null, menteeName: null, mentorName: null });
        }
      }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove Assignment</DialogTitle>
            <DialogDescription>
              Are you sure you want to remove this mentee assignment?
            </DialogDescription>
          </DialogHeader>
          {removeDialog.menteeName && removeDialog.mentorName && (
            <div className="py-4">
              <div className="space-y-2">
                <div>
                  <p className="text-xs text-slate-500 mb-1">Mentee:</p>
                  <p className="text-sm text-[#C40C0C] font-semibold">{formatName(removeDialog.menteeName)}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 mb-1">Mentor:</p>
                  <p className="text-sm text-green-700 font-semibold">{formatName(removeDialog.mentorName)}</p>
                </div>
              </div>
              <p className="text-xs text-amber-600 mt-3">
                The mentor will be notified via email about this removal.
              </p>
            </div>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setRemoveDialog({ open: false, pairing: null, menteeName: null, mentorName: null })}
              disabled={isRemoving}
            >
              Cancel
            </Button>
            <Button
              onClick={handleRemoveAssignment}
              disabled={isRemoving || !activeProgram?.allow_reassignment}
              className="bg-red-600 hover:bg-red-700 text-white"
            >
              {isRemoving ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Removing...
                </>
              ) : (
                'Remove Assignment'
              )}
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
