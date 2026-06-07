/**
 * API Client for LMS Backend
 */

import { handleMockRequest, MOCK_MODE } from './mockApi';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000';

export interface LoginRequest {
  user_id: string;
  password: string;
}

export interface OracleProfile {
  employee_id?: string;
  designation?: string;
  business_unit?: string;
  department?: string;
  location?: string;
  band?: string;
  essar_experience?: number;
  qualifications?: string;
  reporting_manager_name?: string;
  reporting_manager_ecode?: string;
}

export interface LoginResponse {
  success: boolean;
  token: string;
  user: User;
  role: 'HR' | 'MENTOR' | 'MENTEE' | 'EMPLOYEE';  // Primary role for backward compatibility
  roles: ('HR' | 'MENTOR' | 'MENTEE' | 'EMPLOYEE')[];  // All user roles
  ldap_token?: string;
  oracle_profile?: OracleProfile;
  active_program?: Program;
  user_created?: boolean;
}

export interface OTPRequestResponse {
  success: boolean;
  message: string;
  expires_in_minutes?: number;
}

export interface OTPVerifyResponse extends LoginResponse {
  attempts_remaining?: number;
}

export interface User {
  id: number;
  name: string;
  employee_code: string;
  alias: string;
  email: string;
  contact_no?: string;
  is_active: boolean;
  designation?: string;
  business_unit?: string;
  department?: string;
  location?: string;
  band?: string;
  essar_experience?: number;
  role?: string;
  /** Absolute URL to the user's profile photo, served from media/photos/ */
  profile_photo_url?: string;
  has_profile_photo?: boolean;
  /** @deprecated use profile_photo_url instead */
  profile_photo_base64?: string;
  employee_id?: string;
  qualifications?: string;
  reporting_manager_name?: string;
  reporting_manager_ecode?: string;
}

export interface Program {
  id: number;
  title: string;
  description: string;
  start_date: string;
  end_date: string;
  mentor_grades: string[];
  mentee_grades: string[];
  token_points: number;
  max_points_per_mentor: number;
  max_mentor_selection: number;
  max_mentee_per_mentor: number;
  allow_extra_mentee_pairings?: boolean;
  allow_reassignment?: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  mentor_selection_enabled?: boolean;
  mentor_selection_start_message?: string;
}

export interface Mentor {
  id: number;
  user: User;
  user_id?: number; // For creation
  program: number;
  program_title?: string;
  skills: string;
  major_achievements?: string;
  status: 'NOMINATED' | 'PUBLISHED'; // NOMINATED when HR adds, PUBLISHED when HR publishes
  // Deprecated fields - kept for backward compatibility, use status instead
  is_active?: boolean;
  is_published?: boolean;
  is_live?: boolean;
  current_mentee_count?: number;
  remaining_capacity?: number;
  /** Absolute URL to the mentor's profile photo, served from media/photos/ */
  profile_photo_url?: string;
  has_profile_photo?: boolean;
  /** @deprecated use profile_photo_url instead */
  profile_photo_base64?: string;
  qualifications?: string;
  designation?: string;
  business_unit?: string;
  department?: string;
  location?: string;
  band?: string;
  essar_experience?: number;
  linkedin_url?: string;
}

export interface Employee {
  id: number;
  employee_code: string;
  employee_id?: string;
  employee_name?: string;
  username?: string;
  assignment_type?: string;
  business_unit?: string;
  department?: string;
  designation?: string;
  band?: string;
  work_email?: string;
  data_source?: string;
  created_at?: string;
  updated_at?: string;
}

export interface Mentee {
  id: number;
  user: User;
  program: number;
  program_title?: string;
  skills?: string;
  about_me?: string;
  learning_goals?: string;
  status: 'ENROLLED' | 'PROFILE_COMPLETE' | 'MENTOR_SELECTED' | 'PAIRED';
  is_active: boolean;
  enrolled_at: string;
  /** Absolute URL to the mentee's profile photo, served from media/photos/ */
  profile_photo_url?: string;
  has_profile_photo?: boolean;
  /** @deprecated use profile_photo_url instead */
  profile_photo_base64?: string;
  // Oracle Employee Profile fields (from mentees table)
  employee_id?: string;
  designation?: string;
  business_unit?: string;
  department?: string;
  location?: string;
  band?: string;
  essar_experience?: number;
  qualifications?: string;
  linkedin_url?: string;
}

export interface MentorSelection {
  id: number;
  mentee: number;
  mentee_name?: string;
  mentor: number;
  mentor_name?: string;
  mentor_designation?: string;
  mentor_department?: string;
  points_allocated: number;
  learning_goals: string;
  source?: 'DIRECTORY' | 'FIND_MY_MENTOR';
  submitted_at: string;
}

export interface MentorNominationRequest {
  id: number; // selection id
  source: 'FIND_MY_MENTOR';
  points_allocated: number;
  learning_goals: string;
  submitted_at: string;
  mentee: Mentee;
  mentor: Mentor;
  mentee_name: string;
  mentee_employee_code: string;
  mentor_name: string;
  mentor_employee_code: string;
  mentor_status: 'NOMINATED' | 'PUBLISHED';
  rejected_at?: string;
  rejection_reason?: string;
  rejected_by?: number;
  rejected_by_name?: string;
}

export interface MentorMenteePairing {
  id: number;
  mentor: number;
  mentor_name?: string;
  mentor_designation?: string;
  mentor_department?: string;
  mentor_business_unit?: string;
  mentee: number;
  mentee_name?: string;
  mentee_designation?: string;
  mentee_department?: string;
  mentee_business_unit?: string;
  program: number;
  program_title?: string;
  points_allocated: number;
  status: 'DRAFT' | 'PENDING' | 'ACCEPTED' | 'DECLINED';
  decline_reason?: string;
  is_manual_allocation: boolean;
  is_published?: boolean;
  learning_goals?: string;
  created_at: string;
  published_at?: string;
}

class ApiClient {
  private baseURL: string;
  private token: string | null = null;
  // Request deduplication: track in-flight requests
  private pendingRequests: Map<string, Promise<any>> = new Map();
  // Response caching: Store GET responses
  private responseCache: Map<string, { timestamp: number; data: any }> = new Map();
  private CACHE_DURATION = 5 * 60 * 1000; // 5 minutes

  constructor(baseURL: string) {
    this.baseURL = baseURL;
    this.token = localStorage.getItem('auth_token');
  }

  setToken(token: string | null) {
    this.token = token;
    if (token) {
      localStorage.setItem('auth_token', token);
    } else {
      localStorage.removeItem('auth_token');
    }
  }

  private async request<T>(
    endpoint: string,
    options: RequestInit = {}
  ): Promise<T> {
    if (MOCK_MODE) {
      return handleMockRequest<T>(endpoint, options, this.token);
    }

    const url = `${this.baseURL}${endpoint}`;

    // Create a unique key for request deduplication (only for GET requests)
    const isGetRequest = !options.method || options.method === 'GET';
    const requestKey = isGetRequest ? `${options.method || 'GET'}:${url}` : null;

    // Check if there's already a pending request for this endpoint
    if (requestKey && this.pendingRequests.has(requestKey)) {
      return this.pendingRequests.get(requestKey)!;
    }

    // Check cache for GET requests
    if (isGetRequest && requestKey) {
      const cached = this.responseCache.get(requestKey);
      if (cached && Date.now() - cached.timestamp < this.CACHE_DURATION) {
        return Promise.resolve(cached.data);
      }
    }

    // Invalidate cache entries related to the mutated resource on non-GET requests.
    // Only clear keys whose path overlaps with the mutated endpoint, preserving
    // unrelated cached responses (e.g. a POST to /api/pairings/ doesn't need to
    // bust the /api/programs/ or /api/mentors/ caches).
    if (!isGetRequest) {
      const mutatedPath = endpoint.split('?')[0].replace(/\/\d+\//, '/');
      for (const key of this.responseCache.keys()) {
        const cachedPath = key.replace(/^GET:/, '').split('?')[0].replace(/\/\d+\//, '/');
        if (cachedPath.startsWith(mutatedPath) || mutatedPath.startsWith(cachedPath)) {
          this.responseCache.delete(key);
        }
      }
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string> || {}),
    };

    if (this.token) {
      headers['Authorization'] = `Token ${this.token}`;
    }

    // Create the request promise
    const requestPromise = (async (): Promise<T> => {
      let response: Response;
      try {
        response = await fetch(url, {
          ...options,
          headers,
        });
      } catch (error: any) {
        // Remove from pending requests on error
        if (requestKey) {
          this.pendingRequests.delete(requestKey);
        }
        // Handle network errors (connection refused, timeout, etc.)
        if (error instanceof TypeError && error.message === 'Failed to fetch') {
          const isProduction = import.meta.env.PROD || !this.baseURL.includes('localhost');
          const message = isProduction
            ? "We're having trouble connecting to the service. Please try again in a few minutes. If the issue persists, please contact your administrator."
            : `Cannot connect to backend server at ${this.baseURL}. Please ensure the backend is running (e.g. python manage.py runserver).`;
          throw new Error(message);
        }
        // Re-throw other errors
        throw error;
      }

      if (!response.ok) {
        // Remove from pending requests on error
        if (requestKey) {
          this.pendingRequests.delete(requestKey);
        }

        let errorResponse: any = {};
        try {
          errorResponse = await response.json();
        } catch {
          errorResponse = { message: `HTTP error! status: ${response.status}` };
        }

        // Log detailed error for debugging
        console.error('API Error:', {
          status: response.status,
          endpoint: url,
          errorResponse,
          timestamp: new Date().toISOString()
        });

        // Extract error message from various possible response formats
        const errorMessage = errorResponse.message ||
          errorResponse.detail ||
          errorResponse.error ||
          (errorResponse.success === false ? errorResponse.message : null) ||
          '';

        // Show API message whenever backend sends one (4xx and 5xx with message, e.g. Oracle/validation errors).
        // Only show generic message when there is no meaningful message (code/DB/connection failures).
        const hasApiMessage = typeof errorMessage === 'string' && errorMessage.trim().length > 0;
        const userFacingMessage = hasApiMessage
          ? errorMessage.trim()
          : 'Something went wrong, try again.';

        // Create error with appropriate message
        const error = new Error(userFacingMessage);
        (error as any).status = response.status;
        (error as any).data = errorResponse;
        (error as any).originalMessage = errorMessage; // Keep original for logging
        throw error;
      }

      // 204 No Content (e.g. DELETE) has no body - do not call response.json()
      if (response.status === 204) {
        if (requestKey) {
          this.pendingRequests.delete(requestKey);
        }
        return undefined as T;
      }

      const result = await response.json();

      // Remove from pending requests on success
      if (requestKey) {
        this.pendingRequests.delete(requestKey);
      }

      // Cache successful GET responses
      if (isGetRequest && requestKey) {
        this.responseCache.set(requestKey, {
          timestamp: Date.now(),
          data: result
        });
      }

      return result;
    })();

    // Store the promise for GET requests to enable deduplication
    if (requestKey) {
      this.pendingRequests.set(requestKey, requestPromise);
    }

    return requestPromise;
  }

  // Authentication
  async login(credentials: LoginRequest): Promise<LoginResponse> {
    const response = await this.request<LoginResponse>('/api/login/', {
      method: 'POST',
      body: JSON.stringify(credentials),
    });
    if (response.success && response.token) {
      this.setToken(response.token);
    }
    return response;
  }

  logout() {
    this.setToken(null);
    localStorage.removeItem('auth_token');
    localStorage.removeItem('user');
    localStorage.removeItem('oracle_profile');
    localStorage.removeItem('active_program');
  }

  // OTP-based Authentication
  async requestOTP(email: string): Promise<OTPRequestResponse> {
    return this.request<OTPRequestResponse>('/api/otp/request/', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  }

  async verifyOTP(email: string, otpCode: string): Promise<OTPVerifyResponse> {
    const response = await this.request<OTPVerifyResponse>('/api/otp/verify/', {
      method: 'POST',
      body: JSON.stringify({ email, otp_code: otpCode }),
    });
    if (response.success && response.token) {
      this.setToken(response.token);
    }
    return response;
  }

  // Programs
  async getPrograms(): Promise<Program[]> {
    const response = await this.request<any>('/api/programs/');
    // Handle paginated response (Django REST framework default)
    if (response && typeof response === 'object' && 'results' in response) {
      return response.results as Program[];
    }
    // Handle direct array response
    if (Array.isArray(response)) {
      return response;
    }
    return [];
  }

  async getActiveProgram(): Promise<Program | null> {
    try {
      return await this.request<Program>('/api/programs/active/');
    } catch {
      return null;
    }
  }

  async createProgram(program: Partial<Program>): Promise<Program> {
    return this.request<Program>('/api/programs/', {
      method: 'POST',
      body: JSON.stringify(program),
    });
  }

  async updateProgram(id: number, program: Partial<Program>): Promise<Program> {
    return this.request<Program>(`/api/programs/${id}/`, {
      method: 'PATCH',
      body: JSON.stringify(program),
    });
  }

  async deleteProgram(id: number): Promise<void> {
    return this.request(`/api/programs/${id}/`, {
      method: 'DELETE',
    });
  }

  // Mentors
  async getMentors(): Promise<Mentor[]> {
    const response = await this.request<any>('/api/mentors/');
    // Handle paginated response
    if (response && typeof response === 'object' && 'results' in response) {
      return response.results as Mentor[];
    }
    // Handle direct array response
    return Array.isArray(response) ? response : [];
  }

  async getMentor(id: number): Promise<Mentor> {
    return this.request(`/api/mentors/${id}/`);
  }

  async createMentor(mentor: Partial<Mentor>): Promise<Mentor> {
    return this.request<Mentor>('/api/mentors/', {
      method: 'POST',
      body: JSON.stringify(mentor),
    });
  }

  async searchEmployee(employeeCode: string): Promise<any> {
    return this.request('/api/mentors/search_employee/', {
      method: 'POST',
      body: JSON.stringify({ employee_code: employeeCode }),
    });
  }

  async publishMentor(id: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/api/mentors/${id}/publish/`, {
      method: 'POST',
    });
  }

  async bulkPublishMentors(mentorIds: number[]): Promise<{ success: boolean; message: string; published_count: number }> {
    return this.request('/api/mentors/bulk_publish/', {
      method: 'POST',
      body: JSON.stringify({ mentor_ids: mentorIds }),
    });
  }

  async bulkUnpublishMentors(mentorIds: number[]): Promise<{ success: boolean; message: string; unpublished_count: number }> {
    return this.request('/api/mentors/bulk_unpublish/', {
      method: 'POST',
      body: JSON.stringify({ mentor_ids: mentorIds }),
    });
  }

  async bulkUploadMentors(file: File, programId: number): Promise<{
    success: boolean;
    message: string;
    summary: {
      total: number;
      successful: number;
      failed: number;
      skipped: number;
    };
    results: {
      success: Array<{ row: number; employee_code: string; name: string; mentor_id: number }>;
      failed: Array<{ row: number; employee_code: string | null; name: string; error: string }>;
      skipped: Array<{ row: number; employee_code: string; name: string; reason: string }>;
    };
  }> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('program_id', programId.toString());

    // Use the same token as other API calls
    const token = this.token || localStorage.getItem('auth_token');
    
    const headers: Record<string, string> = {};
    if (token) {
      headers['Authorization'] = `Token ${token}`;
    }
    // Don't set Content-Type for FormData - browser will set it with boundary

    const response = await fetch(`${this.baseURL}/api/mentors/bulk_upload/`, {
      method: 'POST',
      headers,
      body: formData,
    });

    if (!response.ok) {
      let errorResponse: any = {};
      try {
        errorResponse = await response.json();
      } catch {
        errorResponse = { message: `HTTP error! status: ${response.status}` };
      }
      
      const errorMessage = errorResponse.message || errorResponse.error || `Bulk upload failed (${response.status})`;
      throw new Error(errorMessage);
    }

    return response.json();
  }

  // Employees (central employee data). Optional pagination and search.
  async getEmployees(params?: { page?: number; search?: string }): Promise<{
    results: Employee[];
    count: number;
    next: string | null;
    previous: string | null;
  }> {
    const searchParams = new URLSearchParams();
    if (params?.page != null) searchParams.set('page', String(params.page));
    if (params?.search != null && params.search.trim() !== '') searchParams.set('search', params.search.trim());
    const query = searchParams.toString();
    const url = query ? `/api/employees/?${query}` : '/api/employees/';
    const response = await this.request<any>(url);
    if (response && typeof response === 'object' && 'results' in response) {
      return {
        results: response.results as Employee[],
        count: response.count ?? response.results.length,
        next: response.next ?? null,
        previous: response.previous ?? null,
      };
    }
    const arr = Array.isArray(response) ? response : [];
    return { results: arr, count: arr.length, next: null, previous: null };
  }

  async uploadEmployeesExcel(file: File): Promise<{
    success: boolean;
    message: string;
    summary: { total_rows: number; successful: number; created?: number; updated?: number; failed: number };
    results: { success: Array<{ row: number; employee_code: string; employee_name: string; created: boolean }>; failed: Array<{ row: number; employee_code: string; error: string }> };
  }> {
    const formData = new FormData();
    formData.append('file', file);
    const token = this.token || localStorage.getItem('auth_token');
    const headers: Record<string, string> = {};
    if (token) headers['Authorization'] = `Token ${token}`;
    const response = await fetch(`${this.baseURL}/api/employees/upload_excel/`, {
      method: 'POST',
      headers,
      body: formData,
    });
    if (!response.ok) {
      let err: any = {};
      try { err = await response.json(); } catch { err = { message: `HTTP ${response.status}` }; }
      throw new Error(err.message || err.error || 'Upload failed');
    }
    return response.json();
  }

  async makeMentorLive(id: number): Promise<void> {
    return this.request(`/api/mentors/${id}/make_live/`, {
      method: 'POST',
    });
  }

  async updateMentor(id: number, mentor: Partial<Mentor>): Promise<Mentor> {
    return this.request<Mentor>(`/api/mentors/${id}/`, {
      method: 'PATCH',
      body: JSON.stringify(mentor),
    });
  }

  async deleteMentor(id: number): Promise<void> {
    return this.request(`/api/mentors/${id}/`, {
      method: 'DELETE',
    });
  }

  async createUserManual(userData: {
    employee_code: string;
    email: string;
    name: string;
    alias?: string;
    contact_no?: string;
    password?: string;
    auth_type?: 'LOCAL' | 'AD';
  }): Promise<{ success: boolean; message: string; user: User }> {
    return this.request('/api/users/create_manual/', {
      method: 'POST',
      body: JSON.stringify(userData),
    });
  }

  async updateUser(userId: number, userData: Partial<User>): Promise<User> {
    return this.request<User>(`/api/users/${userId}/`, {
      method: 'PATCH',
      body: JSON.stringify(userData),
    });
  }

  // Mentees
  async getMentees(): Promise<Mentee[]> {
    const response = await this.request<any>('/api/mentees/');
    // Handle paginated response
    if (response && typeof response === 'object' && 'results' in response) {
      return response.results as Mentee[];
    }
    // Handle direct array response
    return Array.isArray(response) ? response : [];
  }

  async getMentee(id: number): Promise<Mentee> {
    return this.request<Mentee>(`/api/mentees/${id}/`);
  }

  async enrollInProgram(): Promise<Mentee> {
    return this.request<Mentee>('/api/mentees/enroll/', {
      method: 'POST',
    });
  }

  async completeProfile(id: number, data: { skills?: string; about_me?: string; profile_photo?: string; linkedin_url?: string }): Promise<Mentee> {
    return this.request<Mentee>(`/api/mentees/${id}/complete_profile/`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateMenteeProfile(id: number, data: { skills?: string; about_me?: string; profile_photo?: string; linkedin_url?: string }): Promise<Mentee> {
    return this.request<Mentee>(`/api/mentees/${id}/update_profile/`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  }

  async updateMentorProfile(id: number, data: { skills?: string; major_achievements?: string; profile_photo?: string; linkedin_url?: string }): Promise<Mentor> {
    return this.request<Mentor>(`/api/mentors/${id}/update_profile/`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  }

  // Mentor Selections
  async getMentorSelections(): Promise<MentorSelection[]> {
    const response = await this.request<any>('/api/mentor-selections/');
    // Handle paginated response
    if (response && typeof response === 'object' && 'results' in response) {
      return response.results as MentorSelection[];
    }
    // Handle direct array response
    return Array.isArray(response) ? response : [];
  }

  async getSelectedMentorsDetails(): Promise<{ mentors: Mentor[]; count: number }> {
    return this.request('/api/mentor-selections/get_selected_mentors_details/');
  }

  async submitMentorSelections(selections: Array<{ mentor_id: number; points: number }>, learning_goals: string): Promise<any> {
    return this.request('/api/mentor-selections/submit_selections/', {
      method: 'POST',
      body: JSON.stringify({ selections, learning_goals }),
    });
  }

  async getLeaderboard(): Promise<{
    success: boolean;
    leaderboard: Array<{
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
        pairing_id?: number;
        is_sent?: boolean;
        learning_goals?: string;
      }>;
    }>;
    total_mentors: number;
  }> {
    return this.request('/api/mentor-selections/leaderboard/');
  }

  async sendToMentor(selectionId: number): Promise<{ success: boolean; message: string; pairing: MentorMenteePairing }> {
    return this.request('/api/mentor-selections/send_to_mentor/', {
      method: 'POST',
      body: JSON.stringify({ selection_id: selectionId }),
    });
  }

  // Pairings
  async getPairings(): Promise<MentorMenteePairing[]> {
    const response = await this.request<any>('/api/pairings/');
    // Handle paginated response
    if (response && typeof response === 'object' && 'results' in response) {
      return response.results as MentorMenteePairing[];
    }
    // Handle direct array response
    return Array.isArray(response) ? response : [];
  }

  async runMatchingEngine(): Promise<any> {
    return this.request('/api/pairings/run_matching_engine/', {
      method: 'POST',
    });
  }

  async releaseToMentors(): Promise<any> {
    return this.request('/api/pairings/release_to_mentors/', {
      method: 'POST',
    });
  }

  async acceptPairing(id: number): Promise<void> {
    return this.request(`/api/pairings/${id}/accept/`, {
      method: 'POST',
    });
  }

  async declinePairing(id: number, reason: string): Promise<void> {
    return this.request(`/api/pairings/${id}/decline/`, {
      method: 'POST',
      body: JSON.stringify({ decline_reason: reason }),
    });
  }

  async publishPairing(id: number): Promise<{ message: string; pairing: MentorMenteePairing }> {
    return this.request(`/api/pairings/${id}/publish/`, {
      method: 'POST',
    });
  }

  async getAssignedMentors(): Promise<MentorMenteePairing[]> {
    // This will return only published and accepted pairings for the current mentee
    return this.getPairings();
  }

  async createManualPairing(mentorId: number, menteeId: number): Promise<{ success: boolean; message: string; pairing: MentorMenteePairing }> {
    return this.request('/api/pairings/create_manual_pairing/', {
      method: 'POST',
      body: JSON.stringify({ mentor_id: mentorId, mentee_id: menteeId }),
    });
  }

  async unassignMentee(pairingId: number): Promise<{ success: boolean; message: string; pairing_id: number }> {
    return this.request(`/api/pairings/${pairingId}/unassign/`, {
      method: 'POST',
    });
  }

  // Find Your Mentor - Search and Nominate
  async searchEmployeeForMentee(employeeCode?: string, email?: string): Promise<{
    success: boolean;
    employee?: {
      name: string;
      employee_code: string;
      email: string;
      designation: string;
      business_unit: string;
      department: string;
    };
    message?: string;
  }> {
    const body: any = {};
    if (employeeCode) body.employee_code = employeeCode;
    if (email) body.email = email;

    return this.request('/api/mentor-selections/search_employee/', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  async nominateMentor(employeeCode: string, points: number, learningGoals?: string): Promise<{
    success: boolean;
    message: string;
    selection?: MentorSelection;
    pairing?: MentorMenteePairing;
  }> {
    return this.request('/api/mentor-selections/nominate_mentor/', {
      method: 'POST',
      body: JSON.stringify({
        employee_code: employeeCode,
        points,
        learning_goals: learningGoals || '',
      }),
    });
  }

  // HR - Pending Find My Mentor nomination requests
  async getPendingNominations(): Promise<{
    success: boolean;
    count: number;
    requests: MentorNominationRequest[];
  }> {
    return this.request('/api/mentor-selections/pending_nominations/');
  }

  // HR - Rejected Find My Mentor nomination requests
  async getRejectedNominations(): Promise<{
    success: boolean;
    count: number;
    requests: MentorNominationRequest[];
    message?: string;
  }> {
    return this.request('/api/mentor-selections/rejected_nominations/');
  }

  // HR - Approve Find My Mentor nomination request
  async approveNomination(selectionId: number): Promise<{
    success: boolean;
    message: string;
    mentor_id: number;
    pairing: MentorMenteePairing;
    request: MentorNominationRequest;
  }> {
    return this.request('/api/mentor-selections/approve_nomination/', {
      method: 'POST',
      body: JSON.stringify({ selection_id: selectionId }),
    });
  }

  // HR - Reject Find My Mentor nomination request
  async rejectNomination(selectionId: number, rejectionReason: string): Promise<{
    success: boolean;
    message: string;
    rejection_reason: string;
  }> {
    return this.request('/api/mentor-selections/reject_nomination/', {
      method: 'POST',
      body: JSON.stringify({ 
        selection_id: selectionId,
        rejection_reason: rejectionReason 
      }),
    });
  }

  // Check if mentee has any existing pairing (published or unpublished, accepted or pending)
  async checkMenteePairing(menteeId: number): Promise<{
    has_pairing: boolean;
    pairing?: MentorMenteePairing;
  }> {
    try {
      // Get all pairings (HR can see all pairings)
      const pairings = await this.getPairings();
      // Find any accepted or pending pairing for this mentee (published or unpublished)
      const existingPairing = pairings.find(
        p => p.mentee === menteeId && (p.status === 'ACCEPTED' || p.status === 'PENDING')
      );
      return {
        has_pairing: !!existingPairing,
        pairing: existingPairing
      };
    } catch (error) {
      console.error('Error checking mentee pairing:', error);
      // Return false on error to allow approval attempt (backend will validate)
      return {
        has_pairing: false
      };
    }
  }

  async selectMentor(mentorId: number, points: number, learningGoals?: string): Promise<{
    success: boolean;
    message: string;
    selection?: MentorSelection;
  }> {
    return this.request('/api/mentor-selections/select_mentor/', {
      method: 'POST',
      body: JSON.stringify({
        mentor_id: mentorId,
        points,
        learning_goals: learningGoals || '',
      }),
    });
  }

  async getSelectionSummary(): Promise<{
    total_mentors: number;
    max_mentors: number;
    total_points: number;
    max_points: number;
    remaining_points: number;
    remaining_mentor_slots: number;
    selections: MentorSelection[];
  }> {
    return this.request('/api/mentor-selections/get_selection_summary/');
  }

  // Email Templates
  async getEmailTemplates(): Promise<EmailTemplate[]> {
    const response = await this.request<any>('/api/email-templates/');
    if (Array.isArray(response)) {
      return response;
    } else if (response && typeof response === 'object' && 'results' in response) {
      return (response as any).results;
    }
    return [];
  }

  async activateEmailTemplate(id: number): Promise<void> {
    return this.request(`/api/email-templates/${id}/activate/`, {
      method: 'POST',
    });
  }

  async deactivateEmailTemplate(id: number): Promise<void> {
    return this.request(`/api/email-templates/${id}/deactivate/`, {
      method: 'POST',
    });
  }

  async updateEmailTemplate(id: number, data: { subject: string; body_html: string; body_text: string }): Promise<EmailTemplate> {
    return this.request(`/api/email-templates/${id}/`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  getMentorPhotoUrl(mentorId: number): string {
    return `${this.baseURL}/api/mentors/${mentorId}/photo/`;
  }

  getMenteePhotoUrl(menteeId: number): string {
    return `${this.baseURL}/api/mentees/${menteeId}/photo/`;
  }

  getUserPhotoUrl(userId: number): string {
    return `${this.baseURL}/api/users/${userId}/photo/`;
  }
}

export interface EmailTemplate {
  id: number;
  template_type: string;
  subject: string;
  body_html: string;
  body_text: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export const apiClient = new ApiClient(API_BASE_URL);
