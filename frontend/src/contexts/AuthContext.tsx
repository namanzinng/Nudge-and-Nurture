import React, { createContext, useContext, useState, useEffect } from 'react';
import type { ReactNode } from 'react';
import { apiClient } from '@/lib/api';
import type { User, LoginRequest, LoginResponse, OracleProfile, Program } from '@/lib/api';

interface AuthContextType {
  user: User | null;
  oracleProfile: OracleProfile | null;
  activeProgram: Program | null;
  role: 'HR' | 'MENTOR' | 'MENTEE' | 'EMPLOYEE' | null;  // Primary role for backward compatibility
  roles: ('HR' | 'MENTOR' | 'MENTEE' | 'EMPLOYEE')[];  // All user roles
  token: string | null;
  login: (credentials: LoginRequest) => Promise<void>;
  logout: () => void;
  setRole: (role: 'HR' | 'MENTOR' | 'MENTEE' | 'EMPLOYEE' | null) => void;
  setRoles: (roles: ('HR' | 'MENTOR' | 'MENTEE' | 'EMPLOYEE')[]) => void;
  isAuthenticated: boolean;
  isLoading: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [oracleProfile, setOracleProfile] = useState<OracleProfile | null>(null);
  const [activeProgram, setActiveProgram] = useState<Program | null>(null);
  const [role, setRole] = useState<'HR' | 'MENTOR' | 'MENTEE' | 'EMPLOYEE' | null>(null);
  const [roles, setRoles] = useState<('HR' | 'MENTOR' | 'MENTEE' | 'EMPLOYEE')[]>([]);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    // Check for stored auth data
    const storedToken = localStorage.getItem('auth_token');
    const storedUser = localStorage.getItem('user');
    const storedRoles = localStorage.getItem('user_roles');
    const storedOracleProfile = localStorage.getItem('oracle_profile');
    const storedActiveProgram = localStorage.getItem('active_program');
    
    if (storedToken && storedUser) {
      try {
        const userData = JSON.parse(storedUser);
        setToken(storedToken);
        setUser(userData);
        setRole(userData.role || null);
        if (storedRoles) {
          setRoles(JSON.parse(storedRoles));
        } else if (userData.role) {
          // Fallback: use single role if roles array not stored
          setRoles([userData.role]);
        }
        if (storedOracleProfile) {
          setOracleProfile(JSON.parse(storedOracleProfile));
        }
        if (storedActiveProgram) {
          setActiveProgram(JSON.parse(storedActiveProgram));
        }
        apiClient.setToken(storedToken);
      } catch (error) {
        console.error('Error parsing stored user data:', error);
        localStorage.removeItem('auth_token');
        localStorage.removeItem('user');
        localStorage.removeItem('user_roles');
        localStorage.removeItem('oracle_profile');
        localStorage.removeItem('active_program');
      }
    }
    setIsLoading(false);
  }, []);

  const login = async (credentials: LoginRequest) => {
    try {
      const response: LoginResponse = await apiClient.login(credentials);
      if (response.success && response.token) {
        setUser(response.user);
        setRole(response.role);
        setRoles(response.roles || [response.role]);  // Use roles array or fallback to single role
        setToken(response.token);
        if (response.oracle_profile) {
          setOracleProfile(response.oracle_profile);
          localStorage.setItem('oracle_profile', JSON.stringify(response.oracle_profile));
        }
        if (response.active_program) {
          setActiveProgram(response.active_program);
          localStorage.setItem('active_program', JSON.stringify(response.active_program));
        }
        localStorage.setItem('user', JSON.stringify(response.user));
        localStorage.setItem('user_roles', JSON.stringify(response.roles || [response.role]));
      } else {
        // Extract error message from response if available
        const errorMessage = (response as any).message || 'Login failed. Please check your credentials.';
        throw new Error(errorMessage);
      }
    } catch (error: any) {
      // Log detailed error for debugging
      console.error('Login error:', {
        message: error.message,
        originalMessage: error.originalMessage,
        status: error.status,
        data: error.data,
        timestamp: new Date().toISOString()
      });
      // Ensure we don't set any auth data on error
      setUser(null);
      setToken(null);
      setRole(null);
      setRoles([]);
      setOracleProfile(null);
      // Re-throw the error as-is (it already has the correct message from api.ts)
      // The api.ts already handles showing actual messages for 400/401/403 errors
      throw error;
    }
  };

  const logout = () => {
    apiClient.logout();
    setUser(null);
    setOracleProfile(null);
    setActiveProgram(null);
    setRole(null);
    setRoles([]);
    setToken(null);
    localStorage.removeItem('user');
    localStorage.removeItem('user_roles');
    localStorage.removeItem('oracle_profile');
    localStorage.removeItem('active_program');
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        oracleProfile,
        activeProgram,
        role,
        roles,
        token,
        login,
        logout,
        setRole,
        setRoles,
        isAuthenticated: !!user && !!token,
        isLoading,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
