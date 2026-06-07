import { useState, useEffect } from 'react';
import { Layout } from '@/components/Layout';
import { apiClient } from '@/lib/api';
import type { Program } from '@/lib/api';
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
  Calendar,
  Plus,
  Edit,
  Trash2,
  Eye,
  CheckCircle,
  XCircle,
} from 'lucide-react';
import { CardSkeleton } from '@/components/ui/skeleton';
import { formatDate } from '@/lib/utils';


export const ManagePrograms = () => {
  const [programs, setPrograms] = useState<Program[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [showEditDialog, setShowEditDialog] = useState(false);
  const [showViewDialog, setShowViewDialog] = useState(false);
  const [editingProgram, setEditingProgram] = useState<Program | null>(null);
  const [viewingProgram, setViewingProgram] = useState<Program | null>(null);

  const [programForm, setProgramForm] = useState({
    title: '',
    description: '',
    start_date: '',
    end_date: '',
    mentor_grades: '',
    mentee_grades: '',
    token_points: '100',
    max_points_per_mentor: '60',
    max_mentor_selection: '3',
    max_mentee_per_mentor: '2',
    allow_extra_mentee_pairings: false,
    allow_reassignment: false,
    is_active: false,
  });

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const programsData = await apiClient.getPrograms();
      console.log('Programs loaded:', programsData);
      console.log('Number of programs:', programsData?.length);
      setPrograms(programsData || []);
    } catch (error) {
      console.error('Error loading programs:', error);
      // Show error to user
      alert('Failed to load programs. Please check the console for details.');
    } finally {
      setLoading(false);
    }
  };

  const handleViewProgram = (program: Program) => {
    setViewingProgram(program);
    setShowViewDialog(true);
  };

  const handleEditProgram = (program: Program) => {
    setEditingProgram(program);
    setProgramForm({
      title: program.title,
      description: program.description,
      start_date: program.start_date.split('T')[0], // Extract date part
      end_date: program.end_date.split('T')[0],
      mentor_grades: Array.isArray(program.mentor_grades) ? program.mentor_grades.join(', ') : '',
      mentee_grades: Array.isArray(program.mentee_grades) ? program.mentee_grades.join(', ') : '',
      token_points: program.token_points.toString(),
      max_points_per_mentor: program.max_points_per_mentor.toString(),
      max_mentor_selection: program.max_mentor_selection.toString(),
      max_mentee_per_mentor: program.max_mentee_per_mentor.toString(),
      allow_extra_mentee_pairings: program.allow_extra_mentee_pairings || false,
      allow_reassignment: program.allow_reassignment || false,
      is_active: program.is_active,
    });
    setShowEditDialog(true);
  };

  const handleCreateProgram = async () => {
    if (!programForm.title || !programForm.description || !programForm.start_date || !programForm.end_date) {
      alert('Please fill in all required fields');
      return;
    }

    try {
      const mentorGrades = programForm.mentor_grades
        .split(',')
        .map(g => g.trim())
        .filter(g => g.length > 0);
      const menteeGrades = programForm.mentee_grades
        .split(',')
        .map(g => g.trim())
        .filter(g => g.length > 0);

      await apiClient.createProgram({
        title: programForm.title,
        description: programForm.description,
        start_date: programForm.start_date,
        end_date: programForm.end_date,
        mentor_grades: mentorGrades,
        mentee_grades: menteeGrades,
        token_points: parseInt(programForm.token_points),
        max_points_per_mentor: parseInt(programForm.max_points_per_mentor),
        max_mentor_selection: parseInt(programForm.max_mentor_selection),
        max_mentee_per_mentor: parseInt(programForm.max_mentee_per_mentor),
        allow_extra_mentee_pairings: programForm.allow_extra_mentee_pairings,
        allow_reassignment: programForm.allow_reassignment,
        is_active: programForm.is_active,
      });

      alert('Program created successfully!');
      resetForm();
      setShowAddDialog(false);
      await loadData();
    } catch (error: any) {
      let errorMessage = 'Failed to create program';
      if (error.message) {
        errorMessage = error.message;
      } else if (error.data) {
        if (error.data.error) {
          errorMessage = error.data.error;
        } else if (error.data.detail) {
          errorMessage = error.data.detail;
        } else if (error.data.non_field_errors) {
          errorMessage = error.data.non_field_errors.join(', ');
        }
      }
      alert(errorMessage);
    }
  };

  const handleUpdateProgram = async () => {
    if (!editingProgram || !programForm.title || !programForm.description || !programForm.start_date || !programForm.end_date) {
      alert('Please fill in all required fields');
      return;
    }

    try {
      const mentorGrades = programForm.mentor_grades
        .split(',')
        .map(g => g.trim())
        .filter(g => g.length > 0);
      const menteeGrades = programForm.mentee_grades
        .split(',')
        .map(g => g.trim())
        .filter(g => g.length > 0);

      await apiClient.updateProgram(editingProgram.id, {
        title: programForm.title,
        description: programForm.description,
        start_date: programForm.start_date,
        end_date: programForm.end_date,
        mentor_grades: mentorGrades,
        mentee_grades: menteeGrades,
        token_points: parseInt(programForm.token_points),
        max_points_per_mentor: parseInt(programForm.max_points_per_mentor),
        max_mentor_selection: parseInt(programForm.max_mentor_selection),
        max_mentee_per_mentor: parseInt(programForm.max_mentee_per_mentor),
        allow_extra_mentee_pairings: programForm.allow_extra_mentee_pairings,
        allow_reassignment: programForm.allow_reassignment,
        is_active: programForm.is_active,
      });

      alert('Program updated successfully!');
      setShowEditDialog(false);
      setEditingProgram(null);
      resetForm();
      await loadData();
    } catch (error: any) {
      let errorMessage = 'Failed to update program';
      if (error.message) {
        errorMessage = error.message;
      } else if (error.data) {
        if (error.data.error) {
          errorMessage = error.data.error;
        } else if (error.data.detail) {
          errorMessage = error.data.detail;
        }
      }
      alert(errorMessage);
    }
  };

  const handleDeleteProgram = async (program: Program) => {
    if (!confirm(`Are you sure you want to delete program "${program.title}"? This action cannot be undone.`)) {
      return;
    }

    try {
      await apiClient.deleteProgram(program.id);
      alert('Program deleted successfully!');
      await loadData();
    } catch (error: any) {
      alert(error.message || 'Failed to delete program');
    }
  };

  const resetForm = () => {
    setProgramForm({
      title: '',
      description: '',
      start_date: '',
      end_date: '',
      mentor_grades: '',
      mentee_grades: '',
      token_points: '100',
      max_points_per_mentor: '60',
      max_mentor_selection: '3',
      max_mentee_per_mentor: '2',
      allow_extra_mentee_pairings: false,
      allow_reassignment: false,
      is_active: false,
    });
  };

  if (loading) {
    return (
      <Layout title="Manage Programs">
        <div className="space-y-6 container-responsive py-6 animate-fade-in">
          {/* Header Skeleton */}
          <div className="mb-8">
            <div className="h-10 w-64 bg-slate-200/60 rounded animate-pulse mb-2"></div>
            <div className="h-6 w-96 bg-slate-200/60 rounded animate-pulse"></div>
          </div>

          {/* Cards Grid Skeleton */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <CardSkeleton key={i} />
            ))}
          </div>
        </div>
      </Layout>
    );
  }

  return (
    <Layout title="Manage Programs">
      <div className="space-y-8 animate-fade-in">
        {/* Page Header */}
        <div className="mb-6 animate-slide-up">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-teal-50 flex items-center justify-center text-teal-600 ring-1 ring-teal-200">
                <Calendar className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">Manage Programs</h1>
                <p className="text-slate-500 mt-1 text-sm sm:text-base">Create, edit, or remove mentorship programs</p>
              </div>
            </div>
            <Button
              onClick={() => {
                resetForm();
                setShowAddDialog(true);
              }}
              className="gap-2 bg-slate-900 hover:bg-slate-800 text-white shadow-sm hover:shadow-md transition-all"
              size="default"
            >
              <Plus className="w-4 h-4" />
              Add Program
            </Button>
          </div>
        </div>

        {/* Programs List */}
        <Card className="shadow-lg">
          <CardHeader>
            <CardTitle className="text-2xl font-bold text-slate-900">All Programs</CardTitle>
            <CardDescription>Manage program details and settings</CardDescription>
          </CardHeader>
          <CardContent>
            {programs.length === 0 ? (
              <div className="text-center py-12">
                <Calendar className="w-16 h-16 text-slate-300 mx-auto mb-4" />
                <h3 className="text-xl font-semibold text-slate-900 mb-2">No Programs Yet</h3>
                <p className="text-slate-500">Add your first program to get started.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-slate-200">
                      <th className="px-6 py-3 text-left text-xs font-semibold text-slate-700 uppercase tracking-wider">Program</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-slate-700 uppercase tracking-wider">Dates</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-slate-700 uppercase tracking-wider">Status</th>
                      <th className="px-6 py-3 text-left text-xs font-semibold text-slate-700 uppercase tracking-wider">Points</th>
                      <th className="px-6 py-3 text-center text-xs font-semibold text-slate-700 uppercase tracking-wider">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {programs.map((program) => (
                      <tr key={program.id} className="hover:bg-slate-50 transition-colors">
                        <td className="px-6 py-4">
                          <div>
                            <div className="font-semibold text-slate-900">{program.title}</div>
                            <div className="text-sm text-slate-500 line-clamp-2 max-w-xs mt-1">
                              {program.description}
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <div className="text-sm text-slate-700">
                            <div>{formatDate(program.start_date)}</div>
                            <div className="text-slate-400">to</div>
                            <div>{formatDate(program.end_date)}</div>
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <Badge
                            variant={program.is_active ? 'default' : 'outline'}
                            className="font-semibold"
                          >
                            {program.is_active ? (
                              <>
                                <CheckCircle className="w-3 h-3 mr-1" />
                                Active
                              </>
                            ) : (
                              <>
                                <XCircle className="w-3 h-3 mr-1" />
                                Inactive
                              </>
                            )}
                          </Badge>
                        </td>
                        <td className="px-6 py-4">
                          <div className="text-sm text-slate-700">
                            <div>Total: {program.token_points}</div>
                            <div className="text-xs text-slate-500">Max/Mentor: {program.max_points_per_mentor}</div>
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex items-center justify-center gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleViewProgram(program)}
                              className="gap-1"
                            >
                              <Eye className="w-3 h-3" />
                              View
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleEditProgram(program)}
                              className="gap-1"
                            >
                              <Edit className="w-3 h-3" />
                              Edit
                            </Button>
                            <Button
                              variant="destructive"
                              size="sm"
                              onClick={() => handleDeleteProgram(program)}
                              className="gap-1"
                            >
                              <Trash2 className="w-3 h-3" />
                              Delete
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Add Program Dialog */}
        <Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
          <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-2xl font-bold">Add New Program</DialogTitle>
              <DialogDescription>Create a new mentorship program</DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="title">Title *</Label>
                  <Input
                    id="title"
                    value={programForm.title}
                    onChange={(e) => setProgramForm({ ...programForm, title: e.target.value })}
                    placeholder="Program title"
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="token_points">Token Points *</Label>
                  <Input
                    id="token_points"
                    type="number"
                    value={programForm.token_points}
                    onChange={(e) => setProgramForm({ ...programForm, token_points: e.target.value })}
                    placeholder="100"
                    required
                    min="1"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="description">Description *</Label>
                <Textarea
                  id="description"
                  value={programForm.description}
                  onChange={(e) => setProgramForm({ ...programForm, description: e.target.value })}
                  placeholder="Program description"
                  rows={4}
                  required
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="start_date">Start Date *</Label>
                  <Input
                    id="start_date"
                    type="date"
                    value={programForm.start_date}
                    onChange={(e) => setProgramForm({ ...programForm, start_date: e.target.value })}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="end_date">End Date *</Label>
                  <Input
                    id="end_date"
                    type="date"
                    value={programForm.end_date}
                    onChange={(e) => setProgramForm({ ...programForm, end_date: e.target.value })}
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="mentor_grades">Mentor Grades (comma-separated)</Label>
                  <Input
                    id="mentor_grades"
                    value={programForm.mentor_grades}
                    onChange={(e) => setProgramForm({ ...programForm, mentor_grades: e.target.value })}
                    placeholder="E.g., A, B, C"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="mentee_grades">Mentee Grades (comma-separated)</Label>
                  <Input
                    id="mentee_grades"
                    value={programForm.mentee_grades}
                    onChange={(e) => setProgramForm({ ...programForm, mentee_grades: e.target.value })}
                    placeholder="E.g., D, E, F"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="max_points_per_mentor">Max Points per Mentor *</Label>
                  <Input
                    id="max_points_per_mentor"
                    type="number"
                    value={programForm.max_points_per_mentor}
                    onChange={(e) => setProgramForm({ ...programForm, max_points_per_mentor: e.target.value })}
                    placeholder="60"
                    required
                    min="1"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="max_mentor_selection">Max Mentor Selection *</Label>
                  <Input
                    id="max_mentor_selection"
                    type="number"
                    value={programForm.max_mentor_selection}
                    onChange={(e) => setProgramForm({ ...programForm, max_mentor_selection: e.target.value })}
                    placeholder="3"
                    required
                    min="1"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="max_mentee_per_mentor">Max Mentee per Mentor *</Label>
                  <Input
                    id="max_mentee_per_mentor"
                    type="number"
                    value={programForm.max_mentee_per_mentor}
                    onChange={(e) => setProgramForm({ ...programForm, max_mentee_per_mentor: e.target.value })}
                    placeholder="2"
                    required
                    min="1"
                  />
                </div>
              </div>

              <div className="space-y-3 pt-2 border-t border-slate-200">
                <p className="text-sm font-semibold text-slate-700 mb-2">Advanced Configuration</p>

                <div className="flex items-start space-x-2">
                  <input
                    type="checkbox"
                    id="allow_extra_mentee_pairings"
                    checked={programForm.allow_extra_mentee_pairings}
                    onChange={(e) => setProgramForm({ ...programForm, allow_extra_mentee_pairings: e.target.checked })}
                    className="h-4 w-4 rounded border-gray-300 mt-0.5"
                  />
                  <div className="flex-1">
                    <Label htmlFor="allow_extra_mentee_pairings" className="text-sm font-medium cursor-pointer">
                      Allow extra mentee pairings if required
                    </Label>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Enable HR to assign mentees even if mentor is at full capacity
                    </p>
                  </div>
                </div>

                <div className="flex items-start space-x-2">
                  <input
                    type="checkbox"
                    id="allow_reassignment"
                    checked={programForm.allow_reassignment}
                    onChange={(e) => setProgramForm({ ...programForm, allow_reassignment: e.target.checked })}
                    className="h-4 w-4 rounded border-gray-300 mt-0.5"
                  />
                  <div className="flex-1">
                    <Label htmlFor="allow_reassignment" className="text-sm font-medium cursor-pointer">
                      Allow reassignment of mentees / unassignment of mentees
                    </Label>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Enable HR to reassign or unassign mentees from mentors
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex items-center space-x-2 pt-2 border-t border-slate-200">
                <input
                  type="checkbox"
                  id="is_active"
                  checked={programForm.is_active}
                  onChange={(e) => setProgramForm({ ...programForm, is_active: e.target.checked })}
                  className="h-4 w-4 rounded border-gray-300"
                />
                <Label htmlFor="is_active" className="text-sm font-medium">
                  Set as Active Program (will deactivate other programs)
                </Label>
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => {
                setShowAddDialog(false);
                resetForm();
              }}>
                Cancel
              </Button>
              <Button
                onClick={handleCreateProgram}
                disabled={!programForm.title || !programForm.description || !programForm.start_date || !programForm.end_date}
              >
                <Plus className="w-4 h-4 mr-2" />
                Create Program
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* View Program Dialog */}
        <Dialog open={showViewDialog} onOpenChange={setShowViewDialog}>
          <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-2xl font-bold">Program Details</DialogTitle>
              <DialogDescription>View complete program information</DialogDescription>
            </DialogHeader>

            {viewingProgram && (
              <div className="space-y-6">
                <Card>
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-xl">{viewingProgram.title}</CardTitle>
                      <Badge variant={viewingProgram.is_active ? 'default' : 'outline'}>
                        {viewingProgram.is_active ? 'Active' : 'Inactive'}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div>
                      <Label className="text-xs text-slate-500 uppercase tracking-wide">Description</Label>
                      <p className="text-sm text-slate-700 mt-1 whitespace-pre-wrap">{viewingProgram.description}</p>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <Label className="text-xs text-slate-500 uppercase tracking-wide">Start Date</Label>
                        <p className="text-sm text-slate-700 mt-1">{formatDate(viewingProgram.start_date)}</p>
                      </div>
                      <div>
                        <Label className="text-xs text-slate-500 uppercase tracking-wide">End Date</Label>
                        <p className="text-sm text-slate-700 mt-1">{new Date(viewingProgram.end_date).toLocaleDateString()}</p>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-lg">Points Configuration</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <div>
                        <Label className="text-xs text-slate-500 uppercase tracking-wide">Token Points</Label>
                        <p className="text-base font-semibold text-slate-900">{viewingProgram.token_points}</p>
                      </div>
                      <div>
                        <Label className="text-xs text-slate-500 uppercase tracking-wide">Max Points per Mentor</Label>
                        <p className="text-base text-slate-700">{viewingProgram.max_points_per_mentor}</p>
                      </div>
                      <div>
                        <Label className="text-xs text-slate-500 uppercase tracking-wide">Max Mentor Selection</Label>
                        <p className="text-base text-slate-700">{viewingProgram.max_mentor_selection}</p>
                      </div>
                      <div>
                        <Label className="text-xs text-slate-500 uppercase tracking-wide">Max Mentee per Mentor</Label>
                        <p className="text-base text-slate-700">{viewingProgram.max_mentee_per_mentor}</p>
                      </div>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader>
                      <CardTitle className="text-lg">Eligibility</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <div>
                        <Label className="text-xs text-slate-500 uppercase tracking-wide">Mentor Grades</Label>
                        <div className="flex flex-wrap gap-2 mt-2">
                          {Array.isArray(viewingProgram.mentor_grades) && viewingProgram.mentor_grades.length > 0 ? (
                            viewingProgram.mentor_grades.map((grade, idx) => (
                              <Badge key={idx} variant="secondary">{grade}</Badge>
                            ))
                          ) : (
                            <span className="text-sm text-slate-400">None specified</span>
                          )}
                        </div>
                      </div>
                      <div>
                        <Label className="text-xs text-slate-500 uppercase tracking-wide">Mentee Grades</Label>
                        <div className="flex flex-wrap gap-2 mt-2">
                          {Array.isArray(viewingProgram.mentee_grades) && viewingProgram.mentee_grades.length > 0 ? (
                            viewingProgram.mentee_grades.map((grade, idx) => (
                              <Badge key={idx} variant="secondary">{grade}</Badge>
                            ))
                          ) : (
                            <span className="text-sm text-slate-400">None specified</span>
                          )}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                </div>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-lg">HR Configuration</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <Label className="text-sm font-medium text-slate-900">Allow Extra Mentee Pairings</Label>
                        <p className="text-xs text-slate-500 mt-0.5">
                          HR can assign mentees even if mentor is at capacity
                        </p>
                      </div>
                      <Badge variant={viewingProgram.allow_extra_mentee_pairings ? 'default' : 'outline'}>
                        {viewingProgram.allow_extra_mentee_pairings ? 'Enabled' : 'Disabled'}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between">
                      <div>
                        <Label className="text-sm font-medium text-slate-900">Allow Reassignment</Label>
                        <p className="text-xs text-slate-500 mt-0.5">
                          HR can reassign or unassign mentees from mentors
                        </p>
                      </div>
                      <Badge variant={viewingProgram.allow_reassignment ? 'default' : 'outline'}>
                        {viewingProgram.allow_reassignment ? 'Enabled' : 'Disabled'}
                      </Badge>
                    </div>
                  </CardContent>
                </Card>
              </div>
            )}

            <DialogFooter>
              <Button variant="outline" onClick={() => {
                setShowViewDialog(false);
                setViewingProgram(null);
              }}>
                Close
              </Button>
              {viewingProgram && (
                <Button onClick={() => {
                  setShowViewDialog(false);
                  handleEditProgram(viewingProgram);
                }}>
                  <Edit className="w-4 h-4 mr-2" />
                  Edit Program
                </Button>
              )}
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Edit Program Dialog */}
        <Dialog open={showEditDialog} onOpenChange={setShowEditDialog}>
          <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-2xl font-bold">Edit Program</DialogTitle>
              <DialogDescription>Update program information</DialogDescription>
            </DialogHeader>

            {editingProgram && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="edit-title">Title *</Label>
                    <Input
                      id="edit-title"
                      value={programForm.title}
                      onChange={(e) => setProgramForm({ ...programForm, title: e.target.value })}
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="edit-token_points">Token Points *</Label>
                    <Input
                      id="edit-token_points"
                      type="number"
                      value={programForm.token_points}
                      onChange={(e) => setProgramForm({ ...programForm, token_points: e.target.value })}
                      required
                      min="1"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="edit-description">Description *</Label>
                  <Textarea
                    id="edit-description"
                    value={programForm.description}
                    onChange={(e) => setProgramForm({ ...programForm, description: e.target.value })}
                    rows={4}
                    required
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="edit-start_date">Start Date *</Label>
                    <Input
                      id="edit-start_date"
                      type="date"
                      value={programForm.start_date}
                      onChange={(e) => setProgramForm({ ...programForm, start_date: e.target.value })}
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="edit-end_date">End Date *</Label>
                    <Input
                      id="edit-end_date"
                      type="date"
                      value={programForm.end_date}
                      onChange={(e) => setProgramForm({ ...programForm, end_date: e.target.value })}
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="edit-mentor_grades">Mentor Grades (comma-separated)</Label>
                    <Input
                      id="edit-mentor_grades"
                      value={programForm.mentor_grades}
                      onChange={(e) => setProgramForm({ ...programForm, mentor_grades: e.target.value })}
                      placeholder="E.g., A, B, C"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="edit-mentee_grades">Mentee Grades (comma-separated)</Label>
                    <Input
                      id="edit-mentee_grades"
                      value={programForm.mentee_grades}
                      onChange={(e) => setProgramForm({ ...programForm, mentee_grades: e.target.value })}
                      placeholder="E.g., D, E, F"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="edit-max_points_per_mentor">Max Points per Mentor *</Label>
                    <Input
                      id="edit-max_points_per_mentor"
                      type="number"
                      value={programForm.max_points_per_mentor}
                      onChange={(e) => setProgramForm({ ...programForm, max_points_per_mentor: e.target.value })}
                      required
                      min="1"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="edit-max_mentor_selection">Max Mentor Selection *</Label>
                    <Input
                      id="edit-max_mentor_selection"
                      type="number"
                      value={programForm.max_mentor_selection}
                      onChange={(e) => setProgramForm({ ...programForm, max_mentor_selection: e.target.value })}
                      required
                      min="1"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="edit-max_mentee_per_mentor">Max Mentee per Mentor *</Label>
                    <Input
                      id="edit-max_mentee_per_mentor"
                      type="number"
                      value={programForm.max_mentee_per_mentor}
                      onChange={(e) => setProgramForm({ ...programForm, max_mentee_per_mentor: e.target.value })}
                      required
                      min="1"
                    />
                  </div>
                </div>

                <div className="space-y-3 pt-2 border-t border-slate-200">
                  <p className="text-sm font-semibold text-slate-700 mb-2">Advanced Configuration</p>

                  <div className="flex items-start space-x-2">
                    <input
                      type="checkbox"
                      id="edit-allow_extra_mentee_pairings"
                      checked={programForm.allow_extra_mentee_pairings}
                      onChange={(e) => setProgramForm({ ...programForm, allow_extra_mentee_pairings: e.target.checked })}
                      className="h-4 w-4 rounded border-gray-300 mt-0.5"
                    />
                    <div className="flex-1">
                      <Label htmlFor="edit-allow_extra_mentee_pairings" className="text-sm font-medium cursor-pointer">
                        Allow extra mentee pairings if required
                      </Label>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Enable HR to assign mentees even if mentor is at full capacity
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start space-x-2">
                    <input
                      type="checkbox"
                      id="edit-allow_reassignment"
                      checked={programForm.allow_reassignment}
                      onChange={(e) => setProgramForm({ ...programForm, allow_reassignment: e.target.checked })}
                      className="h-4 w-4 rounded border-gray-300 mt-0.5"
                    />
                    <div className="flex-1">
                      <Label htmlFor="edit-allow_reassignment" className="text-sm font-medium cursor-pointer">
                        Allow reassignment of mentees / unassignment of mentees
                      </Label>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Enable HR to reassign or unassign mentees from mentors
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex items-center space-x-2 pt-2 border-t border-slate-200">
                  <input
                    type="checkbox"
                    id="edit-is_active"
                    checked={programForm.is_active}
                    onChange={(e) => setProgramForm({ ...programForm, is_active: e.target.checked })}
                    className="h-4 w-4 rounded border-gray-300"
                  />
                  <Label htmlFor="edit-is_active" className="text-sm font-medium">
                    Set as Active Program (will deactivate other programs)
                  </Label>
                </div>
              </div>
            )}

            <DialogFooter>
              <Button variant="outline" onClick={() => {
                setShowEditDialog(false);
                setEditingProgram(null);
                resetForm();
              }}>
                Cancel
              </Button>
              <Button onClick={handleUpdateProgram}>
                <Edit className="w-4 h-4 mr-2" />
                Update Program
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </Layout>
  );
};
