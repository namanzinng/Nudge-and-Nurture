import { useState, useEffect, useMemo } from 'react';
import { Layout } from '@/components/Layout';
import { apiClient } from '@/lib/api';
import type { Mentee, Program } from '@/lib/api';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Users,
  Search,
  Eye,
  LayoutGrid,
  Table,
} from 'lucide-react';
import { TableSkeleton, StatsSkeleton } from '@/components/ui/skeleton';
import { cn, formatName } from '@/lib/utils';

export const ManageMentees = () => {
  const [mentees, setMentees] = useState<Mentee[]>([]);
  const [programs, setPrograms] = useState<Program[]>([]);
  const [loading, setLoading] = useState(true);
  const [showViewDialog, setShowViewDialog] = useState(false);
  const [viewingMentee, setViewingMentee] = useState<Mentee | null>(null);
  const [viewMode, setViewMode] = useState<'table' | 'card'>('table');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterBusinessUnit, setFilterBusinessUnit] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<string>('');

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const [menteesData, programsData] = await Promise.all([
        apiClient.getMentees(),
        apiClient.getPrograms(),
      ]);
      setMentees(menteesData);
      setPrograms(programsData);
    } catch (error) {
      console.error('Error loading data:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleViewMentee = (mentee: Mentee) => {
    setViewingMentee(mentee);
    setShowViewDialog(true);
  };

  const getMenteeBusinessUnit = (m: Mentee) => (m.user?.business_unit ?? m.business_unit ?? '').trim();

  const businessUnitOptions = useMemo(() => {
    const set = new Set<string>();
    mentees.forEach(m => {
      const bu = getMenteeBusinessUnit(m);
      if (bu) set.add(bu);
    });
    return ['', ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [mentees]);

  const filteredMentees = mentees.filter(mentee => {
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      const bu = getMenteeBusinessUnit(mentee).toLowerCase();
      const match =
        mentee.user.name?.toLowerCase().includes(query) ||
        mentee.user.employee_code?.toLowerCase().includes(query) ||
        mentee.user.email?.toLowerCase().includes(query) ||
        mentee.user.designation?.toLowerCase().includes(query) ||
        mentee.user.department?.toLowerCase().includes(query) ||
        (bu && bu.includes(query));
      if (!match) return false;
    }
    if (filterBusinessUnit !== '' && getMenteeBusinessUnit(mentee) !== filterBusinessUnit) return false;
    if (filterStatus !== '' && mentee.status !== filterStatus) return false;
    return true;
  });

  const getProgramTitle = (programId: number) => {
    const program = programs.find(p => p.id === programId);
    return program?.title || 'Unknown Program';
  };

  if (loading) {
    return (
      <Layout title="Manage Mentees">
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
    <Layout title="Manage Mentees">
      <div className="space-y-6 container-responsive py-4 sm:py-6 animate-fade-in">
        {/* Page Header */}
        <div className="mb-6">
          <div className="flex items-center gap-4 mb-3">
            <div className="w-12 h-12 rounded-xl bg-teal-50 flex items-center justify-center text-teal-600 ring-1 ring-teal-200">
              <Users className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">Manage Mentees</h1>
              <p className="text-slate-500 mt-1 text-sm sm:text-base">View and manage all mentees in the system</p>
            </div>
          </div>
        </div>

        {/* Stats Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card className="border-0 shadow-sm bg-white ring-1 ring-slate-100">
            <CardHeader className="pb-2">
              <CardDescription className="text-xs font-bold uppercase tracking-wider text-slate-500">Total Mentees</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-center gap-2">
                <Users className="w-5 h-5 text-teal-600" />
                <p className="text-3xl font-bold text-slate-900">{mentees.length}</p>
              </div>
            </CardContent>
          </Card>

          <Card className="border-0 shadow-sm bg-white ring-1 ring-slate-100">
            <CardHeader className="pb-2">
              <CardDescription className="text-xs font-bold uppercase tracking-wider text-slate-500">Enrolled</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-teal-500" />
                <p className="text-3xl font-bold text-slate-900">
                  {mentees.filter(m => m.status === 'ENROLLED').length}
                </p>
              </div>
            </CardContent>
          </Card>

          <Card className="border-0 shadow-sm bg-white ring-1 ring-slate-100">
            <CardHeader className="pb-2">
              <CardDescription className="text-xs font-bold uppercase tracking-wider text-slate-500">Profile Complete</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-blue-500" />
                <p className="text-3xl font-bold text-slate-900">
                  {mentees.filter(m => m.status === 'PROFILE_COMPLETE').length}
                </p>
              </div>
            </CardContent>
          </Card>

          <Card className="border-0 shadow-sm bg-white ring-1 ring-slate-100">
            <CardHeader className="pb-2">
              <CardDescription className="text-xs font-bold uppercase tracking-wider text-slate-500">Paired</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-green-500" />
                <p className="text-3xl font-bold text-slate-900">
                  {mentees.filter(m => m.status === 'PAIRED').length}
                </p>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Search, Filters and View Toggle */}
        <div className="flex flex-col gap-4">
          <div className="flex flex-col sm:flex-row gap-4 items-stretch sm:items-center justify-between flex-wrap">
            <div className="relative flex-1 w-full sm:max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <Input
                placeholder="Search by name, employee code, email, designation..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10 border-slate-200 focus:border-teal-500 focus:ring-teal-500/20"
              />
            </div>
            <div className="flex flex-wrap gap-3 items-end">
              <div className="min-w-[140px]">
                <Label htmlFor="filter-business-unit" className="text-xs font-medium text-slate-500 block mb-1">Business unit</Label>
                <select
                  id="filter-business-unit"
                  value={filterBusinessUnit}
                  onChange={(e) => setFilterBusinessUnit(e.target.value)}
                  className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                >
                  <option value="">All</option>
                  {businessUnitOptions.filter(Boolean).map(bu => (
                    <option key={bu} value={bu}>{bu}</option>
                  ))}
                </select>
              </div>
              <div className="min-w-[140px]">
                <Label htmlFor="filter-status" className="text-xs font-medium text-slate-500 block mb-1">Status</Label>
                <select
                  id="filter-status"
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                  className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                >
                  <option value="">All</option>
                  <option value="ENROLLED">Enrolled</option>
                  <option value="PROFILE_COMPLETE">Profile Complete</option>
                  <option value="MENTOR_SELECTED">Mentor Selected</option>
                  <option value="PAIRED">Paired</option>
                </select>
              </div>
              <div className="flex gap-2">
                <Button
                  variant={viewMode === 'table' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setViewMode('table')}
                  className="gap-2"
                >
                  <Table className="w-4 h-4" />
                  Table
                </Button>
                <Button
                  variant={viewMode === 'card' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setViewMode('card')}
                  className="gap-2"
                >
                  <LayoutGrid className="w-4 h-4" />
                  Cards
                </Button>
              </div>
            </div>
          </div>
        </div>

        {/* Mentees List */}
        {filteredMentees.length === 0 ? (
          <Card className="p-12 text-center">
            <Users className="w-12 h-12 text-slate-300 mx-auto mb-4" />
            <p className="text-slate-600 font-medium">No mentees found</p>
            {searchQuery && (
              <p className="text-sm text-slate-500 mt-2">Try adjusting your search query</p>
            )}
          </Card>
        ) : viewMode === 'table' ? (
          <Card className="border-0 shadow-sm bg-white ring-1 ring-slate-100 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-slate-50/50 border-b border-slate-100">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Name</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Employee Code</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Email</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Designation</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Department</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Status</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Program</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {filteredMentees.map((mentee) => (
                    <tr key={mentee.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-3 max-w-[220px]">
                          <div className="relative flex-shrink-0">
                            {(mentee.has_profile_photo || mentee.profile_photo_url || mentee.user?.profile_photo_url) ? (
                              <img
                                src={mentee.profile_photo_url || mentee.user?.profile_photo_url || apiClient.getMenteePhotoUrl(mentee.id)}
                                alt={formatName(mentee.user.name)}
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
                              (mentee.has_profile_photo || mentee.profile_photo_url || mentee.user?.profile_photo_url) ? "hidden" : ""
                            )}>
                              {formatName(mentee.user.name)?.charAt(0).toUpperCase() || 'M'}
                            </div>
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-slate-900 truncate" title={formatName(mentee.user.name)}>{formatName(mentee.user.name)}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-sm text-slate-600">{mentee.user.employee_code}</td>
                      <td className="px-4 py-3.5 text-sm text-slate-600">{mentee.user.email || 'N/A'}</td>
                      <td className="px-4 py-3.5 text-sm text-slate-600">{mentee.user.designation || 'N/A'}</td>
                      <td className="px-4 py-3.5 text-sm text-slate-600">{mentee.user.department || 'N/A'}</td>
                      <td className="px-4 py-3.5">
                        <Badge
                          variant="outline"
                          className={cn(
                            "font-medium text-xs px-2 py-0.5 border-slate-200 bg-white",
                            mentee.status === 'PAIRED' ? "text-green-600 border-green-200 bg-green-50" :
                              mentee.status === 'PROFILE_COMPLETE' ? "text-blue-600 border-blue-200 bg-blue-50" :
                                mentee.status === 'MENTOR_SELECTED' ? "text-purple-600 border-purple-200 bg-purple-50" : "text-sky-600 border-sky-200 bg-sky-50"
                          )}
                        >
                          {mentee.status.replace('_', ' ')}
                        </Badge>
                      </td>
                      <td className="px-4 py-3.5 text-sm text-slate-600">{getProgramTitle(mentee.program)}</td>
                      <td className="px-4 py-3.5">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleViewMentee(mentee)}
                          className="gap-1 text-slate-400 hover:text-teal-600 hover:bg-teal-50 h-8"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span className="text-xs">View</span>
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredMentees.map((mentee) => (
              <Card
                key={mentee.id}
                className="group border border-slate-200 shadow-sm hover:shadow-md transition-all duration-300 bg-white overflow-hidden"
              >
                <div className="h-1.5 w-full bg-gradient-to-r from-teal-500 to-sky-500"></div>
                <CardContent className="p-4 space-y-4">

                  {/* Header: Photo & Status */}
                  <div className="flex justify-between items-start gap-3">
                    <div className="relative w-12 h-12 rounded-full overflow-hidden border border-slate-100 shadow-sm flex-shrink-0">
                      {(mentee.has_profile_photo || mentee.profile_photo_url || mentee.user?.profile_photo_url) ? (
                        <img
                          src={mentee.profile_photo_url || mentee.user?.profile_photo_url || apiClient.getMenteePhotoUrl(mentee.id)}
                          alt={formatName(mentee.user.name)}
                          className="w-full h-full object-cover"
                          onError={(e) => {
                            e.currentTarget.style.display = 'none';
                            e.currentTarget.nextElementSibling?.classList.remove('hidden');
                          }}
                        />
                      ) : null}
                      <div className={cn(
                        "absolute inset-0 w-full h-full bg-slate-50 flex items-center justify-center text-slate-400 font-bold text-lg",
                        (mentee.has_profile_photo || mentee.profile_photo_url || mentee.user?.profile_photo_url) ? "hidden" : ""
                      )}>
                        {formatName(mentee.user.name)?.charAt(0).toUpperCase() || 'M'}
                      </div>
                    </div>
                    <Badge
                      variant="outline"
                      className={cn(
                        "text-[10px] font-medium px-2 py-0.5 border-0",
                        mentee.status === 'PAIRED' ? "bg-green-50 text-green-700" :
                          mentee.status === 'PROFILE_COMPLETE' ? "bg-blue-50 text-blue-700" :
                            mentee.status === 'MENTOR_SELECTED' ? "bg-purple-50 text-purple-700" : "bg-sky-50 text-sky-700"
                      )}
                    >
                      {mentee.status.replace('_', ' ')}
                    </Badge>
                  </div>

                  {/* Identity */}
                  <div>
                    <h3 className="font-bold text-slate-800 text-sm truncate" title={mentee.user.name}>
                      {formatName(mentee.user.name)}
                    </h3>
                    <p className="text-xs text-slate-500 truncate">{mentee.user.designation || 'N/A'}</p>
                  </div>

                  {/* Info Grid - Minimal */}
                  <div className="grid grid-cols-2 gap-y-2 gap-x-1 text-xs text-slate-600">
                    <div className="col-span-2">
                      <span className="text-slate-400 text-[10px] uppercase font-semibold">Department</span>
                      <p className="truncate font-medium">{mentee.user.department || '-'}</p>
                    </div>
                    <div className="col-span-2">
                      <span className="text-slate-400 text-[10px] uppercase font-semibold">Email</span>
                      <p className="truncate font-medium">{mentee.user.email || '-'}</p>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="pt-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="w-full h-8 text-xs font-medium text-slate-600 hover:text-teal-700 hover:bg-teal-50 border border-transparent hover:border-teal-100 transition-colors"
                      onClick={() => handleViewMentee(mentee)}
                    >
                      View Details
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        {/* View Mentee Dialog */}
        <Dialog open={showViewDialog} onOpenChange={setShowViewDialog}>
          <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-2xl font-bold">Mentee Details</DialogTitle>
              <DialogDescription>View complete mentee information</DialogDescription>
            </DialogHeader>

            {viewingMentee && (
              <div className="space-y-6">
                {/* Profile Photo and Header */}
                <div className="flex flex-col items-center gap-4 pb-6 border-b">
                  {(() => {
                    const menteePhotoUrl = viewingMentee.profile_photo_url || viewingMentee.user?.profile_photo_url || (viewingMentee.has_profile_photo ? apiClient.getMenteePhotoUrl(viewingMentee.id) : null);
                    return (
                      <>
                        {menteePhotoUrl && (
                          <img
                            src={menteePhotoUrl}
                            alt={formatName(viewingMentee.user.name)}
                            className="w-32 h-32 rounded-full border-4 border-teal-500 object-cover shadow-lg"
                            onError={(e) => {
                              e.currentTarget.style.display = 'none';
                              e.currentTarget.nextElementSibling?.classList.remove('hidden');
                            }}
                          />
                        )}
                        <div className={cn(
                          "w-32 h-32 rounded-full bg-gradient-to-br from-teal-500 to-emerald-600 border-4 border-teal-500 flex items-center justify-center shadow-lg",
                          menteePhotoUrl ? "hidden" : ""
                        )}>
                          <span className="text-5xl font-bold text-white">
                            {formatName(viewingMentee.user.name)?.charAt(0).toUpperCase() || 'M'}
                          </span>
                        </div>
                      </>
                    );
                  })()}
                  <div className="text-center">
                    <h2 className="text-2xl font-bold text-slate-900 mb-1">{formatName(viewingMentee.user.name)}</h2>
                    <p className="text-sm text-slate-600 mb-2">{viewingMentee.user.employee_code}</p>
                    {viewingMentee.user.designation && (
                      <p className="text-base font-medium text-slate-700">{viewingMentee.user.designation}</p>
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
                      {viewingMentee.user.email && (
                        <div>
                          <Label className="text-xs text-slate-500 uppercase tracking-wide">Email</Label>
                          <p className="text-base text-slate-700">
                            <a href={`mailto:${viewingMentee.user.email}`} className="text-teal-600 hover:underline">
                              {viewingMentee.user.email}
                            </a>
                          </p>
                        </div>
                      )}
                      {viewingMentee.user.contact_no && (
                        <div>
                          <Label className="text-xs text-slate-500 uppercase tracking-wide">Contact Number</Label>
                          <p className="text-base text-slate-700">
                            <a href={`tel:${viewingMentee.user.contact_no}`} className="text-teal-600 hover:underline">
                              {viewingMentee.user.contact_no}
                            </a>
                          </p>
                        </div>
                      )}
                      {viewingMentee.user.designation && (
                        <div>
                          <Label className="text-xs text-slate-500 uppercase tracking-wide">Designation</Label>
                          <p className="text-base text-slate-700">{viewingMentee.user.designation}</p>
                        </div>
                      )}
                      {viewingMentee.user.band && (
                        <div>
                          <Label className="text-xs text-slate-500 uppercase tracking-wide">Band</Label>
                          <p className="text-base text-slate-700">{viewingMentee.user.band}</p>
                        </div>
                      )}
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader>
                      <CardTitle className="text-lg">Organizational Details</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      {viewingMentee.user.business_unit && (
                        <div>
                          <Label className="text-xs text-slate-500 uppercase tracking-wide">Business Unit</Label>
                          <p className="text-base text-slate-700">{viewingMentee.user.business_unit}</p>
                        </div>
                      )}
                      {viewingMentee.user.department && (
                        <div>
                          <Label className="text-xs text-slate-500 uppercase tracking-wide">Department</Label>
                          <p className="text-base text-slate-700">{viewingMentee.user.department}</p>
                        </div>
                      )}
                      {viewingMentee.user.location && (
                        <div>
                          <Label className="text-xs text-slate-500 uppercase tracking-wide">Location</Label>
                          <p className="text-base text-slate-700">{viewingMentee.user.location}</p>
                        </div>
                      )}
                      {viewingMentee.user.essar_experience && (
                        <div>
                          <Label className="text-xs text-slate-500 uppercase tracking-wide">Essar Experience</Label>
                          <p className="text-base text-slate-700">{viewingMentee.user.essar_experience} years</p>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </div>

                {/* Profile Information */}
                {(viewingMentee.skills || viewingMentee.about_me || viewingMentee.learning_goals) && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-lg">Profile Information</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      {viewingMentee.skills && (
                        <div>
                          <Label className="text-xs text-slate-500 uppercase tracking-wide mb-2 block">Skills</Label>
                          <p className="text-sm text-slate-700 whitespace-pre-wrap bg-teal-50 p-3 rounded-lg border border-teal-100">
                            {viewingMentee.skills}
                          </p>
                        </div>
                      )}
                      {viewingMentee.about_me && (
                        <div>
                          <Label className="text-xs text-slate-500 uppercase tracking-wide mb-2 block">About Me</Label>
                          <p className="text-sm text-slate-700 whitespace-pre-wrap bg-teal-50 p-3 rounded-lg border border-teal-100">
                            {viewingMentee.about_me}
                          </p>
                        </div>
                      )}
                      {viewingMentee.learning_goals && (
                        <div>
                          <Label className="text-xs text-slate-500 uppercase tracking-wide mb-2 block">Learning Goals</Label>
                          <p className="text-sm text-slate-700 whitespace-pre-wrap bg-yellow-50 p-3 rounded-lg border border-yellow-100">
                            {viewingMentee.learning_goals}
                          </p>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )}

                {/* Additional Information */}
                {(viewingMentee.user.qualifications || viewingMentee.user.reporting_manager_name || viewingMentee.user.reporting_manager_ecode || viewingMentee.user.employee_id) && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-lg">Additional Information</CardTitle>
                    </CardHeader>
                    <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {viewingMentee.user.qualifications && (
                        <div>
                          <Label className="text-xs text-slate-500 uppercase tracking-wide">Qualifications</Label>
                          <p className="text-base text-slate-700">{viewingMentee.user.qualifications}</p>
                        </div>
                      )}
                      {viewingMentee.user.reporting_manager_name && (
                        <div>
                          <Label className="text-xs text-slate-500 uppercase tracking-wide">Reporting Manager Name</Label>
                          <p className="text-base text-slate-700">{formatName(viewingMentee.user.reporting_manager_name)}</p>
                        </div>
                      )}
                      {viewingMentee.user.reporting_manager_ecode && (
                        <div>
                          <Label className="text-xs text-slate-500 uppercase tracking-wide">Reporting Manager Ecode</Label>
                          <p className="text-base text-slate-700">{viewingMentee.user.reporting_manager_ecode}</p>
                        </div>
                      )}
                      {viewingMentee.user.employee_id && (
                        <div>
                          <Label className="text-xs text-slate-500 uppercase tracking-wide">Employee ID</Label>
                          <p className="text-base text-slate-700">{viewingMentee.user.employee_id}</p>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )}
              </div>
            )}

            <DialogFooter>
              <Button variant="outline" onClick={() => setShowViewDialog(false)}>
                Close
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </Layout>
  );
};
