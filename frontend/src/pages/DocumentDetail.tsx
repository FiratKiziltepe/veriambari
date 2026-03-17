import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import api, { documents as docsApi, analysis, visual, DocMeta, Document, getPdfViewUrl } from '../lib/api';
import { useAuth } from '../lib/auth-context';
import { FileText, Edit3, Save, BarChart3, Image, ArrowLeft, Download, AlertCircle, RefreshCw, Eye } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';

export default function DocumentDetail() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const docId = Number(id);
  const [doc, setDoc] = useState<Document | null>(null);
  const [editing, setEditing] = useState(false);
  const [meta, setMeta] = useState<DocMeta[]>([]);
  const [freqData, setFreqData] = useState<any>(null);
  const [images, setImages] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState<'info' | 'analysis' | 'images'>('info');

  useEffect(() => {
    docsApi.get(docId).then(r => { setDoc(r.data); setMeta(r.data.metadata || []); });
    visual.getDocImages(docId).then(r => setImages(r.data)).catch(() => {});
  }, [docId]);

  const loadFreq = () => {
    analysis.frequency(docId).then(r => setFreqData(r.data)).catch(() => {});
  };

  const saveMeta = async () => {
    await docsApi.updateMetadata(docId, meta.filter(m => m.key));
    setEditing(false);
    docsApi.get(docId).then(r => { setDoc(r.data); setMeta(r.data.metadata || []); });
  };

  const exportCsv = async () => {
    try {
      const r = await analysis.report(docId, 'csv');
      const blob = new Blob([r.data], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `report_${docId}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) { console.error(e); }
  };

  if (!doc) return <div className="flex items-center justify-center h-64 text-gray-400">Yükleniyor...</div>;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link to="/documents" className="p-1.5 text-gray-400 hover:text-gray-600 rounded">
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <div className="flex-1">
          <h1 className="text-2xl font-bold text-gray-900">{doc.original_name}</h1>
          <div className="flex items-center gap-2 mt-1">
            <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 uppercase">{doc.file_type}</span>
            <span className="text-sm text-gray-500">v{doc.version}</span>
            <span className={`text-xs px-2 py-0.5 rounded-full ${doc.status === 'ready' ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'}`}>
              {doc.status === 'ready' ? 'Hazır' : 'İşleniyor'}
            </span>
          </div>
        </div>
        {doc.file_type === 'pdf' && doc.status === 'ready' && (
          <a href={getPdfViewUrl(docId)} target="_blank" rel="noopener noreferrer"
            className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm font-medium transition-colors shrink-0">
            <Eye className="w-4 h-4" /> PDF Görüntüle
          </a>
        )}
      </div>

      {/* Tabs */}
      <div className="flex gap-1 bg-gray-100 rounded-lg p-1">
        {([['info', 'Bilgi', FileText], ['analysis', 'Analiz', BarChart3], ['images', 'Görseller', Image]] as const).map(([key, label, Icon]) => (
          <button key={key} onClick={() => { setActiveTab(key as any); if (key === 'analysis' && !freqData) loadFreq(); }}
            className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-colors ${activeTab === key ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900'}`}>
            <Icon className="w-4 h-4" /> {label}
          </button>
        ))}
      </div>

      {/* Info tab */}
      {activeTab === 'info' && (
        <div className="bg-white rounded-xl border border-gray-200 p-6 space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div><span className="text-sm text-gray-500">Dosya adı</span><p className="font-medium">{doc.original_name}</p></div>
            <div><span className="text-sm text-gray-500">Boyut</span><p className="font-medium">{(doc.file_size / 1024 / 1024).toFixed(2)} MB</p></div>
            <div><span className="text-sm text-gray-500">Tür</span><p className="font-medium uppercase">{doc.file_type}</p></div>
            <div><span className="text-sm text-gray-500">Yükleme tarihi</span><p className="font-medium">{new Date(doc.created_at).toLocaleString('tr-TR')}</p></div>
          </div>

          <hr />

          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-semibold text-gray-900">Metadata</h3>
              {(user?.role === 'admin' || user?.role === 'editor') && (
                editing ? (
                  <button onClick={saveMeta} className="text-sm text-blue-600 flex items-center gap-1"><Save className="w-4 h-4" /> Kaydet</button>
                ) : (
                  <button onClick={() => setEditing(true)} className="text-sm text-blue-600 flex items-center gap-1"><Edit3 className="w-4 h-4" /> Düzenle</button>
                )
              )}
            </div>

            {editing ? (
              <div className="space-y-2">
                {meta.map((m, i) => (
                  <div key={i} className="flex gap-2">
                    <input value={m.key} onChange={e => setMeta(prev => prev.map((x, idx) => idx === i ? { ...x, key: e.target.value } : x))} className="flex-1 px-3 py-2 border rounded-lg text-sm" placeholder="Alan" />
                    <input value={m.value} onChange={e => setMeta(prev => prev.map((x, idx) => idx === i ? { ...x, value: e.target.value } : x))} className="flex-1 px-3 py-2 border rounded-lg text-sm" placeholder="Değer" />
                  </div>
                ))}
                <button onClick={() => setMeta(prev => [...prev, { key: '', value: '' }])} className="text-sm text-blue-600">+ Alan ekle</button>
              </div>
            ) : (
              meta.length > 0 ? (
                <div className="grid grid-cols-2 gap-3">
                  {meta.map((m, i) => (
                    <div key={i}><span className="text-sm text-gray-500">{m.key}</span><p className="font-medium">{m.value}</p></div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-gray-400">Metadata tanımlanmamış</p>
              )
            )}
          </div>
        </div>
      )}

      {/* Analysis tab */}
      {activeTab === 'analysis' && (
        <div className="space-y-4">
          <div className="flex gap-2">
            <button onClick={exportCsv} className="text-sm px-3 py-1.5 bg-green-50 text-green-700 rounded-lg hover:bg-green-100 flex items-center gap-1">
              <Download className="w-4 h-4" /> CSV İndir
            </button>
            <button onClick={() => { window.open(`/api/analysis/report/${docId}?format=xlsx`, '_blank'); }} className="text-sm px-3 py-1.5 bg-blue-50 text-blue-700 rounded-lg hover:bg-blue-100 flex items-center gap-1">
              <Download className="w-4 h-4" /> XLSX İndir
            </button>
          </div>

          {freqData && (
            <div className="bg-white rounded-xl border border-gray-200 p-5">
              <h3 className="font-semibold text-gray-900 mb-1">Kelime Frekans Analizi</h3>
              <p className="text-sm text-gray-500 mb-4">Toplam kelime: {freqData.total_words}</p>
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={freqData.frequencies?.slice(0, 20)} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis type="number" />
                  <YAxis type="category" dataKey="word" width={100} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#3b82f6" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      )}

      {/* Images tab */}
      {activeTab === 'images' && (
        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-semibold text-gray-900">Doküman Görselleri ({images.length})</h3>
            {images.length > 0 && images.some((img: any) => !img.description) && (user?.role === 'admin') && (
              <button
                onClick={() => {
                  api.post(`/documents/${docId}/reprocess`).then(() => {
                    docsApi.get(docId).then(r => setDoc(r.data));
                  }).catch(() => {});
                }}
                className="text-xs px-3 py-1.5 bg-amber-50 text-amber-700 rounded-lg hover:bg-amber-100 flex items-center gap-1.5 font-medium"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Yeniden İşle
              </button>
            )}
          </div>

          {images.length > 0 && images.some((img: any) => !img.description) && (
            <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-200 rounded-lg mb-4">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <p className="text-xs text-amber-700">
                Bazı görsellerin açıklaması ve etiketleri eksik. Bu görseller Gemini API anahtarı olmadan işlenmiş.
                API anahtarını <code className="bg-amber-100 px-1 rounded">backend/.env</code> dosyasına ekleyip dokümanı yeniden işleyebilirsiniz.
              </p>
            </div>
          )}

          {images.length > 0 ? (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {images.map((img: any) => (
                <div key={img.id} className="border rounded-lg overflow-hidden">
                  <img src={img.image_url} alt={img.description || 'Görsel'} className="w-full h-40 object-cover bg-gray-50" loading="lazy" />
                  <div className="p-2">
                    <p className="text-xs text-gray-500">Sayfa {img.page_number}</p>
                    {img.description ? (
                      <p className="text-xs text-gray-600 mt-1 line-clamp-2">{img.description.split('ETIKETLER:')[0].replace('AÇIKLAMA:', '').trim()}</p>
                    ) : (
                      <p className="text-xs text-gray-400 mt-1 italic">Açıklama yok</p>
                    )}
                    {img.tags?.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1">
                        {img.tags.slice(0, 4).map((t: string, i: number) => (
                          <span key={i} className="text-xs px-1.5 py-0.5 bg-blue-50 text-blue-600 rounded">{t}</span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-gray-400 text-center py-8">Bu dokümanda çıkarılmış görsel yok</p>
          )}
        </div>
      )}
    </div>
  );
}
