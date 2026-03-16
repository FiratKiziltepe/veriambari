import { useState, useCallback } from 'react';
import { useDropzone } from 'react-dropzone';
import { documents, DocMeta } from '../lib/api';
import { Upload, X, Plus, FileText, CheckCircle, AlertCircle, Loader2 } from 'lucide-react';

const SINIF_OPTIONS = ['1. Sınıf', '2. Sınıf', '3. Sınıf', '4. Sınıf', '5. Sınıf', '6. Sınıf', '7. Sınıf', '8. Sınıf', '9. Sınıf', '10. Sınıf', '11. Sınıf', '12. Sınıf', 'Tüm Sınıflar'];
const DERS_OPTIONS = [
  'Türkçe', 'Matematik', 'Fen Bilimleri', 'Sosyal Bilgiler', 'Hayat Bilgisi',
  'İngilizce', 'Almanca', 'Fransızca', 'Din Kültürü ve Ahlak Bilgisi',
  'T.C. İnkılap Tarihi ve Atatürkçülük', 'Tarih', 'Coğrafya', 'Fizik', 'Kimya', 'Biyoloji',
  'Müzik', 'Görsel Sanatlar', 'Beden Eğitimi', 'Teknoloji ve Tasarım',
  'Bilişim Teknolojileri', 'Sağlık Bilgisi', 'Felsefe', 'Edebiyat',
  'Diğer',
];

const YEAR_OPTIONS = Array.from({ length: 10 }, (_, i) => String(new Date().getFullYear() - i));

interface UploadItem {
  file: File;
  status: 'pending' | 'uploading' | 'done' | 'error';
  progress: number;
  ders: string;
  sinif: string;
  yil: string;
  extraMeta: DocMeta[];
  error?: string;
  docId?: number;
}

export default function UploadPage() {
  const [items, setItems] = useState<UploadItem[]>([]);
  const [globalDers, setGlobalDers] = useState('');
  const [globalSinif, setGlobalSinif] = useState('');
  const [globalYil, setGlobalYil] = useState('');
  const [globalExtraMeta, setGlobalExtraMeta] = useState<DocMeta[]>([]);
  const [dersSearch, setDersSearch] = useState('');
  const [showDersDropdown, setShowDersDropdown] = useState(false);

  const filteredDers = DERS_OPTIONS.filter(d => d.toLowerCase().includes(dersSearch.toLowerCase()));

  const onDrop = useCallback((files: File[]) => {
    const newItems: UploadItem[] = files.map(file => ({
      file, status: 'pending' as const, progress: 0,
      ders: globalDers, sinif: globalSinif, yil: globalYil, extraMeta: [...globalExtraMeta],
    }));
    setItems(prev => [...prev, ...newItems]);
  }, [globalDers, globalSinif, globalYil, globalExtraMeta]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({ onDrop });

  const addExtraMeta = () => setGlobalExtraMeta(prev => [...prev, { key: '', value: '' }]);
  const updateExtraMeta = (i: number, field: 'key' | 'value', val: string) => {
    setGlobalExtraMeta(prev => prev.map((m, idx) => idx === i ? { ...m, [field]: val } : m));
  };
  const removeExtraMeta = (i: number) => setGlobalExtraMeta(prev => prev.filter((_, idx) => idx !== i));

  const updateItemDers = (i: number, val: string) => setItems(prev => prev.map((it, idx) => idx === i ? { ...it, ders: val } : it));
  const updateItemSinif = (i: number, val: string) => setItems(prev => prev.map((it, idx) => idx === i ? { ...it, sinif: val } : it));
  const updateItemYil = (i: number, val: string) => setItems(prev => prev.map((it, idx) => idx === i ? { ...it, yil: val } : it));
  const removeItem = (i: number) => setItems(prev => prev.filter((_, idx) => idx !== i));

  const uploadAll = async () => {
    for (let i = 0; i < items.length; i++) {
      if (items[i].status !== 'pending') continue;
      setItems(prev => prev.map((it, idx) => idx === i ? { ...it, status: 'uploading', progress: 0 } : it));
      try {
        const meta: DocMeta[] = [];
        const ders = items[i].ders || globalDers;
        const sinif = items[i].sinif || globalSinif;
        const yil = items[i].yil || globalYil;
        if (ders) meta.push({ key: 'Ders', value: ders });
        if (sinif) meta.push({ key: 'Sınıf', value: sinif });
        if (yil) meta.push({ key: 'Yıl', value: yil });
        const extras = [...globalExtraMeta, ...items[i].extraMeta].filter(m => m.key && m.value);
        meta.push(...extras);

        const res = await documents.upload(items[i].file, meta, undefined, (pct) => {
          setItems(prev => prev.map((it, idx) => idx === i ? { ...it, progress: pct } : it));
        });
        setItems(prev => prev.map((it, idx) => idx === i ? { ...it, status: 'done', progress: 100, docId: res.data.id } : it));
      } catch (e: any) {
        const msg = e.code === 'ERR_NETWORK' ? 'Bağlantı hatası - dosya çok büyük olabilir' :
                    e.code === 'ECONNABORTED' ? 'Zaman aşımı - dosya çok büyük' :
                    e.response?.data?.detail || 'Yükleme hatası';
        setItems(prev => prev.map((it, idx) => idx === i ? { ...it, status: 'error', error: msg } : it));
      }
    }
  };

  const pendingCount = items.filter(i => i.status === 'pending').length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Doküman Yükleme</h1>
        <p className="text-gray-600 mt-1">PDF, DOCX, PPTX, XLSX, TXT, EPUB dosyaları yükleyin</p>
      </div>

      {/* Dropzone */}
      <div
        {...getRootProps()}
        className={`border-2 border-dashed rounded-xl p-12 text-center cursor-pointer transition-colors ${
          isDragActive ? 'border-blue-400 bg-blue-50' : 'border-gray-300 hover:border-blue-400 bg-white'
        }`}
      >
        <input {...getInputProps()} />
        <Upload className="w-12 h-12 mx-auto mb-4 text-gray-400" />
        <p className="text-lg font-medium text-gray-700">Dosyaları sürükleyip bırakın</p>
        <p className="text-sm text-gray-500 mt-1">veya tıklayarak seçin</p>
        <p className="text-xs text-gray-400 mt-3">PDF, DOC, DOCX, PPT, PPTX, TXT, XLSX, EPUB</p>
      </div>

      {/* Default metadata: Ders & Sınıf */}
      <div className="bg-white rounded-xl border border-gray-200 p-5">
        <h3 className="font-semibold text-gray-900 mb-4">Ortak Ders ve Sınıf Bilgisi</h3>
        <p className="text-xs text-gray-500 mb-3">Bu bilgiler tüm dosyalara uygulanır. Dosya bazında da değiştirebilirsiniz.</p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Ders - searchable dropdown */}
          <div>
            <label className="text-xs font-medium text-gray-500 uppercase mb-1 block">Ders</label>
            <div className="relative">
              <input
                value={dersSearch || globalDers}
                onChange={e => { setDersSearch(e.target.value); setShowDersDropdown(true); if (!e.target.value) setGlobalDers(''); }}
                onFocus={() => setShowDersDropdown(true)}
                placeholder="Ders seçin veya yazın..."
                className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
              />
              {showDersDropdown && (
                <div className="absolute z-20 mt-1 w-full bg-white border border-gray-200 rounded-lg shadow-lg max-h-48 overflow-auto">
                  {filteredDers.map(d => (
                    <button key={d} onClick={() => { setGlobalDers(d); setDersSearch(''); setShowDersDropdown(false); }}
                      className={`block w-full text-left px-3 py-2 text-sm hover:bg-blue-50 ${globalDers === d ? 'bg-blue-50 text-blue-700 font-medium' : 'text-gray-700'}`}>
                      {d}
                    </button>
                  ))}
                  {filteredDers.length === 0 && dersSearch && (
                    <button onClick={() => { setGlobalDers(dersSearch); setDersSearch(''); setShowDersDropdown(false); }}
                      className="block w-full text-left px-3 py-2 text-sm text-blue-600 hover:bg-blue-50">
                      "{dersSearch}" olarak ekle
                    </button>
                  )}
                </div>
              )}
              {globalDers && (
                <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full">
                  {globalDers}
                  <button onClick={() => { setGlobalDers(''); setDersSearch(''); }} className="ml-1 text-blue-500 hover:text-blue-700">&times;</button>
                </span>
              )}
            </div>
          </div>

          {/* Sınıf */}
          <div>
            <label className="text-xs font-medium text-gray-500 uppercase mb-1 block">Sınıf</label>
            <select
              value={globalSinif}
              onChange={e => setGlobalSinif(e.target.value)}
              className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white"
            >
              <option value="">Sınıf seçin...</option>
              {SINIF_OPTIONS.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>

          {/* Okutulma Yılı */}
          <div>
            <label className="text-xs font-medium text-gray-500 uppercase mb-1 block">Okutulma Yılı</label>
            <select
              value={globalYil}
              onChange={e => setGlobalYil(e.target.value)}
              className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white"
            >
              <option value="">Yıl seçin...</option>
              {YEAR_OPTIONS.map(y => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>
        </div>

        {/* Extra metadata fields */}
        <div className="mt-4">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-gray-500 uppercase">Ek Metadata</span>
            <button onClick={addExtraMeta} className="text-sm text-blue-600 hover:text-blue-700 flex items-center gap-1">
              <Plus className="w-4 h-4" /> Alan Ekle
            </button>
          </div>
          {globalExtraMeta.length === 0 && (
            <p className="text-xs text-gray-400">Yazar, yayınevi, yıl gibi ek metadata ekleyebilirsiniz</p>
          )}
          <div className="space-y-2">
            {globalExtraMeta.map((m, i) => (
              <div key={i} className="flex gap-2 items-center">
                <input value={m.key} onChange={e => updateExtraMeta(i, 'key', e.target.value)} placeholder="Alan adı" className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm" />
                <input value={m.value} onChange={e => updateExtraMeta(i, 'value', e.target.value)} placeholder="Değer" className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm" />
                <button onClick={() => removeExtraMeta(i)} className="p-1.5 text-gray-400 hover:text-red-500"><X className="w-4 h-4" /></button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* File list */}
      {items.length > 0 && (
        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-semibold text-gray-900">{items.length} dosya seçildi</h3>
            {pendingCount > 0 && (
              <button onClick={uploadAll} className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors">
                Tümünü Yükle ({pendingCount})
              </button>
            )}
          </div>
          <div className="space-y-3">
            {items.map((item, i) => (
              <div key={i} className="rounded-lg border border-gray-200 overflow-hidden">
                <div className="flex items-center gap-3 px-4 py-3 bg-gray-50">
                  {item.status === 'pending' && <FileText className="w-5 h-5 text-gray-400" />}
                  {item.status === 'uploading' && <Loader2 className="w-5 h-5 text-blue-500 animate-spin" />}
                  {item.status === 'done' && <CheckCircle className="w-5 h-5 text-green-500" />}
                  {item.status === 'error' && <AlertCircle className="w-5 h-5 text-red-500" />}
                  <span className="flex-1 text-sm font-medium text-gray-700 truncate">{item.file.name}</span>
                  <span className="text-xs text-gray-500">{(item.file.size / 1024 / 1024).toFixed(1)} MB</span>
                  {item.status === 'uploading' && <span className="text-xs font-medium text-blue-600">{item.progress}%</span>}
                  {item.status === 'pending' && (
                    <button onClick={() => removeItem(i)} className="p-1 text-gray-400 hover:text-red-500"><X className="w-4 h-4" /></button>
                  )}
                  {item.error && <span className="text-xs text-red-500">{item.error}</span>}
                </div>

                {/* Per-file ders/sinif override */}
                {item.status === 'pending' && (
                  <div className="px-4 py-2 flex gap-3 items-center bg-white border-t border-gray-100">
                    <div className="flex items-center gap-2 flex-1">
                      <span className="text-xs text-gray-500 whitespace-nowrap">Ders:</span>
                      <select value={item.ders} onChange={e => updateItemDers(i, e.target.value)}
                        className="flex-1 px-2 py-1.5 border border-gray-200 rounded text-xs bg-white">
                        <option value="">Ortak ayar</option>
                        {DERS_OPTIONS.map(d => <option key={d} value={d}>{d}</option>)}
                      </select>
                    </div>
                    <div className="flex items-center gap-2 flex-1">
                      <span className="text-xs text-gray-500 whitespace-nowrap">Sınıf:</span>
                      <select value={item.sinif} onChange={e => updateItemSinif(i, e.target.value)}
                        className="flex-1 px-2 py-1.5 border border-gray-200 rounded text-xs bg-white">
                        <option value="">Ortak ayar</option>
                        {SINIF_OPTIONS.map(s => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </div>
                    <div className="flex items-center gap-2 flex-1">
                      <span className="text-xs text-gray-500 whitespace-nowrap">Yıl:</span>
                      <select value={item.yil} onChange={e => updateItemYil(i, e.target.value)}
                        className="flex-1 px-2 py-1.5 border border-gray-200 rounded text-xs bg-white">
                        <option value="">Ortak ayar</option>
                        {YEAR_OPTIONS.map(y => <option key={y} value={y}>{y}</option>)}
                      </select>
                    </div>
                  </div>
                )}

                {item.status === 'uploading' && (
                  <div className="h-1 bg-gray-200">
                    <div className="h-1 bg-blue-500 transition-all duration-300" style={{ width: `${item.progress}%` }} />
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
