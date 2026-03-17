import { useState, useEffect, useRef } from 'react';
import { analysis, documents as docsApi, search as searchApi, Document } from '../lib/api';
import { Send, Bot, User, FileText, BookOpen, Loader2, Lightbulb, Filter, ChevronDown, ChevronUp, Search } from 'lucide-react';

interface Message {
  role: 'user' | 'assistant';
  content: string;
  sources?: { name: string; page: number }[];
}

export default function ChatPage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [docs, setDocs] = useState<Document[]>([]);
  const [selectedDocs, setSelectedDocs] = useState<number[]>([]);
  const [mode, setMode] = useState<'chat' | 'concept'>('chat');
  const [conceptResult, setConceptResult] = useState<any>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  // Filters
  const [filters, setFilters] = useState<any>(null);
  const [filterDers, setFilterDers] = useState('');
  const [filterSinif, setFilterSinif] = useState('');
  const [filterYil, setFilterYil] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [docSearch, setDocSearch] = useState('');

  useEffect(() => {
    docsApi.list(1, 200).then(r => setDocs(r.data.documents)).catch(() => {});
    searchApi.filters().then(r => setFilters(r.data)).catch(() => {});
  }, []);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

  // Filter docs based on metadata
  const filteredDocs = docs.filter(d => {
    if (d.status !== 'ready') return false;
    if (docSearch && !d.original_name.toLowerCase().includes(docSearch.toLowerCase())) return false;
    const meta = d.metadata || [];
    if (filterDers) {
      const dersVal = meta.find(m => m.key.toLowerCase() === 'ders')?.value;
      if (!dersVal || !dersVal.toLowerCase().includes(filterDers.toLowerCase())) {
        if (!d.original_name.toLowerCase().includes(filterDers.toLowerCase())) return false;
      }
    }
    if (filterSinif) {
      const sinifVal = meta.find(m => m.key.toLowerCase() === 'sınıf' || m.key.toLowerCase() === 'sinif')?.value;
      if (!sinifVal || sinifVal !== filterSinif) return false;
    }
    if (filterYil) {
      const yilVal = meta.find(m => m.key.toLowerCase() === 'yıl' || m.key.toLowerCase() === 'yil')?.value;
      if (!yilVal || yilVal !== filterYil) return false;
    }
    return true;
  });

  const sendMessage = async () => {
    if (!input.trim() || loading) return;
    const question = input;
    setInput('');

    if (mode === 'concept') {
      setLoading(true);
      try {
        const r = await analysis.concept(question, selectedDocs);
        setConceptResult(r.data);
      } catch (e: any) {
        setConceptResult({ concept: question, analysis: e.response?.data?.detail || 'Kavram analizi sırasında hata oluştu.', occurrences: [] });
      }
      setLoading(false);
      return;
    }

    const userMsg: Message = { role: 'user', content: question };
    setMessages(prev => [...prev, userMsg]);
    setLoading(true);

    try {
      const history = messages.map(m => ({ role: m.role, content: m.content }));
      const r = await analysis.chat(question, selectedDocs, history);
      const assistantMsg: Message = { role: 'assistant', content: r.data.answer, sources: r.data.sources };
      setMessages(prev => [...prev, assistantMsg]);
    } catch (e: any) {
      const errMsg = e.response?.data?.detail || 'Bir hata oluştu. Lütfen tekrar deneyin.';
      setMessages(prev => [...prev, { role: 'assistant', content: errMsg }]);
    }
    setLoading(false);
  };

  const toggleDoc = (id: number) => {
    setSelectedDocs(prev => prev.includes(id) ? prev.filter(d => d !== id) : [...prev, id]);
  };

  const selectAllFiltered = () => {
    const ids = filteredDocs.map(d => d.id);
    setSelectedDocs(ids);
  };

  const clearSelection = () => setSelectedDocs([]);
  const hasActiveFilters = filterDers || filterSinif || filterYil;

  return (
    <div className="h-[calc(100vh-8rem)] flex gap-4">
      {/* Sidebar - doc selection + filters */}
      <div className="hidden lg:flex lg:flex-col w-80 bg-white rounded-xl border border-gray-200 overflow-hidden">
        <div className="p-4 border-b border-gray-200">
          <h3 className="font-semibold text-gray-900">Doküman Seçimi</h3>
          <p className="text-xs text-gray-500 mt-1">Boş bırakırsanız tüm dokümanlarda aranır</p>
          <div className="relative mt-2">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
            <input
              value={docSearch} onChange={e => setDocSearch(e.target.value)}
              placeholder="Doküman ara..."
              className="w-full pl-8 pr-3 py-1.5 border border-gray-200 rounded-lg text-xs outline-none focus:border-blue-400"
            />
          </div>
        </div>

        {/* Filters toggle */}
        <div className="px-4 pt-3">
          <button onClick={() => setShowFilters(!showFilters)}
            className="flex items-center justify-between w-full text-xs font-medium text-gray-600 hover:text-gray-900">
            <span className="flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5" /> Filtrele
              {hasActiveFilters && <span className="w-2 h-2 bg-blue-500 rounded-full" />}
            </span>
            {showFilters ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>

          {showFilters && (
            <div className="mt-2 space-y-2 pb-2 border-b border-gray-100">
              <select value={filterDers} onChange={e => { setFilterDers(e.target.value); setSelectedDocs([]); }}
                className="w-full px-2 py-1.5 border border-gray-200 rounded text-xs bg-white">
                <option value="">Tüm Dersler</option>
                {filters?.ders_values?.map((d: any) => <option key={d.value} value={d.value}>{d.value} ({d.count})</option>)}
              </select>
              <select value={filterSinif} onChange={e => { setFilterSinif(e.target.value); setSelectedDocs([]); }}
                className="w-full px-2 py-1.5 border border-gray-200 rounded text-xs bg-white">
                <option value="">Tüm Sınıflar</option>
                {filters?.sinif_values?.map((s: any) => <option key={s.value} value={s.value}>{s.value} ({s.count})</option>)}
              </select>
              <select value={filterYil} onChange={e => { setFilterYil(e.target.value); setSelectedDocs([]); }}
                className="w-full px-2 py-1.5 border border-gray-200 rounded text-xs bg-white">
                <option value="">Tüm Yıllar</option>
                {filters?.yil_values?.map((y: any) => <option key={y.value} value={y.value}>{y.value} ({y.count})</option>)}
              </select>
              {hasActiveFilters && (
                <button onClick={() => { setFilterDers(''); setFilterSinif(''); setFilterYil(''); setSelectedDocs([]); }}
                  className="text-xs text-red-500 hover:text-red-700">Filtreleri temizle</button>
              )}
            </div>
          )}
        </div>

        {/* Quick actions */}
        <div className="px-4 py-2 flex gap-2 text-xs border-b border-gray-100">
          <button onClick={selectAllFiltered} className="text-blue-600 hover:text-blue-700">Tümünü seç ({filteredDocs.length})</button>
          {selectedDocs.length > 0 && (
            <>
              <span className="text-gray-300">|</span>
              <button onClick={clearSelection} className="text-gray-500 hover:text-gray-700">Temizle ({selectedDocs.length})</button>
            </>
          )}
        </div>

        <div className="flex-1 overflow-auto p-3 space-y-1">
          {filteredDocs.map(d => {
            const meta = d.metadata || [];
            const ders = meta.find(m => m.key.toLowerCase() === 'ders')?.value;
            const sinif = meta.find(m => m.key.toLowerCase() === 'sınıf' || m.key.toLowerCase() === 'sinif')?.value;
            return (
              <button key={d.id} onClick={() => toggleDoc(d.id)}
                className={`w-full text-left flex items-start gap-2 px-3 py-2 rounded-lg text-sm transition-colors ${
                  selectedDocs.includes(d.id) ? 'bg-blue-50 text-blue-700' : 'text-gray-600 hover:bg-gray-50'
                }`}>
                <FileText className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <span className="block truncate text-xs font-medium">{d.original_name}</span>
                  {(ders || sinif) && (
                    <span className="text-[10px] text-gray-400">{[ders, sinif].filter(Boolean).join(' · ')}</span>
                  )}
                </div>
              </button>
            );
          })}
          {filteredDocs.length === 0 && (
            <p className="text-sm text-gray-400 text-center py-4">
              {hasActiveFilters ? 'Filtreye uygun doküman yok' : 'Hazır doküman yok'}
            </p>
          )}
        </div>
      </div>

      {/* Chat area */}
      <div className="flex-1 flex flex-col bg-white rounded-xl border border-gray-200 overflow-hidden">
        {/* Mode tabs */}
        <div className="flex border-b border-gray-200">
          <button onClick={() => { setMode('chat'); setConceptResult(null); }}
            className={`flex-1 flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium transition-colors ${mode === 'chat' ? 'text-blue-700 border-b-2 border-blue-700' : 'text-gray-500'}`}>
            <Bot className="w-4 h-4" /> Doküman Sohbet
          </button>
          <button onClick={() => setMode('concept')}
            className={`flex-1 flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium transition-colors ${mode === 'concept' ? 'text-blue-700 border-b-2 border-blue-700' : 'text-gray-500'}`}>
            <Lightbulb className="w-4 h-4" /> Kavram Analizi
          </button>
        </div>

        {mode === 'chat' ? (
          <>
            {/* Messages */}
            <div className="flex-1 overflow-auto p-4 space-y-4">
              {messages.length === 0 && (
                <div className="text-center py-12">
                  <Bot className="w-12 h-12 mx-auto mb-3 text-gray-300" />
                  <p className="text-gray-500 font-medium">Dokümanlarınız hakkında soru sorun</p>
                  {selectedDocs.length > 0 && (
                    <p className="text-xs text-blue-600 mt-1">{selectedDocs.length} doküman seçili</p>
                  )}
                  <div className="mt-4 space-y-2">
                    {['Bu PDF\'de Newton yasaları geçiyor mu?', 'Siber zorbalık konusu nasıl işlenmiş?', 'Kitaptaki ana kavramları özetle'].map(q => (
                      <button key={q} onClick={() => setInput(q)} className="block mx-auto text-sm text-blue-600 hover:text-blue-700 bg-blue-50 px-4 py-2 rounded-lg">
                        "{q}"
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((m, i) => (
                <div key={i} className={`flex gap-3 ${m.role === 'user' ? 'justify-end' : ''}`}>
                  {m.role === 'assistant' && (
                    <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center shrink-0">
                      <Bot className="w-4 h-4 text-blue-700" />
                    </div>
                  )}
                  <div className={`max-w-[75%] rounded-xl px-4 py-3 ${m.role === 'user' ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-800'}`}>
                    <p className="text-sm whitespace-pre-wrap">{m.content}</p>
                    {m.sources && m.sources.length > 0 && (
                      <div className="mt-2 pt-2 border-t border-gray-200">
                        <p className="text-xs font-medium mb-1 text-gray-500">Kaynaklar:</p>
                        <div className="flex flex-wrap gap-1">
                          {m.sources.map((s, j) => (
                            <span key={j} className="text-xs bg-white px-2 py-0.5 rounded text-gray-600">
                              {s.name} (s.{s.page})
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                  {m.role === 'user' && (
                    <div className="w-8 h-8 rounded-full bg-gray-200 flex items-center justify-center shrink-0">
                      <User className="w-4 h-4 text-gray-600" />
                    </div>
                  )}
                </div>
              ))}

              {loading && (
                <div className="flex gap-3">
                  <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center">
                    <Loader2 className="w-4 h-4 text-blue-700 animate-spin" />
                  </div>
                  <div className="bg-gray-100 rounded-xl px-4 py-3">
                    <p className="text-sm text-gray-500">Düşünüyor...</p>
                  </div>
                </div>
              )}
              <div ref={bottomRef} />
            </div>

            {/* Input */}
            <div className="p-4 border-t border-gray-200">
              <form onSubmit={e => { e.preventDefault(); sendMessage(); }} className="flex gap-2">
                <input
                  value={input} onChange={e => setInput(e.target.value)}
                  placeholder="Sorunuzu yazın..."
                  className="flex-1 px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                  disabled={loading}
                />
                <button type="submit" disabled={loading || !input.trim()} className="px-4 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors">
                  <Send className="w-5 h-5" />
                </button>
              </form>
            </div>
          </>
        ) : (
          /* Concept analysis mode */
          <div className="flex-1 overflow-auto p-6 space-y-6">
            <div>
              <form onSubmit={e => { e.preventDefault(); sendMessage(); }} className="flex gap-2">
                <input
                  value={input} onChange={e => setInput(e.target.value)}
                  placeholder="Kavram girin (ör. siber zorbalık, iklim değişikliği...)"
                  className="flex-1 px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                  disabled={loading}
                />
                <button type="submit" disabled={loading || !input.trim()} className="px-6 py-3 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 disabled:opacity-50">
                  {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Analiz Et'}
                </button>
              </form>
            </div>

            {conceptResult && (
              <div className="space-y-4">
                <div className="bg-blue-50 rounded-xl p-5">
                  <h3 className="font-semibold text-blue-900 mb-2">"{conceptResult.concept}" Kavram Analizi</h3>
                  <p className="text-sm text-blue-800 whitespace-pre-wrap">{conceptResult.analysis}</p>
                </div>

                {conceptResult.occurrences?.length > 0 && (
                  <div className="bg-white rounded-xl border border-gray-200 p-5">
                    <h4 className="font-semibold text-gray-900 mb-3">Geçtiği Yerler</h4>
                    <div className="space-y-3">
                      {conceptResult.occurrences.map((o: any, i: number) => (
                        <div key={i} className="border-l-2 border-blue-400 pl-3 py-1">
                          <div className="flex items-center gap-2">
                            <BookOpen className="w-4 h-4 text-blue-500" />
                            <span className="text-sm font-medium">{o.document_name}</span>
                            <span className="text-xs text-gray-500">Sayfa {o.page_number}</span>
                            <span className="text-xs text-gray-400">{(o.relevance * 100).toFixed(0)}% ilgili</span>
                          </div>
                          <p className="text-sm text-gray-600 mt-1 line-clamp-2">{o.snippet}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
