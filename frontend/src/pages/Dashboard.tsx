import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { admin } from '../lib/api';
import { FileText, Image, Users, Layers, Upload, Search, MessageSquare, BarChart3 } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';

const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899'];

export default function Dashboard() {
  const [stats, setStats] = useState<any>(null);

  useEffect(() => {
    admin.stats().then(r => setStats(r.data)).catch(() => {});
  }, []);

  const typeData = stats?.documents_by_type
    ? Object.entries(stats.documents_by_type).map(([name, value]) => ({ name, value }))
    : [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Kontrol Paneli</h1>
        <p className="text-gray-600 mt-1">TTKB Veri Ambarı genel durumu</p>
      </div>

      {/* Stats cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Doküman', value: stats?.total_documents || 0, icon: FileText, color: 'blue' },
          { label: 'Sayfa', value: stats?.total_pages || 0, icon: Layers, color: 'green' },
          { label: 'Görsel', value: stats?.total_images || 0, icon: Image, color: 'amber' },
          { label: 'Kullanıcı', value: stats?.total_users || 0, icon: Users, color: 'purple' },
        ].map(s => {
          const Icon = s.icon;
          return (
            <div key={s.label} className="bg-white rounded-xl border border-gray-200 p-5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-gray-500">{s.label}</p>
                  <p className="text-3xl font-bold text-gray-900 mt-1">{s.value}</p>
                </div>
                <div className={`p-3 rounded-lg bg-${s.color}-50`}>
                  <Icon className={`w-6 h-6 text-${s.color}-600`} />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Charts */}
      {typeData.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white rounded-xl border border-gray-200 p-5">
            <h3 className="font-semibold text-gray-900 mb-4">Dosya Türüne Göre Dağılım</h3>
            <ResponsiveContainer width="100%" height={250}>
              <BarChart data={typeData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="name" />
                <YAxis />
                <Tooltip />
                <Bar dataKey="value" fill="#3b82f6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="bg-white rounded-xl border border-gray-200 p-5">
            <h3 className="font-semibold text-gray-900 mb-4">Tür Oranları</h3>
            <ResponsiveContainer width="100%" height={250}>
              <PieChart>
                <Pie data={typeData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={90} label>
                  {typeData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Quick actions */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { to: '/upload', label: 'Doküman Yükle', icon: Upload, desc: 'PDF, DOCX, PPTX ve daha fazlası' },
          { to: '/search', label: 'Arama Yap', icon: Search, desc: 'Tam metin ve anlamsal arama' },
          { to: '/chat', label: 'PDF ile Sohbet', icon: MessageSquare, desc: 'AI destekli doküman analizi' },
          { to: '/visual', label: 'Görsel Ara', icon: Image, desc: 'Görsel benzerlik araması' },
        ].map(a => {
          const Icon = a.icon;
          return (
            <Link key={a.to} to={a.to} className="bg-white rounded-xl border border-gray-200 p-5 hover:border-blue-300 hover:shadow-md transition-all group">
              <Icon className="w-8 h-8 text-blue-600 mb-3 group-hover:scale-110 transition-transform" />
              <h3 className="font-semibold text-gray-900">{a.label}</h3>
              <p className="text-sm text-gray-500 mt-1">{a.desc}</p>
            </Link>
          );
        })}
      </div>

      {/* Recent uploads */}
      {stats?.recent_uploads?.length > 0 && (
        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <h3 className="font-semibold text-gray-900 mb-4">Son Yüklemeler</h3>
          <div className="space-y-2">
            {stats.recent_uploads.map((u: any) => (
              <Link key={u.id} to={`/documents/${u.id}`} className="flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-gray-50">
                <FileText className="w-5 h-5 text-gray-400" />
                <span className="flex-1 text-sm font-medium text-gray-700 truncate">{u.name}</span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 uppercase">{u.type}</span>
                <span className={`text-xs px-2 py-0.5 rounded-full ${u.status === 'ready' ? 'bg-green-100 text-green-700' : u.status === 'error' ? 'bg-red-100 text-red-700' : 'bg-yellow-100 text-yellow-700'}`}>
                  {u.status === 'ready' ? 'Hazır' : u.status === 'error' ? 'Hata' : 'İşleniyor'}
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
