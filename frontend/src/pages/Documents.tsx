import { useEffect, useState, useRef } from 'react';
import { Link } from 'react-router-dom';
import { documents as docsApi, Document, getPdfViewUrl } from '../lib/api';
import { FileText, Trash2, ChevronLeft, ChevronRight, RefreshCw, Loader2, Eye } from 'lucide-react';
import { useAuth } from '../lib/auth-context';

export default function Documents() {
  const { user } = useAuth();
  const [docs, setDocs] = useState<Document[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const r = await docsApi.list(page, 20);
      setDocs(r.data.documents);
      setTotal(r.data.total);
    } catch (e) { console.error(e); }
    setLoading(false);
  };

  useEffect(() => { load(); }, [page]);

  // Auto-refresh while any doc is processing
  useEffect(() => {
    const hasProcessing = docs.some(d => d.status === 'processing');
    if (hasProcessing && !pollRef.current) {
      pollRef.current = setInterval(async () => {
        try {
          const r = await docsApi.list(page, 20);
          setDocs(r.data.documents);
          setTotal(r.data.total);
        } catch {}
      }, 3000);
    } else if (!hasProcessing && pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [docs, page]);

  const handleDelete = async (id: number) => {
    if (!confirm('Bu dokümanı silmek istediğinize emin misiniz?')) return;
    try {
      await docsApi.delete(id);
      load();
    } catch (e) { console.error(e); }
  };

  const totalPages = Math.ceil(total / 20);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Dokümanlar</h1>
          <p className="text-gray-600 mt-1">{total} doküman mevcut</p>
        </div>
        <button onClick={load} className="p-2 text-gray-400 hover:text-gray-600 rounded-lg hover:bg-gray-100">
          <RefreshCw className="w-5 h-5" />
        </button>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-gray-200 bg-gray-50">
                <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 uppercase">Doküman</th>
                <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 uppercase">Tür</th>
                <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 uppercase">Boyut</th>
                <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 uppercase">Durum</th>
                <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 uppercase">Versiyon</th>
                <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 uppercase">Tarih</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {docs.map(doc => (
                <tr key={doc.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3">
                    <Link to={`/documents/${doc.id}`} className="flex items-center gap-2 text-sm font-medium text-blue-700 hover:underline">
                      <FileText className="w-4 h-4 text-gray-400" />
                      <span className="truncate max-w-xs">{doc.original_name}</span>
                    </Link>
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 uppercase">{doc.file_type}</span>
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-600">{(doc.file_size / 1024 / 1024).toFixed(1)} MB</td>
                  <td className="px-4 py-3">
                    {doc.status === 'processing' ? (
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <Loader2 className="w-3.5 h-3.5 text-blue-500 animate-spin" />
                          <span className="text-xs text-blue-700 font-medium">%{doc.progress || 0}</span>
                        </div>
                        <div className="w-24 h-1.5 bg-gray-200 rounded-full overflow-hidden">
                          <div className="h-full bg-blue-500 rounded-full transition-all duration-500" style={{ width: `${doc.progress || 0}%` }} />
                        </div>
                        {doc.progress_detail && (
                          <p className="text-[10px] text-gray-400 truncate max-w-[150px]">{doc.progress_detail}</p>
                        )}
                      </div>
                    ) : (
                      <span className={`text-xs px-2 py-0.5 rounded-full ${doc.status === 'ready' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                        {doc.status === 'ready' ? 'Hazır' : 'Hata'}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-600">v{doc.version}</td>
                  <td className="px-4 py-3 text-sm text-gray-500">{new Date(doc.created_at).toLocaleDateString('tr-TR')}</td>
                  <td className="px-4 py-3 flex items-center gap-1">
                    {doc.file_type === 'pdf' && doc.status === 'ready' && (
                      <a href={getPdfViewUrl(doc.id)} target="_blank" rel="noopener noreferrer"
                        className="p-1.5 text-gray-400 hover:text-blue-600 rounded" title="PDF Görüntüle">
                        <Eye className="w-4 h-4" />
                      </a>
                    )}
                    {user?.role === 'admin' && (
                      <button onClick={() => handleDelete(doc.id)} className="p-1.5 text-gray-400 hover:text-red-500 rounded">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-gray-200">
            <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1} className="p-1.5 text-gray-500 hover:text-gray-700 disabled:opacity-30">
              <ChevronLeft className="w-5 h-5" />
            </button>
            <span className="text-sm text-gray-600">Sayfa {page} / {totalPages}</span>
            <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages} className="p-1.5 text-gray-500 hover:text-gray-700 disabled:opacity-30">
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
