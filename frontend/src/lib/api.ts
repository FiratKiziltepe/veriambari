import axios from 'axios';

const api = axios.create({ baseURL: '/api' });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      window.location.href = '/login';
    }
    return Promise.reject(err);
  }
);

export interface User {
  id: number;
  username: string;
  full_name: string;
  role: string;
}

export interface DocMeta { key: string; value: string; }

export interface Document {
  id: number;
  filename: string;
  original_name: string;
  file_type: string;
  file_size: number;
  version: number;
  parent_id: number | null;
  uploaded_by: number | null;
  status: string;
  progress: number;
  progress_detail: string;
  created_at: string;
  metadata: DocMeta[];
}

export interface SearchResult {
  document_id: number;
  document_name: string;
  file_type: string;
  page_number: number;
  snippet: string;
  score: number;
  metadata: Record<string, any>;
}

export const auth = {
  login: (username: string, password: string) =>
    api.post('/auth/login', new URLSearchParams({ username, password })),
  me: () => api.get<User>('/auth/me'),
  register: (data: { username: string; password: string; full_name: string; role: string }) =>
    api.post('/auth/register', data),
};

export function getPdfViewUrl(docId: number, page?: number): string {
  const token = localStorage.getItem('token') || '';
  const base = `/api/documents/${docId}/view?token=${encodeURIComponent(token)}`;
  return page ? `${base}#page=${page}` : base;
}

export const documents = {
  upload: (file: File, metadata: DocMeta[] = [], parentId?: number, onProgress?: (pct: number) => void) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('metadata_json', JSON.stringify(metadata));
    if (parentId) fd.append('parent_id', String(parentId));
    return api.post<Document>('/documents/upload', fd, {
      timeout: 600000, // 10 min for large files
      onUploadProgress: (e) => {
        if (onProgress && e.total) onProgress(Math.round((e.loaded * 100) / e.total));
      },
    });
  },
  list: (page = 1, pageSize = 20, fileType?: string) =>
    api.get('/documents/', { params: { page, page_size: pageSize, file_type: fileType } }),
  get: (id: number) => api.get<Document>(`/documents/${id}`),
  delete: (id: number) => api.delete(`/documents/${id}`),
  updateMetadata: (id: number, items: DocMeta[]) =>
    api.put(`/documents/${id}/metadata`, items),
};

export const search = {
  query: (q: string, mode = 'hybrid', page = 1, pageSize = 20, filters?: Record<string, string>) =>
    api.get('/search/', { params: { q, mode, page, page_size: pageSize, ...filters } }),
  wordDetails: (q: string, filters?: Record<string, string>) =>
    api.get('/search/word-details', { params: { q, ...filters } }),
  filters: () => api.get('/search/filters'),
};

export const analysis = {
  frequency: (docId: number, topN = 50) =>
    api.get(`/analysis/frequency/${docId}`, { params: { top_n: topN } }),
  morphology: (docId: number) =>
    api.get(`/analysis/morphology/${docId}`),
  chat: (question: string, documentIds: number[] = [], history: { role: string; content: string }[] = []) =>
    api.post('/analysis/chat', { question, document_ids: documentIds, history }),
  concept: (concept: string, documentIds: number[] = []) =>
    api.post('/analysis/concept', { concept, document_ids: documentIds }),
  report: (docId: number, format = 'json') =>
    api.get(`/analysis/report/${docId}`, { params: { format } }),
};

export const visual = {
  searchByImage: (file: File, nResults = 10) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('n_results', String(nResults));
    return api.post('/visual/search-by-image', fd);
  },
  searchByText: (query: string) =>
    api.get('/visual/search-by-text', { params: { query } }),
  getDocImages: (docId: number) =>
    api.get(`/visual/document/${docId}/images`),
};

export const admin = {
  users: () => api.get('/admin/users'),
  updateUser: (id: number, data: any) => api.put(`/admin/users/${id}`, data),
  deleteUser: (id: number) => api.delete(`/admin/users/${id}`),
  auditLogs: (page = 1) => api.get('/admin/audit-logs', { params: { page } }),
  stats: () => api.get('/admin/stats'),
  reindex: () => api.post('/admin/reindex'),
  fixTurkish: () => api.post('/admin/fix-turkish'),
};

export default api;
