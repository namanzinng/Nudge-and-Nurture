import { useState, useEffect } from 'react';
import { Layout } from '@/components/Layout';
import { apiClient } from '@/lib/api';
import type { Employee } from '@/lib/api';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Upload, Users, FileSpreadsheet, Search, ChevronLeft, ChevronRight } from 'lucide-react';
import { CardSkeleton } from '@/components/ui/skeleton';

const BACKEND_PAGE_SIZE = 100;

export const ManageEmployees = () => {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [hasNext, setHasNext] = useState(false);
  const [hasPrev, setHasPrev] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState<{
    message: string;
    summary?: { total_rows: number; successful: number; created?: number; updated?: number; failed: number };
    results?: { success: unknown[]; failed: unknown[] };
  } | null>(null);

  const loadData = async (pageNum: number = 1, search: string = searchQuery) => {
    setLoading(true);
    try {
      const data = await apiClient.getEmployees({
        page: pageNum,
        search: search.trim() || undefined,
      });
      setEmployees(data.results || []);
      setTotalCount(data.count ?? 0);
      setHasNext(!!data.next);
      setHasPrev(!!data.previous);
      setPage(pageNum);
    } catch {
      setEmployees([]);
      setTotalCount(0);
      setHasNext(false);
      setHasPrev(false);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(1, searchQuery);
  }, []);

  const handleSearch = () => {
    setSearchQuery(searchInput);
    loadData(1, searchInput);
  };

  const handlePrev = () => {
    if (hasPrev && page > 1) loadData(page - 1, searchQuery);
  };

  const handleNext = () => {
    if (hasNext) loadData(page + 1, searchQuery);
  };

  const handleUpload = async () => {
    if (!uploadFile) {
      alert('Please select an Excel file (.xlsx or .xls)');
      return;
    }
    setUploading(true);
    setUploadResult(null);
    try {
      const result = await apiClient.uploadEmployeesExcel(uploadFile);
      setUploadResult({
        message: result.message,
        summary: result.summary,
        results: result.results,
      });
      setUploadFile(null);
      await loadData(page, searchQuery);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Upload failed';
      setUploadResult({ message: msg });
    } finally {
      setUploading(false);
    }
  };

  return (
    <Layout title="Manage Employees">
      <div className="space-y-6 container-responsive py-6 animate-fade-in">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">Manage Employees</h1>
          <p className="text-slate-600 mt-1">Central employee data. Upload Excel to import or update employees.</p>
        </div>

        {/* Upload Excel */}
        <Card className="border-l-4 border-l-teal-500 shadow-lg">
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-teal-500/10 flex items-center justify-center">
                <FileSpreadsheet className="w-6 h-6 text-teal-600" />
              </div>
              <div>
                <CardTitle className="text-xl">Upload Employee Data</CardTitle>
                <CardDescription>
                  Upload an Excel file (.xlsx or .xls). First row must be headers; <strong>EMPLOYEE_ID</strong> is required (used to detect duplicates: update if exists, else insert).
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="flex-1">
                <Label htmlFor="employee-excel" className="text-sm font-medium text-slate-700">Select file</Label>
                <Input
                  id="employee-excel"
                  type="file"
                  accept=".xlsx,.xls"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    setUploadFile(f || null);
                    setUploadResult(null);
                  }}
                  className="mt-1"
                />
              </div>
              <div className="flex items-end">
                <Button
                  onClick={handleUpload}
                  disabled={uploading || !uploadFile}
                  className="gap-2"
                >
                  <Upload className="w-4 h-4" />
                  {uploading ? 'Uploading...' : 'Upload Excel'}
                </Button>
              </div>
            </div>
            {uploadResult && (
              <div className={`p-4 rounded-lg border ${uploadResult.summary?.failed ? 'bg-amber-50 border-amber-200' : 'bg-green-50 border-green-200'}`}>
                <p className="text-sm font-medium">{uploadResult.message}</p>
                {uploadResult.summary && (
                  <p className="text-xs text-slate-600 mt-1">
                    Total: {uploadResult.summary.total_rows}
                    {uploadResult.summary.created != null && ` · Created: ${uploadResult.summary.created}`}
                    {uploadResult.summary.updated != null && ` · Updated: ${uploadResult.summary.updated}`}
                    {` · Failed: ${uploadResult.summary.failed}`}
                  </p>
                )}
                {uploadResult.results?.failed && uploadResult.results.failed.length > 0 && (
                  <details className="mt-2">
                    <summary className="text-xs font-medium text-amber-800 cursor-pointer">Show failed rows</summary>
                    <ul className="mt-1 text-xs text-amber-800 list-disc list-inside">
                      {(uploadResult.results.failed as Array<{ row: number; employee_code: string; error: string }>).slice(0, 10).map((f, i) => (
                        <li key={i}>Row {f.row}: {f.employee_code || 'N/A'} – {f.error}</li>
                      ))}
                      {(uploadResult.results.failed as unknown[]).length > 10 && (
                        <li>… and {(uploadResult.results.failed as unknown[]).length - 10} more</li>
                      )}
                    </ul>
                  </details>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Employee list summary */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center">
                <Users className="w-6 h-6 text-slate-600" />
              </div>
              <div>
                <CardTitle className="text-xl">Employee Records</CardTitle>
                <CardDescription>Central employee data (synced from Excel or Oracle).</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-slate-600">
                  <span className="font-semibold text-slate-900">{loading ? '…' : totalCount}</span> employee record(s)
                  {searchQuery && ' (filtered)'}.
                </p>
                <div className="flex items-center gap-2">
                  <Input
                    type="text"
                    placeholder="Search by name, email, code, department…"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                    className="max-w-xs h-8 text-sm"
                  />
                  <Button variant="outline" size="sm" onClick={handleSearch} disabled={loading} className="gap-1">
                    <Search className="w-4 h-4" />
                    Search
                  </Button>
                  {searchQuery && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setSearchInput('');
                        setSearchQuery('');
                        loadData(1, '');
                      }}
                      disabled={loading}
                    >
                      Clear
                    </Button>
                  )}
                </div>
              </div>
              <Button variant="outline" size="sm" onClick={() => loadData(page, searchQuery)} disabled={loading}>
                Refresh
              </Button>
            </div>
            {loading ? (
              <CardSkeleton className="h-48" />
            ) : employees.length > 0 ? (
              <div className="rounded-md border border-slate-200 overflow-hidden">
                <div className="overflow-x-auto max-h-[400px] overflow-y-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 sticky top-0 border-b border-slate-200">
                      <tr>
                        <th className="text-left py-2 px-3 font-medium text-slate-700">Employee ID</th>
                        <th className="text-left py-2 px-3 font-medium text-slate-700">Employee Code</th>
                        <th className="text-left py-2 px-3 font-medium text-slate-700">Name</th>
                        <th className="text-left py-2 px-3 font-medium text-slate-700">Work Email</th>
                        <th className="text-left py-2 px-3 font-medium text-slate-700">Department</th>
                        <th className="text-left py-2 px-3 font-medium text-slate-700">Business Unit</th>
                        <th className="text-left py-2 px-3 font-medium text-slate-700">Assignment</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {employees.map((emp) => (
                        <tr key={emp.id} className="hover:bg-slate-50/50">
                          <td className="py-2 px-3 text-slate-800">{emp.employee_id ?? '—'}</td>
                          <td className="py-2 px-3 text-slate-800">{emp.employee_code ?? '—'}</td>
                          <td className="py-2 px-3 text-slate-800">{emp.employee_name ?? '—'}</td>
                          <td className="py-2 px-3 text-slate-600">{emp.work_email ?? '—'}</td>
                          <td className="py-2 px-3 text-slate-600">{emp.department ?? '—'}</td>
                          <td className="py-2 px-3 text-slate-600">{emp.business_unit ?? '—'}</td>
                          <td className="py-2 px-3 text-slate-600">{emp.assignment_type ?? '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <p className="text-slate-500 text-sm">
                {searchQuery ? 'No employees match your search.' : 'No employee records yet. Upload an Excel file to import data.'}
              </p>
            )}
            {!loading && employees.length > 0 && (
              <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                <p className="text-xs text-slate-500">
                  Page {page}
                  {totalCount > 0 &&
                    ` · Showing ${(page - 1) * BACKEND_PAGE_SIZE + 1}–${(page - 1) * BACKEND_PAGE_SIZE + employees.length} of ${totalCount}`}
                </p>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={handlePrev} disabled={!hasPrev || loading}>
                    <ChevronLeft className="w-4 h-4" />
                    Previous
                  </Button>
                  <Button variant="outline" size="sm" onClick={handleNext} disabled={!hasNext || loading}>
                    Next
                    <ChevronRight className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </Layout>
  );
};
