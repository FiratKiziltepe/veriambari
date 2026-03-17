import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { search as searchApi, SearchResult, getPdfViewUrl } from '../lib/api';
import { Search, FileText, Filter, BarChart3, X, ChevronDown, ChevronUp, ExternalLink } from 'lucide-react';

function HighlightText({ text, query }: { text: string; query: string }) {
  if (!query.trim()) return <>{text}</>;
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  const regex = new RegExp(`(${terms.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
  const parts = text.split(regex);

  return (
    <>
      {parts.map((part, i) =>
        terms.some(t => part.toLowerCase() === t.toLowerCase()) ? (
          <mark key={i} className="bg-yellow-200 text-yellow-900 px-0.5 rounded">{part}</mark>
        ) : (
          <span key={i}>{part}</span>
        )
      )}
    </>
  );
}

function MultiSelect({ label, options, selected, onChange, searchable = false }: {
  label: string;
  options: { value: string; count?: number }[];
  selected: string[];
  onChange: (vals: string[]) => void;
  searchable?: boolean;
}) {
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(selected.length > 0);

  const filtered = searchable && search
    ? options.filter(o => o.value.toLowerCase().includes(search.toLowerCase()))
    : options;

  const toggle = (val: string) => {
    onChange(selected.includes(val) ? selected.filter(v => v !== val) : [...selected, val]);
  };

  return (
    <div>
      <button onClick={() => setOpen(!open)} className="flex items-center justify-between w-full text-xs font-medium text-gray-500 uppercase mb-1">
        {label} {selected.length > 0 && <span className="text-blue-600 normal-case">({selected.length})</span>}
        {open ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
      </button>
      {open && (
        <div className="mt-1">
          {searchable && (
            <input
              value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Ara..."
              className="w-full px-2 py-1.5 border border-gray-200 rounded text-xs mb-1 outline-none focus:border-blue-400"
            />
          )}
          <div className="max-h-40 overflow-auto space-y-0.5">
            {filtered.map(o => (
              <label key={o.value} className="flex items-center gap-2 px-2 py-1 rounded hover:bg-gray-50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={selected.includes(o.value)}
                  onChange={() => toggle(o.value)}
                  className="w-3.5 h-3.5 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                />
                <span className="text-sm text-gray-700 truncate flex-1">{o.value}</span>
                {o.count !== undefined && <span className="text-xs text-gray-400">({o.count})</span>}
              </label>
            ))}
            {filtered.length === 0 && (
              <p className="text-xs text-gray-400 px-2 py-1">Sonuç yok</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function SearchPage() {
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<'hybrid' | 'fts' | 'semantic'>('hybrid');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [filters, setFilters] = useState<any>(null);
  const [selectedType, setSelectedType] = useState('');
  const [selectedDers, setSelectedDers] = useState<string[]>([]);
  const [selectedSinif, setSelectedSinif] = useState<string[]>([]);
  const [selectedYil, setSelectedYil] = useState<string[]>([]);
  const [selectedDocNames, setSelectedDocNames] = useState<string[]>([]);
  const [docNameSearch, setDocNameSearch] = useState('');
  const [wordDetails, setWordDetails] = useState<any>(null);
  const [showDetails, setShowDetails] = useState(false);
  const [detailsLoading, setDetailsLoading] = useState(false);

  useEffect(() => {
    searchApi.filters().then(r => setFilters(r.data)).catch(() => {});
  }, []);

  const buildFilterParams = () => {
    const params: Record<string, string> = {};
    if (selectedType) params.file_type = selectedType;
    if (selectedDers.length) params.ders = selectedDers.join(',');
    if (selectedSinif.length) params.sinif = selectedSinif.join(',');
    if (selectedYil.length) params.yil = selectedYil.join(',');
    if (selectedDocNames.length) params.doc_name = selectedDocNames.join(',');
    return params;
  };

  const doSearch = async (page = 1) => {
    if (!query.trim()) return;
    setLoading(true);
    setShowDetails(false);
    try {
      const r = await searchApi.query(query, mode, page, 20, buildFilterParams());
      setResults(r.data.results);
      setTotal(r.data.total);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const loadWordDetails = async () => {
    if (!query.trim()) return;
    setDetailsLoading(true);
    setShowDetails(true);
    try {
      const r = await searchApi.wordDetails(query, buildFilterParams());
      setWordDetails(r.data);
    } catch (e) {
      console.error(e);
    } finally {
      setDetailsLoading(false);
    }
  };

  const clearFilters = () => {
    setSelectedType('');
    setSelectedDers([]);
    setSelectedSinif([]);
    setSelectedYil([]);
    setSelectedDocNames([]);
    setDocNameSearch('');
  };

  const hasFilters = selectedType || selectedDers.length || selectedSinif.length || selectedYil.length || selectedDocNames.length;

  const filteredDocNames = filters?.doc_names?.filter((d: any) =>
    docNameSearch ? d.name.toLowerCase().includes(docNameSearch.toLowerCase()) : true
  ) || [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Arama</h1>
        <p className="text-gray-600 mt-1">Tüm dokümanlar içinde tam metin ve anlamsal arama</p>
      </div>

      {/* Search bar */}
      <div className="bg-white rounded-xl border border-gray-200 p-5">
        <form onSubmit={e => { e.preventDefault(); doSearch(); }} className="flex gap-3">
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
            <input
              value={query} onChange={e => setQuery(e.target.value)}
              placeholder="Anahtar kelime veya kavram yazın..."
              className="w-full pl-10 pr-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none text-lg"
            />
          </div>
          <button type="submit" disabled={loading} className="px-6 py-3 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors">
            {loading ? 'Aranıyor...' : 'Ara'}
          </button>
        </form>

        {/* Mode toggle + stats button */}
        <div className="flex items-center justify-between mt-4">
          <div className="flex items-center gap-4">
            <span className="text-sm text-gray-600">Arama modu:</span>
            {(['hybrid', 'fts', 'semantic'] as const).map(m => (
              <button
                key={m} onClick={() => setMode(m)}
                className={`text-sm px-3 py-1.5 rounded-lg font-medium transition-colors ${mode === m ? 'bg-blue-100 text-blue-700' : 'text-gray-600 hover:bg-gray-100'}`}
              >
                {m === 'hybrid' ? 'Hibrit' : m === 'fts' ? 'Kesin Eşleşme' : 'Anlamsal'}
              </button>
            ))}
          </div>
          {results.length > 0 && (
            <button onClick={loadWordDetails} className="text-sm px-3 py-1.5 bg-amber-50 text-amber-700 rounded-lg font-medium hover:bg-amber-100 flex items-center gap-1.5">
              <BarChart3 className="w-4 h-4" /> Detaylı İstatistik
            </button>
          )}
        </div>

        {/* Active filter tags */}
        {hasFilters && (
          <div className="flex flex-wrap items-center gap-2 mt-3 pt-3 border-t border-gray-100">
            <span className="text-xs text-gray-500">Aktif filtreler:</span>
            {selectedDers.map(d => (
              <span key={d} className="text-xs bg-green-50 text-green-700 px-2 py-0.5 rounded-full flex items-center gap-1">
                {d} <button onClick={() => setSelectedDers(prev => prev.filter(v => v !== d))} className="hover:text-green-900">&times;</button>
              </span>
            ))}
            {selectedSinif.map(s => (
              <span key={s} className="text-xs bg-purple-50 text-purple-700 px-2 py-0.5 rounded-full flex items-center gap-1">
                {s} <button onClick={() => setSelectedSinif(prev => prev.filter(v => v !== s))} className="hover:text-purple-900">&times;</button>
              </span>
            ))}
            {selectedYil.map(y => (
              <span key={y} className="text-xs bg-cyan-50 text-cyan-700 px-2 py-0.5 rounded-full flex items-center gap-1">
                {y} <button onClick={() => setSelectedYil(prev => prev.filter(v => v !== y))} className="hover:text-cyan-900">&times;</button>
              </span>
            ))}
            {selectedDocNames.map(n => (
              <span key={n} className="text-xs bg-orange-50 text-orange-700 px-2 py-0.5 rounded-full flex items-center gap-1">
                {n} <button onClick={() => setSelectedDocNames(prev => prev.filter(v => v !== n))} className="hover:text-orange-900">&times;</button>
              </span>
            ))}
            {selectedType && (
              <span className="text-xs bg-gray-100 text-gray-700 px-2 py-0.5 rounded-full flex items-center gap-1">
                .{selectedType} <button onClick={() => setSelectedType('')} className="hover:text-gray-900">&times;</button>
              </span>
            )}
            <button onClick={clearFilters} className="text-xs text-red-500 hover:text-red-700 ml-1">Tümünü temizle</button>
          </div>
        )}
      </div>

      {/* Word details panel */}
      {showDetails && (
        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-semibold text-gray-900">
              "<span className="text-blue-700">{wordDetails?.query || query}</span>" Detaylı İstatistik
            </h3>
            <button onClick={() => setShowDetails(false)} className="text-sm text-gray-400 hover:text-gray-600">Kapat</button>
          </div>

          {detailsLoading ? (
            <p className="text-gray-400 text-sm">Analiz yapılıyor...</p>
          ) : wordDetails ? (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-4">
                <div className="bg-blue-50 rounded-lg p-3 text-center">
                  <p className="text-2xl font-bold text-blue-700">{wordDetails.total_occurrences}</p>
                  <p className="text-xs text-blue-600">Toplam Geçiş</p>
                </div>
                <div className="bg-green-50 rounded-lg p-3 text-center">
                  <p className="text-2xl font-bold text-green-700">{wordDetails.total_documents}</p>
                  <p className="text-xs text-green-600">Kitap/Doküman</p>
                </div>
                <div className="bg-amber-50 rounded-lg p-3 text-center">
                  <p className="text-2xl font-bold text-amber-700">{wordDetails.total_pages}</p>
                  <p className="text-xs text-amber-600">Sayfa</p>
                </div>
              </div>

              <div className="space-y-3">
                {wordDetails.documents?.map((doc: any) => (
                  <div key={doc.document_id} className="border border-gray-200 rounded-lg p-4">
                    <div className="flex items-center justify-between mb-2">
                      <Link to={`/documents/${doc.document_id}`} className="font-medium text-blue-700 hover:underline flex items-center gap-2">
                        <FileText className="w-4 h-4" />
                        {doc.document_name}
                      </Link>
                      <div className="flex items-center gap-3">
                        <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 uppercase">{doc.file_type}</span>
                        <span className="text-sm font-bold text-blue-700">{doc.total_count}x</span>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {doc.pages?.map((p: any) => (
                        <a
                          key={p.page_number}
                          href={doc.file_type === 'pdf' ? getPdfViewUrl(doc.document_id, p.page_number) : undefined}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`text-xs px-2 py-1 bg-amber-50 text-amber-800 rounded border border-amber-200 ${doc.file_type === 'pdf' ? 'hover:bg-amber-100 hover:border-amber-300 cursor-pointer' : ''}`}
                          title={p.snippet}
                        >
                          s.{p.page_number} ({p.count}x)
                        </a>
                      ))}
                    </div>
                    {doc.pages?.[0]?.snippet && (
                      <p className="text-xs text-gray-500 mt-2 line-clamp-1">
                        <HighlightText text={doc.pages[0].snippet} query={query} />
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      )}

      <div className="flex gap-6">
        {/* Filters sidebar */}
        <div className="hidden lg:block w-72 shrink-0">
          <div className="bg-white rounded-xl border border-gray-200 p-4 sticky top-4 space-y-4">
            <h3 className="font-semibold text-gray-900 flex items-center gap-2">
              <Filter className="w-4 h-4" /> Filtreler
            </h3>

            {/* Ders filter */}
            {filters?.ders_values?.length > 0 && (
              <MultiSelect
                label="Ders"
                options={filters.ders_values}
                selected={selectedDers}
                onChange={setSelectedDers}
                searchable
              />
            )}

            {/* Sınıf filter */}
            {filters?.sinif_values?.length > 0 && (
              <MultiSelect
                label="Sınıf"
                options={filters.sinif_values}
                selected={selectedSinif}
                onChange={setSelectedSinif}
              />
            )}

            {/* Yıl filter */}
            {filters?.yil_values?.length > 0 && (
              <MultiSelect
                label="Okutulma Yılı"
                options={filters.yil_values}
                selected={selectedYil}
                onChange={setSelectedYil}
              />
            )}

            {/* Dosya adı filter */}
            <div>
              <label className="text-xs font-medium text-gray-500 uppercase mb-1 block">Dosya Adı</label>
              <input
                value={docNameSearch}
                onChange={e => setDocNameSearch(e.target.value)}
                placeholder="Dosya adında ara..."
                className="w-full px-2 py-1.5 border border-gray-200 rounded text-xs mb-1 outline-none focus:border-blue-400"
              />
              {docNameSearch && (
                <div className="max-h-36 overflow-auto space-y-0.5">
                  {filteredDocNames.map((d: any) => (
                    <label key={d.id} className="flex items-center gap-2 px-2 py-1 rounded hover:bg-gray-50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedDocNames.includes(d.name)}
                        onChange={() => {
                          setSelectedDocNames(prev =>
                            prev.includes(d.name) ? prev.filter(n => n !== d.name) : [...prev, d.name]
                          );
                        }}
                        className="w-3.5 h-3.5 rounded border-gray-300 text-blue-600"
                      />
                      <span className="text-xs text-gray-700 truncate">{d.name}</span>
                    </label>
                  ))}
                  {filteredDocNames.length === 0 && (
                    <p className="text-xs text-gray-400 px-2">Sonuç yok</p>
                  )}
                </div>
              )}
              {selectedDocNames.length > 0 && !docNameSearch && (
                <div className="flex flex-wrap gap-1 mt-1">
                  {selectedDocNames.map(n => (
                    <span key={n} className="text-xs bg-orange-50 text-orange-700 px-1.5 py-0.5 rounded flex items-center gap-1 max-w-full">
                      <span className="truncate">{n}</span>
                      <button onClick={() => setSelectedDocNames(prev => prev.filter(v => v !== n))} className="shrink-0">&times;</button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* File type */}
            <div>
              <label className="text-xs font-medium text-gray-500 uppercase mb-1 block">Dosya Türü</label>
              <div className="space-y-0.5">
                <button onClick={() => setSelectedType('')} className={`block w-full text-left text-sm px-2 py-1 rounded ${!selectedType ? 'bg-blue-50 text-blue-700 font-medium' : 'text-gray-600 hover:bg-gray-50'}`}>
                  Tümü
                </button>
                {filters?.file_types?.map((ft: any) => (
                  <button key={ft.value} onClick={() => setSelectedType(ft.value)} className={`block w-full text-left text-sm px-2 py-1 rounded ${selectedType === ft.value ? 'bg-blue-50 text-blue-700 font-medium' : 'text-gray-600 hover:bg-gray-50'}`}>
                    .{ft.value} <span className="text-gray-400">({ft.count})</span>
                  </button>
                ))}
              </div>
            </div>

            {hasFilters && (
              <button onClick={clearFilters} className="w-full text-xs text-red-500 hover:text-red-700 py-1.5 border border-red-200 rounded-lg">
                Filtreleri Temizle
              </button>
            )}
          </div>
        </div>

        {/* Results */}
        <div className="flex-1 space-y-3">
          {total > 0 && (
            <p className="text-sm text-gray-500">{total} sonuç bulundu</p>
          )}

          {results.map((r, i) => (
            <div key={i} className="bg-white rounded-xl border border-gray-200 p-4 hover:border-blue-300 transition-colors">
              <div className="flex items-start gap-3">
                <FileText className="w-5 h-5 text-blue-500 mt-0.5 shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <Link to={`/documents/${r.document_id}`} className="font-medium text-blue-700 hover:underline">
                      {r.document_name}
                    </Link>
                    {r.file_type === 'pdf' && (
                      <a
                        href={getPdfViewUrl(r.document_id, r.page_number)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="shrink-0 ml-2 flex items-center gap-1 text-xs px-2.5 py-1.5 bg-emerald-50 text-emerald-700 rounded-lg hover:bg-emerald-100 font-medium transition-colors"
                        title={`PDF Sayfa ${r.page_number}`}
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> Sayfa {r.page_number}
                      </a>
                    )}
                  </div>
                  <div className="flex items-center gap-2 mt-1">
                    {r.file_type && <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 uppercase">{r.file_type}</span>}
                    <span className="text-xs text-gray-500">Sayfa {r.page_number}</span>
                    <span className="text-xs text-gray-400">Skor: {(r.score * 100).toFixed(0)}%</span>
                  </div>
                  <p className="text-sm text-gray-600 mt-2 leading-relaxed">
                    <HighlightText text={r.snippet} query={query} />
                  </p>
                </div>
              </div>
            </div>
          ))}

          {results.length === 0 && query && !loading && (
            <div className="text-center py-12 text-gray-500">
              <Search className="w-12 h-12 mx-auto mb-3 text-gray-300" />
              <p>Sonuç bulunamadı</p>
              <p className="text-sm mt-1">Farklı anahtar kelimeler veya filtreleri değiştirin</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
