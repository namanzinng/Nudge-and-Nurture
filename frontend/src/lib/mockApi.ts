/**
 * Mock API Interceptor for LMS Frontend
 */

export const MOCK_MODE = true;

const mockActiveProgram = {
  id: 1,
  title: "Leadership Accelerator 2026",
  description: "Nudge & Nurture is a premium development initiative for high-potential leads. Program guidelines expect active, weekly alignment, goals definition, and peer evaluations.\n\n**Program Objectives:**\n- Foster collaborative leadership skillsets across departments.\n- Facilitate knowledge transfer from senior management.\n- Promote continuous feedback and career growth.",
  start_date: "2026-02-01",
  end_date: "2026-12-31",
  mentor_grades: ["M1", "M2", "M3"],
  mentee_grades: ["E1", "E2", "E3"],
  token_points: 100,
  max_points_per_mentor: 50,
  max_mentor_selection: 3,
  max_mentee_per_mentor: 2,
  is_active: true,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  mentor_selection_enabled: true,
  mentor_selection_start_message: "Bidding is open until the end of the month."
};

const mockPrograms = [mockActiveProgram];

const mockMentors = [
  {
    id: 101,
    user: {
      id: 201,
      name: "Sarah Jenkins",
      employee_code: "M101",
      alias: "sjenkins",
      email: "sarah.jenkins@essar.com",
      is_active: true,
      designation: "Director of Marketing",
      business_unit: "Marketing & Communications",
      department: "Brand Management",
      location: "London",
      band: "M1",
      essar_experience: 12
    },
    program: 1,
    program_title: "Leadership Accelerator 2026",
    skills: "Digital Strategy, Leadership, Mentorship, Communications",
    major_achievements: "Led brand transformation across 4 continents.",
    status: "PUBLISHED"
  },
  {
    id: 102,
    user: {
      id: 202,
      name: "Liam O'Connell",
      employee_code: "M102",
      alias: "loconnell",
      email: "liam.oconnell@essar.com",
      is_active: true,
      designation: "Tech Lead",
      business_unit: "Technology",
      department: "Engineering",
      location: "Dublin",
      band: "M2",
      essar_experience: 8
    },
    program: 1,
    program_title: "Leadership Accelerator 2026",
    skills: "Cloud Architecture, Go, Python, Software Engineering",
    major_achievements: "Designed high-scale transaction backend.",
    status: "PUBLISHED"
  },
  {
    id: 103,
    user: {
      id: 203,
      name: "Priya Sharma",
      employee_code: "M103",
      alias: "psharma",
      email: "priya.sharma@essar.com",
      is_active: true,
      designation: "Product Manager",
      business_unit: "Product",
      department: "Growth",
      location: "San Francisco",
      band: "M2",
      essar_experience: 6
    },
    program: 1,
    program_title: "Leadership Accelerator 2026",
    skills: "Agile, Product Launch, UX Research",
    major_achievements: "Launched N2N internal beta with 200+ users.",
    status: "PUBLISHED"
  }
];

const mockMentees = [
  {
    id: 301,
    user: {
      id: 401,
      name: "Sarah Chen",
      employee_code: "E101",
      alias: "schen",
      email: "sarah.chen@essar.com",
      is_active: true,
      designation: "Senior Analyst",
      business_unit: "Strategy",
      department: "Corporate Development",
      location: "Mumbai",
      band: "E1",
      essar_experience: 3
    },
    program: 1,
    program_title: "Leadership Accelerator 2026",
    skills: "Financial Modeling, Data Analysis",
    about_me: "Aspiring corporate development leader seeking strategic mentorship.",
    learning_goals: "Improve financial modeling and strategic planning skills.",
    status: "MENTOR_SELECTED",
    is_active: true,
    enrolled_at: "2026-02-05T00:00:00Z"
  },
  {
    id: 302,
    user: {
      id: 402,
      name: "David Kim",
      employee_code: "E102",
      alias: "dkim",
      email: "david.kim@essar.com",
      is_active: true,
      designation: "Marketing Specialist",
      business_unit: "Marketing & Communications",
      department: "Brand Management",
      location: "Seoul",
      band: "E2",
      essar_experience: 4
    },
    program: 1,
    program_title: "Leadership Accelerator 2026",
    skills: "SEO, Social Media",
    about_me: "Eager to learn brand strategy and international marketing from senior leaders.",
    learning_goals: "Gain global marketing exposure.",
    status: "MENTOR_SELECTED",
    is_active: true,
    enrolled_at: "2026-02-06T00:00:00Z"
  }
];

const mockPairings = [
  {
    id: 501,
    mentor: 101,
    mentor_name: "Sarah Jenkins",
    mentor_designation: "Director of Marketing",
    mentor_department: "Brand Management",
    mentor_business_unit: "Marketing & Communications",
    mentee: 301,
    mentee_name: "Sarah Chen",
    mentee_designation: "Senior Analyst",
    mentee_department: "Corporate Development",
    mentee_business_unit: "Strategy",
    program: 1,
    program_title: "Leadership Accelerator 2026",
    points_allocated: 45,
    status: "PENDING",
    is_manual_allocation: false,
    is_published: true,
    created_at: "2026-02-10T11:00:00Z",
    learning_goals: "Improve financial modeling and strategic planning skills."
  },
  {
    id: 502,
    mentor: 102,
    mentor_name: "Liam O'Connell",
    mentor_designation: "Tech Lead",
    mentor_department: "Engineering",
    mentor_business_unit: "Technology",
    mentee: 302,
    mentee_name: "David Kim",
    mentee_designation: "Marketing Specialist",
    mentee_department: "Brand Management",
    mentee_business_unit: "Marketing & Communications",
    program: 1,
    program_title: "Leadership Accelerator 2026",
    points_allocated: 30,
    status: "ACCEPTED",
    is_manual_allocation: false,
    is_published: true,
    created_at: "2026-02-10T11:00:00Z",
    learning_goals: "Gain global marketing exposure."
  }
];

const mockLeaderboard = {
  success: true,
  total_mentors: 3,
  leaderboard: [
    {
      rank: 1,
      mentor_id: 101,
      mentor_name: "Sarah Jenkins",
      mentor_designation: "Director of Marketing",
      mentor_department: "Brand Management",
      mentor_business_unit: "Marketing & Communications",
      total_points: 45,
      mentee_count: 1,
      selections: [
        {
          id: 601,
          mentee_id: 301,
          mentee_name: "Sarah Chen",
          mentee_business_unit: "Strategy",
          mentee_department: "Corporate Development",
          points_allocated: 45,
          submitted_at: "2026-02-09T11:05:00Z",
          pairing_id: 501,
          is_sent: true,
          learning_goals: "Improve financial modeling and strategic planning skills."
        }
      ]
    },
    {
      rank: 2,
      mentor_id: 102,
      mentor_name: "Liam O'Connell",
      mentor_designation: "Tech Lead",
      mentor_department: "Engineering",
      mentor_business_unit: "Technology",
      total_points: 30,
      mentee_count: 1,
      selections: [
        {
          id: 602,
          mentee_id: 302,
          mentee_name: "David Kim",
          mentee_business_unit: "Marketing & Communications",
          mentee_department: "Brand Management",
          points_allocated: 30,
          submitted_at: "2026-02-09T11:10:00Z",
          pairing_id: 502,
          is_sent: true,
          learning_goals: "Gain global marketing exposure."
        }
      ]
    },
    {
      rank: 3,
      mentor_id: 103,
      mentor_name: "Priya Sharma",
      mentor_designation: "Product Manager",
      mentor_department: "Growth",
      mentor_business_unit: "Product",
      total_points: 10,
      mentee_count: 1,
      selections: [
        {
          id: 603,
          mentee_id: 301,
          mentee_name: "Sarah Chen",
          mentee_business_unit: "Strategy",
          mentee_department: "Corporate Development",
          points_allocated: 10,
          submitted_at: "2026-02-09T11:05:00Z",
          pairing_id: null,
          is_sent: false,
          learning_goals: "Learn product scaling."
        }
      ]
    }
  ]
};

const mockPendingNominations = {
  success: true,
  count: 0,
  requests: []
};

const mockSelectionSummary = {
  total_mentors: 2,
  max_mentors: 3,
  total_points: 75,
  max_points: 100,
  remaining_points: 25,
  remaining_mentor_slots: 1,
  selections: [
    {
      id: 601,
      mentee: 301,
      mentor: 101,
      mentor_name: "Sarah Jenkins",
      mentor_designation: "Director of Marketing",
      mentor_department: "Brand Management",
      points_allocated: 45,
      learning_goals: "Improve financial modeling and strategic planning skills.",
      submitted_at: "2026-02-09T11:05:00Z"
    },
    {
      id: 602,
      mentee: 301,
      mentor: 102,
      mentor_name: "Liam O'Connell",
      mentor_designation: "Tech Lead",
      mentor_department: "Engineering",
      points_allocated: 30,
      learning_goals: "Gain cloud architecture experience.",
      submitted_at: "2026-02-09T11:10:00Z"
    }
  ]
};

const mockHRUser = {
  id: 1,
  name: "Sarah Miller",
  employee_code: "HR001",
  alias: "smiller",
  email: "sarah.miller@essar.com",
  is_active: true,
  role: "HR",
  designation: "HR Head",
  business_unit: "Corporate HR",
  department: "Talent Development"
};

const mockMentorUser = {
  id: 2,
  name: "John Doe",
  employee_code: "M100",
  alias: "jdoe",
  email: "john.doe@essar.com",
  is_active: true,
  role: "MENTOR",
  designation: "General Manager",
  business_unit: "Operations",
  department: "Management"
};

const mockMenteeUser = {
  id: 3,
  name: "Alex Chen",
  employee_code: "E100",
  alias: "achen",
  email: "alex.chen@essar.com",
  is_active: true,
  role: "MENTEE",
  designation: "Senior Analyst",
  business_unit: "Strategy",
  department: "Corporate Development"
};

const mockEmployeeUser = {
  id: 4,
  name: "Robert Frost",
  employee_code: "E002",
  alias: "rfrost",
  email: "robert.frost@essar.com",
  is_active: true,
  role: "EMPLOYEE",
  designation: "Business Analyst",
  business_unit: "Strategy",
  department: "Corporate Development"
};

export async function handleMockRequest<T>(
  endpoint: string,
  options: RequestInit,
  token: string | null
): Promise<T> {
  // Simulate network delay
  await new Promise((resolve) => setTimeout(resolve, 300));

  const path = endpoint.split('?')[0];

  // 1. Auth requests
  if (path === '/api/login/') {
    const creds = JSON.parse(options.body as string);
    const userId = creds.user_id.toLowerCase();

    let user = mockHRUser;
    let role: 'HR' | 'MENTOR' | 'MENTEE' | 'EMPLOYEE' = 'HR';
    
    if (userId.includes('mentor') || userId === 'mentor') {
      user = mockMentorUser;
      role = 'MENTOR';
    } else if (userId.includes('mentee') || userId === 'mentee') {
      user = mockMenteeUser;
      role = 'MENTEE';
    } else if (userId.includes('employee') || userId === 'employee') {
      user = mockEmployeeUser;
      role = 'EMPLOYEE';
    }

    return {
      success: true,
      token: "mock-auth-token-" + role.toLowerCase(),
      user: user,
      role: role,
      roles: [role],
      active_program: mockActiveProgram
    } as unknown as T;
  }

  if (path === '/api/otp/request/') {
    return {
      success: true,
      message: "OTP sent successfully (Use any code like 123456 to login)",
      expires_in_minutes: 10
    } as unknown as T;
  }

  if (path === '/api/otp/verify/') {
    const body = JSON.parse(options.body as string);
    const email = body.email.toLowerCase();

    let user = mockHRUser;
    let role: 'HR' | 'MENTOR' | 'MENTEE' | 'EMPLOYEE' = 'HR';
    
    if (email.includes('mentor') || email === 'mentor') {
      user = mockMentorUser;
      role = 'MENTOR';
    } else if (email.includes('mentee') || email === 'mentee') {
      user = mockMenteeUser;
      role = 'MENTEE';
    } else if (email.includes('employee') || email === 'employee') {
      user = mockEmployeeUser;
      role = 'EMPLOYEE';
    }

    return {
      success: true,
      token: "mock-auth-token-" + role.toLowerCase(),
      user: user,
      role: role,
      roles: [role],
      active_program: mockActiveProgram
    } as unknown as T;
  }

  // 2. Active Program
  if (path === '/api/programs/active/') {
    return mockActiveProgram as unknown as T;
  }

  // 3. Programs
  if (path === '/api/programs/') {
    return mockPrograms as unknown as T;
  }

  // 4. Mentors
  if (path === '/api/mentors/') {
    return mockMentors as unknown as T;
  }

  // 5. Mentees
  if (path === '/api/mentees/') {
    return mockMentees as unknown as T;
  }

  // 6. Pairings
  if (path === '/api/pairings/') {
    // If it's a mentor token, only return their pairings
    if (token && token.includes('mentor')) {
      return mockPairings.filter(p => p.mentor === 102) as unknown as T;
    }
    // If it's a mentee token, only return their pairings
    if (token && token.includes('mentee')) {
      return mockPairings.filter(p => p.mentee === 301) as unknown as T;
    }
    return mockPairings as unknown as T;
  }

  // 7. Selections summary
  if (path === '/api/mentor-selections/get_selection_summary/') {
    return mockSelectionSummary as unknown as T;
  }

  // 8. Leaderboard
  if (path === '/api/mentor-selections/leaderboard/') {
    return mockLeaderboard as unknown as T;
  }

  // 9. Pending nominations
  if (path === '/api/mentor-selections/pending_nominations/') {
    return mockPendingNominations as unknown as T;
  }

  // 10. Rejected nominations
  if (path === '/api/mentor-selections/rejected_nominations/') {
    return { success: true, count: 0, requests: [] } as unknown as T;
  }

  // 11. Employees
  if (path === '/api/employees/') {
    return { results: [], count: 0, next: null, previous: null } as unknown as T;
  }

  // 12. Email templates
  if (path === '/api/email-templates/') {
    return [] as unknown as T;
  }

  // Default fallback empty array or object
  return {} as unknown as T;
}
