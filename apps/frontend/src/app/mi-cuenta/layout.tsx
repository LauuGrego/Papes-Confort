'use client';

import { useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import { User, Package, Heart, Lock, LogOut, Loader2, ChevronRight } from 'lucide-react';
import { useAuthStore } from '../../stores/auth';
import { fetchApi, ONLINE_PURCHASES_ENABLED } from '../../lib/api';

export default function MiCuentaLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, customer, isAuthenticated, hasHydrated, clearAuth } = useAuthStore();

  useEffect(() => {
    if (hasHydrated && (!isAuthenticated || user?.type !== 'customer')) {
      router.push(`/ingresar?redirect=${encodeURIComponent(pathname || '/mi-cuenta')}`);
    }
  }, [hasHydrated, isAuthenticated, user, pathname, router]);

  const handleLogout = async () => {
    try {
      await Promise.all([
        fetchApi('/api/auth/logout', { method: 'POST' }),
        fetchApi('/api/customer/auth/logout', { method: 'POST' }),
      ]);
    } catch {}
    clearAuth();
    window.location.href = '/ingresar';
  };

  if (!hasHydrated || !isAuthenticated || user?.type !== 'customer') {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-brand-red mb-3" />
        <p className="text-xs text-slate-500 font-medium">Verificando sesión...</p>
      </div>
    );
  }

  const navItems = [
    { href: '/mi-cuenta', label: 'Mis Datos', icon: User, exact: true },
    ...(ONLINE_PURCHASES_ENABLED
      ? [{ href: '/mi-cuenta/pedidos', label: 'Mis Pedidos', icon: Package }]
      : []),
    { href: '/mi-cuenta/favoritos', label: 'Mis Favoritos', icon: Heart },
    { href: '/mi-cuenta/contrasena', label: 'Contraseña y Seguridad', icon: Lock },
  ];

  return (
    <div className="min-h-[85vh] bg-slate-50/50 py-5 px-3 sm:py-8 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto">
        {/* Encabezado del Perfil */}
        <div className="bg-white rounded-3xl p-4 sm:p-6 md:p-8 border border-slate-100 shadow-sm mb-4 sm:mb-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 sm:gap-4 min-w-0 w-full sm:w-auto">
            <div className="h-12 w-12 sm:h-14 sm:w-14 shrink-0 rounded-2xl bg-brand-red/10 text-brand-red flex items-center justify-center font-black text-lg sm:text-xl">
              {(customer?.name || user?.name || 'U').charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="text-lg sm:text-xl font-bold text-brand-black truncate">
                {customer?.name || user?.name || 'Cliente'}
              </h1>
              <p className="text-xs text-slate-500 truncate">{user?.email}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 rounded-full border border-slate-200 hover:border-red-200 hover:bg-red-50 text-xs font-bold text-slate-600 hover:text-red-600 transition-all cursor-pointer shrink-0"
          >
            <LogOut className="h-3.5 w-3.5" />
            Cerrar Sesión
          </button>
        </div>

        {/* Layout de 2 columnas: Sidebar + Contenido */}
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 sm:gap-6 items-start">
          {/* Navegación */}
          <aside className="lg:col-span-1 bg-white rounded-3xl p-2.5 sm:p-3 border border-slate-100 shadow-sm grid grid-cols-2 gap-1.5 lg:flex lg:flex-col lg:gap-1">
            {navItems.map((item) => {
              const isActive = item.exact
                ? pathname === item.href
                : pathname?.startsWith(item.href);
              const Icon = item.icon;

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center justify-between px-3 sm:px-4 py-2.5 sm:py-3 rounded-2xl text-xs font-bold transition-all duration-150 ${
                    isActive
                      ? 'bg-brand-red text-white shadow-md shadow-brand-red/20'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-brand-red'
                  }`}
                >
                  <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </div>
                  <ChevronRight className={`hidden lg:block h-3.5 w-3.5 shrink-0 ${isActive ? 'text-white/80' : 'text-slate-400'}`} />
                </Link>
              );
            })}
          </aside>

          {/* Contenido Principal */}
          <main className="lg:col-span-3 bg-white rounded-3xl p-4 sm:p-6 md:p-8 border border-slate-100 shadow-sm min-w-0 overflow-hidden">
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
