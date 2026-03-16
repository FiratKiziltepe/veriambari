import { useState, useCallback } from 'react';
import { useDropzone } from 'react-dropzone';
import { visual } from '../lib/api';
import { Image, Search, Upload, Loader2 } from 'lucide-react';

interface VisualResult {
  image_id: number;
  document_id: number;
  document_name: string;
  page_number: number;
  description: string;
  tags: string[];
  image_url: string;
  similarity: number;
}

export default function VisualSearch() {
  const [mode, setMode] = useState<'image' | 'text'>('text');
  const [textQuery, setTextQuery] = useState('');
  const [results, setResults] = useState<VisualResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploadedPreview, setUploadedPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const searchByText = async () => {
    if (!textQuery.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const r = await visual.searchByText(textQuery);
      setResults(r.data);
    } catch (e: any) {
      setError(e.response?.data?.detail || 'Arama hatası oluştu');
      console.error(e);
    }
    setLoading(false);
  };

  const onDrop = useCallback(async (files: File[]) => {
    if (files.length === 0) return;
    const file = files[0];
    setUploadedPreview(URL.createObjectURL(file));
    setLoading(true);
    setError(null);
    try {
      const r = await visual.searchByImage(file);
      setResults(r.data);
    } catch (e: any) {
      setError(e.response?.data?.detail || 'Görsel arama hatası oluştu');
      console.error(e);
    }
    setLoading(false);
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop, accept: { 'image/*': ['.png', '.jpg', '.jpeg', '.gif', '.webp'] }, maxFiles: 1,
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Görsel Arama</h1>
        <p className="text-gray-600 mt-1">Görsel yükleyerek veya metin ile benzer görselleri bulun</p>
      </div>

      {/* Mode tabs */}
      <div className="flex gap-1 bg-gray-100 rounded-lg p-1 w-fit">
        <button onClick={() => setMode('text')} className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium ${mode === 'text' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600'}`}>
          <Search className="w-4 h-4" /> Metin ile Ara
        </button>
        <button onClick={() => setMode('image')} className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium ${mode === 'image' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600'}`}>
          <Upload className="w-4 h-4" /> Görsel ile Ara
        </button>
      </div>

      {/* Search input */}
      {mode === 'text' ? (
        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <form onSubmit={e => { e.preventDefault(); searchByText(); }} className="flex gap-3">
            <input
              value={textQuery} onChange={e => setTextQuery(e.target.value)}
              placeholder="Görselleri tarif edin (ör. deney düzeneği, harita, grafik...)"
              className="flex-1 px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
            />
            <button type="submit" disabled={loading} className="px-6 py-3 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 disabled:opacity-50">
              {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Ara'}
            </button>
          </form>
        </div>
      ) : (
        <div className="flex gap-4">
          <div className="flex-1">
            <div {...getRootProps()} className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-colors ${isDragActive ? 'border-blue-400 bg-blue-50' : 'border-gray-300 hover:border-blue-400 bg-white'}`}>
              <input {...getInputProps()} />
              <Image className="w-10 h-10 mx-auto mb-3 text-gray-400" />
              <p className="text-sm font-medium text-gray-700">Görsel sürükleyin veya tıklayın</p>
              <p className="text-xs text-gray-400 mt-1">PNG, JPG, JPEG</p>
            </div>
          </div>
          {uploadedPreview && (
            <div className="w-48">
              <p className="text-sm font-medium text-gray-700 mb-2">Yüklenen görsel:</p>
              <img src={uploadedPreview} alt="Uploaded" className="w-full rounded-lg border" />
            </div>
          )}
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-red-700 text-sm">{error}</div>
      )}

      {/* Results */}
      {loading && (
        <div className="text-center py-12">
          <Loader2 className="w-8 h-8 animate-spin mx-auto text-blue-500" />
          <p className="text-gray-500 mt-2">Görsel analiz ediliyor...</p>
        </div>
      )}

      {results.length > 0 && !loading && (
        <div>
          <h3 className="font-semibold text-gray-900 mb-4">{results.length} sonuç bulundu</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {results.map((r, i) => (
              <div key={i} className="bg-white rounded-xl border border-gray-200 overflow-hidden hover:shadow-md transition-shadow">
                {r.image_url && (
                  <img src={r.image_url} alt={r.description} className="w-full h-48 object-cover" />
                )}
                <div className="p-4">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm font-medium text-gray-900 truncate">{r.document_name}</span>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">{(r.similarity * 100).toFixed(0)}%</span>
                  </div>
                  <p className="text-xs text-gray-500">Sayfa {r.page_number}</p>
                  {r.tags?.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-2">
                      {r.tags.slice(0, 5).map((t, j) => (
                        <span key={j} className="text-xs px-2 py-0.5 bg-gray-100 text-gray-600 rounded">{t}</span>
                      ))}
                    </div>
                  )}
                  <p className="text-xs text-gray-500 mt-2 line-clamp-2">{r.description}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {results.length === 0 && !loading && (textQuery || uploadedPreview) && (
        <div className="text-center py-12 text-gray-500">
          <Image className="w-12 h-12 mx-auto mb-3 text-gray-300" />
          <p>Sonuç bulunamadı</p>
        </div>
      )}
    </div>
  );
}
