import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { apiClient } from '@/lib/api';
import { ProgramDetailsModal } from '@/components/ProgramDetailsModal';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Lock, KeyRound, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

// Set to 'true' in .env to show Active Directory login tab; primary login is Email OTP
const ENABLE_ACTIVE_DIRECTORY_LOGIN = import.meta.env.VITE_ENABLE_ACTIVE_DIRECTORY_LOGIN === 'true';

export const Login = () => {
  const [loginMethod, setLoginMethod] = useState<'ad' | 'otp'>('otp');
  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [otpEmail, setOtpEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isRequestingOTP, setIsRequestingOTP] = useState(false);
  const [showProgramModal, setShowProgramModal] = useState(false);
  const [emailError, setEmailError] = useState('');
  const [emailTouched, setEmailTouched] = useState(false);
  const [resendCooldownSeconds, setResendCooldownSeconds] = useState(0);
  const { login, activeProgram } = useAuth();
  const navigate = useNavigate();

  // Resend OTP cooldown timer
  useEffect(() => {
    if (resendCooldownSeconds <= 0) return;
    const timer = setInterval(() => setResendCooldownSeconds((s) => (s <= 1 ? 0 : s - 1)), 1000);
    return () => clearInterval(timer);
  }, [resendCooldownSeconds]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);

    try {
      if (loginMethod === 'ad') {
        await login({ user_id: userId, password });
      } else {
        // OTP login
        const response = await apiClient.verifyOTP(otpEmail, otpCode);
        if (response.success && response.token) {
          await login({ user_id: otpEmail, password: '' });
        }
      }
      // Show program modal if active program exists
      if (activeProgram) {
        setShowProgramModal(true);
      } else {
        navigate('/dashboard');
      }
    } catch (err: any) {
      // Log detailed error for debugging
      console.error('Login error:', {
        message: err.message,
        originalMessage: err.originalMessage,
        status: err.status,
        data: err.data,
        timestamp: new Date().toISOString()
      });
      // Display the actual error message (api.ts already handles showing real messages for 400/401/403)
      toast.error(err.message || 'Something went wrong, try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleRequestOTP = async (e: React.FormEvent) => {
    e.preventDefault();

    // Validate email before submitting
    const validationError = validateEmail(otpEmail);
    if (validationError) {
      setEmailError(validationError);
      setEmailTouched(true);
      return;
    }

    setIsRequestingOTP(true);

    try {
      const response = await apiClient.requestOTP(otpEmail);
      if (response.success) {
        setOtpSent(true);
        setResendCooldownSeconds(response.expires_in_minutes ? Math.min(60, response.expires_in_minutes * 60) : 60);
        toast.success("OTP Sent Successfully", {
          description: `Please check your email (${otpEmail}) for the code.`
        });
        setEmailError('');
      } else {
        toast.error(response.message || 'Failed to send OTP');
      }
    } catch (err: any) {
      console.error('OTP request error:', {
        message: err?.message,
        originalMessage: err?.originalMessage,
        status: err?.status,
        data: err?.data,
        timestamp: new Date().toISOString()
      });
      const apiMessage = err?.message || err?.originalMessage || err?.data?.message;
      toast.error(apiMessage || 'Something went wrong, try again.');
    } finally {
      setIsRequestingOTP(false);
    }
  };

  const handleResendOTP = async () => {
    if (resendCooldownSeconds > 0 || isRequestingOTP || !otpEmail.trim()) return;
    const validationError = validateEmail(otpEmail);
    if (validationError) {
      toast.error(validationError);
      return;
    }
    setIsRequestingOTP(true);
    try {
      const response = await apiClient.requestOTP(otpEmail);
      if (response.success) {
        // Clear OTP input field when resending
        setOtpCode('');
        setResendCooldownSeconds(response.expires_in_minutes ? Math.min(60, response.expires_in_minutes * 60) : 60);
        toast.success("OTP resent", {
          description: `A new code has been sent to ${otpEmail}.`
        });
      } else {
        toast.error(response.message || 'Failed to resend OTP');
      }
    } catch (err: any) {
      toast.error(err.message || 'Something went wrong, try again.');
    } finally {
      setIsRequestingOTP(false);
    }
  };

  const handleOTPVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);

    try {
      const response = await apiClient.verifyOTP(otpEmail, otpCode);
      if (response.success && response.token) {
        // The verifyOTP method already sets the token in apiClient
        // Update localStorage
        localStorage.setItem('user', JSON.stringify(response.user));
        localStorage.setItem('user_roles', JSON.stringify(response.roles || [response.role]));
        if (response.oracle_profile) {
          localStorage.setItem('oracle_profile', JSON.stringify(response.oracle_profile));
        }
        if (response.active_program) {
          localStorage.setItem('active_program', JSON.stringify(response.active_program));
        }

        // Reload page to update auth context
        window.location.href = '/dashboard';
      } else {
        toast.error((response as any).message || 'Invalid OTP code');
      }
    } catch (err: any) {
      toast.error(err.message || 'OTP verification failed. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleCloseProgramModal = () => {
    setShowProgramModal(false);
    navigate('/dashboard');
  };

  const validateEmail = (email: string): string => {
    if (!email) {
      return '';
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return "Please include an '@' in the email address. '" + email + "' is missing an '@'.";
    }
    return '';
  };

  const handleEmailBlur = () => {
    setEmailTouched(true);
    const validationError = validateEmail(otpEmail);
    setEmailError(validationError);
  };

  const handleEmailChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setOtpEmail(value);
    if (emailTouched && emailError) {
      const validationError = validateEmail(value);
      setEmailError(validationError);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] relative overflow-hidden">
      {/* Minimalistic Background - Removed complex gradients and orbs */}
      <div className="absolute inset-0 bg-[radial-gradient(#e5e7eb_1px,transparent_1px)] [background-size:16px_16px] opacity-[0.4]"></div>

      <div className="w-full max-w-[420px] mx-4 relative z-10 animate-fade-in-up">
        {/* Simplified Card with minimal shadow */}
        <Card className="shadow-xl bg-white/90 backdrop-blur-sm border-slate-100">
          <CardHeader className="space-y-4 pb-6 pt-8 text-center">
            {/* Minimal Logo Area */}
            <div className="mx-auto h-20 w-auto flex items-center justify-center mb-2">
              <img src="/Logo.png" alt="Nudge and Nurture" className="h-full w-auto object-contain" />
            </div>

            <div>
              <CardTitle className="text-2xl font-bold text-slate-800 tracking-tight">
                Welcome !
              </CardTitle>
              <p className="text-sm text-slate-500 mt-1.5 font-medium">Enter your details to access your account</p>
            </div>
          </CardHeader>

          <CardContent className="space-y-6 pb-8 px-8">
            {/* Login Method Toggle - only when Active Directory is enabled (Email OTP is primary) */}
            {ENABLE_ACTIVE_DIRECTORY_LOGIN && (
              <div className="flex gap-2 p-1 bg-slate-50 rounded-lg border border-slate-100">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setLoginMethod('otp');
                    setOtpSent(false);
                  }}
                  className={`flex-1 gap-2 text-sm font-medium transition-all ${loginMethod === 'otp'
                    ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200/50'
                    : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100/50'
                    }`}
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  Email OTP
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setLoginMethod('ad');
                    setOtpSent(false);
                  }}
                  className={`flex-1 gap-2 text-sm font-medium transition-all ${loginMethod === 'ad'
                    ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200/50'
                    : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100/50'
                    }`}
                >
                  <Lock className="w-3.5 h-3.5" />
                  Active Directory
                </Button>
              </div>
            )}

            {loginMethod === 'ad' ? (
              <form onSubmit={handleSubmit} className="space-y-5">
                <div className="space-y-2">
                  <Label htmlFor="userId" className="text-sm font-medium text-slate-700"> User ID </Label>
                  <Input
                    id="userId"
                    type="text"
                    value={userId}
                    onChange={(e) => setUserId(e.target.value)}
                    required
                    placeholder="Enter user ID"
                    className="h-10 bg-white border-slate-200 focus:border-teal-500 focus:ring-teal-500/20"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="password" className="text-sm font-medium text-slate-700"> Password </Label>
                  <Input
                    id="password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    placeholder="Enter password"
                    className="h-10 bg-white border-slate-200 focus:border-teal-500 focus:ring-teal-500/20"
                  />
                </div>

                <Button
                  type="submit"
                  disabled={isLoading}
                  className="w-full h-10 bg-teal-600 hover:bg-teal-700 text-white font-medium shadow-md shadow-teal-500/20 transition-all flex items-center justify-center gap-2"
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-white" />
                      <span>Authenticating...</span>
                    </>
                  ) : (
                    'Sign In'
                  )}
                </Button>
              </form>
            ) : (
              <div className="space-y-5">
                {!otpSent ? (
                  <form onSubmit={handleRequestOTP} className="space-y-5">
                    <div className="space-y-2">
                      <Label htmlFor="otpEmail" className="text-sm font-medium text-slate-700"> Organization Email </Label>
                      <div className="relative">
                        <Input
                          id="otpEmail"
                          type="email"
                          value={otpEmail}
                          onChange={handleEmailChange}
                          onBlur={handleEmailBlur}
                          required
                          placeholder="name@organization.com"
                          className={`h-10 bg-white border-slate-200 focus:border-teal-500 focus:ring-teal-500/20 ${emailError && emailTouched ? 'border-red-500 focus:border-red-500 focus:ring-red-500/20' : ''
                            }`}
                        />
                        {emailError && emailTouched && (
                          <p className="text-xs text-red-500 mt-1">{emailError}</p>
                        )}
                      </div>
                    </div>

                    <Button
                      type="submit"
                      disabled={isRequestingOTP}
                      className="w-full h-10 bg-teal-600 hover:bg-teal-700 text-white font-medium shadow-md shadow-teal-500/20 transition-all flex items-center justify-center gap-2"
                    >
                      {isRequestingOTP ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin text-white" />
                          <span>Sending OTP...</span>
                        </>
                      ) : (
                        'Send OTP'
                      )}
                    </Button>
                  </form>
                ) : (
                  <form onSubmit={handleOTPVerify} className="space-y-5">
                    {/* Removed inline success div here, relying on Toast */}

                    <div className="space-y-2">
                      <Label htmlFor="otpCode" className="text-sm font-medium text-slate-700"> Enter OTP </Label>
                      <Input
                        id="otpCode"
                        type="text"
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        required
                        placeholder="000000"
                        maxLength={6}
                        className="h-10 text-center tracking-widest font-mono text-lg bg-white border-slate-200 focus:border-teal-500 focus:ring-teal-500/20"
                      />
                      <div className="flex items-center justify-center gap-2 flex-wrap">
                        <p className="text-xs text-slate-400">Check your email for the code.</p>
                        <Button
                          type="button"
                          variant="link"
                          size="sm"
                          className="h-auto p-0 text-xs text-teal-600 hover:text-teal-700 font-medium"
                          onClick={handleResendOTP}
                          disabled={isRequestingOTP || resendCooldownSeconds > 0}
                        >
                          {resendCooldownSeconds > 0
                            ? `Resend OTP (${resendCooldownSeconds}s)`
                            : isRequestingOTP
                              ? 'Sending...'
                              : 'Resend OTP'}
                        </Button>
                      </div>
                    </div>

                    <div className="flex gap-3">
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => {
                          setOtpSent(false);
                          setOtpCode('');
                        }}
                        className="flex-1 h-10 text-slate-500 hover:text-slate-700 hover:bg-slate-100"
                      >
                        Change Email
                      </Button>
                      <Button
                        type="submit"
                        disabled={isLoading || otpCode.length !== 6}
                        className="flex-1 h-10 bg-teal-600 hover:bg-teal-700 text-white font-medium shadow-md shadow-teal-500/20 flex items-center justify-center gap-2"
                      >
                        {isLoading ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin text-white" />
                            <span>Verifying...</span>
                          </>
                        ) : (
                          'Login'
                        )}
                      </Button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Footer */}
        <p className="text-center text-xs text-slate-400 mt-8">
          &copy; {new Date().getFullYear()} Nudge and Nurture. All rights reserved. Developed and maintained by Black Box Web Team.
        </p>
      </div>

      <ProgramDetailsModal
        isOpen={showProgramModal}
        onClose={handleCloseProgramModal}
      />
    </div>
  );
};
