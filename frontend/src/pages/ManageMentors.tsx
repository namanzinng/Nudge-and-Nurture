import { useState, useEffect, useMemo } from 'react';
import { Layout } from '@/components/Layout';
import { apiClient } from '@/lib/api';
import type { Mentor, Program } from '@/lib/api';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/components/ui/tabs';
import {
  GraduationCap,
  Plus,
  Edit,
  Trash2,
  Search,
  UserPlus,
  CheckCircle2,
  AlertCircle,
  Eye,
  LayoutGrid,
  Table,
  Send,
  X,
  Upload,
  FileText,
  XCircle,
  Download,
  MoreHorizontal,
  Loader2
} from 'lucide-react';
import { StatsSkeleton, TableSkeleton } from '@/components/ui/skeleton';
import { cn, formatName } from '@/lib/utils';

export const ManageMentors = () => {
  const [mentors, setMentors] = useState<Mentor[]>([]);
  const [programs, setPrograms] = useState<Program[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [showEditDialog, setShowEditDialog] = useState(false);
  const [showViewDialog, setShowViewDialog] = useState(false);
  const [editingMentor, setEditingMentor] = useState<Mentor | null>(null);
  const [viewingMentor, setViewingMentor] = useState<Mentor | null>(null);
  const [activeTab, setActiveTab] = useState<'oracle' | 'manual' | 'bulk'>('oracle');
  const [viewMode, setViewMode] = useState<'table' | 'card'>(typeof window !== 'undefined' && window.innerWidth < 1024 ? 'card' : 'table');
  const [selectedMentors, setSelectedMentors] = useState<number[]>([]);
  const [publishing, setPublishing] = useState(false);
  const [listSearchQuery, setListSearchQuery] = useState('');
  const [filterBusinessUnit, setFilterBusinessUnit] = useState<string>('');

  // Bulk upload state
  const [bulkUploadFile, setBulkUploadFile] = useState<File | null>(null);
  const [bulkUploading, setBulkUploading] = useState(false);
  const [bulkUploadResults, setBulkUploadResults] = useState<any>(null);

  // Oracle search form
  const [searchEmployeeCode, setSearchEmployeeCode] = useState('');
  const [searching, setSearching] = useState(false);
  const [oracleEmployee, setOracleEmployee] = useState<any>(null);
  const [oracleError, setOracleError] = useState('');
  const [bandEligibilityError, setBandEligibilityError] = useState('');
  const [isCreatingMentor, setIsCreatingMentor] = useState(false);
  const [isUpdatingMentor, setIsUpdatingMentor] = useState(false);

  // Manual form
  const [manualForm, setManualForm] = useState({
    employee_code: '',
    email: '',
    name: '',
    alias: '',
    contact_no: '',
    password: 'blackbox123',
    auth_type: 'LOCAL' as 'LOCAL' | 'AD',
    designation: '',
    department: '',
    business_unit: '',
    location: '',
    band: '',
  });

  // Mentor form (common for both)
  const [mentorForm, setMentorForm] = useState({
    program_id: '',
    skills: '',
    major_achievements: '',
    linkedin_url: '',
    profile_photo: '',
  });

  const [photoPreview, setPhotoPreview] = useState<string | null>(null);

  useEffect(() => {
    loadData();

    // Auto-switch to card view on mobile
    const handleResize = () => {
      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
        setViewMode('card');
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('resize', handleResize);
      // Initial check
      handleResize();

      return () => window.removeEventListener('resize', handleResize);
    }
  }, []);

  // Check for edit mentor request from MentorRequests page
  useEffect(() => {
    const editMentorId = sessionStorage.getItem('editMentorId');
    if (editMentorId) {
      const mentorId = parseInt(editMentorId, 10);
      
      // First try to find in already loaded mentors
      if (mentors.length > 0) {
        const mentorToEdit = mentors.find(m => m.id === mentorId);
        if (mentorToEdit) {
          handleEditMentor(mentorToEdit);
          sessionStorage.removeItem('editMentorId');
          if (window.location.hash === '#edit-mentor') {
            window.history.replaceState(null, '', window.location.pathname);
          }
          return;
        }
      }
      
      // If not found, fetch the mentor directly (HR can access all mentors including NOMINATED)
      apiClient.getMentor(mentorId).then(mentor => {
        if (mentor) {
          handleEditMentor(mentor);
          sessionStorage.removeItem('editMentorId');
          if (window.location.hash === '#edit-mentor') {
            window.history.replaceState(null, '', window.location.pathname);
          }
        }
      }).catch((error) => {
        console.error('Could not load mentor for editing:', error);
        sessionStorage.removeItem('editMentorId');
      });
    }
  }, [mentors]);

  const loadData = async () => {
    try {
      const [mentorsData, programsData] = await Promise.all([
        apiClient.getMentors(),
        apiClient.getPrograms(),
      ]);
      setMentors(mentorsData);
      setPrograms(programsData);
      const activeProgram = programsData.find(p => p.is_active);
      if (activeProgram) {
        setMentorForm(prev => ({ ...prev, program_id: activeProgram.id.toString() }));
      }
    } catch (error: any) {
      console.error('Error loading data:', error);
      // Silently handle errors - page will show empty state
    } finally {
      setLoading(false);
    }
  };

  const handleSearchEmployee = async () => {
    if (!searchEmployeeCode.trim()) {
      setOracleError('Please enter an employee code');
      return;
    }

    setSearching(true);
    setOracleError('');
    setBandEligibilityError('');
    setOracleEmployee(null);

    try {
      const result = await apiClient.searchEmployee(searchEmployeeCode.trim());
      if (result.success) {
        const employeeData = result.data;
        setOracleEmployee(employeeData);
        
        // Pre-fill mentor form with Oracle data (including profile photo when available)
        const activeProgram = programs.find(p => p.is_active);
        const programId = activeProgram?.id.toString() || '';
        const oraclePhoto = employeeData.profile_photo_base64
          ? `data:image/jpeg;base64,${employeeData.profile_photo_base64}`
          : '';
        setMentorForm(prev => ({
          ...prev,
          program_id: programId,
          profile_photo: oraclePhoto,
        }));
        setPhotoPreview(oraclePhoto || null);
        
        // Validate band eligibility if program is selected
        if (activeProgram && programId) {
          validateBandEligibility(employeeData.band, activeProgram);
        } else {
          setBandEligibilityError('');
        }
      } else {
        setOracleError(result.message || 'Employee not found in HR system');
      }
    } catch (error: any) {
      console.error('Search employee error:', error);
      // Extract error message from various possible formats
      let errorMessage = 'Failed to search employee. Please check the employee code and try again.';

      if (error.message) {
        errorMessage = error.message;
      } else if (error.data) {
        // Check if error.data has a message
        if (error.data.message) {
          errorMessage = error.data.message;
        } else if (error.data.error) {
          errorMessage = error.data.error;
        } else if (typeof error.data === 'string') {
          errorMessage = error.data;
        }
      } else if (error.response?.data) {
        errorMessage = error.response.data.message ||
          error.response.data.error ||
          errorMessage;
      }

      setOracleError(errorMessage);
    } finally {
      setSearching(false);
    }
  };

  // Validate band eligibility against program's mentor_grades
  const validateBandEligibility = (employeeBand: string | null | undefined, program: Program) => {
    if (!employeeBand || !employeeBand.trim()) {
      setBandEligibilityError('Employee band/grade is not available. Cannot verify eligibility.');
      return false;
    }

    const normalizedBand = employeeBand.trim();
    const mentorGrades = program.mentor_grades || [];
    
    // If no mentor grades are defined, allow all bands
    if (!Array.isArray(mentorGrades) || mentorGrades.length === 0) {
      setBandEligibilityError('');
      return true;
    }

    // Check if band is in eligible grades (case-insensitive)
    const normalizedMentorGrades = mentorGrades.map((grade: string) => String(grade).trim().toUpperCase());
    const isEligible = normalizedMentorGrades.includes(normalizedBand.toUpperCase());

    if (!isEligible) {
      setBandEligibilityError(
        `Employee band "${normalizedBand}" is not eligible for this program. Eligible mentor bands: ${mentorGrades.join(', ')}`
      );
      return false;
    }

    setBandEligibilityError('');
    return true;
  };

  const handleCreateMentorFromOracle = async () => {
    if (!oracleEmployee || !mentorForm.program_id) {
      alert('Please search and select an employee, and select a program');
      return;
    }

    // Validate band eligibility
    const selectedProgram = programs.find(p => p.id.toString() === mentorForm.program_id);
    if (selectedProgram) {
      const isEligible = validateBandEligibility(oracleEmployee.band, selectedProgram);
      if (!isEligible) {
        alert(bandEligibilityError || 'Employee band is not eligible for this program.');
        return;
      }
    }

    // Validate required fields
    if (!mentorForm.skills || !mentorForm.skills.trim()) {
      alert('About Mentor is required');
      return;
    }

    if (!mentorForm.profile_photo) {
      alert('Profile photo is required. Please search for an employee with a photo or upload a photo.');
      return;
    }

    setIsCreatingMentor(true);
    try {
      // Create user from Oracle data (backend will return existing user if found)
      const userResult = await apiClient.createUserManual({
        employee_code: oracleEmployee.employee_code,
        email: oracleEmployee.email || `${oracleEmployee.alias || oracleEmployee.employee_code}@essar.com`,
        name: oracleEmployee.name || oracleEmployee.employee_code,
        alias: oracleEmployee.alias || oracleEmployee.employee_code,
        contact_no: oracleEmployee.contact_no || '',
        auth_type: 'AD',
      });
      const user = userResult.user;

      // Create mentor
      // Normalize linkedin_url - remove if empty
      const linkedinUrl = mentorForm.linkedin_url?.trim() || undefined;
      
      const result = await apiClient.createMentor({
        user_id: user.id,
        program: parseInt(mentorForm.program_id),
        skills: mentorForm.skills,
        major_achievements: mentorForm.major_achievements,
        linkedin_url: linkedinUrl,
      });

      // Update profile photo if provided
      if (mentorForm.profile_photo) {
        const mentorId = (result as any).data?.id || (result as any).id;
        if (mentorId) {
          await apiClient.updateMentorProfile(mentorId, {
            profile_photo: mentorForm.profile_photo,
          });
        }
      }

      // Handle response (could be success message or existing mentor)
      const message = (result as any).message || 'Mentor created successfully!';
      alert(message);
      resetForms();
      setShowAddDialog(false);
      await loadData();
    } catch (error: any) {
      // Extract error message from various formats (API returns error, message, details)
      let errorMessage = 'Failed to create mentor';
      const errorData = error.response?.data || error.data;
      if (errorData) {
        if (errorData.error) errorMessage = errorData.error;
        if (errorData.message) errorMessage = errorMessage ? `${errorMessage}: ${errorData.message}` : errorData.message;
        if (errorData.details && typeof errorData.details === 'object') {
          const detailsStr = Object.entries(errorData.details)
            .map(([k, v]: [string, any]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`)
            .join('; ');
          if (detailsStr) errorMessage = errorMessage ? `${errorMessage} (${detailsStr})` : detailsStr;
        }
        if (!errorData.error && !errorData.message && errorData.detail) errorMessage = errorData.detail;
        if (!errorData.error && !errorData.message && errorData.non_field_errors) {
          errorMessage = Array.isArray(errorData.non_field_errors) ? errorData.non_field_errors.join(', ') : String(errorData.non_field_errors);
        }
        if (typeof errorData === 'object' && !errorData.error && !errorData.message && !errorData.detail) {
          const fieldErrors = Object.entries(errorData)
            .filter(([k]) => k !== 'details')
            .map(([field, messages]: [string, any]) => `${field}: ${Array.isArray(messages) ? messages.join(', ') : messages}`)
            .join('\n');
          if (fieldErrors) errorMessage = fieldErrors;
        }
      } else if (error.message) {
        errorMessage = error.message;
      }
      console.error('Create mentor error:', error);
      alert(errorMessage);
    } finally {
      setIsCreatingMentor(false);
    }
  };

  const handleCreateMentorManual = async () => {
    if (!manualForm.employee_code || !manualForm.email || !manualForm.name || !mentorForm.program_id) {
      alert('Please fill in all required fields');
      return;
    }

    // Validate required profile fields
    if (!manualForm.designation || !manualForm.department || !manualForm.business_unit) {
      alert('Please fill in all required profile fields: Designation, Department, and Business Unit');
      return;
    }

    // Validate required mentor fields
    if (!mentorForm.skills || !mentorForm.skills.trim()) {
      alert('About Mentor is required');
      return;
    }

    if (!mentorForm.profile_photo) {
      alert('Profile photo is required. Please upload a profile photo.');
      return;
    }

    setIsCreatingMentor(true);
    try {
      // Create user first
      const userResult = await apiClient.createUserManual({
        employee_code: manualForm.employee_code,
        email: manualForm.email,
        name: manualForm.name,
        alias: manualForm.alias || manualForm.employee_code,
        contact_no: manualForm.contact_no,
        password: manualForm.password,
        auth_type: manualForm.auth_type,
      });

      // Update user with profile fields (designation, department, business_unit, etc.)
      await apiClient.updateUser(userResult.user.id, {
        designation: manualForm.designation,
        department: manualForm.department,
        business_unit: manualForm.business_unit,
        location: manualForm.location || undefined,
        band: manualForm.band || undefined,
      });

      // Create mentor
      // Normalize linkedin_url - remove if empty
      const linkedinUrl = mentorForm.linkedin_url?.trim() || undefined;
      
      const result = await apiClient.createMentor({
        user_id: userResult.user.id,
        program: parseInt(mentorForm.program_id),
        skills: mentorForm.skills,
        major_achievements: mentorForm.major_achievements,
        linkedin_url: linkedinUrl,
      });

      // Update profile photo if provided
      if (mentorForm.profile_photo) {
        const mentorId = (result as any).data?.id || (result as any).id;
        if (mentorId) {
          await apiClient.updateMentorProfile(mentorId, {
            profile_photo: mentorForm.profile_photo,
          });
        }
      }

      // Handle response (could be success message or existing mentor)
      const message = (result as any).message || 'Mentor created successfully!';
      alert(message);
      resetForms();
      setShowAddDialog(false);
      // Refresh mentor list to reflect new data
      await loadData();
    } catch (error: any) {
      // Extract error message from various formats
      let errorMessage = 'Failed to create mentor';
      if (error.message) {
        errorMessage = error.message;
      } else if (error.response?.data) {
        const errorData = error.response.data;
        if (errorData.error) {
          errorMessage = errorData.error;
        } else if (errorData.message) {
          errorMessage = errorData.message;
        } else if (errorData.detail) {
          errorMessage = errorData.detail;
        } else if (errorData.non_field_errors) {
          errorMessage = Array.isArray(errorData.non_field_errors) 
            ? errorData.non_field_errors.join(', ')
            : errorData.non_field_errors;
        } else if (typeof errorData === 'object') {
          // Handle field-specific validation errors
          const fieldErrors = Object.entries(errorData)
            .map(([field, messages]: [string, any]) => {
              const msg = Array.isArray(messages) ? messages.join(', ') : messages;
              return `${field}: ${msg}`;
            })
            .join('\n');
          if (fieldErrors) {
            errorMessage = fieldErrors;
          }
        }
      } else if (error.data) {
        if (error.data.error) {
          errorMessage = error.data.error;
        } else if (error.data.detail) {
          errorMessage = error.data.detail;
        } else if (error.data.non_field_errors) {
          errorMessage = Array.isArray(error.data.non_field_errors)
            ? error.data.non_field_errors.join(', ')
            : error.data.non_field_errors;
        }
      }
      console.error('Create mentor error:', error);
      alert(errorMessage);
    } finally {
      setIsCreatingMentor(false);
    }
  };

  const handleViewMentor = (mentor: Mentor) => {
    setViewingMentor(mentor);
    setShowViewDialog(true);
  };

  const handleEditMentor = (mentor: Mentor) => {
    setEditingMentor(mentor);
    setMentorForm({
      program_id: mentor.program.toString(),
      skills: mentor.skills || '',
      major_achievements: mentor.major_achievements || '',
      linkedin_url: mentor.linkedin_url || '',
      profile_photo: '',
    });
    // Set photo preview and form photo - prioritize profile_photo_url from Mentors table (so save always sends photo)
    const existingPhotoUrl = mentor.profile_photo_url || mentor.user?.profile_photo_url || (mentor.has_profile_photo ? apiClient.getMentorPhotoUrl(mentor.id) : null);
    if (existingPhotoUrl) {
      setPhotoPreview(existingPhotoUrl);
      setMentorForm(prev => ({ ...prev, profile_photo: existingPhotoUrl }));
    } else {
      setPhotoPreview(null);
      setMentorForm(prev => ({ ...prev, profile_photo: '' }));
    }
    setShowEditDialog(true);
  };

  const handleUpdateMentor = async () => {
    if (!editingMentor || !mentorForm.program_id) {
      alert('Please fill in all required fields');
      return;
    }

    // Validate required fields
    if (!mentorForm.skills || !mentorForm.skills.trim()) {
      alert('About Mentor is required');
      return;
    }

    const hasExistingPhoto = editingMentor?.profile_photo_url || editingMentor?.user?.profile_photo_url || editingMentor?.has_profile_photo;
    if (!mentorForm.profile_photo && !hasExistingPhoto) {
      alert('Profile photo is required. Please add or keep a profile photo.');
      return;
    }

    setIsUpdatingMentor(true);
    try {
      // Update basic mentor info
      await apiClient.updateMentor(editingMentor.id, {
        program: parseInt(mentorForm.program_id),
        skills: mentorForm.skills,
        major_achievements: mentorForm.major_achievements,
      });

      // Update profile (photo and linkedin_url) - always send a valid photo so backend does not return 400
      const profileData: any = {
        linkedin_url: mentorForm.linkedin_url ?? editingMentor?.linkedin_url ?? '',
      };
      const photoToSend = mentorForm.profile_photo || photoPreview;
      if (photoToSend && (typeof photoToSend === 'string' ? photoToSend.length > 50 : true)) {
        profileData.profile_photo = photoToSend;
      }

      await apiClient.updateMentorProfile(editingMentor.id, profileData);

      alert('Mentor updated successfully!');
      setShowEditDialog(false);
      setEditingMentor(null);
      resetForms();
      setPhotoPreview(null);
      await loadData();
    } catch (error: any) {
      console.error('Update mentor error:', {
        message: error?.message,
        originalMessage: error?.originalMessage,
        status: error?.status,
        data: error?.data,
        timestamp: new Date().toISOString()
      });
      const apiMessage = error?.message || error?.originalMessage || error?.data?.message;
      alert(apiMessage || 'Something went wrong, try again.');
    } finally {
      setIsUpdatingMentor(false);
    }
  };

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      // Validate file type
      if (!file.type.startsWith('image/')) {
        alert('Please select an image file');
        return;
      }

      // Validate file size (max 5MB)
      if (file.size > 5 * 1024 * 1024) {
        alert('Image size should be less than 5MB');
        return;
      }

      const reader = new FileReader();
      reader.onloadend = () => {
        const result = reader.result as string;
        setPhotoPreview(result);
        setMentorForm({ ...mentorForm, profile_photo: result });
      };
      reader.readAsDataURL(file);
    }
  };

  const downloadTemplate = () => {
    // Create CSV template content with all required and optional fields
    const csvContent = 'Employee Code,Name,About Mentor,Trivia,LinkedIn URL\n20055237,John Doe,"Experienced mentor in software development","Led multiple successful projects","https://www.linkedin.com/in/johndoe"\n20055238,Jane Smith,"Expert in data analytics",,"https://www.linkedin.com/in/janesmith"';
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', 'mentor_bulk_upload_template.csv');
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDeleteMentor = async (mentor: Mentor) => {
    if (!confirm(`Are you sure you want to delete mentor "${mentor.user.name}"? This action cannot be undone.`)) {
      return;
    }

    try {
      await apiClient.deleteMentor(mentor.id);
      alert('Mentor deleted successfully!');
      await loadData();
    } catch (error: any) {
      // Log detailed error for debugging (include raw error for parse/network errors)
      const errObj = {
        message: error?.message,
        originalMessage: error?.originalMessage,
        status: error?.status,
        data: error?.data,
        timestamp: new Date().toISOString()
      };
      console.error('Delete mentor error:', errObj);
      if (errObj.message === undefined && errObj.status === undefined) {
        console.error('Delete mentor raw error:', error);
      }
      const userMessage = error?.message || error?.originalMessage || error?.data?.message || 'Something went wrong, try again.';
      alert(userMessage);
    }
  };

  const handlePublishMentor = async (mentor: Mentor) => {
    try {
      const result = await apiClient.publishMentor(mentor.id);
      if (result.success) {
        alert('Mentor published successfully!');
        await loadData();
      } else {
        alert(result.message || 'Failed to publish mentor');
      }
    } catch (error: any) {
      console.error('Publish mentor error:', {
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

  const handleUnpublishMentor = async (mentor: Mentor) => {
    if (!confirm(`Unpublish mentor "${mentor.user.name}"? They will no longer be visible to mentees.`)) {
      return;
    }

    try {
      await apiClient.bulkUnpublishMentors([mentor.id]);
      alert('Mentor unpublished successfully!');
      await loadData();
    } catch (error: any) {
      console.error('Unpublish mentor error:', {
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

  const handleBulkPublish = async () => {
    if (selectedMentors.length === 0) {
      alert('Please select at least one mentor to publish');
      return;
    }

    // Filter out incomplete mentors
    const incompleteMentors = mentors.filter(m =>
      selectedMentors.includes(m.id) && !isProfileComplete(m)
    );

    if (incompleteMentors.length > 0) {
      const incompleteList = incompleteMentors.map(m =>
        `${formatName(m.user.name)} (${m.user.employee_code})`
      ).join('\n');
      alert(`Cannot publish ${incompleteMentors.length} mentor(s) with incomplete profiles:\n${incompleteList}\n\nPlease complete Oracle employee details (Designation, Department, Business Unit) before publishing.`);
      return;
    }

    if (!confirm(`Publish ${selectedMentors.length} mentor(s)? They will be visible to mentees for selection.`)) {
      return;
    }

    setPublishing(true);
    try {
      const result = await apiClient.bulkPublishMentors(selectedMentors);
      if (result.success) {
        alert(result.message || `Successfully published ${result.published_count} mentor(s)!`);
        setSelectedMentors([]);
        await loadData();
      } else {
        alert(result.message || 'Failed to publish mentors');
      }
    } catch (error: any) {
      let errorMessage = 'Failed to publish mentors';
      if (error.data) {
        if (error.data.message) {
          errorMessage = error.data.message;
        } else if (error.data.error) {
          errorMessage = error.data.error;
        } else if (error.data.incomplete_mentors) {
          const incomplete = error.data.incomplete_mentors;
          errorMessage = `${incomplete.length} mentor(s) have incomplete profiles:\n${incomplete.map((m: any) => `- ${formatName(m.mentor_name)} (${m.employee_code}): Missing ${m.missing_fields.join(', ')}`).join('\n')}`;
        }
      } else if (error.message) {
        errorMessage = error.message;
      }
      alert(errorMessage);
    } finally {
      setPublishing(false);
    }
  };

  const handleBulkUnpublish = async () => {
    if (selectedMentors.length === 0) {
      alert('Please select at least one mentor to unpublish');
      return;
    }

    if (!confirm(`Unpublish ${selectedMentors.length} mentor(s)? They will no longer be visible to mentees.`)) {
      return;
    }

    setPublishing(true);
    try {
      const result = await apiClient.bulkUnpublishMentors(selectedMentors);
      alert(result.message || `Successfully unpublished ${result.unpublished_count} mentor(s)!`);
      setSelectedMentors([]);
      await loadData();
    } catch (error: any) {
      alert(error.message || 'Failed to unpublish mentors');
    } finally {
      setPublishing(false);
    }
  };

  const handleSelectMentor = (mentorId: number) => {
    setSelectedMentors(prev =>
      prev.includes(mentorId)
        ? prev.filter(id => id !== mentorId)
        : [...prev, mentorId]
    );
  };

  const handleSelectAll = () => {
    const unpublishedIds = filteredMentors.filter(m => m.status !== 'PUBLISHED').map(m => m.id);
    if (selectedMentors.length === unpublishedIds.length && unpublishedIds.length > 0) {
      setSelectedMentors([]);
    } else {
      setSelectedMentors([...unpublishedIds]);
    }
  };

  const isProfileComplete = (mentor: Mentor): boolean => {
    // Check Oracle employee details only (Trivia is optional)
    const hasDesignation = !!(mentor.user.designation && mentor.user.designation.trim() !== '');
    const hasDepartment = !!(mentor.user.department && mentor.user.department.trim() !== '');
    const hasBusinessUnit = !!(mentor.user.business_unit && mentor.user.business_unit.trim() !== '');

    return hasDesignation && hasDepartment && hasBusinessUnit;
  };

  const getMentorBusinessUnit = (m: Mentor) => (m.user?.business_unit ?? '').trim();

  const businessUnitOptions = useMemo(() => {
    const set = new Set<string>();
    mentors.forEach(m => {
      const bu = getMentorBusinessUnit(m);
      if (bu) set.add(bu);
    });
    return ['', ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [mentors]);

  const filteredMentors = useMemo(() => {
    return mentors.filter(mentor => {
      if (listSearchQuery) {
        const query = listSearchQuery.toLowerCase();
        const bu = getMentorBusinessUnit(mentor).toLowerCase();
        const match =
          mentor.user.name?.toLowerCase().includes(query) ||
          mentor.user.employee_code?.toLowerCase().includes(query) ||
          (mentor.user.email ?? '').toLowerCase().includes(query) ||
          (mentor.user.designation ?? '').toLowerCase().includes(query) ||
          (mentor.user.department ?? '').toLowerCase().includes(query) ||
          (bu && bu.includes(query));
        if (!match) return false;
      }
      if (filterBusinessUnit !== '' && getMentorBusinessUnit(mentor) !== filterBusinessUnit) return false;
      return true;
    });
  }, [mentors, listSearchQuery, filterBusinessUnit]);

  const unpublishedFilteredMentorIds = useMemo(
    () => filteredMentors.filter(m => m.status !== 'PUBLISHED').map(m => m.id),
    [filteredMentors]
  );

  const resetForms = () => {
    setSearchEmployeeCode('');
    setOracleEmployee(null);
    setOracleError('');
    setBandEligibilityError('');
    setManualForm({
      employee_code: '',
      email: '',
      name: '',
      alias: '',
      contact_no: '',
      password: 'blackbox123',
      auth_type: 'LOCAL',
      designation: '',
      department: '',
      business_unit: '',
      location: '',
      band: '',
    });
    setMentorForm({
      program_id: programs.find(p => p.is_active)?.id.toString() || '',
      skills: '',
      major_achievements: '',
      linkedin_url: '',
      profile_photo: '',
    });
    setPhotoPreview(null);
  };

  if (loading) {
    return (
      <Layout title="Manage Mentors">
        <div className="space-y-6 container-responsive py-6 animate-fade-in">
          {/* Header Skeleton */}
          <div className="mb-8">
            <div className="h-10 w-64 bg-slate-200/60 rounded animate-pulse mb-2"></div>
            <div className="h-6 w-96 bg-slate-200/60 rounded animate-pulse"></div>
          </div>

          {/* Stats Skeleton */}
          <StatsSkeleton count={4} />

          {/* Table/Card View Skeleton */}
          <div>
            <div className="mb-4 flex justify-between items-center">
              <div className="h-8 w-48 bg-slate-200/60 rounded animate-pulse"></div>
              <div className="h-10 w-32 bg-slate-200/60 rounded animate-pulse"></div>
            </div>
            <TableSkeleton rows={8} cols={6} />
          </div>
        </div>
      </Layout>
    );
  }

  return (
    <Layout title="Manage Mentors">
      <div className="space-y-4 sm:space-y-5 lg:space-y-6 animate-fade-in">
        {/* Page Header */}
        <div className="mb-4 sm:mb-5 lg:mb-6 animate-slide-up">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4 mb-3">
              <div className="w-12 h-12 rounded-xl bg-teal-50 flex items-center justify-center text-teal-600 ring-1 ring-teal-200">
                <GraduationCap className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">Manage Mentors</h1>
                <p className="text-slate-500 mt-1 text-base">Add, edit, or remove mentors from the system</p>
              </div>
            </div>
            <Button
              onClick={() => {
                resetForms();
                setShowAddDialog(true);
                setActiveTab('oracle');
              }}
              className="gap-2 h-10 px-6 font-semibold shadow-sm bg-teal-600 hover:bg-teal-700 text-white"
            >
              <Plus className="w-5 h-5" />
              Add Mentor
            </Button>
          </div>
        </div>

        {/* Mentors List */}
        <Card className="border-0 shadow-sm bg-white ring-1 ring-slate-100">
          <CardHeader className="border-b border-slate-50 pb-4">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-xl font-bold text-slate-800">All Mentors</CardTitle>
                <CardDescription className="mt-1">Manage mentor profiles and information</CardDescription>
              </div>
              <div className="flex items-center gap-2">
                {selectedMentors.length > 0 && (
                  <div className="flex items-center gap-2 mr-4 bg-slate-50 p-1 rounded-lg border border-slate-100">
                    <span className="text-xs font-semibold text-slate-600 px-2">
                      {selectedMentors.length} selected
                    </span>
                    <Button
                      variant="default"
                      size="sm"
                      onClick={handleBulkPublish}
                      disabled={publishing}
                      className="gap-1 h-7 text-xs"
                    >
                      <Send className="w-3 h-3" />
                      Publish
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleBulkUnpublish}
                      disabled={publishing}
                      className="gap-1 h-7 text-xs bg-white"
                    >
                      <X className="w-3 h-3" />
                      Unpublish
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setSelectedMentors([])}
                      className="h-7 text-xs px-2 text-slate-500 hover:text-slate-700"
                    >
                      Clear
                    </Button>
                  </div>
                )}
                <div className="flex gap-1 bg-slate-100/50 p-1 rounded-lg">
                  <Button
                    variant={viewMode === 'table' ? 'default' : 'ghost'}
                    size="sm"
                    onClick={() => setViewMode('table')}
                    className={cn(
                      "gap-2 h-7 text-xs font-medium",
                      viewMode === 'table' ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-900 hover:bg-slate-200/50"
                    )}
                  >
                    <Table className="w-3.5 h-3.5" />
                    Table
                  </Button>
                  <Button
                    variant={viewMode === 'card' ? 'default' : 'ghost'}
                    size="sm"
                    onClick={() => setViewMode('card')}
                    className={cn(
                      "gap-2 h-7 text-xs font-medium",
                      viewMode === 'card' ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-900 hover:bg-slate-200/50"
                    )}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    Card
                  </Button>
                </div>
              </div>
            </div>
            {/* Search and Business unit filter */}
            {mentors.length > 0 && (
              <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center pt-4 mt-2 border-t border-slate-100">
                <div className="relative flex-1 min-w-0">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <Input
                    placeholder="Search by name, employee code, email, designation, department, business unit..."
                    value={listSearchQuery}
                    onChange={(e) => setListSearchQuery(e.target.value)}
                    className="pl-10 border-slate-200 focus:border-teal-500 focus:ring-teal-500/20 h-9 text-sm"
                  />
                </div>
                <div className="flex gap-3 items-center sm:w-auto">
                  <div className="min-w-[160px]">
                    <Label htmlFor="filter-business-unit" className="text-xs font-medium text-slate-500 block mb-1">Business unit</Label>
                    <select
                      id="filter-business-unit"
                      value={filterBusinessUnit}
                      onChange={(e) => setFilterBusinessUnit(e.target.value)}
                      className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500 h-9"
                    >
                      <option value="">All</option>
                      {businessUnitOptions.filter(Boolean).map(bu => (
                        <option key={bu} value={bu}>{bu}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            )}
          </CardHeader>
          <CardContent>
            {mentors.length === 0 ? (
              <div className="text-center py-12">
                <GraduationCap className="w-16 h-16 text-slate-300 mx-auto mb-4" />
                <h3 className="text-xl font-semibold text-slate-900 mb-2">No Mentors Yet</h3>
                <p className="text-slate-500">Add your first mentor to get started.</p>
              </div>
            ) : filteredMentors.length === 0 ? (
              <div className="text-center py-12">
                <Search className="w-12 h-12 text-slate-300 mx-auto mb-4" />
                <h3 className="text-xl font-semibold text-slate-900 mb-2">No mentors match your filters</h3>
                <p className="text-slate-500">Try adjusting the search or business unit filter.</p>
              </div>
            ) : viewMode === 'table' ? (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-slate-200">
                      <th className="px-4 py-3 text-left text-xs font-semibold text-slate-700 uppercase tracking-wider w-8">
                        <input
                          type="checkbox"
                          checked={unpublishedFilteredMentorIds.length > 0 && selectedMentors.length === unpublishedFilteredMentorIds.length}
                          onChange={handleSelectAll}
                          className="rounded border-slate-300 text-primary focus:ring-primary"
                        />
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-slate-700 uppercase tracking-wider">Mentor</th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-slate-700 uppercase tracking-wider">Designation</th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-slate-700 uppercase tracking-wider">Business Unit</th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-slate-700 uppercase tracking-wider">Department</th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-slate-700 uppercase tracking-wider">Program</th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-slate-700 uppercase tracking-wider">Status</th>
                      <th className="px-4 py-3 text-center text-xs font-semibold text-slate-700 uppercase tracking-wider w-16">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredMentors.map((mentor) => (
                      <tr key={mentor.id} className="hover:bg-slate-50 transition-colors">
                        <td className="px-4 py-4">
                          <input
                            type="checkbox"
                            checked={selectedMentors.includes(mentor.id)}
                            onChange={() => handleSelectMentor(mentor.id)}
                            disabled={mentor.status === 'PUBLISHED'}
                            className="rounded border-slate-300 text-primary focus:ring-primary"
                          />
                        </td>
                        <td className="px-4 py-4">
                          <div className="flex items-center gap-3 max-w-[220px]">
                            <div className="relative flex-shrink-0">
                              {(mentor.has_profile_photo || mentor.profile_photo_url || mentor.user?.profile_photo_url) ? (
                                <img
                                  src={mentor.profile_photo_url || mentor.user?.profile_photo_url || apiClient.getMentorPhotoUrl(mentor.id)}
                                  alt={formatName(mentor.user.name)}
                                  loading="lazy"
                                  className="w-10 h-10 rounded-full border border-slate-200 object-cover"
                                  onError={(e) => {
                                    e.currentTarget.style.display = 'none';
                                    const next = e.currentTarget.nextElementSibling;
                                    if (next) (next as HTMLElement).classList.remove('hidden');
                                  }}
                                />
                              ) : null}
                              <div className={cn(
                                "w-10 h-10 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-600 font-semibold text-sm",
                                (mentor.has_profile_photo || mentor.profile_photo_url || mentor.user?.profile_photo_url) ? "hidden" : ""
                              )}>
                                {formatName(mentor.user.name)?.charAt(0).toUpperCase() || 'M'}
                              </div>
                            </div>
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900 truncate" title={formatName(mentor.user.name)}>{formatName(mentor.user.name)}</div>
                              <div className="text-sm text-slate-500 truncate" title={mentor.user.employee_code}>{mentor.user.employee_code}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-4">
                          <div className="max-w-[150px] truncate" title={mentor.user.designation || ''}>
                            <span className="text-sm text-slate-700">{mentor.user.designation || 'N/A'}</span>
                          </div>
                        </td>
                        <td className="px-4 py-4">
                          <div className="max-w-[150px] truncate" title={mentor.user.business_unit || ''}>
                            <span className="text-sm text-slate-700">{mentor.user.business_unit || 'N/A'}</span>
                          </div>
                        </td>
                        <td className="px-4 py-4">
                          <div className="max-w-[150px] truncate" title={mentor.user.department || ''}>
                            <span className="text-sm text-slate-700">{mentor.user.department || 'N/A'}</span>
                          </div>
                        </td>
                        <td className="px-4 py-4">
                          <div className="max-w-[120px] truncate" title={mentor.program_title || ''}>
                            <span className="text-sm text-slate-700">{mentor.program_title || 'N/A'}</span>
                          </div>
                        </td>
                        <td className="px-4 py-4">
                          <Badge
                            variant={
                              mentor.status === 'PUBLISHED' ? 'secondary' :
                                'outline'
                            }
                            className="font-semibold"
                          >
                            {mentor.status}
                          </Badge>
                        </td>
                        <td className="px-4 py-4 text-center">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" className="h-8 w-8 p-0">
                                <span className="sr-only">Open menu</span>
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onClick={() => handleViewMentor(mentor)} className="cursor-pointer">
                                <Eye className="mr-2 h-4 w-4" />
                                View Profile
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => handleEditMentor(mentor)} className="cursor-pointer">
                                <Edit className="mr-2 h-4 w-4" />
                                Edit Details
                              </DropdownMenuItem>
                              {mentor.status !== 'PUBLISHED' ? (
                                <DropdownMenuItem
                                  onClick={() => handlePublishMentor(mentor)}
                                  disabled={!isProfileComplete(mentor)}
                                  className={cn("cursor-pointer", !isProfileComplete(mentor) && "opacity-50")}
                                >
                                  <Send className="mr-2 h-4 w-4" />
                                  Publish Mentor
                                </DropdownMenuItem>
                              ) : (
                                <DropdownMenuItem onClick={() => handleUnpublishMentor(mentor)} className="cursor-pointer">
                                  <X className="mr-2 h-4 w-4" />
                                  Unpublish Mentor
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuItem
                                onClick={() => handleDeleteMentor(mentor)}
                                className="cursor-pointer text-red-600 focus:text-red-600"
                              >
                                <Trash2 className="mr-2 h-4 w-4" />
                                Delete Mentor
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                {filteredMentors.map((mentor) => {
                  return (
                    <Card key={mentor.id} className="group hover:shadow-md transition-all duration-300 border border-slate-200 hover:border-teal-200 bg-white overflow-hidden relative">
                      <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-teal-400 to-emerald-500 opacity-0 group-hover:opacity-100 transition-opacity" />

                      <CardContent className="pt-6 pb-6">
                        {/* Avatar */}
                        <div className="flex justify-center mb-4">
                          <div className="relative">
                            {(mentor.has_profile_photo || mentor.profile_photo_url || mentor.user?.profile_photo_url) ? (
                              <img
                                src={mentor.profile_photo_url || mentor.user?.profile_photo_url || apiClient.getMentorPhotoUrl(mentor.id)}
                                alt={formatName(mentor.user.name)}
                                loading="lazy"
                                className="w-20 h-20 rounded-full border border-slate-200 shadow-sm object-cover group-hover:ring-4 group-hover:ring-teal-50 transition-all"
                                onError={(e) => {
                                  // Fallback if image fails to load
                                  e.currentTarget.style.display = 'none';
                                  e.currentTarget.nextElementSibling?.classList.remove('hidden');
                                }}
                              />
                            ) : (
                              <div className="w-20 h-20 rounded-full bg-slate-50 flex items-center justify-center border border-slate-100 group-hover:bg-teal-50 group-hover:text-teal-600 transition-colors">
                                <span className="text-2xl font-bold text-slate-400 group-hover:text-teal-500 transition-colors">
                                  {formatName(mentor.user.name)?.charAt(0).toUpperCase() || 'M'}
                                </span>
                              </div>
                            )}
                            {/* Hidden fallback div for error case */}
                            <div className="hidden w-20 h-20 rounded-full bg-slate-50 flex items-center justify-center border border-slate-100 absolute top-0 left-0">
                              <span className="text-2xl font-bold text-slate-400">
                                {formatName(mentor.user.name)?.charAt(0).toUpperCase() || 'M'}
                              </span>
                            </div>
                            <div className={cn(
                              "absolute bottom-0 right-0 w-5 h-5 rounded-full border-2 border-white",
                              mentor.status === 'PUBLISHED' ? "bg-emerald-500" : "bg-slate-300"
                            )}></div>
                          </div>
                        </div>

                        {/* Mentor Info */}
                        <div className="text-center mb-4 px-2">
                          <h3 className="text-base font-bold text-slate-900 mb-1 truncate group-hover:text-teal-600 transition-colors">
                            {formatName(mentor.user.name)}
                          </h3>
                          <p className="text-xs text-slate-500 font-medium mb-1.5">{mentor.user.employee_code}</p>
                          {mentor.user.designation && (
                            <p className="text-xs text-slate-600 truncate px-4">{mentor.user.designation}</p>
                          )}
                        </div>

                        {/* Details */}
                        <div className="space-y-2 mb-4 px-2">
                          <div className="flex flex-col gap-1 text-xs bg-slate-50 p-2 rounded-lg border border-slate-100">
                            {mentor.user.business_unit && (
                              <div className="flex justify-between items-center text-slate-600">
                                <span className="text-slate-400">BU</span>
                                <span className="font-medium truncate max-w-[120px]">{mentor.user.business_unit}</span>
                              </div>
                            )}
                            {mentor.user.department && (
                              <div className="flex justify-between items-center text-slate-600">
                                <span className="text-slate-400">Dept</span>
                                <span className="font-medium truncate max-w-[120px]">{mentor.user.department}</span>
                              </div>
                            )}
                          </div>

                          <div className="flex items-center justify-center gap-2 mt-3">
                            <Badge
                              variant="outline"
                              className={cn(
                                "font-medium text-[10px] px-2 py-0.5 border-slate-200 bg-white",
                                mentor.status === 'PUBLISHED' ? "text-emerald-600 border-emerald-200 bg-emerald-50" : "text-slate-500"
                              )}
                            >
                              {mentor.status}
                            </Badge>
                          </div>

                          {mentor.linkedin_url && (
                            <div className="flex justify-center mt-2">
                              <a
                                href={mentor.linkedin_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-[#0077b5] font-medium transition-colors"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24">
                                  <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.025H3.555V9h3.564v11.458zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
                                </svg>
                                LinkedInProfile
                              </a>
                            </div>
                          )}
                        </div>

                        {/* Actions */}
                        <div className="flex items-center justify-between gap-2 pt-4 border-t border-slate-50 mt-2 px-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleViewMentor(mentor)}
                            className="h-8 w-8 p-0 rounded-full text-slate-400 hover:text-blue-600 hover:bg-blue-50"
                            title="View Profile"
                          >
                            <Eye className="w-4 h-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleEditMentor(mentor)}
                            className="h-8 w-8 p-0 rounded-full text-slate-400 hover:text-teal-600 hover:bg-teal-50"
                            title="Edit"
                          >
                            <Edit className="w-4 h-4" />
                          </Button>

                          {mentor.status !== 'PUBLISHED' ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handlePublishMentor(mentor)}
                              disabled={!isProfileComplete(mentor)}
                              className={cn(
                                "h-8 w-8 p-0 rounded-full",
                                !isProfileComplete(mentor) ? "text-slate-300" : "text-emerald-500 hover:text-emerald-700 hover:bg-emerald-50"
                              )}
                              title={!isProfileComplete(mentor) ? 'Profile incomplete' : 'Publish'}
                            >
                              <Send className="w-4 h-4" />
                            </Button>
                          ) : (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleUnpublishMentor(mentor)}
                              className="h-8 w-8 p-0 rounded-full text-amber-500 hover:text-amber-700 hover:bg-amber-50"
                              title="Unpublish"
                            >
                              <X className="w-4 h-4" />
                            </Button>
                          )}

                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleDeleteMentor(mentor)}
                            className="h-8 w-8 p-0 rounded-full text-slate-300 hover:text-red-600 hover:bg-red-50"
                            title="Delete"
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Add Mentor Dialog */}
        <Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
          <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-2xl font-bold">Add New Mentor</DialogTitle>
              <DialogDescription>Choose how you want to add the mentor</DialogDescription>
            </DialogHeader>

            {isCreatingMentor && (
              <div className="flex items-center justify-center py-4 px-4 bg-blue-50 border border-blue-200 rounded-lg mb-4">
                <Loader2 className="w-5 h-5 mr-2 animate-spin text-blue-600" />
                <span className="text-sm font-medium text-blue-900">
                  Creating mentor... Please wait. This may take a few moments.
                </span>
              </div>
            )}

            <Tabs value={activeTab} onValueChange={(v) => !isCreatingMentor && setActiveTab(v as 'oracle' | 'manual' | 'bulk')}>
              <TabsList className="grid w-full grid-cols-3">
                <TabsTrigger value="oracle" disabled={isCreatingMentor}>Search from Oracle</TabsTrigger>
                <TabsTrigger value="manual" disabled={isCreatingMentor}>Add Manually</TabsTrigger>
                <TabsTrigger value="bulk" disabled={isCreatingMentor}>Bulk Upload</TabsTrigger>
              </TabsList>

              {/* Oracle Search Tab */}
              <TabsContent value="oracle" className="space-y-4 mt-4">
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="employee-code-search">Employee Code</Label>
                    <div className="flex gap-2">
                      <Input
                        id="employee-code-search"
                        value={searchEmployeeCode}
                        onChange={(e) => setSearchEmployeeCode(e.target.value)}
                        placeholder="Enter employee code"
                        onKeyPress={(e) => e.key === 'Enter' && handleSearchEmployee()}
                      />
                      <Button
                        onClick={handleSearchEmployee}
                        disabled={searching}
                        className="gap-2"
                      >
                        <Search className="w-4 h-4" />
                        {searching ? 'Searching...' : 'Search'}
                      </Button>
                    </div>
                  </div>

                  {oracleError && (
                    <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 text-red-600" />
                      <p className="text-sm text-red-700">{oracleError}</p>
                    </div>
                  )}

                  {oracleEmployee && (
                    <div className={`p-4 border rounded-lg ${bandEligibilityError ? 'bg-amber-50 border-amber-200' : 'bg-green-50 border-green-200'}`}>
                      <div className="flex items-start gap-4">
                        {/* Employee Photo */}
                        <div className="flex-shrink-0">
                          {oracleEmployee.profile_photo_base64 ? (
                            <img
                              src={`data:image/jpeg;base64,${oracleEmployee.profile_photo_base64}`}
                              alt={formatName(oracleEmployee.name) || 'Employee'}
                              className="w-20 h-20 rounded-full border-3 border-white object-cover shadow-md"
                            />
                          ) : (
                            <div className="w-20 h-20 rounded-full bg-gradient-to-br from-teal-500 to-emerald-600 border-3 border-white flex items-center justify-center shadow-md">
                              <span className="text-2xl font-bold text-white">
                                {formatName(oracleEmployee.name)?.charAt(0).toUpperCase() || 'E'}
                              </span>
                            </div>
                          )}
                        </div>
                        {/* Employee Details */}
                        <div className="flex-1">
                          <div className="flex items-center gap-2 mb-3">
                            {bandEligibilityError ? (
                              <>
                                <AlertCircle className="w-5 h-5 text-amber-600" />
                                <span className="font-semibold text-amber-900">Employee Found - Band Not Eligible</span>
                              </>
                            ) : (
                              <>
                                <CheckCircle2 className="w-5 h-5 text-green-600" />
                                <span className="font-semibold text-green-900">Employee Found</span>
                              </>
                            )}
                          </div>
                          <div className="grid grid-cols-2 gap-3 text-sm">
                            <div>
                              <span className="font-medium text-slate-700">Name:</span>
                              <span className="ml-2 text-slate-900">{formatName(oracleEmployee.name) || 'N/A'}</span>
                            </div>
                            <div>
                              <span className="font-medium text-slate-700">Employee Code:</span>
                              <span className="ml-2 text-slate-900">{oracleEmployee.employee_code}</span>
                            </div>
                            <div>
                              <span className="font-medium text-slate-700">Email:</span>
                              <span className="ml-2 text-slate-900">{oracleEmployee.email || 'N/A'}</span>
                            </div>
                            <div>
                              <span className="font-medium text-slate-700">Designation:</span>
                              <span className="ml-2 text-slate-900">{oracleEmployee.designation || 'N/A'}</span>
                            </div>
                            <div>
                              <span className="font-medium text-slate-700">Department:</span>
                              <span className="ml-2 text-slate-900">{oracleEmployee.department || 'N/A'}</span>
                            </div>
                            <div>
                              <span className="font-medium text-slate-700">Band:</span>
                              <span className={`ml-2 font-semibold ${bandEligibilityError ? 'text-amber-700' : 'text-slate-900'}`}>
                                {oracleEmployee.band || 'N/A'}
                              </span>
                            </div>
                          </div>
                          {bandEligibilityError && (
                            <div className="mt-3 p-2 bg-amber-100 border border-amber-300 rounded text-xs text-amber-800">
                              {bandEligibilityError}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </TabsContent>

              {/* Bulk Upload Tab */}
              <TabsContent value="bulk" className="space-y-4 mt-4">
                <div className="space-y-4">
                  <div className="p-4 bg-teal-50 border border-teal-200 rounded-lg">
                    <div className="flex items-start gap-3">
                      <FileText className="w-5 h-5 text-teal-600 mt-0.5" />
                      <div className="flex-1">
                        <div className="flex items-center justify-between mb-2">
                          <h3 className="font-semibold text-teal-800">Bulk Upload Instructions</h3>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={downloadTemplate}
                            className="gap-2 text-teal-600 border-teal-200 hover:bg-teal-50"
                          >
                            <Download className="w-4 h-4" />
                            Download Template
                          </Button>
                        </div>
                        <ul className="text-sm text-slate-600 space-y-1 list-disc list-inside">
                          <li>Download the CSV template and fill in the required fields: <strong>Employee Code</strong> and <strong>Name</strong></li>
                          <li>Optional fields: <strong>About Mentor</strong>, <strong>Trivia</strong>, and <strong>LinkedIn URL</strong></li>
                          <li>The system will fetch employee details from Oracle for each employee code</li>
                          <li>Employee photos from Oracle will be automatically included</li>
                          <li>Only eligible mentors (based on program band criteria) will be created</li>
                          <li>Records with invalid employee codes or ineligible bands will be marked as failed</li>
                          <li>Existing mentors will be skipped</li>
                          <li>After upload, mentors will appear in the Manage Mentors list with status "Nominated"</li>
                        </ul>
                        <div className="mt-3 p-3 bg-white rounded border border-teal-200">
                          <p className="text-xs font-mono text-teal-800">CSV Format:</p>
                          <pre className="text-xs text-slate-600 mt-1">
                            {`Employee Code,Name,About Mentor,Trivia,LinkedIn URL
20055237,John Doe,"Experienced mentor","Led projects","https://www.linkedin.com/in/johndoe"
20055238,Jane Smith,"Expert in analytics",,"https://www.linkedin.com/in/janesmith"`}
                          </pre>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="bulk-program">Program *</Label>
                    <select
                      id="bulk-program"
                      value={mentorForm.program_id}
                      onChange={(e) => setMentorForm({ ...mentorForm, program_id: e.target.value })}
                      className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                      required
                    >
                      <option value="">Select a program</option>
                      {programs.map((program) => (
                        <option key={program.id} value={program.id}>
                          {program.title}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="bulk-file">CSV File *</Label>
                    <Input
                      id="bulk-file"
                      type="file"
                      accept=".csv"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          setBulkUploadFile(file);
                          setBulkUploadResults(null);
                        }
                      }}
                      className="cursor-pointer"
                    />
                    {bulkUploadFile && (
                      <p className="text-sm text-slate-600">
                        Selected: <span className="font-medium">{bulkUploadFile.name}</span> ({(bulkUploadFile.size / 1024).toFixed(2)} KB)
                      </p>
                    )}
                  </div>

                  <Button
                    onClick={async () => {
                      if (!bulkUploadFile || !mentorForm.program_id) {
                        alert('Please select a program and CSV file');
                        return;
                      }

                      setBulkUploading(true);
                      setBulkUploadResults(null);
                      try {
                        const result = await apiClient.bulkUploadMentors(
                          bulkUploadFile,
                          parseInt(mentorForm.program_id)
                        );
                        setBulkUploadResults(result);
                        if (result.success && result.summary.successful > 0) {
                          // Reload data to show newly created mentors in the list
                          await loadData();
                          // Show success message
                          alert(`Successfully uploaded ${result.summary.successful} mentor(s). They are now available in the Manage Mentors list for further editing.`);
                        }
                      } catch (error: any) {
                        console.error('Bulk upload error:', {
                          message: error?.message,
                          originalMessage: error?.originalMessage,
                          status: error?.status,
                          data: error?.data,
                          timestamp: new Date().toISOString()
                        });
                        const apiMessage = error?.message || error?.originalMessage || error?.data?.message;
                        alert(apiMessage || 'Something went wrong, try again.');
                      } finally {
                        setBulkUploading(false);
                      }
                    }}
                    disabled={!bulkUploadFile || !mentorForm.program_id || bulkUploading}
                    className="w-full gap-2"
                  >
                    <Upload className="w-4 h-4" />
                    {bulkUploading ? 'Uploading...' : 'Upload CSV'}
                  </Button>

                  {bulkUploadResults && (
                    <div className="space-y-4 mt-4">
                      <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                        <h3 className="font-semibold text-slate-900 mb-3">Upload Results</h3>
                        <div className="grid grid-cols-4 gap-4 mb-4">
                          <div className="text-center">
                            <p className="text-2xl font-bold text-slate-900">{bulkUploadResults.summary.total}</p>
                            <p className="text-xs text-slate-600">Total</p>
                          </div>
                          <div className="text-center">
                            <p className="text-2xl font-bold text-green-600">{bulkUploadResults.summary.successful}</p>
                            <p className="text-xs text-slate-600">Successful</p>
                          </div>
                          <div className="text-center">
                            <p className="text-2xl font-bold text-red-600">{bulkUploadResults.summary.failed}</p>
                            <p className="text-xs text-slate-600">Failed</p>
                          </div>
                          <div className="text-center">
                            <p className="text-2xl font-bold text-yellow-600">{bulkUploadResults.summary.skipped}</p>
                            <p className="text-xs text-slate-600">Skipped</p>
                          </div>
                        </div>

                        {bulkUploadResults.results.failed.length > 0 && (
                          <div className="mt-4">
                            <h4 className="font-semibold text-red-700 mb-2 flex items-center gap-2">
                              <XCircle className="w-4 h-4" />
                              Failed Records
                            </h4>
                            <div className="max-h-48 overflow-y-auto border border-red-200 rounded bg-white">
                              <table className="w-full text-sm">
                                <thead className="bg-red-50">
                                  <tr>
                                    <th className="px-3 py-2 text-left text-xs font-semibold text-red-900">Row</th>
                                    <th className="px-3 py-2 text-left text-xs font-semibold text-red-900">Employee Code</th>
                                    <th className="px-3 py-2 text-left text-xs font-semibold text-red-900">Name</th>
                                    <th className="px-3 py-2 text-left text-xs font-semibold text-red-900">Error</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {bulkUploadResults.results.failed.map((item: any, idx: number) => (
                                    <tr key={idx} className="border-t border-red-100">
                                      <td className="px-3 py-2 text-red-700">{item.row}</td>
                                      <td className="px-3 py-2 text-red-700">{item.employee_code || 'N/A'}</td>
                                      <td className="px-3 py-2 text-red-700">{item.name}</td>
                                      <td className="px-3 py-2 text-red-700 text-xs">{item.error}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}

                        {bulkUploadResults.results.skipped.length > 0 && (
                          <div className="mt-4">
                            <h4 className="font-semibold text-yellow-700 mb-2 flex items-center gap-2">
                              <AlertCircle className="w-4 h-4" />
                              Skipped Records
                            </h4>
                            <div className="max-h-48 overflow-y-auto border border-yellow-200 rounded bg-white">
                              <table className="w-full text-sm">
                                <thead className="bg-yellow-50">
                                  <tr>
                                    <th className="px-3 py-2 text-left text-xs font-semibold text-yellow-900">Row</th>
                                    <th className="px-3 py-2 text-left text-xs font-semibold text-yellow-900">Employee Code</th>
                                    <th className="px-3 py-2 text-left text-xs font-semibold text-yellow-900">Name</th>
                                    <th className="px-3 py-2 text-left text-xs font-semibold text-yellow-900">Reason</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {bulkUploadResults.results.skipped.map((item: any, idx: number) => (
                                    <tr key={idx} className="border-t border-yellow-100">
                                      <td className="px-3 py-2 text-yellow-700">{item.row}</td>
                                      <td className="px-3 py-2 text-yellow-700">{item.employee_code}</td>
                                      <td className="px-3 py-2 text-yellow-700">{item.name}</td>
                                      <td className="px-3 py-2 text-yellow-700 text-xs">{item.reason}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}

                        {bulkUploadResults.results.success.length > 0 && (
                          <div className="mt-4">
                            <h4 className="font-semibold text-green-700 mb-2 flex items-center gap-2">
                              <CheckCircle2 className="w-4 h-4" />
                              Successfully Created ({bulkUploadResults.results.success.length})
                            </h4>
                            <p className="text-sm text-green-700">
                              {bulkUploadResults.results.success.map((item: any) => formatName(item.name)).join(', ')}
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </TabsContent>

              {/* Manual Entry Tab */}
              <TabsContent value="manual" className="space-y-4 mt-4">
                <div className="space-y-4">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-700 mb-3">Basic Information</h3>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="manual-employee-code">Employee Code *</Label>
                        <Input
                          id="manual-employee-code"
                          value={manualForm.employee_code}
                          onChange={(e) => setManualForm({ ...manualForm, employee_code: e.target.value })}
                          placeholder="Enter employee code"
                          required
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="manual-email">Email *</Label>
                        <Input
                          id="manual-email"
                          type="email"
                          value={manualForm.email}
                          onChange={(e) => setManualForm({ ...manualForm, email: e.target.value })}
                          placeholder="email@essar.com"
                          required
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="manual-name">Name *</Label>
                        <Input
                          id="manual-name"
                          value={manualForm.name}
                          onChange={(e) => setManualForm({ ...manualForm, name: e.target.value })}
                          placeholder="Full name"
                          required
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="manual-alias">Alias</Label>
                        <Input
                          id="manual-alias"
                          value={manualForm.alias}
                          onChange={(e) => setManualForm({ ...manualForm, alias: e.target.value })}
                          placeholder="User alias"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="manual-contact">Contact Number</Label>
                        <Input
                          id="manual-contact"
                          value={manualForm.contact_no}
                          onChange={(e) => setManualForm({ ...manualForm, contact_no: e.target.value })}
                          placeholder="Phone number"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="manual-auth-type">Auth Type</Label>
                        <select
                          id="manual-auth-type"
                          value={manualForm.auth_type}
                          onChange={(e) => setManualForm({ ...manualForm, auth_type: e.target.value as 'LOCAL' | 'AD' })}
                          className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <option value="LOCAL">Local</option>
                          <option value="AD">Active Directory</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  <div className="border-t pt-4">
                    <h3 className="text-sm font-semibold text-slate-700 mb-3">Employee Profile Information</h3>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="manual-designation">Designation *</Label>
                        <Input
                          id="manual-designation"
                          value={manualForm.designation}
                          onChange={(e) => setManualForm({ ...manualForm, designation: e.target.value })}
                          placeholder="Enter designation"
                          required
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="manual-department">Department *</Label>
                        <Input
                          id="manual-department"
                          value={manualForm.department}
                          onChange={(e) => setManualForm({ ...manualForm, department: e.target.value })}
                          placeholder="Enter department"
                          required
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="manual-business-unit">Business Unit *</Label>
                        <Input
                          id="manual-business-unit"
                          value={manualForm.business_unit}
                          onChange={(e) => setManualForm({ ...manualForm, business_unit: e.target.value })}
                          placeholder="Enter business unit"
                          required
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="manual-location">Location</Label>
                        <Input
                          id="manual-location"
                          value={manualForm.location}
                          onChange={(e) => setManualForm({ ...manualForm, location: e.target.value })}
                          placeholder="Enter location"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="manual-band">Band</Label>
                        <Input
                          id="manual-band"
                          value={manualForm.band}
                          onChange={(e) => setManualForm({ ...manualForm, band: e.target.value })}
                          placeholder="Enter band"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </TabsContent>
            </Tabs>

            {/* Common Mentor Fields - Only show for Oracle and Manual tabs, not Bulk Upload */}
            {activeTab !== 'bulk' && (
            <div className={`space-y-4 pt-4 border-t ${isCreatingMentor ? 'opacity-60 pointer-events-none' : ''}`}>
              <div className="space-y-2">
                <Label htmlFor="mentor-program">Program *</Label>
                <select
                  id="mentor-program"
                  value={mentorForm.program_id}
                  onChange={(e) => {
                    const newProgramId = e.target.value;
                    setMentorForm({ ...mentorForm, program_id: newProgramId });
                    // Validate band eligibility if employee is already found
                    if (oracleEmployee && newProgramId) {
                      const selectedProgram = programs.find(p => p.id.toString() === newProgramId);
                      if (selectedProgram) {
                        validateBandEligibility(oracleEmployee.band, selectedProgram);
                      } else {
                        setBandEligibilityError('');
                      }
                    } else {
                      setBandEligibilityError('');
                    }
                  }}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                  required
                  disabled={isCreatingMentor}
                >
                  <option value="">Select Program</option>
                  {programs.map((program) => (
                    <option key={program.id} value={program.id}>
                      {program.title}
                    </option>
                  ))}
                </select>
              </div>
              {/* Band Eligibility Error Message */}
              {bandEligibilityError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2">
                  <AlertCircle className="w-5 h-5 text-red-600 mt-0.5 flex-shrink-0" />
                  <div className="flex-1">
                    <p className="text-sm font-semibold text-red-900 mb-1">Band Eligibility Check Failed</p>
                    <p className="text-sm text-red-700">{bandEligibilityError}</p>
                  </div>
                </div>
              )}
              <div className="space-y-2">
                <Label htmlFor="mentor-skills">About Mentor *</Label>
                <Textarea
                  id="mentor-skills"
                  value={mentorForm.skills}
                  onChange={(e) => setMentorForm({ ...mentorForm, skills: e.target.value })}
                  placeholder="Enter information about the mentor"
                  rows={3}
                  required
                  disabled={isCreatingMentor}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="mentor-achievements">Trivia</Label>
                <Textarea
                  id="mentor-achievements"
                  value={mentorForm.major_achievements}
                  onChange={(e) => setMentorForm({ ...mentorForm, major_achievements: e.target.value })}
                  placeholder="Enter trivia"
                  rows={4}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="mentor-photo">Profile Photo <span className="text-red-500">*</span></Label>
                {/* Display employee photo if eligible and available */}
                {oracleEmployee && !bandEligibilityError && (
                  <div className="mb-3 p-3 border border-slate-200 rounded-lg bg-slate-50 inline-block">
                    <p className="text-xs text-slate-600 mb-2">Employee Photo:</p>
                    {oracleEmployee.profile_photo_base64 ? (
                      <img
                        src={`data:image/jpeg;base64,${oracleEmployee.profile_photo_base64}`}
                        alt={formatName(oracleEmployee.name) || 'Employee'}
                        className="w-32 h-32 object-cover rounded-lg border-2 border-slate-200 shadow-sm"
                      />
                    ) : (
                      <div className="w-32 h-32 rounded-lg bg-gradient-to-br from-teal-500 to-emerald-600 border-2 border-slate-200 flex items-center justify-center shadow-sm">
                        <span className="text-4xl font-bold text-white">
                          {formatName(oracleEmployee.name)?.charAt(0).toUpperCase() || 'E'}
                        </span>
                      </div>
                    )}
                  </div>
                )}
                {/* Display uploaded photo preview if user uploaded a new photo */}
                {photoPreview && (
                  <div className="mb-3 p-3 border border-slate-200 rounded-lg bg-slate-50 inline-block">
                    <p className="text-xs text-slate-600 mb-2">New Photo Preview:</p>
                    <img src={photoPreview} alt="Profile Preview" className="w-32 h-32 object-cover rounded-lg border-2 border-slate-200 shadow-sm" />
                  </div>
                )}
                <Input
                  id="mentor-photo"
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoChange}
                  className="w-full px-4 py-2.5 border border-slate-200 rounded-lg bg-white text-sm file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-teal-50 file:text-teal-600 hover:file:bg-teal-100 transition-colors disabled:cursor-not-allowed disabled:opacity-50"
                  disabled={isCreatingMentor}
                />
                <p className="text-xs text-slate-500">
                  {oracleEmployee && !bandEligibilityError
                    ? "Employee photo is used when available. Upload a new photo to replace it (max 5MB, JPG/PNG)."
                    : "Upload a profile photo (max 5MB, JPG/PNG). Required."}
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="mentor-linkedin">LinkedIn URL (Optional)</Label>
                <Input
                  id="mentor-linkedin"
                  type="url"
                  value={mentorForm.linkedin_url}
                  onChange={(e) => setMentorForm({ ...mentorForm, linkedin_url: e.target.value })}
                  placeholder="https://www.linkedin.com/in/yourprofile"
                  disabled={isCreatingMentor}
                />
              </div>
            </div>
            )}

            {/* Dialog Footer - Only show for Oracle and Manual tabs, not Bulk Upload */}
            {activeTab !== 'bulk' && (
            <DialogFooter>
              <Button 
                variant="outline" 
                onClick={() => {
                  setShowAddDialog(false);
                  resetForms();
                }}
                disabled={isCreatingMentor}
              >
                Cancel
              </Button>
              <Button
                onClick={activeTab === 'oracle' ? handleCreateMentorFromOracle : handleCreateMentorManual}
                disabled={
                  isCreatingMentor ||
                  !mentorForm.program_id ||
                  !mentorForm.skills ||
                  !mentorForm.skills.trim() ||
                  (activeTab === 'oracle' && (!oracleEmployee || !!bandEligibilityError)) ||
                  (activeTab === 'manual' && (
                    !manualForm.employee_code ||
                    !manualForm.email ||
                    !manualForm.name ||
                    !manualForm.designation ||
                    !manualForm.department ||
                    !manualForm.business_unit
                  ))
                }
              >
                {isCreatingMentor ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Creating Mentor...
                  </>
                ) : (
                  <>
                    <UserPlus className="w-4 h-4 mr-2" />
                    Create Mentor
                  </>
                )}
              </Button>
            </DialogFooter>
            )}
            
            {/* Dialog Footer for Bulk Upload - Just Cancel button */}
            {activeTab === 'bulk' && (
            <DialogFooter>
              <Button 
                variant="outline" 
                onClick={() => {
                  setShowAddDialog(false);
                  resetForms();
                  setBulkUploadFile(null);
                  setBulkUploadResults(null);
                }}
                disabled={bulkUploading}
                className="w-full"
              >
                Close
              </Button>
            </DialogFooter>
            )}
          </DialogContent>
        </Dialog>

        {/* View Mentor Dialog */}
        <Dialog open={showViewDialog} onOpenChange={setShowViewDialog}>
          <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-2xl font-bold">Mentor Details</DialogTitle>
              <DialogDescription>View complete mentor information</DialogDescription>
            </DialogHeader>

            {viewingMentor && (
              <div className="space-y-6">
                {/* Profile Photo and Header */}
                <div className="flex flex-col items-center gap-4 pb-6 border-b">
                  {(() => {
                    const hasPhoto = viewingMentor.has_profile_photo || viewingMentor.profile_photo_url || viewingMentor.user?.profile_photo_url;
                    const photoSrc = viewingMentor.profile_photo_url || viewingMentor.user?.profile_photo_url || (viewingMentor.has_profile_photo ? apiClient.getMentorPhotoUrl(viewingMentor.id) : null);
                    return (
                      <>
                        {hasPhoto && photoSrc && (
                          <img
                            src={photoSrc}
                            alt={formatName(viewingMentor.user.name)}
                            className="w-32 h-32 rounded-full border-4 border-primary object-cover shadow-lg"
                            onError={(e) => {
                              e.currentTarget.style.display = 'none';
                              e.currentTarget.nextElementSibling?.classList.remove('hidden');
                            }}
                          />
                        )}
                        <div className={cn(
                          "w-32 h-32 rounded-full bg-gradient-to-br from-primary/20 to-primary/40 border-4 border-primary flex items-center justify-center shadow-lg",
                          hasPhoto && photoSrc ? "hidden" : ""
                        )}>
                          <span className="text-5xl font-bold text-primary">
                            {formatName(viewingMentor.user.name)?.charAt(0).toUpperCase() || 'M'}
                          </span>
                        </div>
                      </>
                    );
                  })()}
                  <div className="text-center">
                    <h2 className="text-2xl font-bold text-slate-900 mb-1">{formatName(viewingMentor.user.name)}</h2>
                    <p className="text-sm text-slate-600 mb-2">{viewingMentor.user.employee_code}</p>
                    {viewingMentor.user.designation && (
                      <p className="text-base font-medium text-slate-700">{viewingMentor.user.designation}</p>
                    )}
                    {viewingMentor.linkedin_url && (
                      <div className="mt-3">
                        <a
                          href={viewingMentor.linkedin_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 text-sm text-teal-600 hover:text-teal-700 font-medium"
                        >
                          <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
                            <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.025H3.555V9h3.564v11.458zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
                          </svg>
                          View LinkedIn Profile
                        </a>
                      </div>
                    )}
                  </div>
                </div>

                {/* Basic Information */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-lg">Basic Information</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <div>
                        <Label className="text-xs text-slate-500 uppercase tracking-wide">Name</Label>
                        <p className="text-base font-semibold text-slate-900">{formatName(viewingMentor.user.name)}</p>
                      </div>
                      <div>
                        <Label className="text-xs text-slate-500 uppercase tracking-wide">Employee Code</Label>
                        <p className="text-base text-slate-700">{viewingMentor.user.employee_code}</p>
                      </div>
                      <div>
                        <Label className="text-xs text-slate-500 uppercase tracking-wide">Email</Label>
                        <p className="text-base text-slate-700">
                          <a href={`mailto:${viewingMentor.user.email}`} className="text-teal-600 hover:underline">
                            {viewingMentor.user.email}
                          </a>
                        </p>
                      </div>
                      {viewingMentor.user.contact_no && (
                        <div>
                          <Label className="text-xs text-slate-500 uppercase tracking-wide">Contact Number</Label>
                          <p className="text-base text-slate-700">
                            <a href={`tel:${viewingMentor.user.contact_no}`} className="text-teal-600 hover:underline">
                              {viewingMentor.user.contact_no}
                            </a>
                          </p>
                        </div>
                      )}
                      {viewingMentor.user.designation && (
                        <div>
                          <Label className="text-xs text-slate-500 uppercase tracking-wide">Designation</Label>
                          <p className="text-base text-slate-700">{viewingMentor.user.designation}</p>
                        </div>
                      )}
                      {viewingMentor.user.department && (
                        <div>
                          <Label className="text-xs text-slate-500 uppercase tracking-wide">Department</Label>
                          <p className="text-base text-slate-700">{viewingMentor.user.department}</p>
                        </div>
                      )}
                      {viewingMentor.user.band && (
                        <div>
                          <Label className="text-xs text-slate-500 uppercase tracking-wide">Band</Label>
                          <p className="text-base text-slate-700">{viewingMentor.user.band}</p>
                        </div>
                      )}
                      {viewingMentor.linkedin_url && (
                        <div>
                          <Label className="text-xs text-slate-500 uppercase tracking-wide">LinkedIn</Label>
                          <p className="text-base text-slate-700">
                            <a
                              href={viewingMentor.linkedin_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[#FF6500] hover:underline flex items-center gap-1"
                            >
                              <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                                <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.025H3.555V9h3.564v11.458zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
                              </svg>
                              View Profile
                            </a>
                          </p>
                        </div>
                      )}
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader>
                      <CardTitle className="text-lg">Program & Status</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <div>
                        <Label className="text-xs text-slate-500 uppercase tracking-wide">Program</Label>
                        <p className="text-base font-semibold text-slate-900">{viewingMentor.program_title || 'N/A'}</p>
                      </div>
                      <div>
                        <Label className="text-xs text-slate-500 uppercase tracking-wide">Status</Label>
                        <div className="mt-1">
                          <Badge
                            variant={
                              viewingMentor.status === 'PUBLISHED' ? 'secondary' : 'outline'
                            }
                            className="font-semibold"
                          >
                            {viewingMentor.status}
                          </Badge>
                        </div>
                      </div>
                      <div>
                        <Label className="text-xs text-slate-500 uppercase tracking-wide">Current Mentee Count</Label>
                        <p className="text-base text-slate-700">{viewingMentor.current_mentee_count || 0}</p>
                      </div>
                      <div>
                        <Label className="text-xs text-slate-500 uppercase tracking-wide">Remaining Capacity</Label>
                        <p className="text-base text-slate-700">{viewingMentor.remaining_capacity || 0}</p>
                      </div>
                      <div>
                        <Label className="text-xs text-slate-500 uppercase tracking-wide">Active</Label>
                        <p className="text-base text-slate-700">{viewingMentor.status === 'PUBLISHED' ? 'Yes' : 'No'}</p>
                      </div>
                    </CardContent>
                  </Card>
                </div>

                {/* About Mentor */}
                {viewingMentor.skills && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-lg">About Mentor</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <p className="text-sm text-slate-700 whitespace-pre-wrap">{viewingMentor.skills}</p>
                    </CardContent>
                  </Card>
                )}

                {/* Trivia */}
                {viewingMentor.major_achievements && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-lg">Trivia</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <p className="text-sm text-slate-700 whitespace-pre-wrap">{viewingMentor.major_achievements}</p>
                    </CardContent>
                  </Card>
                )}

                {/* Additional Information */}
                {(viewingMentor.user.business_unit || viewingMentor.user.location || viewingMentor.qualifications || viewingMentor.user.reporting_manager_name || viewingMentor.user.reporting_manager_ecode) && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-lg">Additional Information</CardTitle>
                    </CardHeader>
                    <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {viewingMentor.user.business_unit && (
                        <div>
                          <Label className="text-xs text-slate-500 uppercase tracking-wide">Business Unit</Label>
                          <p className="text-base text-slate-700">{viewingMentor.user.business_unit}</p>
                        </div>
                      )}
                      {viewingMentor.user.location && (
                        <div>
                          <Label className="text-xs text-slate-500 uppercase tracking-wide">Location</Label>
                          <p className="text-base text-slate-700">{viewingMentor.user.location}</p>
                        </div>
                      )}
                      {viewingMentor.qualifications && (
                        <div>
                          <Label className="text-xs text-slate-500 uppercase tracking-wide">Qualifications</Label>
                          <p className="text-base text-slate-700">{viewingMentor.qualifications}</p>
                        </div>
                      )}
                      {viewingMentor.user.reporting_manager_name && (
                        <div>
                          <Label className="text-xs text-slate-500 uppercase tracking-wide">Reporting Manager</Label>
                          <p className="text-base text-slate-700">
                            {viewingMentor.user.reporting_manager_name}
                            {viewingMentor.user.reporting_manager_ecode && (
                              <span className="text-slate-500 ml-2">({viewingMentor.user.reporting_manager_ecode})</span>
                            )}
                          </p>
                        </div>
                      )}
                      {viewingMentor.user.employee_id && (
                        <div>
                          <Label className="text-xs text-slate-500 uppercase tracking-wide">Employee ID</Label>
                          <p className="text-base text-slate-700">{viewingMentor.user.employee_id}</p>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )}
              </div>
            )}

            <DialogFooter>
              <Button variant="outline" onClick={() => {
                setShowViewDialog(false);
                setViewingMentor(null);
              }}>
                Close
              </Button>
              {viewingMentor && (
                <Button onClick={() => {
                  setShowViewDialog(false);
                  handleEditMentor(viewingMentor);
                }}>
                  <Edit className="w-4 h-4 mr-2" />
                  Edit Mentor
                </Button>
              )}
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Edit Mentor Dialog */}
        <Dialog open={showEditDialog} onOpenChange={setShowEditDialog}>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-2xl font-bold">Edit Mentor</DialogTitle>
              <DialogDescription>Update mentor information</DialogDescription>
            </DialogHeader>

            {editingMentor && (
              <div className="space-y-4">
                <div className="p-4 bg-slate-50 rounded-lg">
                  <p className="text-sm font-semibold text-slate-700 mb-2">Mentor</p>
                  <p className="text-lg font-bold text-slate-900">{formatName(editingMentor.user.name)}</p>
                  <p className="text-sm text-slate-600">{editingMentor.user.employee_code}</p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="edit-program">Program *</Label>
                  <select
                    id="edit-program"
                    value={mentorForm.program_id}
                    onChange={(e) => setMentorForm({ ...mentorForm, program_id: e.target.value })}
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    required
                    disabled={isUpdatingMentor}
                  >
                    {programs.map((program) => (
                      <option key={program.id} value={program.id}>
                        {program.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="edit-skills">About Mentor *</Label>
                  <Textarea
                    id="edit-skills"
                    value={mentorForm.skills}
                    onChange={(e) => setMentorForm({ ...mentorForm, skills: e.target.value })}
                    placeholder="Enter information about the mentor"
                    rows={3}
                    required
                    disabled={isUpdatingMentor}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="edit-achievements">Trivia</Label>
                  <Textarea
                    id="edit-achievements"
                    value={mentorForm.major_achievements}
                    onChange={(e) => setMentorForm({ ...mentorForm, major_achievements: e.target.value })}
                    placeholder="Enter trivia"
                    rows={4}
                    disabled={isUpdatingMentor}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="edit-linkedin">LinkedIn URL</Label>
                  <Input
                    id="edit-linkedin"
                    type="url"
                    value={mentorForm.linkedin_url}
                    onChange={(e) => setMentorForm({ ...mentorForm, linkedin_url: e.target.value })}
                    placeholder="https://linkedin.com/in/username"
                    disabled={isUpdatingMentor}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="edit-photo">Profile Photo <span className="text-red-500">*</span></Label>
                  <div className="space-y-3">
                    {/* Display current employee photo from Mentors table */}
                    {(() => {
                      // Prioritize profile_photo_url from Mentors table, then fall back to user's photo URL
                      const existingPhotoUrl = photoPreview ||
                        editingMentor?.profile_photo_url ||
                        editingMentor?.user?.profile_photo_url ||
                        (editingMentor?.has_profile_photo ? apiClient.getMentorPhotoUrl(editingMentor.id) : null);

                      if (existingPhotoUrl) {
                        const photoSrc = photoPreview || existingPhotoUrl;
                        return (
                          <div className="mb-3 p-3 border border-slate-200 rounded-lg bg-slate-50 inline-block">
                            <p className="text-xs text-slate-600 mb-2">Current Photo:</p>
                            <img 
                              src={photoSrc} 
                              alt="Profile" 
                              className="w-32 h-32 object-cover rounded-lg border-2 border-slate-200 shadow-sm" 
                            />
                          </div>
                        );
                      }
                      return null;
                    })()}
                    <Input
                      id="edit-photo"
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoChange}
                      className="cursor-pointer"
                      disabled={isUpdatingMentor}
                    />
                    <p className="text-xs text-slate-500">Upload a new photo to replace the current photo (max 5MB, JPG/PNG)</p>
                  </div>
                </div>
              </div>
            )}

            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => {
                  if (isUpdatingMentor) return;
                  setShowEditDialog(false);
                  setEditingMentor(null);
                  resetForms();
                }}
                disabled={isUpdatingMentor}
              >
                Cancel
              </Button>
              <Button onClick={handleUpdateMentor} disabled={isUpdatingMentor}>
                {isUpdatingMentor ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Updating...
                  </>
                ) : (
                  <>
                    <Edit className="w-4 h-4 mr-2" />
                    Update Mentor
                  </>
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </Layout>
  );
};
