import { useState, useEffect } from 'react';
import { Layout } from '@/components/Layout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { apiClient, type EmailTemplate } from '@/lib/api';
import { Mail, Edit, CheckCircle2, XCircle, Loader2, Save } from 'lucide-react';

export const EmailTemplates = () => {
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showEditDialog, setShowEditDialog] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<EmailTemplate | null>(null);
  const [editForm, setEditForm] = useState({
    subject: '',
    body_html: '',
    body_text: '',
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchTemplates();
  }, []);

  const fetchTemplates = async () => {
    try {
      setLoading(true);
      const templatesData = await apiClient.getEmailTemplates();
      setTemplates(templatesData);
      setError(null);
    } catch (err: any) {
      const errorMessage = err?.data?.error || err?.message || 'Failed to load email templates';
      setError(errorMessage);
      console.error('Error fetching templates:', err);
      setTemplates([]); // Set empty array on error
    } finally {
      setLoading(false);
    }
  };

  const toggleTemplateStatus = async (id: number, currentStatus: boolean) => {
    try {
      if (currentStatus) {
        await apiClient.deactivateEmailTemplate(id);
      } else {
        await apiClient.activateEmailTemplate(id);
      }
      fetchTemplates(); // Refresh list
      setError(null); // Clear any previous errors
    } catch (err: any) {
      const errorMessage = err?.data?.error || err?.message || 'Failed to update template status';
      setError(errorMessage);
      console.error('Error updating template:', err);
    }
  };

  const getTemplateTypeLabel = (type: string) => {
    const labels: Record<string, string> = {
      'HR_ASSIGNS_MENTEE_TO_MENTOR': 'HR Assigns Mentee to Mentor',
      'MENTEE_SUBMITS_SELECTION': 'Mentee Submits Selection',
      'PAIRING_PUBLISHED_MENTEE': 'Pairing Published - Mentee',
      'PAIRING_PUBLISHED_MENTOR': 'Pairing Published - Mentor',
    };
    return labels[type] || type;
  };

  const handleEditTemplate = (template: EmailTemplate) => {
    setEditingTemplate(template);
    setEditForm({
      subject: template.subject,
      body_html: template.body_html,
      body_text: template.body_text,
    });
    setShowEditDialog(true);
  };

  const handleSaveTemplate = async () => {
    if (!editingTemplate) return;

    if (!editForm.subject.trim() || !editForm.body_html.trim() || !editForm.body_text.trim()) {
      setError('All fields are required');
      return;
    }

    try {
      setSaving(true);
      setError(null);

      await apiClient.updateEmailTemplate(editingTemplate.id, {
        subject: editForm.subject,
        body_html: editForm.body_html,
        body_text: editForm.body_text,
      });

      setShowEditDialog(false);
      setEditingTemplate(null);
      await fetchTemplates(); // Refresh list
    } catch (err: any) {
      const errorMessage = err?.data?.error || err?.data?.detail || err?.message || 'Failed to update template';
      setError(errorMessage);
      console.error('Error updating template:', err);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="w-8 h-8 animate-spin text-teal-600" />
      </div>
    );
  }

  return (
    <Layout>
      <div className="container mx-auto p-6 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold text-slate-900">Email Templates</h1>
            <p className="text-slate-600 mt-2">Manage email notification templates for the mentorship program</p>
          </div>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">
            {error}
          </div>
        )}

        <div className="grid gap-6">
          {Array.isArray(templates) && templates.map((template) => (
            <Card key={template.id} className="shadow-sm">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <Mail className="w-5 h-5 text-teal-600" />
                    <div>
                      <CardTitle className="text-lg">{getTemplateTypeLabel(template.template_type)}</CardTitle>
                      <CardDescription className="mt-1">
                        Subject: {template.subject}
                      </CardDescription>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className={`flex items-center gap-2 px-3 py-1 rounded-full text-xs font-medium ${template.is_active
                        ? 'bg-green-100 text-green-700'
                        : 'bg-gray-100 text-gray-700'
                      }`}>
                      {template.is_active ? (
                        <>
                          <CheckCircle2 className="w-4 h-4" />
                          Active
                        </>
                      ) : (
                        <>
                          <XCircle className="w-4 h-4" />
                          Inactive
                        </>
                      )}
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => toggleTemplateStatus(template.id, template.is_active)}
                    >
                      {template.is_active ? 'Deactivate' : 'Activate'}
                    </Button>
                    <Button
                      variant="default"
                      size="sm"
                      onClick={() => handleEditTemplate(template)}
                    >
                      <Edit className="w-4 h-4 mr-2" />
                      Edit
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-700 mb-2">HTML Body Preview:</h4>
                    <div className="bg-slate-50 p-4 rounded-lg border border-slate-200 max-h-40 overflow-y-auto">
                      <div
                        className="text-sm text-slate-600 prose prose-sm max-w-none"
                        dangerouslySetInnerHTML={{ __html: template.body_html.substring(0, 500) + '...' }}
                      />
                    </div>
                  </div>
                  <div className="text-xs text-slate-500">
                    Last updated: {new Date(template.updated_at).toLocaleString()}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        {(!Array.isArray(templates) || templates.length === 0) && !loading && (
          <Card>
            <CardContent className="py-12 text-center">
              <Mail className="w-12 h-12 text-slate-400 mx-auto mb-4" />
              <p className="text-slate-600">No email templates found</p>
            </CardContent>
          </Card>
        )}

        {/* Edit Template Dialog */}
        <Dialog open={showEditDialog} onOpenChange={setShowEditDialog}>
          <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Edit Email Template</DialogTitle>
              <DialogDescription>
                {editingTemplate && getTemplateTypeLabel(editingTemplate.template_type)}
              </DialogDescription>
            </DialogHeader>

            {error && (
              <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm">
                {error}
              </div>
            )}

            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label htmlFor="subject">Subject *</Label>
                <Input
                  id="subject"
                  value={editForm.subject}
                  onChange={(e) => setEditForm({ ...editForm, subject: e.target.value })}
                  placeholder="Email subject line"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="body_html">HTML Body *</Label>
                <Textarea
                  id="body_html"
                  value={editForm.body_html}
                  onChange={(e) => setEditForm({ ...editForm, body_html: e.target.value })}
                  placeholder="HTML email body (supports {{variable}} placeholders)"
                  rows={12}
                  className="font-mono text-sm"
                />
                <p className="text-xs text-slate-500">
                  Use HTML tags for formatting. Variables like {'{{mentor_name}}'}, {'{{mentee_name}}'} will be replaced with actual values.
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="body_text">Plain Text Body *</Label>
                <Textarea
                  id="body_text"
                  value={editForm.body_text}
                  onChange={(e) => setEditForm({ ...editForm, body_text: e.target.value })}
                  placeholder="Plain text email body (fallback for email clients that don't support HTML)"
                  rows={8}
                  className="font-mono text-sm"
                />
                <p className="text-xs text-slate-500">
                  Plain text version of the email. Same variables apply.
                </p>
              </div>
            </div>

            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => {
                  setShowEditDialog(false);
                  setEditingTemplate(null);
                  setError(null);
                }}
                disabled={saving}
              >
                Cancel
              </Button>
              <Button
                onClick={handleSaveTemplate}
                disabled={saving}
                className="bg-teal-600 hover:bg-teal-700"
              >
                {saving ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4 mr-2" />
                    Save Changes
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
