import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Building2, Briefcase, MapPin, Award, Mail, Phone } from 'lucide-react';
import { formatName } from '@/lib/utils';

interface EmployeeProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** When false, hides Experience (e.g. for mentor profile). Default true (show for mentees/others). */
  showExperience?: boolean;
  employee: {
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
    has_profile_photo?: boolean;
  } | null;
}

export const EmployeeProfileModal = ({ isOpen, onClose, showExperience = true, employee }: EmployeeProfileModalProps) => {
  if (!employee) return null;

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-2xl font-bold">Employee Profile</DialogTitle>
        </DialogHeader>

        <div className="space-y-6">
          {/* Profile Header */}
          <div className="flex items-start gap-6 pb-6 border-b">
            <div className="relative w-24 h-24 rounded-full bg-gradient-to-br from-teal-500 to-emerald-600 flex items-center justify-center text-white text-3xl font-bold flex-shrink-0 overflow-hidden">
              {employee.profile_photo_url ? (
                <>
                  <img
                    src={employee.profile_photo_url}
                    alt={formatName(employee.name)}
                    className="w-full h-full rounded-full object-cover"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                      e.currentTarget.nextElementSibling?.classList.remove('hidden');
                    }}
                  />
                  <div className="absolute inset-0 hidden w-full h-full rounded-full bg-gradient-to-br from-teal-500 to-emerald-600 items-center justify-center text-white text-3xl font-bold">
                    {formatName(employee.name).charAt(0).toUpperCase()}
                  </div>
                </>
              ) : (
                formatName(employee.name).charAt(0).toUpperCase()
              )}
            </div>
            <div className="flex-1">
              <h2 className="text-2xl font-bold text-slate-900 mb-2">{formatName(employee.name)}</h2>
              {employee.designation && (
                <p className="text-lg text-slate-600 mb-1">{employee.designation}</p>
              )}
              <div className="flex flex-wrap gap-4 mt-3 text-sm text-slate-500">
                {employee.email && (
                  <div className="flex items-center gap-2">
                    <Mail className="w-4 h-4" />
                    <span>{employee.email}</span>
                  </div>
                )}
                {employee.contact_no && (
                  <div className="flex items-center gap-2">
                    <Phone className="w-4 h-4" />
                    <span>{employee.contact_no}</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Details Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {employee.business_unit && (
              <div className="flex items-start gap-3 p-4 rounded-lg bg-blue-50 border border-blue-100">
                <Building2 className="w-5 h-5 text-blue-600 mt-0.5 flex-shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-blue-700 uppercase tracking-wide mb-1">Business Unit</p>
                  <p className="text-sm font-medium text-slate-900">{employee.business_unit}</p>
                </div>
              </div>
            )}

            {employee.department && (
              <div className="flex items-start gap-3 p-4 rounded-lg bg-indigo-50 border border-indigo-100">
                <Briefcase className="w-5 h-5 text-indigo-600 mt-0.5 flex-shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-indigo-700 uppercase tracking-wide mb-1">Department</p>
                  <p className="text-sm font-medium text-slate-900">{employee.department}</p>
                </div>
              </div>
            )}

            {employee.location && (
              <div className="flex items-start gap-3 p-4 rounded-lg bg-purple-50 border border-purple-100">
                <MapPin className="w-5 h-5 text-purple-600 mt-0.5 flex-shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-purple-700 uppercase tracking-wide mb-1">Location</p>
                  <p className="text-sm font-medium text-slate-900">{employee.location}</p>
                </div>
              </div>
            )}

            {employee.band && (
              <div className="flex items-start gap-3 p-4 rounded-lg bg-pink-50 border border-pink-100">
                <Award className="w-5 h-5 text-pink-600 mt-0.5 flex-shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-pink-700 uppercase tracking-wide mb-1">Band</p>
                  <p className="text-sm font-medium text-slate-900">{employee.band}</p>
                </div>
              </div>
            )}

            {showExperience && employee.essar_experience !== undefined && employee.essar_experience !== null && (
              <div className="flex items-start gap-3 p-4 rounded-lg bg-teal-50 border border-teal-100">
                <Award className="w-5 h-5 text-teal-600 mt-0.5 flex-shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-teal-700 uppercase tracking-wide mb-1">Experience</p>
                  <p className="text-sm font-medium text-slate-900">{employee.essar_experience} years</p>
                </div>
              </div>
            )}
          </div>

          {/* Qualifications */}
          {employee.qualifications && (
            <div className="pt-4 border-t">
              <h3 className="text-sm font-semibold text-slate-700 uppercase tracking-wide mb-3">Qualifications</h3>
              <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-wrap">{employee.qualifications}</p>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};
