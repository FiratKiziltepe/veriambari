import { useEffect, useState } from 'react';
import { admin as adminApi, auth as authApi } from '../lib/api';
import { Users, Shield, Activity, RefreshCw, Plus, Trash2, Edit3, Database, Loader2, Languages } from 'lucide-react';

export default function AdminPage() {
  const [tab, setTab] = useState<'users' | 'logs' | 'system'>('users');
  const [users, setUsers] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [newUser, setNewUser] = useState({ username: '', password: '', full_name: '', role: 'user' });
  const [reindexing, setReindexing] = useState(false);
  const [fixingTurkish, setFixingTurkish] = useState(false);

  useEffect(() => {
    if (tab === 'users') adminApi.users().then(r => setUsers(r.data)).catch(() => {});
    if (tab === 'logs') adminApi.auditLogs().then(r => setLogs(r.data)).catch(() => {});
  }, [tab]);

  const createUser = async () => {
    try {
      await authApi.register(newUser);
      setShowCreate(false);
      setNewUser({ username: '', password: '', full_name: '', role: 'user' });
      adminApi.users().then(r => setUsers(r.data));
    } catch (e: any) {
      alert(e.response?.data?.detail || 'Hata');
    }
  };

  const deleteUser = async (id: number) => {
    if (!confirm('Kullanıcıyı silmek istediğinize emin misiniz?')) return;
    await adminApi.deleteUser(id);
    adminApi.users().then(r => setUsers(r.data));
  };

  const reindex = async () => {
    setReindexing(true);
    try {
      const r = await adminApi.reindex();
      alert(r.data.message);
    } catch (e) { alert('Reindex hatası'); }
    setReindexing(false);
  };

  const fixTurkish = async () => {
    setFixingTurkish(true);
    try {
      const r = await adminApi.fixTurkish();
      alert(r.data.message);
    } catch (e) { alert('Düzeltme hatası'); }
    setFixingTurkish(false);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Yönetim Paneli</h1>
        <p className="text-gray-600 mt-1">Kullanıcılar, loglar ve sistem ayarları</p>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 bg-gray-100 rounded-lg p-1 w-fit">
        {([['users', 'Kullanıcılar', Users], ['logs', 'Denetim Logları', Activity], ['system', 'Sistem', Database]] as const).map(([key, label, Icon]) => (
          <button key={key} onClick={() => setTab(key as any)}
            className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-colors ${tab === key ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600'}`}>
            <Icon className="w-4 h-4" /> {label}
          </button>
        ))}
      </div>

      {/* Users */}
      {tab === 'users' && (
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b">
            <h3 className="font-semibold">Kullanıcılar ({users.length})</h3>
            <button onClick={() => setShowCreate(true)} className="text-sm px-3 py-1.5 bg-blue-600 text-white rounded-lg flex items-center gap-1">
              <Plus className="w-4 h-4" /> Yeni Kullanıcı
            </button>
          </div>

          {showCreate && (
            <div className="p-4 border-b bg-blue-50">
              <div className="grid grid-cols-4 gap-3">
                <input value={newUser.username} onChange={e => setNewUser(p => ({ ...p, username: e.target.value }))} placeholder="Kullanıcı adı" className="px-3 py-2 border rounded-lg text-sm" />
                <input value={newUser.password} onChange={e => setNewUser(p => ({ ...p, password: e.target.value }))} placeholder="Şifre" type="password" className="px-3 py-2 border rounded-lg text-sm" />
                <input value={newUser.full_name} onChange={e => setNewUser(p => ({ ...p, full_name: e.target.value }))} placeholder="Ad Soyad" className="px-3 py-2 border rounded-lg text-sm" />
                <div className="flex gap-2">
                  <select value={newUser.role} onChange={e => setNewUser(p => ({ ...p, role: e.target.value }))} className="flex-1 px-3 py-2 border rounded-lg text-sm">
                    <option value="user">Kullanıcı</option>
                    <option value="editor">Editör</option>
                    <option value="admin">Admin</option>
                  </select>
                  <button onClick={createUser} className="px-3 py-2 bg-blue-600 text-white rounded-lg text-sm">Ekle</button>
                </div>
              </div>
            </div>
          )}

          <table className="w-full">
            <thead>
              <tr className="bg-gray-50 border-b">
                <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 uppercase">Kullanıcı</th>
                <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 uppercase">Ad Soyad</th>
                <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 uppercase">Rol</th>
                <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 uppercase">Tarih</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {users.map(u => (
                <tr key={u.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 text-sm font-medium text-gray-900">{u.username}</td>
                  <td className="px-4 py-3 text-sm text-gray-600">{u.full_name}</td>
                  <td className="px-4 py-3">
                    <span className={`text-xs px-2 py-0.5 rounded-full ${
                      u.role === 'admin' ? 'bg-red-100 text-red-700' : u.role === 'editor' ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-700'
                    }`}>{u.role}</span>
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-500">{u.created_at ? new Date(u.created_at).toLocaleDateString('tr-TR') : ''}</td>
                  <td className="px-4 py-3">
                    <button onClick={() => deleteUser(u.id)} className="p-1.5 text-gray-400 hover:text-red-500"><Trash2 className="w-4 h-4" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Logs */}
      {tab === 'logs' && (
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          <div className="p-4 border-b">
            <h3 className="font-semibold">Denetim Logları</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="bg-gray-50 border-b">
                  <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 uppercase">Zaman</th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 uppercase">Kullanıcı</th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 uppercase">İşlem</th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 uppercase">Hedef</th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 uppercase">Detay</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {logs.map(l => (
                  <tr key={l.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 text-sm text-gray-500 whitespace-nowrap">{l.timestamp ? new Date(l.timestamp).toLocaleString('tr-TR') : ''}</td>
                    <td className="px-4 py-3 text-sm font-medium text-gray-900">{l.username}</td>
                    <td className="px-4 py-3"><span className="text-xs px-2 py-0.5 bg-gray-100 text-gray-700 rounded-full">{l.action}</span></td>
                    <td className="px-4 py-3 text-sm text-gray-600">{l.target_type} {l.target_id ? `#${l.target_id}` : ''}</td>
                    <td className="px-4 py-3 text-sm text-gray-500 truncate max-w-xs">{l.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* System */}
      {tab === 'system' && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-gray-200 p-5">
            <h3 className="font-semibold text-gray-900 mb-4">Vektör Veritabanı</h3>
            <p className="text-sm text-gray-600 mb-4">Tüm doküman embedding'lerini yeniden oluşturur. Bu işlem uzun sürebilir.</p>
            <button onClick={reindex} disabled={reindexing} className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50 flex items-center gap-2">
              {reindexing ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
              {reindexing ? 'Yeniden indeksleniyor...' : 'Yeniden İndeksle'}
            </button>
          </div>

          <div className="bg-white rounded-xl border border-gray-200 p-5">
            <h3 className="font-semibold text-gray-900 mb-4">Türkçe Karakter Düzeltme</h3>
            <p className="text-sm text-gray-600 mb-4">PDF'lerden çıkarılan metinlerdeki bozuk Türkçe karakterleri (Ģ→Ş, ð→ğ vb.) düzeltir.</p>
            <button onClick={fixTurkish} disabled={fixingTurkish} className="px-4 py-2 bg-amber-600 text-white rounded-lg text-sm font-medium hover:bg-amber-700 disabled:opacity-50 flex items-center gap-2">
              {fixingTurkish ? <Loader2 className="w-4 h-4 animate-spin" /> : <Languages className="w-4 h-4" />}
              {fixingTurkish ? 'Düzeltiliyor...' : 'Türkçe Karakterleri Düzelt'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
