import { ReactNode, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth-context';
import {
  Search, Upload, FileText, BarChart3, MessageSquare, Image,
  Shield, LogOut, Menu, X, Home, Database
} from 'lucide-react';

const navItems = [
  { path: '/', label: 'Ana Sayfa', icon: Home, roles: ['admin', 'editor', 'user'] },
  { path: '/search', label: 'Arama', icon: Search, roles: ['admin', 'editor', 'user'] },
  { path: '/upload', label: 'Yükleme', icon: Upload, roles: ['admin', 'editor'] },
  { path: '/documents', label: 'Dokümanlar', icon: FileText, roles: ['admin', 'editor', 'user'] },
  { path: '/chat', label: 'Chat & Analiz', icon: MessageSquare, roles: ['admin', 'editor', 'user'] },
  { path: '/visual', label: 'Görsel Arama', icon: Image, roles: ['admin', 'editor', 'user'] },
  { path: '/admin', label: 'Yönetim', icon: Shield, roles: ['admin'] },
];

export default function Layout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const filtered = navItems.filter(n => n.roles.includes(user?.role || 'user'));

  return (
    <div className="min-h-screen bg-gray-50 flex">
      {/* Sidebar */}
      <aside className={`fixed inset-y-0 left-0 z-50 w-64 bg-white border-r border-gray-200 transform transition-transform duration-200 lg:translate-x-0 lg:static ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="flex items-center gap-2 px-4 py-4 border-b border-gray-200">
          <Database className="w-7 h-7 text-blue-600" />
          <div>
            <h1 className="text-lg font-bold text-gray-900">TTKB Veri Ambarı</h1>
            <p className="text-xs text-gray-500">Bilgi Yönetim Sistemi</p>
          </div>
        </div>

        <nav className="p-3 space-y-1">
          {filtered.map(item => {
            const Icon = item.icon;
            const active = location.pathname === item.path;
            return (
              <Link
                key={item.path}
                to={item.path}
                onClick={() => setSidebarOpen(false)}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  active ? 'bg-blue-50 text-blue-700' : 'text-gray-700 hover:bg-gray-100'
                }`}
              >
                <Icon className="w-5 h-5" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="absolute bottom-0 left-0 right-0 p-3 border-t border-gray-200">
          <div className="flex items-center gap-3 px-3 py-2">
            <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center text-blue-700 font-bold text-sm">
              {user?.full_name?.[0] || 'U'}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-gray-900 truncate">{user?.full_name}</p>
              <p className="text-xs text-gray-500 capitalize">{user?.role}</p>
            </div>
            <button onClick={() => { logout(); navigate('/login'); }} className="p-1.5 text-gray-400 hover:text-red-500 rounded">
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {sidebarOpen && <div className="fixed inset-0 bg-black/20 z-40 lg:hidden" onClick={() => setSidebarOpen(false)} />}

      {/* Main */}
      <div className="flex-1 flex flex-col min-h-screen">
        <header className="bg-white border-b border-gray-200 px-4 py-3 flex items-center gap-3 lg:hidden">
          <button onClick={() => setSidebarOpen(true)} className="p-1.5">
            <Menu className="w-5 h-5" />
          </button>
          <h1 className="font-bold text-gray-900">TTKB Veri Ambarı</h1>
        </header>
        <main className="flex-1 p-4 lg:p-6 overflow-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
