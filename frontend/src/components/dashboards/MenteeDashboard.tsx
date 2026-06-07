import { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Layout } from '@/components/Layout';
import { apiClient } from '@/lib/api';
import type { Program, Mentor, Mentee } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Save, X, User, Target, AlertCircle, CheckCircle, RefreshCw, Eye, Users, Trophy, Calendar, ChevronDown, ChevronUp, MapPin, Building2, Briefcase, Award, Search, UserPlus, Linkedin, GraduationCap, Clock, Info, Sparkles } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { CardSkeleton, StatsSkeleton, GridSkeleton } from '@/components/ui/skeleton';
import { cn, formatName, formatDate } from '@/lib/utils';

export const MenteeDashboard = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mentee, setMentee] = useState<Mentee | null>(null);
  const [mentors, setMentors] = useState<Mentor[]>([]);
  const [selections, setSelections] = useState<any[]>([]); // Changed type from { mentor_id: number; points: number }[] to any[] for now, assuming MentorSelection is not defined in the provided context
  const [selectionSummary, setSelectionSummary] = useState<any>(null); // To store remaining points/slots
  const [activeProgram, setActiveProgram] = useState<Program | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [profileData, setProfileData] = useState({
    skills: '',
    about_me: '',
    profile_photo: '',
    linkedin_url: ''
  });
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [showMentorDetail, setShowMentorDetail] = useState(false);
  const [selectedMentor, setSelectedMentor] = useState<Mentor | null>(null);


  // Kept for potential use in a separate mentor selection page
  const [_learningGoals, setLearningGoals] = useState('');
  const [isProgramExpanded, setIsProgramExpanded] = useState(false);
  const [showViewProfile, setShowViewProfile] = useState(false);
  // Find Your Mentor state (search by email only)
  const [searchValue, setSearchValue] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResult, setSearchResult] = useState<any>(null);
  const [nominatePoints, setNominatePoints] = useState('');
  const [nominateLearningGoals, setNominateLearningGoals] = useState('');
  // Available Mentors selection state
  const [selectedMentorForAllocation, setSelectedMentorForAllocation] = useState<Mentor | null>(null);
  const [allocationPoints, setAllocationPoints] = useState('1');
  const [allocationLearningGoals, setAllocationLearningGoals] = useState('');
  // Common submission state
  const [submitting, setSubmitting] = useState(false);
  // Pending selections (not yet saved to database)
  const [pendingSelections, setPendingSelections] = useState<Array<{
    mentor_id?: number; // For published mentors from Available Mentors
    employee_code?: string; // For mentors from Find Your Mentor (not yet created)
    mentor_name: string;
    points: number;
    learning_goals: string;
    source: 'DIRECTORY' | 'FIND_MY_MENTOR';
  }>>([]);

  const loadInProgressRef = useRef(false);
  const LOAD_TIMEOUT_MS = 30000; // 30s – prevent infinite loading if API hangs
  const LEARNING_GOALS_MAX_LENGTH = 300;

  useEffect(() => {
    if (!user?.id) return;
    if (loadInProgressRef.current) return;
    loadInProgressRef.current = true;
    setLoadError(null);

    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('LOAD_TIMEOUT')), LOAD_TIMEOUT_MS)
    );

    Promise.race([loadData(), timeoutPromise])
      .catch((err) => {
        if (err?.message === 'LOAD_TIMEOUT') {
          setLoading(false);
          setLoadError('The dashboard is taking longer than usual. Please try again.');
        }
      })
      .finally(() => {
        loadInProgressRef.current = false;
      });
  }, [user?.id]);

  // Check for edit profile flag on mount and location changes
  useEffect(() => {
    const shouldOpen = window.location.hash === '#edit-profile' || sessionStorage.getItem('openEditProfile') === 'true';
    if (shouldOpen) {
      // Open modal immediately, data will populate when mentee loads
      setShowEditProfile(true);
      window.history.replaceState(null, '', window.location.pathname);
      sessionStorage.removeItem('openEditProfile');
    }
  }, [location]);

  useEffect(() => {
    // When mentee data loads and modal is open, populate the form
    if (mentee && showEditProfile) {
      // Show employee photo: Mentee table first, then User table
      const existingPhotoUrl = mentee.profile_photo_url || mentee.user?.profile_photo_url || user?.profile_photo_url || (mentee.has_profile_photo ? apiClient.getMenteePhotoUrl(mentee.id) : null);
      setProfileData({
        skills: mentee.skills || '',
        about_me: mentee.about_me || '',
        profile_photo: '',
        linkedin_url: (mentee as any).linkedin_url || ''
      });
      if (existingPhotoUrl) {
        setPhotoPreview(existingPhotoUrl);
      } else {
        setPhotoPreview(null);
      }
    }
  }, [mentee, showEditProfile, user]);

  useEffect(() => {
    // When mentee data loads and status is ENROLLED, show existing photo in Complete Your Profile section
    // Photo: Mentee table first, then User table
    if (mentee && mentee.status === 'ENROLLED') {
      const existingPhotoUrl = mentee.profile_photo_url || mentee.user?.profile_photo_url || user?.profile_photo_url || (mentee.has_profile_photo ? apiClient.getMenteePhotoUrl(mentee.id) : null);
      if (existingPhotoUrl) {
        setPhotoPreview(existingPhotoUrl);
      }
    }
  }, [mentee, user]);

  useEffect(() => {
    // When user loads and status is ENROLLED, show default photo even if mentee hasn't loaded yet
    if (user?.profile_photo_url && mentee?.status === 'ENROLLED' && !photoPreview) {
      setPhotoPreview(user.profile_photo_url);
    }
  }, [user, mentee, photoPreview]);

  const runLoadData = () => {
    setLoadError(null);
    setLoading(true);
    loadInProgressRef.current = false;
    loadData().finally(() => {
      loadInProgressRef.current = false;
    });
  };

  const loadData = async () => {
    try {
      const [program, mentees] = await Promise.all([
        apiClient.getActiveProgram(),
        apiClient.getMentees(),
      ]);
      setActiveProgram(program);

      // If user is in Mentee table, they are enrolled - find their mentee record
      if (mentees && mentees.length > 0) {
        // Find mentee for current active program if available
        const currentMentee = program
          ? mentees.find(m => m.program === program.id) || mentees[0]
          : mentees[0];
        setMentee(currentMentee);

        // Load profile data if editing (photo: Mentee table first, then User table)
        if (showEditProfile) {
          const existingPhotoUrl = currentMentee.profile_photo_url || currentMentee.user?.profile_photo_url || user?.profile_photo_url || (currentMentee.has_profile_photo ? apiClient.getMenteePhotoUrl(currentMentee.id) : null);
          setProfileData({
            skills: currentMentee.skills || '',
            about_me: currentMentee.about_me || '',
            profile_photo: '',
            linkedin_url: (currentMentee as any).linkedin_url || ''
          });
          if (existingPhotoUrl) {
            setPhotoPreview(existingPhotoUrl);
          }
        }

        // Force profile completion if status is ENROLLED
        if (currentMentee.status === 'ENROLLED') {
          const existingPhotoUrl = currentMentee.profile_photo_url || currentMentee.user?.profile_photo_url || user?.profile_photo_url || (currentMentee.has_profile_photo ? apiClient.getMenteePhotoUrl(currentMentee.id) : null);
          setProfileData({
            skills: currentMentee.skills || '',
            about_me: currentMentee.about_me || '',
            profile_photo: '',
            linkedin_url: (currentMentee as any).linkedin_url || ''
          });
          if (existingPhotoUrl) {
            setPhotoPreview(existingPhotoUrl);
          }
        } else if (currentMentee.status === 'PROFILE_COMPLETE' || currentMentee.status === 'MENTOR_SELECTED' || currentMentee.status === 'PAIRED') {
          // If PAIRED, only show the assigned mentor (from pairings) - don't load all mentors
          if (currentMentee.status === 'PAIRED') {
            try {
              const assignedMentors = await apiClient.getAssignedMentors();
              console.log('Loaded assigned mentors (pairings):', assignedMentors);
              
              if (assignedMentors && assignedMentors.length > 0) {
                // Get the most recent assigned mentor (final assignment)
                const finalAssignedMentor = assignedMentors
                  .sort((a, b) => {
                    const dateA = a.published_at ? new Date(a.published_at).getTime() : new Date(a.created_at).getTime();
                    const dateB = b.published_at ? new Date(b.published_at).getTime() : new Date(b.created_at).getTime();
                    return dateB - dateA; // Most recent first
                  })[0];
                
                console.log('Final assigned mentor:', finalAssignedMentor);
                
                // Set selections to only include the assigned mentor
                const assignedSelectionData = [{
                  mentor_id: finalAssignedMentor.mentor,
                  points: finalAssignedMentor.points_allocated
                }];
                
                console.log('Setting selections to assigned mentor only:', assignedSelectionData);
                setSelections(assignedSelectionData);
                
                // Load full mentor details for ONLY the assigned mentor
                try {
                  const mentorDetails = await apiClient.getMentor(finalAssignedMentor.mentor);
                  // Set mentors to ONLY include the assigned mentor (remove all others)
                  setMentors([mentorDetails]);
                  console.log('Set mentors to assigned mentor only:', mentorDetails.id);
                } catch (error) {
                  console.error('Error loading assigned mentor details:', error);
                }
                
                // Load learning goals from pairing if available
                if (finalAssignedMentor.learning_goals) {
                  setLearningGoals(finalAssignedMentor.learning_goals);
                }
                
                // Exit early - don't load all selections or other mentors
                return;
              } else {
                console.warn('No assigned mentors found for PAIRED status');
                // Set empty state
                setSelections([]);
                setMentors([]);
                return;
              }
            } catch (error) {
              console.error('Error loading assigned mentors:', error);
              // Set empty state on error
              setSelections([]);
              setMentors([]);
              return;
            }
          }

          // For MENTOR_SELECTED and PROFILE_COMPLETE, load all published mentors for selection
          const mentorsData = await apiClient.getMentors();
          setMentors(mentorsData.filter(m => m.status === 'PUBLISHED'));

          // If already submitted, load existing selections
          if (currentMentee.status === 'MENTOR_SELECTED') {
            try {
              
              // For MENTOR_SELECTED status, load all selections
              const existingSelections = await apiClient.getMentorSelections();
              console.log('Loaded selections from API:', existingSelections);
              console.log('Number of selections:', existingSelections.length);
              
              const selectionsData = existingSelections.map(s => ({
                mentor_id: s.mentor,
                points: s.points_allocated
              }));
              
              console.log('Mapped selections data:', selectionsData);
              console.log('Setting selections count:', selectionsData.length);
              setSelections(selectionsData);

              // Load full mentor details for selected mentors (including NOMINATED ones)
              // This ensures we have complete mentor information even if they're not PUBLISHED yet
              try {
                const mentorsDetailsResponse = await apiClient.getSelectedMentorsDetails();
                console.log('Loaded selected mentors details:', mentorsDetailsResponse);
                
                if (mentorsDetailsResponse.mentors && mentorsDetailsResponse.mentors.length > 0) {
                  // Merge with existing mentors, replacing any placeholders
                  setMentors(prevMentors => {
                    const merged = [...prevMentors];
                    mentorsDetailsResponse.mentors.forEach(mentor => {
                      const existingIndex = merged.findIndex(m => m.id === mentor.id);
                      if (existingIndex >= 0) {
                        // Replace existing mentor with full details
                        merged[existingIndex] = mentor;
                      } else {
                        // Add new mentor
                        merged.push(mentor);
                      }
                    });
                    return merged;
                  });
                }
              } catch (error) {
                console.error('Error loading selected mentors details:', error);
                // Fallback: Create placeholder mentor objects from selection data for missing mentors
                const mentorIds = existingSelections.map(s => s.mentor);
                const existingMentorIds = mentors.map(m => m.id);
                const missingMentorIds = mentorIds.filter(id => !existingMentorIds.includes(id));
                
                if (missingMentorIds.length > 0) {
                  console.log('Fallback: Creating placeholder mentors for:', missingMentorIds);
                  const placeholderMentors: Mentor[] = existingSelections
                    .filter(s => missingMentorIds.includes(s.mentor))
                    .map(s => ({
                      id: s.mentor,
                      program: activeProgram?.id ?? 0,
                      user: {
                        id: 0,
                        name: s.mentor_name || 'Unknown Mentor',
                        employee_code: '',
                        alias: '',
                        email: '',
                        is_active: true,
                        designation: s.mentor_designation || '',
                        department: s.mentor_department || '',
                        location: '',
                        essar_experience: undefined,
                        qualifications: '',
                        profile_photo_url: undefined
                      },
                      status: 'NOMINATED' as const,
                      skills: '',
                      major_achievements: '',
                      profile_photo_url: undefined,
                      linkedin_url: undefined
                    }));
                  
                  setMentors(prevMentors => [...prevMentors, ...placeholderMentors]);
                }
              }

              // Load learning goals from first selection (they're all the same)
              if (existingSelections.length > 0 && existingSelections[0].learning_goals) {
                setLearningGoals(existingSelections[0].learning_goals);
              }
            } catch (error) {
              console.error('Error loading existing selections:', error);
            }
          }
        }
      } else {
        console.warn('No mentees found in API response. User ID:', user?.id, 'Mentees array:', mentees);
      }
    } catch (error) {
      console.error('Error loading data:', error);
      console.error('Error details:', {
        message: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined
      });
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

  const handleCompleteProfile = async () => {
    if (!mentee) return;

    if (!profileData.skills.trim()) {
      alert('Skills are required');
      return;
    }

    if (!profileData.about_me.trim()) {
      alert('About Me is required');
      return;
    }

    if (!photoPreview && !profileData.profile_photo) {
      alert('Profile photo is required to complete your profile.');
      return;
    }

    const dataToSend = { ...profileData };
    if (photoPreview && !profileData.profile_photo) {
      dataToSend.profile_photo = photoPreview;
    }

    try {
      await apiClient.completeProfile(mentee.id, dataToSend);
      await loadData();
      alert('Profile completed successfully! You can now select mentors.');
    } catch (error: any) {
      console.error('Complete profile error:', {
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

  const handleUpdateProfile = async () => {
    if (!mentee) return;

    if (!photoPreview && !profileData.profile_photo) {
      alert('Profile photo is required. Please add or keep a profile photo.');
      return;
    }

    try {
      await apiClient.updateMenteeProfile(mentee.id, profileData);
      await loadData();
      setShowEditProfile(false);
      setPhotoPreview(null);
      alert('Profile updated successfully!');
    } catch (error: any) {
      console.error('Update profile error:', {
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

  // Load selection summary on mount and when mentee changes (only before submission)
  useEffect(() => {
    if (mentee && mentee.status === 'PROFILE_COMPLETE') {
      loadSelectionSummary();
    }
  }, [mentee]);

  const loadSelectionSummary = async () => {
    try {
      const summary = await apiClient.getSelectionSummary();
      setSelectionSummary(summary);
    } catch (error) {
      console.error('Error loading selection summary:', error);
    }
  };


  const handleSearchEmployee = async () => {
    const value = searchValue.trim();
    if (!value) {
      alert('Please enter an email address');
      return;
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(value)) {
      alert('Please enter a valid email address');
      return;
    }

    setSearching(true);
    setSearchResult(null);
    try {
      const result = await apiClient.searchEmployeeForMentee(undefined, value);

      if (result.success && result.employee) {
        setSearchResult(result.employee);
        // Initialize points to 1 (minimum) when search result is found
        setNominatePoints('10');
        setNominateLearningGoals('');
      } else {
        alert(result.message || 'Mentor not found in HR system.');
        setSearchResult(null);
      }
    } catch (error: any) {
      // Log detailed error for debugging
      console.error('Search employee error:', {
        message: error?.message,
        originalMessage: error?.originalMessage,
        status: error?.status,
        data: error?.data,
        timestamp: new Date().toISOString()
      });
      // Show API message for 4xx (e.g. Mentor not found), generic for network/5xx
      const apiMessage = error?.message || error?.originalMessage || error?.data?.message;
      alert(apiMessage || 'Something went wrong, try again.');
      setSearchResult(null);
    } finally {
      setSearching(false);
    }
  };

  const handleNominateMentor = () => {
    if (!searchResult || !nominatePoints) {
      alert('Please search for an employee and enter points');
      return;
    }

    const points = parseInt(nominatePoints);
    if (isNaN(points) || points <= 0) {
      alert('Please enter a valid number of points');
      return;
    }

    if (!activeProgram) {
      alert('No active program found');
      return;
    }

    // Validate learning goals (mandatory)
    if (!nominateLearningGoals.trim()) {
      alert('Learning goals are required');
      return;
    }

    // Validate points
    if (points > activeProgram.max_points_per_mentor) {
      alert(`Maximum points per mentor is ${activeProgram.max_points_per_mentor}`);
      return;
    }

    // Check if there's already a FIND_MY_MENTOR selection (only one allowed)
    const hasFindMyMentorSelection = pendingSelections.some(s => s.source === 'FIND_MY_MENTOR');
    if (hasFindMyMentorSelection) {
      alert('Only one mentor can be nominated through "Find Your Mentor". Please remove the existing nomination first.');
      return;
    }

    // Check if mentor is already in pending selections (by employee_code or mentor_id)
    const employeeCode = searchResult.employee_code;
    if (!employeeCode) {
      alert('Employee code not found. Please search again.');
      return;
    }

    // Check if mentor is from same Business Unit and Department (validation moved from final submission)
    const menteeBu = (mentee?.business_unit || mentee?.user?.business_unit || user?.business_unit || '').trim();
    const menteeDept = (mentee?.department || mentee?.user?.department || user?.department || '').trim();
    const mentorBu = (searchResult.business_unit || '').trim();
    const mentorDept = (searchResult.department || '').trim();
    if (menteeBu && mentorBu && menteeDept && mentorDept && menteeBu === mentorBu && menteeDept === mentorDept) {
      const mentorName = searchResult.name || searchResult.employee_name || 'This mentor';
      alert(`Cannot select mentor from same Business Unit and Department: ${mentorName}`);
      return;
    }

    // Check if this mentor is already selected (either pending or saved)
    const existingPending = pendingSelections.find(s => 
      (s.employee_code && s.employee_code === employeeCode) || 
      (s.mentor_id && searchResult.mentor_id && s.mentor_id === searchResult.mentor_id)
    );
    if (existingPending) {
      alert('This mentor is already in your selection list. Please remove them first or update points.');
      return;
    }

    // Check total pending selections count
    if (pendingSelections.length >= (activeProgram.max_mentor_selection || 3)) {
      alert(`You can select maximum ${activeProgram.max_mentor_selection || 3} mentor(s). Please remove a mentor first.`);
      return;
    }

    // Add to pending selections (not saved to database yet)
    // Store employee_code for Find Your Mentor mentors (they may not have mentor_id yet)
    const newSelection = {
      employee_code: employeeCode,
      mentor_id: searchResult.mentor_id || searchResult.id, // May be undefined if mentor not created yet
      mentor_name: searchResult.name || searchResult.employee_name || 'Unknown',
      points: points,
      learning_goals: nominateLearningGoals.trim(), // Use individual learning goals from Find Your Mentor
      source: 'FIND_MY_MENTOR' as const
    };

    setPendingSelections([...pendingSelections, newSelection]);
    
    // Clear form
    setSearchValue('');
    setSearchResult(null);
    setNominatePoints('');
    setNominateLearningGoals('');
    
    alert('Mentor added to selection list. Click "Submit All Selections" to save.');
  };

  const handleAllocatePointsToMentor = () => {
    if (!selectedMentorForAllocation || !allocationPoints) {
      alert('Please select a mentor and enter points');
      return;
    }

    const points = parseInt(allocationPoints);
    if (isNaN(points) || points < 10) {
      alert('Points must be at least 10');
      return;
    }

    if (!activeProgram) {
      alert('No active program found');
      return;
    }

    // Validate learning goals (mandatory)
    if (!allocationLearningGoals.trim()) {
      alert('Learning goals are required');
      return;
    }

    // Validate points
    if (points > activeProgram.max_points_per_mentor) {
      alert(`Maximum points per mentor is ${activeProgram.max_points_per_mentor}`);
      return;
    }

    // Check if mentor is from same Business Unit and Department (validation moved from final submission)
    const menteeBu = (mentee?.business_unit || mentee?.user?.business_unit || user?.business_unit || '').trim();
    const menteeDept = (mentee?.department || mentee?.user?.department || user?.department || '').trim();
    const mentorBu = (selectedMentorForAllocation.business_unit ?? selectedMentorForAllocation.user?.business_unit ?? '').trim();
    const mentorDept = (selectedMentorForAllocation.department ?? selectedMentorForAllocation.user?.department ?? '').trim();
    if (menteeBu && mentorBu && menteeDept && mentorDept && menteeBu === mentorBu && menteeDept === mentorDept) {
      alert(`Cannot select mentor from same Business Unit and Department: ${selectedMentorForAllocation.user.name}`);
      return;
    }

    // Check if mentor is already in pending selections
    const existingPending = pendingSelections.find(s => s.mentor_id === selectedMentorForAllocation.id);
    if (existingPending) {
      alert('This mentor is already in your selection list. Please remove them first or update points.');
      return;
    }

    // Check total pending selections count
    if (pendingSelections.length >= (activeProgram.max_mentor_selection || 3)) {
      alert(`You can select maximum ${activeProgram.max_mentor_selection || 3} mentor(s). Please remove a mentor first.`);
      return;
    }

    // Add to pending selections (not saved to database yet)
    const newSelection = {
      mentor_id: selectedMentorForAllocation.id,
      mentor_name: selectedMentorForAllocation.user.name || 'Unknown',
      points: points,
      learning_goals: allocationLearningGoals.trim(), // Learning goals are mandatory
      source: 'DIRECTORY' as const
    };

    setPendingSelections([...pendingSelections, newSelection]);
    
    // Clear form
    setSelectedMentorForAllocation(null);
    setAllocationPoints('1');
    setAllocationLearningGoals('');
    
    alert('Mentor added to selection list. Click "Submit All Selections" to save.');
  };

  const handleSubmitAllSelections = async () => {
    if (!activeProgram) {
      alert('No active program found');
      return;
    }

    // Validate pending selections exist
    if (!pendingSelections || pendingSelections.length === 0) {
      alert('Please select at least one mentor and allocate points');
      return;
    }

    // Separate FIND_MY_MENTOR and DIRECTORY selections for validation
    const findMentorSelections = pendingSelections.filter(s => s.source === 'FIND_MY_MENTOR');
    const directorySelections = pendingSelections.filter(s => s.source === 'DIRECTORY');
    
    // Validate using pendingSelections - this is the source of truth
    const totalMentors = pendingSelections.length;
    const directoryCount = directorySelections.length;
    const findMentorCount = findMentorSelections.length;
    
    // Validate minimum 2 mentors (using pendingSelections)
    if (totalMentors < 2) {
      alert(`You must select at least 2 mentors. Currently selected: ${totalMentors} (${directoryCount} from Available Mentors, ${findMentorCount} from Find Your Mentor)`);
      return;
    }

    // Validate maximum mentors (as per program config)
    const maxMentors = activeProgram.max_mentor_selection || 3;
    if (totalMentors > maxMentors) {
      alert(`You can select maximum ${maxMentors} mentor(s). Currently selected: ${totalMentors} (${directoryCount} from Available Mentors, ${findMentorCount} from Find Your Mentor)`);
      return;
    }

    // Validate total points (must not exceed maximum) - using pendingSelections
    const totalPoints = pendingSelections.reduce((sum, s) => sum + s.points, 0);
    if (totalPoints > activeProgram.token_points) {
      alert(`Total points cannot exceed ${activeProgram.token_points}. Currently allocated: ${totalPoints} points`);
      return;
    }

    // Validate max points per mentor
    const exceedsMax = pendingSelections.some(s => s.points > activeProgram.max_points_per_mentor);
    if (exceedsMax) {
      alert(`Maximum points per mentor is ${activeProgram.max_points_per_mentor}. Please reduce points for mentors that exceed this limit.`);
      return;
    }

    // Validate learning goals for all selections
    const missingLearningGoals = pendingSelections.filter(s => !s.learning_goals || !s.learning_goals.trim());
    if (missingLearningGoals.length > 0) {
      alert('Learning goals are required for all mentor selections. Please ensure each mentor has learning goals.');
      return;
    }

    setSubmitting(true);
    try {
      
      // IMPORTANT: Submit FIND_MY_MENTOR selections FIRST so they exist when DIRECTORY selections are validated
      // The backend submit_selections checks for existing FIND_MY_MENTOR selections during validation
      // Submit all FIND_MY_MENTOR selections sequentially to ensure they're all created
      for (const selection of findMentorSelections) {
        if (selection.employee_code) {
          try {
            await apiClient.nominateMentor(
              selection.employee_code,
              selection.points,
              selection.learning_goals // Use individual learning goals from Find Your Mentor
            );
          } catch (error: any) {
            // If FIND_MY_MENTOR submission fails, stop and show error
            throw new Error(`Failed to nominate mentor ${selection.mentor_name}: ${error.message || 'Unknown error'}`);
          }
        }
      }
      
      // Small delay to ensure FIND_MY_MENTOR selections are committed to database
      // This helps ensure backend validation can see them when DIRECTORY selections are submitted
      if (findMentorSelections.length > 0 && directorySelections.length > 0) {
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      
      // For DIRECTORY selections, submit via submitMentorSelections
      // The backend will preserve FIND_MY_MENTOR selections and only delete/recreate DIRECTORY selections
      if (directorySelections.length > 0) {
        const selectionsData = directorySelections
          .filter(s => s.mentor_id) // Only include those with mentor_id
          .map(s => ({
            mentor_id: s.mentor_id!,
            points: s.points
          }));
        
        if (selectionsData.length > 0) {
          // Use learning goals from first DIRECTORY selection (each has individual learning goals)
          const firstLearningGoals = directorySelections[0]?.learning_goals || '';
          if (!firstLearningGoals.trim()) {
            alert('Learning goals are required for all mentor selections. Please ensure each mentor has learning goals.');
            setSubmitting(false);
            return;
          }
          await apiClient.submitMentorSelections(selectionsData, firstLearningGoals);
        }
      } else if (findMentorSelections.length >= 2) {
        // If only FIND_MY_MENTOR selections exist (and we have at least 2), 
        // we need to call submit_selections with empty array to update mentee status to MENTOR_SELECTED
        // The backend will validate that total (existing FIND_MY_MENTOR + empty DIRECTORY) >= 2
        await apiClient.submitMentorSelections([], findMentorSelections[0]?.learning_goals || '');
      }
      alert('Mentor selections submitted successfully!');
      
      // Clear pending selections
      setPendingSelections([]);
      
      // Reload data to refresh the dashboard
      await loadData();
      await loadSelectionSummary();
    } catch (error: any) {
      // Log detailed error for debugging
      console.error('Submit selections error:', {
        message: error.message,
        originalMessage: error.originalMessage,
        status: error.status,
        data: error.data,
        timestamp: new Date().toISOString()
      });
      // Display specific error message from backend for 4xx errors, generic for 5xx
      const errorMessage = error.status >= 400 && error.status < 500 
        ? error.message || 'Invalid request. Please check your selections.'
        : 'Something went wrong, try again.';
      alert(errorMessage);
    } finally {
      setSubmitting(false);
    }
  };

  // Kept for potential use in a separate mentor selection page
  // These functions are currently unused but may be needed for future mentor selection UI
  /* eslint-disable @typescript-eslint/no-unused-vars */
  // const handleSelectMentor = (mentorId: number, points: number) => {
  //   if (!activeProgram) return;
  //   
  //   // Get values from program configuration
  //   const maxPointsPerMentor = activeProgram.max_points_per_mentor;
  //   const maxTotalPoints = activeProgram.token_points;
  //   const maxMentorSelection = activeProgram.max_mentor_selection;
  //   
  //   const clampedPoints = Math.min(Math.max(0, points), maxPointsPerMentor);
  //   
  //   const existingIndex = selections.findIndex(s => s.mentor_id === mentorId);
  //   const mentorsWithPoints = selections.filter(s => s.points > 0 && s.mentor_id !== mentorId);
  //   const currentTotal = mentorsWithPoints.reduce((sum, s) => sum + s.points, 0);
  //   
  //   // If adding a new mentor, check if we already have max mentors
  //   if (existingIndex < 0 && mentorsWithPoints.length >= maxMentorSelection && clampedPoints > 0) {
  //     alert(`You must select exactly ${maxMentorSelection} mentors. Please remove a mentor first before adding another.`);
  //     return;
  //   }
  //   
  //   // Check total points constraint
  //   if (currentTotal + clampedPoints > maxTotalPoints) {
  //     const remaining = maxTotalPoints - currentTotal;
  //     if (remaining > 0) {
  //       alert(`Total points cannot exceed ${maxTotalPoints}. You have ${currentTotal} points allocated. You can allocate up to ${remaining} more points.`);
  //       // Set to remaining points if positive
  //       if (existingIndex >= 0) {
  //         const updated = [...selections];
  //         updated[existingIndex].points = remaining;
  //         setSelections(updated);
  //       } else if (remaining > 0) {
  //         setSelections([...selections, { mentor_id: mentorId, points: remaining }]);
  //       }
  //     } else {
  //       alert(`You have already allocated all ${maxTotalPoints} points. Please reduce points for another mentor first.`);
  //     }
  //     return;
  //   }
  //   
  //   if (existingIndex >= 0) {
  //     const updated = [...selections];
  //     updated[existingIndex].points = clampedPoints;
  //     setSelections(updated);
  //   } else {
  //     setSelections([...selections, { mentor_id: mentorId, points: clampedPoints }]);
  //   }
  // };

  // const handleSubmitSelections = async () => {
  //   if (!activeProgram) return;
  //   
  //   // Get values from program configuration
  //   const maxMentorSelection = activeProgram.max_mentor_selection;
  //   const maxPointsPerMentor = activeProgram.max_points_per_mentor;
  //   const maxTotalPoints = activeProgram.token_points;
  //   
  //   // Filter out mentors with 0 points - only count mentors with allocated points
  //   const mentorsWithPoints = selections.filter(s => s.points > 0);
  //   
  //   // Enforce exactly max_mentor_selection mentors
  //   if (mentorsWithPoints.length !== maxMentorSelection) {
  //     alert(`You must select exactly ${maxMentorSelection} mentors. Please select ${maxMentorSelection} mentors and allocate points to each.`);
  //     return;
  //   }
  //   
  //   // Enforce max points per mentor
  //   const exceedsMaxPerMentor = mentorsWithPoints.some(s => s.points > maxPointsPerMentor);
  //   if (exceedsMaxPerMentor) {
  //     alert(`Maximum points per mentor is ${maxPointsPerMentor}. Please reduce points for mentors that exceed this limit.`);
  //     return;
  //   }
  //   
  //   // Enforce total points
  //   const totalPoints = mentorsWithPoints.reduce((sum, s) => sum + s.points, 0);
  //   if (totalPoints !== maxTotalPoints) {
  //     alert(`You must allocate exactly ${maxTotalPoints} points total across all ${maxMentorSelection} mentors. Currently allocated: ${totalPoints} points.`);
  //     return;
  //   }

  //   if (!learningGoals.trim()) {
  //     alert('Learning goals are required');
  //     return;
  //   }
  //   
  //   const wordCount = learningGoals.trim().split(/\s+/).filter(w => w.length > 0).length;
  //   if (wordCount > 300) {
  //     alert(`Learning goals must be 300 words or less (currently ${wordCount} words)`);
  //     return;
  //   }

  //   try {
  //     // Only submit mentors with points > 0
  //     await apiClient.submitMentorSelections(mentorsWithPoints, learningGoals);
  //     // Redirect to selected mentors page
  //     navigate('/selected-mentors');
  //   } catch (error: any) {
  //     alert(`Error: ${error.message}`);
  //   }
  // };
  /* eslint-enable @typescript-eslint/no-unused-vars */

  if (loadError) {
    return (
      <Layout>
        <div className="container-responsive py-6">
          <Card className="border-l-4 border-l-amber-500 bg-amber-50/50 dark:bg-amber-950/20">
            <CardContent className="pt-6">
              <div className="flex flex-col sm:flex-row items-center justify-center gap-4 text-center sm:text-left">
                <AlertCircle className="h-10 w-10 text-amber-600 flex-shrink-0" />
                <div>
                  <p className="font-medium text-slate-900">{loadError}</p>
                  <p className="text-sm text-slate-600 mt-1">You can try again or refresh the page.</p>
                </div>
                <Button onClick={runLoadData} variant="outline" className="flex-shrink-0">
                  <RefreshCw className="h-4 w-4 mr-2" />
                  Try again
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </Layout>
    );
  }

  if (loading) {
    return (
      <Layout>
        <div className="space-y-6 container-responsive py-6 animate-fade-in">
          {/* Profile Card Skeleton */}
          <CardSkeleton className="h-48" />

          {/* Stats Skeleton */}
          <StatsSkeleton count={4} />

          {/* Program Card Skeleton */}
          <CardSkeleton className="h-64" />

          {/* Mentors Grid Skeleton */}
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

  if (!activeProgram) {
    return (
      <Layout>
        <Card className="border-l-4 border-l-destructive">
          <CardContent className="pt-6 text-center">
            <p className="text-muted-foreground">No active program available.</p>
          </CardContent>
        </Card>
      </Layout>
    );
  }

  if (!mentee) {
    return (
      <Layout>
        <Card className="border-l-4 border-l-primary">
          <CardHeader>
            <CardTitle>{activeProgram.title}</CardTitle>
            <CardDescription>{activeProgram.description}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-muted-foreground">
              Unable to load your enrollment data. If you are enrolled, please try refreshing the page.
            </p>
            <Button
              onClick={() => window.location.reload()}
              variant="outline"
              className="gap-2"
            >
              <RefreshCw className="w-4 h-4" />
              Refresh Page
            </Button>
          </CardContent>
        </Card>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="space-y-8 animate-fade-in">

        {/* Profile Completion - FORCED if status is ENROLLED */}
        {mentee.status === 'ENROLLED' && (
          <Card className="border-l-4 border-l-teal-500 shadow-xl card-hover bg-gradient-to-br from-teal-50/50 via-white to-sky-50/30 animate-slide-up stagger-1">
            <CardHeader className="pb-4">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 flex items-center justify-center shadow-lg shadow-teal-500/30 animate-scale-in">
                  <AlertCircle className="w-7 h-7 text-white" />
                </div>
                <div>
                  <CardTitle className="text-2xl font-bold text-slate-900 mb-1">Complete Your Profile</CardTitle>
                  <CardDescription className="text-slate-600 text-base">
                   <b style={{ color: 'red' }}>You must complete your profile before you can select mentors.</b> 
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-2.5">
                <Label htmlFor="skills-enroll" className="text-sm font-semibold text-slate-700">Skills *</Label>
                <Textarea
                  id="skills-enroll"
                  value={profileData.skills}
                  onChange={(e) => setProfileData({ ...profileData, skills: e.target.value })}
                  rows={4}
                  placeholder="Enter your skills and areas of expertise..."
                  required
                  className="input-focus"
                />
              </div>
              <div className="space-y-2.5">
                <Label htmlFor="about-enroll" className="text-sm font-semibold text-slate-700">About Me *</Label>
                <Textarea
                  id="about-enroll"
                  value={profileData.about_me}
                  onChange={(e) => setProfileData({ ...profileData, about_me: e.target.value })}
                  rows={5}
                  placeholder="Tell us about yourself, your background, and your goals..."
                  required
                  className="input-focus"
                />
              </div>
              <div className="space-y-2.5">
                <Label htmlFor="photo-enroll" className="text-sm font-semibold text-slate-700">Profile Photo <span className="text-red-500">*</span></Label>
                {/* Display existing photo if available (from mentee, mentee.user, or user default) */}
                {(() => {
                  const existingPhotoUrl = photoPreview ||
                    mentee?.profile_photo_url ||
                    mentee?.user?.profile_photo_url ||
                    user?.profile_photo_url ||
                    (mentee?.has_profile_photo ? apiClient.getMenteePhotoUrl(mentee.id) : null);

                  if (existingPhotoUrl) {
                    const photoSrc = photoPreview || existingPhotoUrl;
                    return (
                      <div className="mb-3 p-3 border border-slate-200 rounded-lg bg-slate-50 inline-block">
                        <p className="text-xs text-slate-600 mb-2">Current Photo:</p>
                        <img src={photoSrc} alt="Profile" className="w-32 h-32 object-cover rounded-lg border-2 border-slate-200 shadow-sm" />
                      </div>
                    );
                  }
                  return null;
                })()}
                <input
                  id="photo-enroll"
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoChange}
                  className="w-full px-4 py-2.5 border border-slate-200 rounded-lg bg-white text-sm file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-teal-50 file:text-teal-600 hover:file:bg-teal-100 transition-colors input-focus"
                />
                {photoPreview && (
                  <p className="mt-2 text-xs text-slate-600">New photo selected. Click "Complete Profile" to save.</p>
                )}
              </div>
              <Button
                onClick={handleCompleteProfile}
                className="gap-2 font-semibold shadow-lg shadow-teal-500/20 hover:shadow-xl transition-all"
                size="lg"
              >
                <CheckCircle className="w-4 h-4" />
                Complete Profile
              </Button>
            </CardContent>
          </Card>
        )}

        {/* Active Program Card */}
        {activeProgram && (
          <Card className="border-l-4 border-l-teal-500 shadow-xl shadow-teal-500/10 card-hover animate-slide-up stagger-1">
            <CardHeader className="pb-4">
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <div className="flex items-center gap-4 mb-2">
                    <div className="relative">
                      <div className="absolute inset-0 bg-teal-500 blur-lg opacity-20 rounded-xl"></div>
                      <div className="w-14 h-14 rounded-xl bg-gradient-to-br from-teal-600 to-emerald-500 flex items-center justify-center shadow-lg shadow-teal-500/30">
                        <Users className="w-7 h-7 text-white" />
                      </div>
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center justify-between">
                        <div>
                          <CardTitle className="text-3xl font-bold text-slate-900">{activeProgram.title}</CardTitle>
                        </div>
                        <Button
                          onClick={() => setIsProgramExpanded(!isProgramExpanded)}
                          variant="ghost"
                          size="sm"
                          className="gap-2 text-slate-600 hover:text-slate-900"
                        >
                          {isProgramExpanded ? (
                            <>
                              <ChevronUp className="w-4 h-4" />
                              Collapse
                            </>
                          ) : (
                            <>
                              <ChevronDown className="w-4 h-4" />
                              Expand
                            </>
                          )}
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
                <Badge variant="secondary" className="gap-1.5 px-4 py-2 font-semibold text-sm">
                  <Users className="w-4 h-4" />
                  Active
                </Badge>
              </div>
            </CardHeader>
            {isProgramExpanded && (
              <CardContent>
                {/* Start Date and Eligible Grades - First in expanded section */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6 pt-4 border-t border-slate-100">
                  <div className="flex items-start gap-4 p-5 rounded-xl bg-gradient-to-br from-teal-50 to-sky-50/50 border-2 border-teal-100 hover:shadow-md transition-all duration-300">
                    <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-teal-100 to-sky-100 flex items-center justify-center flex-shrink-0 shadow-md">
                      <Calendar className="w-6 h-6 text-teal-600" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-teal-700 uppercase tracking-wider mb-2">Start Date</p>
                      <p className="text-lg font-extrabold text-slate-900">{formatDate(activeProgram.start_date)}</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-4 p-5 rounded-xl bg-gradient-to-br from-purple-50 to-pink-50/50 border-2 border-purple-100 hover:shadow-md transition-all duration-300">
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

                {/* Program Description - Second in expanded section */}
                {activeProgram.description && (
                  <>
                    <div className="pt-6 border-t border-slate-200">
                      <div className="flex items-center gap-3 mb-4">
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-teal-600 to-emerald-500 flex items-center justify-center shadow-md">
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
                  </>
                )}

                {/* Program Configuration */}
                image.png                <div className="pt-6 border-t border-slate-200">
                  <h3 className="text-lg font-semibold text-slate-900 mb-4">Program Configuration</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="p-4 rounded-lg bg-gradient-to-br from-teal-50 to-sky-50 border border-teal-100">
                      <p className="text-xs font-semibold text-teal-600 uppercase tracking-wide mb-1">Token Points</p>
                      <p className="text-2xl font-bold text-slate-900">{activeProgram.token_points}</p>
                      <p className="text-xs text-slate-600 mt-1">Total points to allocate</p>
                    </div>
                    <div className="p-4 rounded-lg bg-gradient-to-br from-sky-50 to-blue-50 border border-sky-100">
                      <p className="text-xs font-semibold text-sky-600 uppercase tracking-wide mb-1">Max allocation per Mentor</p>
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
              </CardContent>
            )}
          </Card>
        )}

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
                    Update your mentee profile information
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>
            <div className="space-y-6 py-4">
              {/* Profile Information (Read-only) */}
              {mentee && mentee.user && (
                <div className="space-y-4 p-4 bg-slate-50 rounded-lg border border-slate-200">
                  <h3 className="text-lg font-semibold text-slate-900 mb-3">Profile Information</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="col-span-2 md:col-span-1">
                      <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Name</Label>
                      <p className="text-sm font-medium text-slate-900 mt-1">{formatName(mentee.user.name) || 'N/A'}</p>
                    </div>
                    <div>
                      <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Employee Code</Label>
                      <p className="text-sm font-medium text-slate-900 mt-1">{mentee.user.employee_code || 'N/A'}</p>
                    </div>
                    <div>
                      <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Email</Label>
                      <p className="text-sm font-medium text-slate-900 mt-1">{mentee.user.email || 'N/A'}</p>
                    </div>
                    <div>
                      <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Designation</Label>
                      <p className="text-sm font-medium text-slate-900 mt-1">{mentee.user.designation || 'N/A'}</p>
                    </div>
                    <div>
                      <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Department</Label>
                      <p className="text-sm font-medium text-slate-900 mt-1">{mentee.user.department || 'N/A'}</p>
                    </div>
                    <div>
                      <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Business Unit</Label>
                      <p className="text-sm font-medium text-slate-900 mt-1">{mentee.user.business_unit || 'N/A'}</p>
                    </div>
                    <div>
                      <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Location</Label>
                      <p className="text-sm font-medium text-slate-900 mt-1">{mentee.user.location || 'N/A'}</p>
                    </div>
                    <div>
                      <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Band</Label>
                      <p className="text-sm font-medium text-slate-900 mt-1">{mentee.user.band || 'N/A'}</p>
                    </div>
                    {mentee.user.essar_experience && (
                      <div>
                        <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Essar Experience (Years)</Label>
                        <p className="text-sm font-medium text-slate-900 mt-1">{mentee.user.essar_experience}</p>
                      </div>
                    )}
                    {mentee.program_title && (
                      <div>
                        <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Program</Label>
                        <p className="text-sm font-medium text-slate-900 mt-1">{mentee.program_title}</p>
                      </div>
                    )}
                    {mentee.status && (
                      <div>
                        <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Status</Label>
                        <p className="text-sm font-medium text-slate-900 mt-1">{mentee.status.replace('_', ' ')}</p>
                      </div>
                    )}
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
                  <Label htmlFor="photo-edit-modal" className="text-sm font-semibold text-slate-700">Profile Photo <span className="text-red-500">*</span></Label>
                  {photoPreview && (
                    <div className="mb-3">
                      <p className="text-xs font-medium text-slate-500 mb-1">Current photo (from profile)</p>
                      <div className="p-3 border border-slate-200 rounded-lg bg-slate-50 inline-block">
                        <img src={photoPreview} alt="Current profile" className="w-32 h-32 object-cover rounded-lg border-2 border-slate-200 shadow-sm" />
                      </div>
                    </div>
                  )}
                  <input
                    id="photo-edit-modal"
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoChange}
                    className="w-full px-4 py-2.5 border border-slate-200 rounded-lg bg-white text-sm file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-teal-50 file:text-teal-600 hover:file:bg-teal-100 transition-colors input-focus"
                  />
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
              >
                <Save className="w-4 h-4" />
                Save Changes
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Mentor Selection */}
        {
          (mentee.status === 'PROFILE_COMPLETE' || mentee.status === 'MENTOR_SELECTED' || mentee.status === 'PAIRED') && !showEditProfile && (
            <div className="space-y-6">
              {/* Submission Status Banner */}
              {(mentee.status === 'MENTOR_SELECTED' || mentee.status === 'PAIRED') && (
                <Card className="border-l-4 border-l-sky-500 mb-6">
                  <CardContent className="pt-6 pb-6">
                    <div className="flex items-center gap-3">
                      <div className="w-3 h-3 bg-sky-500 rounded-full animate-pulse flex-shrink-0"></div>
                      <p className="font-semibold text-sky-700">
                        <b style={{ color: 'red' }}>Selections have been submitted. Mentor assignment pending with HR. Editing is disabled.</b> 
                      </p>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* My Mentor Profile Card */}
              {((mentee.status === 'MENTOR_SELECTED' || mentee.status === 'PAIRED') && selections.length > 0) && (
                <div className="space-y-6">
                  {(() => {
                    console.log('Rendering selections:', selections);
                    console.log('Selections count:', selections.length);
                    return selections.map((selection, index) => {
                      const mentor = mentors.find(m => m.id === selection.mentor_id);
                      console.log(`Selection ${index}: mentor_id=${selection.mentor_id}, mentor found:`, !!mentor);
                      if (!mentor) {
                        console.warn(`Mentor not found for selection ${index}, mentor_id:`, selection.mentor_id);
                        return null;
                      }

                    return (
                      <Card key={selection.mentor_id} className="border-l-4 border-l-teal-500 shadow-xl bg-white overflow-hidden animate-slide-up">
                        <CardHeader className="bg-gradient-to-r from-teal-50 to-transparent pb-4 border-b border-slate-100">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-lg bg-teal-100 flex items-center justify-center text-teal-600 shadow-sm">
                              <User className="w-5 h-5" />
                            </div>
                            <div>
                              <CardTitle className="text-xl font-bold text-slate-900">
                                {mentee.status === 'PAIRED' ? 'My Assigned Mentor' : `My Mentor ${selections.length > 1 ? `#${index + 1}` : ''}`}
                              </CardTitle>
                              <CardDescription className="text-teal-700 font-medium">
                                {mentee.status === 'PAIRED' ? 'Assigned Mentor' : 'Selected Nominee'}
                              </CardDescription>
                            </div>
                          </div>
                        </CardHeader>
                        <CardContent className="pt-6">
                          {/* Pairing: Mentee + Mentor (when PAIRED) */}
                          {mentee.status === 'PAIRED' && (
                            <div className="mb-8 p-6 rounded-2xl bg-gradient-to-r from-teal-50 via-emerald-50/50 to-sky-50 border border-teal-100">
                              <p className="text-xs font-bold text-teal-700 uppercase tracking-wider text-center mb-5">Mentorship Pairing</p>
                              <div className="flex flex-col sm:flex-row items-center justify-center gap-6 sm:gap-8">
                                {/* Mentee (You) */}
                                <div className="flex flex-col items-center text-center min-w-[140px]">
                                  <div className="relative w-24 h-24 rounded-full border-4 border-white shadow-lg overflow-hidden bg-gradient-to-br from-sky-400 to-teal-500">
                                    {(() => {
                                      const menteeSelfPhotoSrc = mentee.profile_photo_url || mentee.user?.profile_photo_url || user?.profile_photo_url || (mentee.has_profile_photo ? apiClient.getMenteePhotoUrl(mentee.id) : null);
                                      return menteeSelfPhotoSrc ? (
                                        <img
                                          src={menteeSelfPhotoSrc}
                                          alt={formatName(mentee?.user?.name || user?.name) || 'You'}
                                          className="w-full h-full object-cover"
                                          onError={(e) => {
                                            e.currentTarget.style.display = 'none';
                                            e.currentTarget.nextElementSibling?.classList.remove('hidden');
                                          }}
                                        />
                                      ) : null;
                                    })()}
                                    <div className={cn(
                                      "absolute inset-0 w-full h-full flex items-center justify-center text-white font-bold text-2xl",
                                      (mentee?.profile_photo_url || mentee?.user?.profile_photo_url || user?.profile_photo_url || mentee?.has_profile_photo) ? "hidden" : ""
                                    )}>
                                      {(formatName(mentee?.user?.name || user?.name) || 'M').charAt(0).toUpperCase()}
                                    </div>
                                  </div>
                                  <p className="text-xs font-bold text-slate-500 uppercase mt-2">Mentee</p>
                                  <p className="text-sm font-bold text-slate-900 mt-0.5">{formatName(mentee?.user?.name || user?.name) || 'You'}</p>
                                  {(mentee?.user?.designation || user?.designation) && (
                                    <p className="text-xs text-slate-600 mt-0.5">{mentee?.user?.designation || user?.designation}</p>
                                  )}
                                  {(mentee?.user?.department || mentee?.user?.business_unit) && (
                                    <p className="text-[10px] text-slate-500 mt-0.5">{[mentee?.user?.department, mentee?.user?.business_unit].filter(Boolean).join(' • ')}</p>
                                  )}
                                </div>

                                {/* Connector */}
                                <div className="flex items-center gap-2 text-teal-600">
                                  <div className="w-8 h-0.5 bg-teal-300 rounded sm:w-12" />
                                  <UserPlus className="w-6 h-6 flex-shrink-0" />
                                  <div className="w-8 h-0.5 bg-teal-300 rounded sm:w-12" />
                                </div>

                                {/* Mentor */}
                                <div className="flex flex-col items-center text-center min-w-[140px]">
                                  <div className="relative w-24 h-24 rounded-full border-4 border-white shadow-lg overflow-hidden bg-gradient-to-br from-teal-500 to-emerald-600">
                                    {(mentor.profile_photo_url || mentor.user?.profile_photo_url || mentor.has_profile_photo) && (
                                      <img
                                        src={mentor.profile_photo_url || mentor.user?.profile_photo_url || apiClient.getMentorPhotoUrl(mentor.id)}
                                        alt={mentor.user.name}
                                        className="w-full h-full object-cover"
                                        onError={(e) => {
                                          e.currentTarget.style.display = 'none';
                                          e.currentTarget.nextElementSibling?.classList.remove('hidden');
                                        }}
                                      />
                                    )}
                                    <div className={cn(
                                      "absolute inset-0 w-full h-full flex items-center justify-center text-white font-bold text-2xl",
                                      (mentor.profile_photo_url || mentor.user?.profile_photo_url || mentor.has_profile_photo) ? "hidden" : ""
                                    )}>
                                      {formatName(mentor.user.name).charAt(0).toUpperCase() || 'M'}
                                    </div>
                                  </div>
                                  <p className="text-xs font-bold text-slate-500 uppercase mt-2">Mentor</p>
                                  <p className="text-sm font-bold text-slate-900 mt-0.5">{formatName(mentor.user.name)}</p>
                                  <p className="text-xs text-teal-600 mt-0.5">{mentor.user.designation || 'Mentor'}</p>
                                  {(mentor.user.department || mentor.user.business_unit) && (
                                    <p className="text-[10px] text-slate-500 mt-0.5">{[mentor.user.department, mentor.user.business_unit].filter(Boolean).join(' • ')}</p>
                                  )}
                                </div>
                              </div>
                              {(selection.points_allocated > 0 || selection.learning_goals) && (
                                <div className="mt-5 pt-5 border-t border-teal-100 flex flex-wrap items-center justify-center gap-4 text-center">
                                  {selection.points_allocated > 0 && (
                                    <div className="px-4 py-2 rounded-xl bg-white/80 border border-teal-100">
                                      <p className="text-[10px] font-bold text-slate-500 uppercase">Points Allocated</p>
                                      <p className="text-lg font-bold text-teal-700">{selection.points_allocated}</p>
                                    </div>
                                  )}
                                  {selection.learning_goals && (
                                    <div className="px-4 py-2 rounded-xl bg-white/80 border border-teal-100 max-w-xs">
                                      <p className="text-[10px] font-bold text-slate-500 uppercase">Learning Goals</p>
                                      <p className="text-xs text-slate-700 line-clamp-2">{selection.learning_goals}</p>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          )}

                          <div className="flex flex-col md:flex-row gap-8">
                            {/* Left Column: Mentor Photo & Contact */}
                            <div className="w-full md:w-1/4 flex flex-col items-center space-y-4">
                              <div className="relative w-40 h-40 rounded-full border-4 border-white shadow-lg overflow-hidden bg-gradient-to-br from-teal-500 to-emerald-600">
                                {(mentor.profile_photo_url || mentor.user?.profile_photo_url || mentor.has_profile_photo) && (
                                  <img
                                    src={mentor.profile_photo_url || mentor.user?.profile_photo_url || apiClient.getMentorPhotoUrl(mentor.id)}
                                    alt={mentor.user.name}
                                    className="w-full h-full object-cover"
                                    onError={(e) => {
                                      e.currentTarget.style.display = 'none';
                                      e.currentTarget.nextElementSibling?.classList.remove('hidden');
                                    }}
                                  />
                                )}
                                <div className={cn(
                                  "absolute inset-0 w-full h-full flex items-center justify-center",
                                  (mentor.profile_photo_url || mentor.user?.profile_photo_url || mentor.has_profile_photo) ? "hidden" : ""
                                )}>
                                  <span className="text-5xl font-bold text-white">
                                    {formatName(mentor.user.name).charAt(0).toUpperCase() || 'M'}
                                  </span>
                                </div>
                              </div>

                              <div className="text-center">
                                <h3 className="text-xl font-bold text-slate-900">{formatName(mentor.user.name)}</h3>
                                <p className="text-teal-600 font-medium text-sm mt-1">{mentor.user.designation || 'Mentor'}</p>
                              </div>

                              {mentor.linkedin_url && (
                                <a
                                  href={mentor.linkedin_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-2 px-4 py-2 bg-[#0077b5] text-white rounded-full text-sm font-semibold hover:bg-[#006396] transition-colors shadow-sm"
                                >
                                  <Linkedin className="w-4 h-4" />
                                  LinkedIn Profile
                                </a>
                              )}
                            </div>

                            {/* Right Column: Details */}
                            <div className="w-full md:w-3/4 space-y-6">
                              {/* Quick Stats Grid */}
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                                {(mentor.user.location || mentor.location) && (
                                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-100 flex items-center gap-3">
                                    <div className="w-10 h-10 rounded-full bg-white flex items-center justify-center shadow-sm text-slate-500">
                                      <MapPin className="w-5 h-5" />
                                    </div>
                                    <div>
                                      <p className="text-xs font-bold text-slate-500 uppercase">Location</p>
                                      <p className="font-semibold text-slate-900 line-clamp-1">{mentor.user.location || mentor.location || 'N/A'}</p>
                                    </div>
                                  </div>
                                )}

                                {(mentor.user.qualifications || mentor.qualifications) && (
                                  <div className="p-3 rounded-lg bg-sky-50 border border-sky-100 flex items-center gap-3">
                                    <div className="w-10 h-10 rounded-full bg-white flex items-center justify-center shadow-sm text-sky-600">
                                      <GraduationCap className="w-5 h-5" />
                                    </div>
                                    <div>
                                      <p className="text-xs font-bold text-sky-600 uppercase">Qualification</p>
                                      <p className="font-semibold text-slate-900 line-clamp-1">{mentor.user.qualifications || mentor.qualifications || 'N/A'}</p>
                                    </div>
                                  </div>
                                )}
                              </div>

                              {/* About Mentor */}
                              {mentor.skills && (
                                <div className="space-y-3">
                                  <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
                                    <User className="w-5 h-5 text-teal-600" />
                                    <h4 className="text-lg font-bold text-slate-900">About Mentor</h4>
                                  </div>
                                  <div className="prose prose-slate max-w-none">
                                    <p className="text-slate-600 leading-relaxed whitespace-pre-line">{mentor.skills}</p>
                                  </div>
                                </div>
                              )}
                              {/* Trivia */}
                              {mentor.major_achievements && (
                                <div className="space-y-3">
                                  <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
                                    <Trophy className="w-5 h-5 text-amber-600" />
                                    <h4 className="text-lg font-bold text-slate-900">Trivia</h4>
                                  </div>
                                  <div className="prose prose-slate max-w-none">
                                    <p className="text-slate-600 leading-relaxed whitespace-pre-line">{mentor.major_achievements}</p>
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })})()}
                </div>
              )}
            </div>
          )
        }

        {/* Mentor Selection Sections - Only show when published mentors are available AND selection is enabled */}
        {mentee.status === 'PROFILE_COMPLETE' && mentors.length > 0 && activeProgram?.mentor_selection_enabled !== false && (
          <div>
            {/* Points Allocation Dashboard - Only show if profile is complete and not yet submitted */}
              <Card className="border-l-4 border-l-teal-500 shadow-lg bg-gradient-to-br from-teal-50/30 via-white to-sky-50/30 mb-6">
                  <CardHeader className="pb-3">
                    <div className="flex items-center gap-3">
                      <div className="relative">
                        <div className="absolute inset-0 bg-teal-500 blur-md opacity-20 rounded-xl"></div>
                        <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-teal-600 to-emerald-500 flex items-center justify-center shadow-md shadow-teal-500/30">
                          <Target className="w-6 h-6 text-white" />
                        </div>
                      </div>
                      <div>
                        <CardTitle className="text-xl font-bold text-slate-900">Points Allocation</CardTitle>
                        <CardDescription className="text-slate-600 text-sm">Manage your mentor selections and point distribution</CardDescription>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      {/* Total Points Card */}
                      <div className="p-4 rounded-xl bg-gradient-to-br from-teal-50 to-sky-50 border border-teal-200 shadow-sm hover:shadow-md transition-shadow">
                        <div className="flex items-center justify-between mb-3">
                          <p className="text-xs font-bold text-teal-700 uppercase tracking-wider">Total Points</p>
                          <div className="w-8 h-8 rounded-lg bg-teal-100 flex items-center justify-center">
                            <Target className="w-4 h-4 text-teal-600" />
                          </div>
                        </div>
                        <div className="flex items-baseline gap-2">
                          <span className="text-3xl font-extrabold text-teal-700">
                            {activeProgram?.token_points || 0}
                          </span>
                          <span className="text-sm font-semibold text-teal-600">points</span>
                        </div>
                        <p className="text-xs text-slate-600 mt-2">Available for allocation</p>
                      </div>

                      {/* Allocated Points Card */}
                      <div className="p-4 rounded-xl bg-gradient-to-br from-green-50 to-emerald-50 border border-green-200 shadow-sm hover:shadow-md transition-shadow">
                        <div className="flex items-center justify-between mb-3">
                          <p className="text-xs font-bold text-green-700 uppercase tracking-wider">Allocated</p>
                          <div className="w-8 h-8 rounded-lg bg-green-100 flex items-center justify-center">
                            <CheckCircle className="w-4 h-4 text-green-600" />
                          </div>
                        </div>
                        <div className="flex items-baseline gap-2">
                          <span className="text-3xl font-extrabold text-green-900">
                            {selections.reduce((sum, s) => sum + s.points, 0)}
                          </span>
                          <span className="text-sm font-semibold text-green-600">points</span>
                        </div>
                        <p className="text-xs text-slate-600 mt-2">
                          {selections.filter(s => s.points > 0).length} mentor{selections.filter(s => s.points > 0).length !== 1 ? 's' : ''} selected
                        </p>
                      </div>

                      {/* Remaining Points Card */}
                      <div className="p-4 rounded-xl bg-gradient-to-br from-sky-50 to-teal-50 border border-sky-200 shadow-sm hover:shadow-md transition-shadow">
                        <div className="flex items-center justify-between mb-3">
                          <p className="text-xs font-bold text-sky-700 uppercase tracking-wider">Remaining</p>
                          <div className="w-8 h-8 rounded-lg bg-sky-100 flex items-center justify-center">
                            <Target className="w-4 h-4 text-sky-600" />
                          </div>
                        </div>
                        <div className="flex items-baseline gap-2">
                          <span className="text-3xl font-extrabold text-sky-900">
                            {activeProgram ? activeProgram.token_points - selections.reduce((sum, s) => sum + s.points, 0) : 0}
                          </span>
                          <span className="text-sm font-semibold text-sky-600">points</span>
                        </div>
                        <div className="mt-2 w-full h-2 bg-sky-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-sky-400 to-teal-500 rounded-full transition-all duration-500 ease-out"
                            style={{
                              width: `${activeProgram && activeProgram.token_points > 0
                                ? ((activeProgram.token_points - selections.reduce((sum, s) => sum + s.points, 0)) / activeProgram.token_points) * 100
                                : 0}%`
                            }}
                          ></div>
                        </div>
                      </div>
                    </div>

                    {/* Allocation Rules */}
                    <div className="mt-4 pt-4 border-t border-slate-200">
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div className="flex items-start gap-2 p-2.5 bg-slate-50 rounded-lg border border-slate-200">
                          <div className="w-5 h-5 rounded bg-teal-100 flex items-center justify-center flex-shrink-0 mt-0.5">
                            <span className="text-xs font-bold text-teal-600">1</span>
                          </div>
                          <div>
                            <p className="text-xs font-semibold text-slate-900">Select Mentors</p>
                            <p className="text-xs text-slate-600 mt-0.5">Choose minimum 2 and maximum {activeProgram?.max_mentor_selection || 0} mentors</p>
                          </div>
                        </div>
                        <div className="flex items-start gap-2 p-2.5 bg-slate-50 rounded-lg border border-slate-200">
                          <div className="w-5 h-5 rounded bg-sky-100 flex items-center justify-center flex-shrink-0 mt-0.5">
                            <span className="text-xs font-bold text-sky-600">2</span>
                          </div>
                          <div>
                            <p className="text-xs font-semibold text-slate-900">Allocate Points</p>
                            <p className="text-xs text-slate-600 mt-0.5">Max {activeProgram?.max_points_per_mentor || 0} points per mentor</p>
                          </div>
                        </div>
                        <div className="flex items-start gap-2 p-2.5 bg-slate-50 rounded-lg border border-slate-200">
                          <div className="w-5 h-5 rounded bg-purple-100 flex items-center justify-center flex-shrink-0 mt-0.5">
                            <span className="text-xs font-bold text-purple-600">3</span>
                          </div>
                          <div>
                            <p className="text-xs font-semibold text-slate-900">Submit Selection</p>
                            <p className="text-xs text-slate-600 mt-0.5">Total can be up to {activeProgram?.token_points || 0} points</p>
                          </div>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
          </div>
        )}

        {/* Available Mentors Directory - Show when mentors are available (regardless of selection enabled status) */}
        {mentee.status === 'PROFILE_COMPLETE' && mentors.length > 0 && (
          <Card className="shadow-xl card-hover animate-slide-up stagger-3 mb-6">
            <CardHeader className="pb-4">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-xl bg-gradient-to-br from-teal-600 via-emerald-500 to-sky-500 flex items-center justify-center shadow-lg shadow-teal-500/30">
                  <Users className="w-7 h-7 text-white" />
                </div>
                <div>
                  <CardTitle className="text-2xl font-bold text-slate-900 mb-1">
                    Available Mentors
                  </CardTitle>
                  <CardDescription className="text-slate-600 text-base">
                    {activeProgram?.mentor_selection_enabled === false 
                      ? 'Browse through the available mentors and view their profiles. Selection will be enabled soon.'
                      : 'Browse through the available mentors and view their profiles, skills, and achievements'}
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="pb-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 py-4">
                {mentors.map((mentor) => {
                  return (
                    <div key={mentor.id} className="relative flex flex-col gap-3 group">
                      {/* Flip Container - Fixed Height */}
                      <div className="relative h-[320px] w-full perspective-1000">
                        <div className="relative h-full w-full preserve-3d transition-all duration-500 ease-in-out group-hover:[transform:rotateY(180deg)]">
                          {/* Front Face */}
                          <div className="absolute inset-0 h-full w-full backface-hidden bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                            <div className="flex flex-col h-full items-center pt-6 px-4 pb-6">
                              {/* Avatar - No internal transform on hover to avoid glitch */}
                              <div className="flex justify-center mb-3 flex-shrink-0">
                                {(mentor.profile_photo_url || mentor.user?.profile_photo_url || mentor.has_profile_photo) ? (
                                  <div className="relative w-24 h-24 rounded-full border-[3px] border-white shadow-sm overflow-hidden group-hover:shadow-md transition-shadow">
                                    <img
                                      src={mentor.profile_photo_url || mentor.user?.profile_photo_url || apiClient.getMentorPhotoUrl(mentor.id)}
                                      alt={mentor.user.name}
                                      className="w-full h-full object-cover"
                                      loading="lazy"
                                      onError={(e) => {
                                        e.currentTarget.style.display = 'none';
                                        e.currentTarget.parentElement?.classList.add('hidden');
                                      }}
                                    />
                                  </div>
                                ) : (
                                  <div className="relative w-24 h-24 rounded-full bg-gradient-to-br from-teal-600 to-emerald-500 border-[3px] border-white flex items-center justify-center shadow-sm">
                                    <span className="text-3xl font-bold text-white drop-shadow-sm">
                                      {formatName(mentor.user.name).charAt(0).toUpperCase()}
                                    </span>
                                  </div>
                                )}
                              </div>

                              {/* Name & Title */}
                              <div className="text-center w-full mb-2">
                                <h3 className="text-lg font-bold text-slate-900 mb-1 truncate px-1">
                                  {formatName(mentor.user.name)}
                                </h3>
                                <div className="flex items-center justify-center gap-1.5 text-xs font-medium text-slate-600 mb-1">
                                  <Briefcase className="w-3.5 h-3.5 text-teal-600" />
                                  <span className="truncate max-w-[150px]">{mentor.user.designation || 'Mentor'}</span>
                                </div>
                                <div className="flex items-center justify-center gap-1.5 text-xs text-slate-500">
                                  <Building2 className="w-3.5 h-3.5 text-sky-600" />
                                  <span className="truncate max-w-[150px]">{mentor.user.department || 'Department'}</span>
                                </div>
                              </div>

                              {/* About Mentor - short preview */}
                              {mentor.skills && (
                                <div className="w-full mt-3 p-2.5 bg-teal-50/50 rounded-lg border border-teal-100 relative">
                                  <p className="text-[10px] font-bold text-teal-600 uppercase mb-0.5">About Mentor</p>
                                  <p className="text-xs text-slate-600 leading-relaxed text-center px-1 font-medium">
                                    {mentor.skills.length > 100 ? `${mentor.skills.substring(0, 100)}...` : mentor.skills}
                                  </p>
                                </div>
                              )}
                              {/* Trivia - short preview when available */}
                              {mentor.major_achievements && (
                                <div className="w-full mt-2 p-2.5 bg-amber-50/50 rounded-lg border border-amber-100 relative">
                                  <p className="text-[10px] font-bold text-amber-700 uppercase mb-0.5">Trivia</p>
                                  <p className="text-xs text-slate-600 leading-relaxed text-center px-1 font-medium line-clamp-2">
                                    {mentor.major_achievements.length > 80 ? `${mentor.major_achievements.substring(0, 80)}...` : mentor.major_achievements}
                                  </p>
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Back Face - Additional mentor info on hover */}
                          <div className="absolute inset-0 h-full w-full backface-hidden bg-white rounded-xl border border-slate-200 shadow-sm overflow-y-auto [transform:rotateY(180deg)]">
                            <div className="flex flex-col h-full items-center text-center p-4">
                              {/* Photo or initial */}
                              <div className="flex-shrink-0 mb-2">
                                {(mentor.profile_photo_url || mentor.user?.profile_photo_url || mentor.has_profile_photo) ? (
                                  <div className="w-14 h-14 rounded-full border-2 border-white shadow-sm overflow-hidden mx-auto">
                                    <img
                                      src={mentor.profile_photo_url || mentor.user?.profile_photo_url || apiClient.getMentorPhotoUrl(mentor.id)}
                                      alt={mentor.user.name}
                                      className="w-full h-full object-cover"
                                      onError={(e) => {
                                        e.currentTarget.style.display = 'none';
                                        e.currentTarget.nextElementSibling?.classList.remove('hidden');
                                      }}
                                    />
                                    <div className="hidden w-14 h-14 rounded-full bg-gradient-to-br from-teal-500 to-emerald-600 flex items-center justify-center">
                                      <span className="text-xl font-bold text-white">{formatName(mentor.user.name).charAt(0).toUpperCase()}</span>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="w-14 h-14 rounded-full bg-gradient-to-br from-teal-500 to-emerald-600 flex items-center justify-center mx-auto shadow-inner">
                                    <span className="text-xl font-bold text-white">{formatName(mentor.user.name).charAt(0).toUpperCase()}</span>
                                  </div>
                                )}
                              </div>
                              <h3 className="text-base font-bold text-slate-900 truncate w-full px-1">{formatName(mentor.user.name)}</h3>

                              {/* Designation & Department */}
                              <div className="w-full space-y-1.5 mt-2">
                                {mentor.user.designation && (
                                  <div className="bg-slate-50 px-2.5 py-1.5 rounded border border-slate-100">
                                    <span className="text-[10px] font-bold text-teal-600 uppercase block">Designation</span>
                                    <span className="text-xs font-medium text-slate-700 truncate block flex items-center justify-center gap-1">
                                      <Briefcase className="w-3 h-3 text-teal-500 flex-shrink-0" />
                                      {mentor.user.designation}
                                    </span>
                                  </div>
                                )}
                                {mentor.user.department && (
                                  <div className="flex items-center justify-center gap-1 text-xs text-slate-600">
                                    <Building2 className="w-3 h-3 text-sky-500 flex-shrink-0" />
                                    <span className="truncate">{mentor.user.department}</span>
                                  </div>
                                )}
                                {(mentor.user.location || mentor.location) && (
                                  <div className="flex items-center justify-center gap-1 text-xs text-slate-500">
                                    <MapPin className="w-3 h-3 text-slate-400 flex-shrink-0" />
                                    <span className="truncate">{mentor.user.location || mentor.location}</span>
                                  </div>
                                )}
                              </div>

                              {/* About Mentor */}
                              {mentor.skills && (
                                <div className="w-full mt-2 p-2 bg-teal-50/50 rounded border border-teal-100 text-left">
                                  <p className="text-[10px] font-bold text-teal-600 uppercase mb-0.5">About Mentor</p>
                                  <p className="text-[11px] text-slate-600 leading-snug line-clamp-3">
                                    {mentor.skills.length > 120 ? `${mentor.skills.substring(0, 120)}...` : mentor.skills}
                                  </p>
                                </div>
                              )}

                              {/* Trivia / Key achievement */}
                              {mentor.major_achievements && (
                                <div className="w-full mt-1.5 p-2 bg-amber-50/50 rounded border border-amber-100 text-left">
                                  <p className="text-[10px] font-bold text-amber-700 uppercase mb-0.5">Trivia</p>
                                  <p className="text-[11px] text-slate-600 leading-snug line-clamp-2">
                                    {mentor.major_achievements.length > 80 ? `${mentor.major_achievements.substring(0, 80)}...` : mentor.major_achievements}
                                  </p>
                                </div>
                              )}

                              {/* LinkedIn */}
                              {mentor.linkedin_url && (
                                <a
                                  href={mentor.linkedin_url.startsWith('http') ? mentor.linkedin_url : `https://${mentor.linkedin_url}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 mt-2 text-[11px] text-sky-600 hover:text-sky-700 font-medium"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <Linkedin className="w-3.5 h-3.5" />
                                  LinkedIn
                                </a>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Action Buttons - Separate, Outside Flip Container */}
                      <div className="w-full pt-1 flex flex-col gap-2 z-10">
                        {mentee.status === 'PROFILE_COMPLETE' && activeProgram?.mentor_selection_enabled !== false && (
                          <Button
                            type="button"
                            size="sm"
                            onClick={(e) => {
                              e.preventDefault();
                              setSelectedMentorForAllocation(mentor);
                              setAllocationPoints('0');
                              setAllocationLearningGoals('');
                            }}
                            className="w-full bg-gradient-to-r from-teal-500 to-emerald-600 text-white hover:opacity-90 shadow-sm active:scale-95 transition-all text-xs font-semibold h-9"
                          >
                            <UserPlus className="w-3.5 h-3.5 mr-1.5" />
                            Select & Allocate
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={(e) => {
                            e.preventDefault();
                            setSelectedMentor(mentor);
                            setShowMentorDetail(true);
                          }}
                          className="w-full border-teal-200 text-teal-600 hover:bg-teal-50 hover:text-teal-700 active:scale-95 transition-all text-xs font-semibold h-9 bg-white shadow-sm"
                        >
                          <Eye className="w-3.5 h-3.5 mr-1.5" />
                          View Full Profile
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        )}

              {/* Find Your Mentor Section */}
              {activeProgram?.mentor_selection_enabled !== false && mentee.status !== 'MENTOR_SELECTED' && mentee.status !== 'PAIRED' && (
                <Card className="border-l-4 border-l-teal-500 shadow-lg bg-gradient-to-br from-teal-50/30 via-white to-sky-50/30">
                  <CardHeader className="pb-3">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 flex items-center justify-center shadow-md shadow-teal-500/30">
                    <Search className="w-6 h-6 text-white" />
                  </div>
                  <div>
                    <CardTitle className="text-xl font-bold text-slate-900">Find Your Mentor</CardTitle>
                    <CardDescription className="text-slate-600 text-sm">Search and nominate mentors by email</CardDescription>
                  </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-6">
                {/* Search Section - email only */}
                <div className="space-y-4">
                  <div className="flex gap-2">
                    <input
                      type="email"
                      value={searchValue}
                      onChange={(e) => setSearchValue(e.target.value)}
                      onKeyPress={(e) => e.key === 'Enter' && handleSearchEmployee()}
                      placeholder="Enter email address"
                      className="flex-1 px-4 py-2.5 border border-slate-200 rounded-lg bg-white text-sm input-focus"
                    />
                    <Button
                      onClick={handleSearchEmployee}
                      disabled={searching || !searchValue.trim()}
                      className="gap-2"
                    >
                      <Search className="w-4 h-4" />
                      {searching ? 'Searching...' : 'Search'}
                    </Button>
                  </div>

                  {/* Search Result */}
                  {searchResult && (
                    <Card className="border-2 border-teal-200 bg-teal-50/50">
                      <CardContent className="pt-6">
                        <div className="space-y-4">
                          <div className="flex items-center justify-between">
                            <h4 className="text-lg font-bold text-slate-900">Employee Found</h4>
                            <Badge variant="outline" className="bg-teal-100 text-teal-700 border-teal-300">
                              Available
                            </Badge>
                          </div>

                          <div className="grid grid-cols-2 gap-4">
                            <div>
                              <Label className="text-xs font-semibold text-slate-500 uppercase">Name</Label>
                              <p className="text-sm font-semibold text-slate-900 mt-1">{searchResult.name}</p>
                            </div>
                            <div>
                              <Label className="text-xs font-semibold text-slate-500 uppercase">Employee Code</Label>
                              <p className="text-sm font-semibold text-slate-900 mt-1">{searchResult.employee_code}</p>
                            </div>
                            <div>
                              <Label className="text-xs font-semibold text-slate-500 uppercase">Designation</Label>
                              <p className="text-sm font-semibold text-slate-900 mt-1">{searchResult.designation || 'N/A'}</p>
                            </div>
                            <div>
                              <Label className="text-xs font-semibold text-slate-500 uppercase">Department</Label>
                              <p className="text-sm font-semibold text-slate-900 mt-1">{searchResult.department || 'N/A'}</p>
                            </div>
                            <div className="col-span-2">
                              <Label className="text-xs font-semibold text-slate-500 uppercase">Business Unit</Label>
                              <p className="text-sm font-semibold text-slate-900 mt-1">{searchResult.business_unit || 'N/A'}</p>
                            </div>
                          </div>

                          {/* Nomination Form */}
                          {searchResult && (
                            <div className="space-y-4 pt-4 border-t border-teal-200">
                              <div>
                                <Label htmlFor="nominate-points" className="text-sm font-semibold text-slate-700">
                                  Allocate Points *
                                </Label>
                                <div className="mt-3 space-y-3">
                                  <div className="flex items-center justify-between mb-2">
                                    <span className="text-2xl font-bold text-teal-600">
                                      {nominatePoints || 0}
                                    </span>
                                    <span className="text-xs text-slate-500">
                                      Max: {(() => {
                                        const totalAllocated = pendingSelections.reduce((sum, s) => sum + s.points, 0);
                                        const remaining = (activeProgram?.token_points || 100) - totalAllocated;
                                        return Math.min(
                                          activeProgram?.max_points_per_mentor || 100,
                                          remaining
                                        );
                                      })()}
                                    </span>
                                  </div>
                                  <div className="relative">
                                    <input
                                      id="nominate-points"
                                      type="range"
                                      min="0"
                                      max={(() => {
                                        const totalAllocated = pendingSelections.reduce((sum, s) => sum + s.points, 0);
                                        const remaining = (activeProgram?.token_points || 100) - totalAllocated;
                                        return Math.min(
                                          activeProgram?.max_points_per_mentor || 100,
                                          remaining
                                        );
                                      })()}
                                      value={nominatePoints || 0}
                                      onChange={(e) => setNominatePoints(e.target.value)}
                                      step="10"
                                      className="w-full h-3 bg-slate-200 rounded-lg appearance-none cursor-pointer"
                                      style={{
                                        background: (() => {
                                          const totalAllocated = pendingSelections.reduce((sum, s) => sum + s.points, 0);
                                          const remaining = (activeProgram?.token_points || 100) - totalAllocated;
                                          const maxVal = Math.min(
                                            activeProgram?.max_points_per_mentor || 100,
                                            remaining
                                          ) || 100;
                                          const currentVal = parseInt(nominatePoints || '0') || 0;
                                          const percentage = maxVal > 0 ? (currentVal / maxVal) * 100 : 0;
                                          return `linear-gradient(to right, #0d9488 0%, #0d9488 ${percentage}%, #e2e8f0 ${percentage}%, #e2e8f0 100%)`;
                                        })()
                                      }}
                                    />
                                    <style>{`
                                    #nominate-points::-webkit-slider-thumb {
                                      appearance: none;
                                      width: 20px;
                                      height: 20px;
                                      border-radius: 50%;
                                      background: #0d9488;
                                      cursor: pointer;
                                      border: 3px solid white;
                                      box-shadow: 0 2px 4px rgba(0, 0, 0, 0.2), 0 0 0 2px #0d9488;
                                      transition: all 0.2s ease;
                                    }
                                    #nominate-points::-webkit-slider-thumb:hover {
                                      transform: scale(1.1);
                                      box-shadow: 0 4px 8px rgba(13, 148, 136, 0.4), 0 0 0 2px #0d9488;
                                    }
                                    #nominate-points::-moz-range-thumb {
                                      width: 20px;
                                      height: 20px;
                                      border-radius: 50%;
                                      background: #0d9488;
                                      cursor: pointer;
                                      border: 3px solid white;
                                      box-shadow: 0 2px 4px rgba(0, 0, 0, 0.2), 0 0 0 2px #0d9488;
                                      transition: all 0.2s ease;
                                    }
                                    #nominate-points::-moz-range-thumb:hover {
                                      transform: scale(1.1);
                                      box-shadow: 0 4px 8px rgba(13, 148, 136, 0.4), 0 0 0 2px #0d9488;
                                    }
                                  `}</style>
                                  </div>
                                  <div className="flex items-center justify-between text-xs text-slate-500">
                                    <span>0</span>
                                    <span>{(() => {
                                      const totalAllocated = pendingSelections.reduce((sum, s) => sum + s.points, 0);
                                      const remaining = (activeProgram?.token_points || 100) - totalAllocated;
                                      return Math.min(
                                        activeProgram?.max_points_per_mentor || 100,
                                        remaining
                                      );
                                    })()}</span>
                                  </div>
                                </div>
                                <p className="text-xs text-slate-500 mt-2">
                                  {(() => {
                                    const totalAllocated = pendingSelections.reduce((sum, s) => sum + s.points, 0);
                                    const remaining = (activeProgram?.token_points || 100) - totalAllocated;
                                    return `Remaining points: ${remaining} | Max allocation per mentor: ${activeProgram?.max_points_per_mentor || 100}`;
                                  })()}
                                </p>
                                {pendingSelections.length >= (activeProgram?.max_mentor_selection || 3) && (
                                  <p className="text-xs text-red-600 mt-1 font-semibold">
                                    You have reached the maximum number of mentor selections ({activeProgram?.max_mentor_selection || 3}).
                                  </p>
                                )}
                              </div>

                              <div>
                                <Label htmlFor="nominate-goals" className="text-sm font-semibold text-slate-700">
                                  Learning Goals * <span className="text-slate-500 font-normal">(max {LEARNING_GOALS_MAX_LENGTH} characters)</span>
                                </Label>
                                <Textarea
                                  id="nominate-goals"
                                  value={nominateLearningGoals}
                                  onChange={(e) => setNominateLearningGoals(e.target.value.slice(0, LEARNING_GOALS_MAX_LENGTH))}
                                  rows={3}
                                  maxLength={LEARNING_GOALS_MAX_LENGTH}
                                  placeholder="Enter your learning goals for this mentor..."
                                  className="mt-2 input-focus"
                                  required
                                />
                                <p className={cn("text-xs mt-1", nominateLearningGoals.length >= LEARNING_GOALS_MAX_LENGTH ? "text-amber-600 font-medium" : "text-slate-500")}>
                                  {nominateLearningGoals.length}/{LEARNING_GOALS_MAX_LENGTH}
                                </p>
                              </div>

                              {(() => {
                                const hasFindMyMentorSelection = pendingSelections.some(s => s.source === 'FIND_MY_MENTOR');
                                return (
                                  <div>
                                    {hasFindMyMentorSelection && (
                                      <div className="mb-3 p-3 bg-amber-50 border border-amber-200 rounded-lg">
                                        <p className="text-xs text-amber-800 font-semibold">
                                          Only one mentor can be nominated through "Find Your Mentor". Remove the existing nomination to add a different one.
                                        </p>
                                      </div>
                                    )}
                                    <Button
                                      onClick={handleNominateMentor}
                                      disabled={!nominatePoints || parseInt(nominatePoints) < 10 || !nominateLearningGoals.trim() || hasFindMyMentorSelection || pendingSelections.length >= (activeProgram?.max_mentor_selection || 3)}
                                      className="w-full gap-2 font-semibold"
                                    >
                                      <UserPlus className="w-4 h-4" />
                                      Nominate Mentor
                                    </Button>
                                  </div>
                                );
                              })()}
                            </div>
                          )}

                          {selectionSummary && selectionSummary.remaining_mentor_slots <= 0 && (
                            <div className="pt-4 border-t border-teal-200">
                              <p className="text-sm text-sky-600 font-semibold">
                                You have reached the maximum number of mentor selections ({selectionSummary.max_mentors}).
                              </p>
                            </div>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  )}
                </div>
              </CardContent>
                </Card>
              )}

              {/* Common Submit Section */}
              {activeProgram?.mentor_selection_enabled !== false && mentee.status !== 'MENTOR_SELECTED' && mentee.status !== 'PAIRED' && (
                <Card className="border-l-4 border-l-green-500 shadow-lg bg-gradient-to-br from-green-50/30 via-white to-emerald-50/30">
                  <CardHeader className="pb-3">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-green-600 to-emerald-600 flex items-center justify-center shadow-md shadow-green-500/30">
                    <CheckCircle className="w-6 h-6 text-white" />
                  </div>
                  <div>
                    <CardTitle className="text-xl font-bold text-slate-900">Submit Your Selections</CardTitle>
                    <CardDescription className="text-slate-600 text-sm">Review and submit all your mentor selections</CardDescription>
                  </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-6">
                {/* Warning Message */}
                <div className="bg-amber-50 border-l-4 border-amber-500 p-4 rounded-r-lg">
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

                {/* Submit Button */}
                <Button
                  onClick={handleSubmitAllSelections}
                  disabled={submitting || pendingSelections.length < 2}
                  className="w-full gap-2 font-semibold shadow-md hover:shadow-lg transition-all bg-gradient-to-r from-green-600 to-emerald-600 text-white h-12 text-base"
                  size="lg"
                >
                  {submitting ? (
                    <span className="flex items-center gap-2">
                      <RefreshCw className="w-5 h-5 animate-spin" />
                      Submitting...
                    </span>
                  ) : (
                    <span className="flex items-center gap-2">
                      <CheckCircle className="w-5 h-5" />
                      Submit All Selections
                    </span>
                  )}
                </Button>

                {/* Pending Selections Summary */}
                <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
                  <div className="grid grid-cols-2 gap-4 text-center mb-4">
                    <div>
                      <p className="text-xs font-semibold text-slate-500 uppercase">Selected Mentors</p>
                      <p className="text-lg font-bold text-slate-900">
                        {pendingSelections.length} / {activeProgram?.max_mentor_selection || 3}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-slate-500 uppercase">Total Points</p>
                      <p className="text-lg font-bold text-slate-900">
                        {pendingSelections.reduce((sum, s) => sum + s.points, 0)} / {activeProgram?.token_points || 100}
                      </p>
                    </div>
                  </div>
                  
                  {/* Pending Selections List */}
                  {pendingSelections.length > 0 && (
                    <div className="space-y-2 mt-4 pt-4 border-t border-slate-200">
                      <p className="text-xs font-semibold text-slate-600 mb-2">Pending Selections:</p>
                      {pendingSelections.map((selection, index) => {
                        const mentor = selection.mentor_id ? mentors.find(m => m.id === selection.mentor_id) : null;
                        const key = selection.mentor_id || selection.employee_code || `pending-${index}`;
                        const mentorName = selection.mentor_name || mentor?.user?.name || 'Unknown';
                        const hasPhoto = mentor && (mentor.profile_photo_url || mentor.user?.profile_photo_url || mentor.has_profile_photo);
                        const photoSrc = mentor ? (mentor.profile_photo_url || mentor.user?.profile_photo_url || (mentor.has_profile_photo ? apiClient.getMentorPhotoUrl(mentor.id) : null)) : null;
                        return (
                          <div key={key} className="flex items-center justify-between p-2 bg-white rounded border border-slate-200 gap-3">
                            <div className="relative w-9 h-9 rounded-full flex-shrink-0 overflow-hidden bg-teal-100 border border-slate-200">
                              {hasPhoto && photoSrc ? (
                                <img
                                  src={photoSrc}
                                  alt={formatName(mentorName)}
                                  className="w-full h-full object-cover"
                                  onError={(e) => {
                                    e.currentTarget.style.display = 'none';
                                    e.currentTarget.nextElementSibling?.classList.remove('hidden');
                                  }}
                                />
                              ) : null}
                              <div className={cn(
                                "absolute inset-0 w-full h-full flex items-center justify-center text-teal-700 font-semibold text-sm",
                                hasPhoto && photoSrc ? "hidden" : ""
                              )}>
                                {formatName(mentorName).charAt(0).toUpperCase() || 'M'}
                              </div>
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium text-slate-900 truncate">
                                {formatName(mentorName)}
                              </p>
                              <p className="text-xs text-slate-500">
                                {selection.points} points • {selection.source === 'FIND_MY_MENTOR' ? 'Find Your Mentor' : 'Available Mentors'}
                              </p>
                            </div>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setPendingSelections(pendingSelections.filter((_, i) => i !== index));
                              }}
                              className="text-red-600 hover:text-red-700 hover:bg-red-50"
                            >
                              <X className="w-4 h-4" />
                            </Button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </CardContent>
                </Card>
              )}

              {/* Informational Message - Show when mentor selection is disabled */}
              {mentee.status === 'PROFILE_COMPLETE' && activeProgram?.mentor_selection_enabled === false && (
                <Card className="border-l-4 border-l-amber-500 shadow-xl bg-gradient-to-br from-amber-50/50 via-white to-orange-50/30 animate-slide-up">
                  <CardHeader className="pb-4">
                    <div className="flex items-center gap-4">
                      <div className="w-14 h-14 rounded-xl bg-gradient-to-br from-amber-600 to-orange-500 flex items-center justify-center shadow-lg shadow-amber-500/30">
                        <Clock className="w-7 h-7 text-white" />
                      </div>
                      <div>
                        <CardTitle className="text-2xl font-bold text-slate-900 mb-1">
                          Mentor Selection Coming Soon
                        </CardTitle>
                        <CardDescription className="text-slate-600 text-base">
                          We're preparing for the mentor selection process
                        </CardDescription>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    <div className="bg-amber-50 border-l-4 border-amber-500 rounded-r-lg p-6">
                      <div className="flex items-start gap-4">
                        <div className="w-10 h-10 rounded-lg bg-amber-100 flex items-center justify-center flex-shrink-0">
                          <Clock className="w-5 h-5 text-amber-600" />
                        </div>
                        <div className="flex-1">
                          <h3 className="text-lg font-semibold text-amber-900 mb-2">
                            Important Information
                          </h3>
                          <p className="text-amber-800 leading-relaxed mb-3 text-base">
                            {activeProgram?.mentor_selection_start_message || import.meta.env.VITE_MENTOR_SELECTION_START_MESSAGE || 'We will initiate bidding at 11:00 AM sharp on 9th February. Watch this place for more information.'}
                          </p>
                          <div className="flex items-center gap-2 text-sm text-amber-700 mb-4">
                            <Info className="w-4 h-4" />
                            <span>Stay tuned for updates on mentor availability and selection timeline.</span>
                          </div>
                          <div className="flex items-center gap-3 pt-3 border-t border-amber-200">
                            <Button
                              onClick={() => {
                                loadData();
                              }}
                              variant="outline"
                              className="gap-2 border-amber-300 text-amber-700 hover:bg-amber-100 hover:text-amber-900"
                            >
                              <RefreshCw className="w-4 h-4" />
                              Refresh to Check Status
                            </Button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Welcome Message - Show when no published mentors are available */}
              {mentee.status === 'PROFILE_COMPLETE' && mentors.length === 0 && activeProgram?.mentor_selection_enabled !== false && (
                <Card className="border-l-4 border-l-teal-500 shadow-xl bg-gradient-to-br from-teal-50/50 via-white to-sky-50/30 animate-slide-up">
                  <CardHeader className="pb-4">
                    <div className="flex items-center gap-4">
                      <div className="w-14 h-14 rounded-xl bg-gradient-to-br from-teal-600 to-emerald-500 flex items-center justify-center shadow-lg shadow-teal-500/30">
                        <Sparkles className="w-7 h-7 text-white" />
                      </div>
                      <div>
                        <CardTitle className="text-2xl font-bold text-slate-900 mb-1">
                          Welcome!
                        </CardTitle>
                        <CardDescription className="text-slate-600 text-base">
                          We're getting ready for the mentor selection process
                        </CardDescription>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    <div className="bg-gradient-to-br from-teal-50 to-sky-50 rounded-lg p-6 border border-teal-100">
                      <div className="flex items-start gap-4">
                        <div className="w-10 h-10 rounded-lg bg-teal-100 flex items-center justify-center flex-shrink-0">
                          <User className="w-5 h-5 text-teal-600" />
                        </div>
                        <div className="flex-1">
                          <h3 className="text-lg font-semibold text-slate-900 mb-2">
                            Complete Your Profile
                          </h3>
                          <p className="text-slate-700 leading-relaxed">
                            Please ensure your profile is complete with your skills, about me, and profile photo. 
                            This will help mentors understand your background and goals when the selection process begins.
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="bg-amber-50 border-l-4 border-amber-500 rounded-r-lg p-6">
                      <div className="flex items-start gap-4">
                        <div className="w-10 h-10 rounded-lg bg-amber-100 flex items-center justify-center flex-shrink-0">
                          <Clock className="w-5 h-5 text-amber-600" />
                        </div>
                        <div className="flex-1">
                          <h3 className="text-lg font-semibold text-amber-900 mb-2">
                            Important Information
                          </h3>
                          <p className="text-amber-800 leading-relaxed mb-3">
                            {activeProgram?.mentor_selection_start_message || import.meta.env.VITE_MENTOR_SELECTION_START_MESSAGE || 'We will initiate bidding at 11:00 AM sharp on 9th February. Watch this place for more information.'}
                          </p>
                          <div className="flex items-center gap-2 text-sm text-amber-700">
                            <Info className="w-4 h-4" />
                            <span>Stay tuned for updates on mentor availability and selection timeline.</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )}

        {/* Status Display */}
        {mentee.status === 'MENTOR_SELECTED' && (
          <Card className="border-l-4 border-l-green-500 mb-6">
            <CardContent className="pt-6 pb-6">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-3 mb-2">
                    <div className="w-3 h-3 bg-green-500 rounded-full animate-pulse flex-shrink-0"></div>
                    <p className="font-semibold text-green-700">
                      Your mentor selections have been submitted and are being processed.
                    </p>
                  </div>
                  <p className="text-sm text-muted-foreground ml-6">
                    You will be notified once the matching process is complete.
                  </p>
                </div>
                <Button
                  onClick={() => navigate('/selected-mentors')}
                  variant="outline"
                  className="gap-2 w-full sm:w-auto flex-shrink-0"
                >
                  <Eye className="w-4 h-4" />
                  View Selected Mentors
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Mentor Detail Modal */}
        <Dialog open={showMentorDetail} onOpenChange={setShowMentorDetail}>
          <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-lg bg-gradient-to-br from-[#C40C0C] to-[#FF6500] flex items-center justify-center shadow-md">
                  <User className="w-6 h-6 text-white" />
                </div>
                <div>
                  <DialogTitle className="text-2xl font-bold text-slate-900">Mentor Profile</DialogTitle>
                  <DialogDescription className="text-slate-600 mt-1">
                    Complete mentor information and achievements
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>
            {selectedMentor && (
              <div className="space-y-6 py-4">
                {/* Mentor Header */}
                <div className="flex items-start gap-4 p-4 bg-gradient-to-br from-slate-50 to-slate-100 rounded-lg border border-slate-200">
                  <div className="relative flex-shrink-0 w-24 h-24 rounded-full border-3 border-white overflow-hidden bg-gradient-to-br from-[#C40C0C] to-[#FF6500] shadow-lg">
                    {(selectedMentor.profile_photo_url || selectedMentor.user?.profile_photo_url || selectedMentor.has_profile_photo) && (
                      <img
                        src={selectedMentor.profile_photo_url || selectedMentor.user?.profile_photo_url || apiClient.getMentorPhotoUrl(selectedMentor.id)}
                        alt={selectedMentor.user.name}
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                          e.currentTarget.nextElementSibling?.classList.remove('hidden');
                        }}
                      />
                    )}
                    <div className={cn(
                      "absolute inset-0 w-full h-full flex items-center justify-center",
                      (selectedMentor.profile_photo_url || selectedMentor.user?.profile_photo_url || selectedMentor.has_profile_photo) ? "hidden" : ""
                    )}>
                      <span className="text-4xl font-bold text-white">
                        {(selectedMentor.user.name || 'M').charAt(0).toUpperCase()}
                      </span>
                    </div>
                  </div>
                  <div className="flex-1">
                    <h3 className="text-2xl font-bold text-slate-900 mb-1">
                      {selectedMentor.user.name}
                    </h3>
                    <p className="text-base font-semibold text-slate-600 mb-1">
                      {selectedMentor.user.designation || 'Mentor'}
                    </p>
                    <p className="text-sm text-slate-500 mb-2">
                      {selectedMentor.user.department || 'Department'} • {selectedMentor.user.business_unit || 'Business Unit'}
                    </p>
                    {selectedMentor.user.location && (
                      <div className="flex items-center gap-1 text-xs text-slate-500">
                        <MapPin className="w-3.5 h-3.5 text-[#F6CE71]" />
                        <span>{selectedMentor.user.location}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Skills */}
                {selectedMentor.skills && (
                  <div className="space-y-2">
                    <h4 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                      <Target className="w-5 h-5 text-[#FF6500]" />
                      About Mentor
                    </h4>
                    <div className="p-4 bg-gradient-to-br from-orange-50 to-amber-50 rounded-lg border border-orange-100">
                      <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                        {selectedMentor.skills}
                      </p>
                    </div>
                  </div>
                )}

                {/* Trivia */}
                {selectedMentor.major_achievements && (
                  <div className="space-y-2">
                    <h4 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                      <Trophy className="w-5 h-5 text-amber-600" />
                      Trivia
                    </h4>
                    <div className="p-4 bg-gradient-to-br from-amber-50 to-orange-50 rounded-lg border border-amber-100">
                      <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                        {selectedMentor.major_achievements}
                      </p>
                    </div>
                  </div>
                )}

                {/* Additional Information */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 bg-slate-50 rounded-lg border border-slate-200">
                  {selectedMentor.qualifications && (
                    <div>
                      <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Qualifications</Label>
                      <p className="text-sm font-medium text-slate-900 mt-1">{selectedMentor.qualifications}</p>
                    </div>
                  )}
                  {selectedMentor.linkedin_url && (
                    <div>
                      <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">LinkedIn</Label>
                      <a
                        href={selectedMentor.linkedin_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm font-medium text-[#FF6500] hover:text-[#C40C0C] mt-1 block"
                      >
                        View Profile →
                      </a>
                    </div>
                  )}
                </div>
              </div>
            )}
            <DialogFooter>
              <Button
                onClick={() => {
                  setShowMentorDetail(false);
                  setSelectedMentor(null);
                }}
                variant="outline"
                className="gap-2"
              >
                <X className="w-4 h-4" />
                Close
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Allocate Points Modal for Available Mentors */}
        <Dialog open={selectedMentorForAllocation !== null} onOpenChange={(open) => !open && setSelectedMentorForAllocation(null)}>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-lg bg-gradient-to-br from-[#C40C0C] to-[#FF6500] flex items-center justify-center shadow-md">
                  <UserPlus className="w-6 h-6 text-white" />
                </div>
                <div>
                  <DialogTitle className="text-2xl font-bold text-slate-900">Allocate Points to Mentor</DialogTitle>
                  <DialogDescription className="text-slate-600 mt-1">
                    Select points and learning goals for {selectedMentorForAllocation?.user.name}
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>
            {selectedMentorForAllocation && (
              <div className="space-y-6 py-4">
                {/* Mentor Info */}
                <div className="flex items-start gap-4 p-4 bg-gradient-to-br from-slate-50 to-slate-100 rounded-lg border border-slate-200">
                  <div className="relative flex-shrink-0 w-20 h-20 rounded-full border-3 border-white overflow-hidden bg-gradient-to-br from-[#C40C0C] to-[#FF6500] shadow-lg">
                    {(selectedMentorForAllocation.profile_photo_url || selectedMentorForAllocation.user?.profile_photo_url || selectedMentorForAllocation.has_profile_photo) && (
                      <img
                        src={selectedMentorForAllocation.profile_photo_url || selectedMentorForAllocation.user?.profile_photo_url || apiClient.getMentorPhotoUrl(selectedMentorForAllocation.id)}
                        alt={selectedMentorForAllocation.user.name}
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                          e.currentTarget.nextElementSibling?.classList.remove('hidden');
                        }}
                      />
                    )}
                    <div className={cn(
                      "absolute inset-0 w-full h-full flex items-center justify-center",
                      (selectedMentorForAllocation.profile_photo_url || selectedMentorForAllocation.user?.profile_photo_url || selectedMentorForAllocation.has_profile_photo) ? "hidden" : ""
                    )}>
                      <span className="text-3xl font-bold text-white">
                        {(selectedMentorForAllocation.user?.name || 'M').charAt(0).toUpperCase()}
                      </span>
                    </div>
                  </div>
                  <div className="flex-1">
                    <h3 className="text-xl font-bold text-slate-900 mb-1">
                      {selectedMentorForAllocation.user.name}
                    </h3>
                    <p className="text-sm font-semibold text-slate-600 mb-1">
                      {selectedMentorForAllocation.user.designation || 'Mentor'}
                    </p>
                    <p className="text-xs text-slate-500">
                      {selectedMentorForAllocation.user.department || 'Department'} • {selectedMentorForAllocation.user.business_unit || 'Business Unit'}
                    </p>
                  </div>
                </div>

                {/* Points Allocation Slider */}
                <div>
                  <Label htmlFor="allocation-points" className="text-sm font-semibold text-slate-700">
                    Allocate Points *
                  </Label>
                  <div className="mt-3 space-y-3">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-2xl font-bold text-[#FF6500]">
                        {allocationPoints || 0}
                      </span>
                      <span className="text-xs text-slate-500">
                        Max: {(() => {
                          const totalAllocated = pendingSelections.reduce((sum, s) => sum + s.points, 0);
                          const remaining = (activeProgram?.token_points || 100) - totalAllocated;
                          return Math.min(
                            activeProgram?.max_points_per_mentor || 100,
                            remaining
                          );
                        })()}
                      </span>
                    </div>
                    <div className="relative">
                      <input
                        id="allocation-points"
                        type="range"
                        min="0"
                        max={(() => {
                          const totalAllocated = pendingSelections.reduce((sum, s) => sum + s.points, 0);
                          const remaining = (activeProgram?.token_points || 100) - totalAllocated;
                          return Math.min(
                            activeProgram?.max_points_per_mentor || 100,
                            remaining
                          );
                        })()}
                        value={allocationPoints || 0}
                        step="10"
                        onChange={(e) => setAllocationPoints(e.target.value)}
                        className="w-full h-3 bg-slate-200 rounded-lg appearance-none cursor-pointer"
                        style={{
                          background: (() => {
                            const totalAllocated = pendingSelections.reduce((sum, s) => sum + s.points, 0);
                            const remaining = (activeProgram?.token_points || 100) - totalAllocated;
                            const maxVal = Math.min(
                              activeProgram?.max_points_per_mentor || 100,
                              remaining
                            ) || 100;
                            const currentVal = parseInt(allocationPoints || '0') || 0;
                            const percentage = maxVal > 0 ? (currentVal / maxVal) * 100 : 0;
                            return `linear-gradient(to right, #FF6500 0%, #FF6500 ${percentage}%, #e2e8f0 ${percentage}%, #e2e8f0 100%)`;
                          })()
                        }}
                      />
                      <style>{`
                        #allocation-points::-webkit-slider-thumb {
                          appearance: none;
                          width: 20px;
                          height: 20px;
                          border-radius: 50%;
                          background: #FF6500;
                          cursor: pointer;
                          border: 3px solid white;
                          box-shadow: 0 2px 4px rgba(0, 0, 0, 0.2), 0 0 0 2px #FF6500;
                          transition: all 0.2s ease;
                        }
                        #allocation-points::-webkit-slider-thumb:hover {
                          transform: scale(1.1);
                          box-shadow: 0 4px 8px rgba(255, 101, 0, 0.4), 0 0 0 2px #FF6500;
                        }
                        #allocation-points::-moz-range-thumb {
                          width: 20px;
                          height: 20px;
                          border-radius: 50%;
                          background: #FF6500;
                          cursor: pointer;
                          border: 3px solid white;
                          box-shadow: 0 2px 4px rgba(0, 0, 0, 0.2), 0 0 0 2px #FF6500;
                          transition: all 0.2s ease;
                        }
                        #allocation-points::-moz-range-thumb:hover {
                          transform: scale(1.1);
                          box-shadow: 0 4px 8px rgba(255, 101, 0, 0.4), 0 0 0 2px #FF6500;
                        }
                      `}</style>
                    </div>
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span>0</span>
                      <span>{(() => {
                        const totalAllocated = pendingSelections.reduce((sum, s) => sum + s.points, 0);
                        const remaining = (activeProgram?.token_points || 100) - totalAllocated;
                        return Math.min(
                          activeProgram?.max_points_per_mentor || 100,
                          remaining
                        );
                      })()}</span>
                    </div>
                  </div>
                  <p className="text-xs text-slate-500 mt-2">
                    {(() => {
                      const totalAllocated = pendingSelections.reduce((sum, s) => sum + s.points, 0);
                      const remaining = (activeProgram?.token_points || 100) - totalAllocated;
                      return <>Remaining points: {remaining} | Max allocation per mentor: {activeProgram?.max_points_per_mentor || 100}</>;
                    })()}
                  </p>
                  {pendingSelections.length >= (activeProgram?.max_mentor_selection || 3) && (
                    <p className="text-xs text-red-600 mt-1 font-semibold">
                      You have reached the maximum number of mentor selections ({activeProgram?.max_mentor_selection || 3}).
                    </p>
                  )}
                </div>

                {/* Learning Goals */}
                <div>
                  <Label htmlFor="allocation-goals" className="text-sm font-semibold text-slate-700">
                    Learning Goals * <span className="text-slate-500 font-normal">(max {LEARNING_GOALS_MAX_LENGTH} characters)</span>
                  </Label>
                  <Textarea
                    id="allocation-goals"
                    value={allocationLearningGoals}
                    onChange={(e) => setAllocationLearningGoals(e.target.value.slice(0, LEARNING_GOALS_MAX_LENGTH))}
                    rows={3}
                    maxLength={LEARNING_GOALS_MAX_LENGTH}
                    placeholder="Enter your learning goals for this mentor..."
                    className="mt-2 input-focus"
                    required
                  />
                  <p className={cn("text-xs mt-1", allocationLearningGoals.length >= LEARNING_GOALS_MAX_LENGTH ? "text-amber-600 font-medium" : "text-slate-500")}>
                    {allocationLearningGoals.length}/{LEARNING_GOALS_MAX_LENGTH}
                  </p>
                </div>
              </div>
            )}
            <DialogFooter className="gap-3">
              <Button
                onClick={() => {
                  setSelectedMentorForAllocation(null);
                  setAllocationPoints('1');
                  setAllocationLearningGoals('');
                }}
                variant="outline"
                className="gap-2 font-semibold"
              >
                <X className="w-4 h-4" />
                Cancel
              </Button>
              <Button
                onClick={handleAllocatePointsToMentor}
                disabled={activeProgram?.mentor_selection_enabled === false || !allocationPoints || !allocationLearningGoals.trim() || pendingSelections.length >= (activeProgram?.max_mentor_selection || 3)}
                className="gap-2 font-semibold shadow-md hover:shadow-lg transition-all bg-gradient-to-r from-[#FF6500] to-[#C40C0C]"
              >
                <UserPlus className="w-4 h-4" />
                Select & Allocate
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* View Profile Modal - Read-only Complete Details */}
        <Dialog open={showViewProfile} onOpenChange={setShowViewProfile}>
          <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-lg bg-gradient-to-br from-[#C40C0C] to-[#FF6500] flex items-center justify-center shadow-md">
                  <User className="w-6 h-6 text-white" />
                </div>
                <div>
                  <DialogTitle className="text-2xl font-bold text-slate-900">Complete Profile Details</DialogTitle>
                  <DialogDescription className="text-slate-600 mt-1">
                    View your complete mentee profile information
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>
            {mentee && mentee.user && (
              <div className="space-y-6 py-4">
                {/* Profile Header */}
                <div className="flex items-start gap-4 p-4 bg-gradient-to-br from-slate-50 to-slate-100 rounded-lg border border-slate-200">
                  <div className="flex-shrink-0">
                    {(mentee.profile_photo_url || mentee.user.profile_photo_url || mentee.has_profile_photo) ? (
                      <img
                        src={mentee.profile_photo_url || mentee.user.profile_photo_url || apiClient.getMenteePhotoUrl(mentee.id)}
                        alt={mentee.user.name}
                        className="w-24 h-24 rounded-full border-4 border-[#FF6500] object-cover shadow-lg"
                      />
                    ) : (
                      <div className="w-24 h-24 rounded-full bg-gradient-to-br from-[#C40C0C] to-[#FF6500] border-4 border-[#FF6500] flex items-center justify-center shadow-lg">
                        <span className="text-4xl font-bold text-white">
                          {mentee.user.name.charAt(0).toUpperCase()}
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="flex-1">
                    <h3 className="text-2xl font-bold text-slate-900 mb-1">{mentee.user.name}</h3>
                    <p className="text-base font-semibold text-slate-600 mb-1">{mentee.user.designation || 'N/A'}</p>
                    <p className="text-sm text-slate-500 mb-2">
                      {mentee.user.department || 'N/A'} • {mentee.user.business_unit || 'N/A'}
                    </p>
                    {mentee.user.location && (
                      <div className="flex items-center gap-1 text-xs text-slate-500">
                        <MapPin className="w-3.5 h-3.5 text-[#F6CE71]" />
                        <span>{mentee.user.location}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Personal Information */}
                <div className="space-y-2">
                  <h4 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                    <User className="w-5 h-5 text-[#FF6500]" />
                    Personal Information
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 bg-slate-50 rounded-lg border border-slate-200">
                    <div>
                      <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Employee Code</Label>
                      <p className="text-sm font-medium text-slate-900 mt-1">{mentee.user.employee_code || 'N/A'}</p>
                    </div>
                    <div>
                      <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Email</Label>
                      <p className="text-sm font-medium text-slate-900 mt-1">{mentee.user.email || 'N/A'}</p>
                    </div>
                    <div>
                      <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Designation</Label>
                      <p className="text-sm font-medium text-slate-900 mt-1">{mentee.user.designation || 'N/A'}</p>
                    </div>
                    <div>
                      <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Department</Label>
                      <p className="text-sm font-medium text-slate-900 mt-1">{mentee.user.department || 'N/A'}</p>
                    </div>
                    <div>
                      <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Business Unit</Label>
                      <p className="text-sm font-medium text-slate-900 mt-1">{mentee.user.business_unit || 'N/A'}</p>
                    </div>
                    <div>
                      <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Location</Label>
                      <p className="text-sm font-medium text-slate-900 mt-1">{mentee.user.location || 'N/A'}</p>
                    </div>
                    <div>
                      <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Band</Label>
                      <p className="text-sm font-medium text-slate-900 mt-1">{mentee.user.band || 'N/A'}</p>
                    </div>
                    {mentee.user.essar_experience && (
                      <div>
                        <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Essar Experience</Label>
                        <p className="text-sm font-medium text-slate-900 mt-1">{mentee.user.essar_experience} years</p>
                      </div>
                    )}
                    {mentee.user.contact_no && (
                      <div>
                        <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Contact Number</Label>
                        <p className="text-sm font-medium text-slate-900 mt-1">{mentee.user.contact_no}</p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Skills */}
                {mentee.skills && (
                  <div className="space-y-2">
                    <h4 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                      <Target className="w-5 h-5 text-[#FF6500]" />
                      Skills & Expertise
                    </h4>
                    <div className="p-4 bg-gradient-to-br from-orange-50 to-amber-50 rounded-lg border border-orange-100">
                      <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">{mentee.skills}</p>
                    </div>
                  </div>
                )}

                {/* About Me */}
                {mentee.about_me && (
                  <div className="space-y-2">
                    <h4 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                      <User className="w-5 h-5 text-[#FF6500]" />
                      About Me
                    </h4>
                    <div className="p-4 bg-gradient-to-br from-amber-50 to-orange-50 rounded-lg border border-amber-100">
                      <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">{mentee.about_me}</p>
                    </div>
                  </div>
                )}

                {/* Program Information */}
                {mentee.program_title && (
                  <div className="space-y-2">
                    <h4 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                      <Award className="w-5 h-5 text-amber-600" />
                      Program Information
                    </h4>
                    <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Program</Label>
                          <p className="text-sm font-medium text-slate-900 mt-1">{mentee.program_title}</p>
                        </div>
                        {mentee.status && (
                          <div>
                            <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Status</Label>
                            <p className="text-sm font-medium text-slate-900 mt-1">{mentee.status.replace('_', ' ')}</p>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* LinkedIn */}
                {(mentee as any).linkedin_url && (
                  <div className="space-y-2">
                    <h4 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                      <Briefcase className="w-5 h-5 text-[#FF6500]" />
                      LinkedIn Profile
                    </h4>
                    <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
                      <a
                        href={(mentee as any).linkedin_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm font-medium text-[#FF6500] hover:text-[#C40C0C]"
                      >
                        View LinkedIn Profile →
                      </a>
                    </div>
                  </div>
                )}
              </div>
            )}
            <DialogFooter>
              <Button
                onClick={() => setShowViewProfile(false)}
                variant="outline"
                className="gap-2"
              >
                <X className="w-4 h-4" />
                Close
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </Layout>
  );
};
