'use client';

import { useEffect, useState, Suspense } from 'react';
import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import { useAuthStore } from '../../../stores/auth';
import { fetchApi, ONLINE_PURCHASES_ENABLED } from '../../../lib/api';
import Link from 'next/link';
import {
  LayoutDashboard,
  ShoppingBag,
  ClipboardList,
  RefreshCw,
  LogOut,
  Loader2,
  Menu,
  X,
  Tag,
  Image as ImageIcon,
  CreditCard,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Layers,
  ShieldCheck,
  Store,
  MessageSquare,
  Lock,
  Flame,
  Mail,
  Building2,
} from 'lucide-react';

function AdminLayoutInner({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { user, isAuthenticated, hasHydrated, clearAuth } = useAuthStore();
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem('admin_sidebar_collapsed');
    if (saved === 'true') {
      setIsCollapsed(true);
    }
  }, []);

  useEffect(() => {
    setIsSidebarOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (pathname === '/admin/login') {
      setCheckingAuth(false);
      return;
    }

    if (!hasHydrated) {
      return;
    }

    if (!isAuthenticated || user?.type !== 'admin') {
      router.replace('/ingresar?redirect=/admin');
    } else {
      setCheckingAuth(false);
    }
  }, [isAuthenticated, user, hasHydrated, pathname, router]);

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

  const currentTab = searchParams.get('tab');

  const isItemActive = (href: string) => {
    const [basePath, query] = href.split('?');
    if (pathname !== basePath) return false;
    if (!query) return !currentTab;
    const targetTab = new URLSearchParams(query).get('tab');
    if (!targetTab) return true;
    if (targetTab === 'hero' || targetTab === 'landing') {
      return currentTab === 'hero' || currentTab === 'landing' || !currentTab;
    }
    if (targetTab === 'flyers' || targetTab === 'banners') {
      return currentTab === 'flyers' || currentTab === 'banners';
    }
    return currentTab === targetTab;
  };

  if (checkingAuth) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[75vh] gap-4">
        <Loader2 className="h-10 w-10 text-brand-red animate-spin" />
        <span className="text-sm font-semibold text-slate-400">Verificando sesión...</span>
      </div>
    );
  }

  // If path is login, render children directly without admin header/sidebar
  if (pathname === '/admin/login') {
    return <>{children}</>;
  }

  const mainNav = [
    { href: '/admin', label: 'Inicio', icon: LayoutDashboard },
    ...(ONLINE_PURCHASES_ENABLED
      ? [{ href: '/admin/pedidos', label: 'Pedidos', icon: ClipboardList }]
      : []),
    { href: '/admin/productos', label: 'Productos', icon: ShoppingBag },
    { href: '/admin/promociones', label: 'Promociones Bancarias', icon: CreditCard },
    { href: '/admin/ofertas', label: 'Ofertas Destacadas', icon: Tag },
    { href: '/admin/suscriptores', label: 'Suscriptores & Novedades', icon: Mail },
  ];

  const landingNav = [
    { href: '/admin/configuracion?tab=hero', label: 'Portada Principal', icon: Sparkles },
    { href: '/admin/configuracion?tab=flyers', label: 'Banners y Promociones', icon: ImageIcon },
    { href: '/admin/configuracion?tab=categories', label: 'Comprá por Rubro', icon: Layers },
    { href: '/admin/configuracion?tab=weekly_offer', label: 'Oferta de la Semana', icon: Tag },
    { href: '/admin/configuracion?tab=outlet', label: 'Sección Outlet', icon: Flame },
    { href: '/admin/configuracion?tab=trust_bar', label: 'Barra de Beneficios', icon: ShieldCheck },
    { href: '/admin/configuracion?tab=payment_cards', label: 'Medios de Pago y Financiación', icon: CreditCard },
    { href: '/admin/configuracion?tab=about', label: 'Sobre Nosotros (Local)', icon: Store },
  ];

  const systemNav = [
    { href: '/admin/configuracion?tab=bank_accounts', label: 'Cuentas Bancarias', icon: Building2 },
    { href: '/admin/configuracion?tab=general', label: 'WhatsApp y Atención', icon: MessageSquare },
    { href: '/admin/configuracion?tab=security', label: 'Seguridad Admin', icon: Lock },
    { href: '/admin/sync-logs', label: 'Historial de Sincronización', icon: RefreshCw },
  ];

  return (
    <div className="min-h-screen bg-slate-50/50 flex flex-col overflow-x-hidden">
      {/* 1. Header Único del Panel de Administración */}
      <header className="sticky top-0 z-50 h-16 bg-white border-b border-slate-200/80 px-4 md:px-8 flex items-center justify-between shadow-2xs">
        <div className="flex items-center gap-3">
          <Link href="/admin" className="flex items-center gap-2">
            <img
              src="/images/logo/logo-slogan-negro.svg"
              alt="Logo Papes Confort"
              className="h-8 md:h-9 w-auto"
            />
          </Link>
          <span className="hidden sm:inline-flex px-2.5 py-1 rounded-lg bg-brand-navy/10 text-brand-navy font-extrabold text-[11px] uppercase tracking-wider">
            Panel Admin
          </span>
        </div>

        {/* Desktop User Info & Actions */}
        <div className="hidden md:flex items-center gap-4">
          <Link
            href="/"
            target="_blank"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 transition-colors"
            title="Abrir tienda en nueva pestaña"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>Ver Tienda</span>
          </Link>

          {user && (
            <span className="text-xs font-bold text-slate-600 bg-slate-100 px-3 py-1.5 rounded-xl border border-slate-200/60">
              {user.email}
            </span>
          )}

          <button
            onClick={handleLogout}
            className="flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-rose-50 border border-rose-200/80 text-rose-600 text-xs font-bold hover:bg-rose-100 transition-colors cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            <span>Cerrar sesión</span>
          </button>
        </div>

        {/* Mobile Single Hamburger Button */}
        <button
          onClick={() => setIsSidebarOpen(!isSidebarOpen)}
          className="p-2 rounded-xl border border-slate-200 text-slate-700 bg-slate-50 hover:bg-slate-100 cursor-pointer md:hidden"
          aria-label="Menú del panel de administración"
        >
          {isSidebarOpen ? <X className="h-5 w-5 text-brand-red" /> : <Menu className="h-5 w-5" />}
        </button>
      </header>

      {/* 2. Layout Body (Sidebar + Content / Mobile Menu Drawer) */}
      <div className="flex-grow flex flex-col md:flex-row min-w-0">
        {/* Mobile Fullscreen Admin Drawer */}
        {isSidebarOpen && (
          <div className="fixed inset-x-0 top-16 bottom-0 z-40 bg-white p-6 flex flex-col justify-between overflow-y-auto md:hidden border-t border-slate-100">
            <div className="space-y-6">
              {/* Sección 1: Gestión Comercial */}
              <div className="space-y-2">
                <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                  Gestión Comercial
                </p>
                <div className="space-y-1">
                  {mainNav.map((item) => {
                    const Icon = item.icon;
                    const isActive = pathname === item.href;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setIsSidebarOpen(false)}
                        className={`flex items-center gap-3 px-4 py-3 rounded-2xl text-xs font-bold transition-all ${
                          isActive
                            ? 'bg-brand-red text-white shadow-xs'
                            : 'text-slate-700 bg-slate-50 border border-slate-100'
                        }`}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span>{item.label}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>

              {/* Sección 2: Portada y Diseño */}
              <div className="space-y-2">
                <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                  Portada & Diseño
                </p>
                <div className="space-y-1">
                  {landingNav.map((item) => {
                    const Icon = item.icon;
                    const isActive = isItemActive(item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setIsSidebarOpen(false)}
                        className={`flex items-center gap-3 px-4 py-2.5 rounded-2xl text-xs font-bold transition-all ${
                          isActive
                            ? 'bg-brand-navy text-white shadow-xs'
                            : 'text-slate-700 bg-slate-50 border border-slate-100'
                        }`}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span>{item.label}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>

              {/* Sección 3: Ajustes y Sistema */}
              <div className="space-y-2">
                <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                  Ajustes & Sistema
                </p>
                <div className="space-y-1">
                  {systemNav.map((item) => {
                    const Icon = item.icon;
                    const isActive = isItemActive(item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setIsSidebarOpen(false)}
                        className={`flex items-center gap-3 px-4 py-2.5 rounded-2xl text-xs font-bold transition-all ${
                          isActive
                            ? 'bg-brand-navy text-white shadow-xs'
                            : 'text-slate-700 bg-slate-50 border border-slate-100'
                        }`}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span>{item.label}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Mobile Admin Footer */}
            <div className="pt-6 border-t border-slate-100 space-y-3">
              {user && (
                <div className="px-1">
                  <p className="text-[10px] text-slate-400 uppercase font-black tracking-wider">
                    Sesión Administrador
                  </p>
                  <p className="text-xs font-bold text-slate-700 truncate">{user.email}</p>
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                <Link
                  href="/"
                  target="_blank"
                  className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 bg-slate-50"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Ver Tienda</span>
                </Link>
                <button
                  onClick={() => {
                    setIsSidebarOpen(false);
                    handleLogout();
                  }}
                  className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 text-xs font-bold cursor-pointer"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Cerrar sesión</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Desktop Permanent Sidebar */}
        <aside
          className={`hidden md:flex flex-col ${
            isCollapsed ? 'w-20' : 'w-64'
          } border-r border-slate-200/80 bg-white justify-between shrink-0 sticky top-16 h-[calc(100vh-4rem)] transition-all duration-300 ease-in-out`}
        >
          <div className="p-3 space-y-6 overflow-y-auto flex-grow overflow-x-hidden">
            {/* Sección 1: Gestión Comercial */}
            <div className="space-y-1.5">
              {!isCollapsed ? (
                <p className="px-3 text-[10px] font-black uppercase tracking-wider text-slate-400 truncate">
                  Gestión Comercial
                </p>
              ) : (
                <div className="my-2 border-t border-slate-100" title="Gestión Comercial" />
              )}
              {mainNav.map((item) => {
                const Icon = item.icon;
                const isActive = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={isCollapsed ? item.label : undefined}
                    className={`flex items-center ${
                      isCollapsed ? 'justify-center px-0 py-3' : 'gap-3 px-3.5 py-2.5'
                    } rounded-2xl text-xs font-bold tracking-wide transition-all ${
                      isActive
                        ? 'bg-brand-red text-white shadow-xs'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    {!isCollapsed && <span className="truncate">{item.label}</span>}
                  </Link>
                );
              })}
            </div>

            {/* Sección 2: Portada y Diseño */}
            <div className="space-y-1.5">
              {!isCollapsed ? (
                <p className="px-3 text-[10px] font-black uppercase tracking-wider text-slate-400 truncate">
                  Portada & Diseño
                </p>
              ) : (
                <div className="my-2 border-t border-slate-100" title="Portada & Diseño" />
              )}
              {landingNav.map((item) => {
                const Icon = item.icon;
                const isActive = isItemActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={isCollapsed ? item.label : undefined}
                    className={`flex items-center ${
                      isCollapsed ? 'justify-center px-0 py-3' : 'gap-3 px-3.5 py-2.5'
                    } rounded-2xl text-xs font-bold tracking-wide transition-all ${
                      isActive
                        ? 'bg-brand-navy text-white shadow-xs'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    {!isCollapsed && <span className="truncate">{item.label}</span>}
                  </Link>
                );
              })}
            </div>

            {/* Sección 3: Ajustes y Sistema */}
            <div className="space-y-1.5">
              {!isCollapsed ? (
                <p className="px-3 text-[10px] font-black uppercase tracking-wider text-slate-400 truncate">
                  Ajustes & Sistema
                </p>
              ) : (
                <div className="my-2 border-t border-slate-100" title="Ajustes & Sistema" />
              )}
              {systemNav.map((item) => {
                const Icon = item.icon;
                const isActive = isItemActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={isCollapsed ? item.label : undefined}
                    className={`flex items-center ${
                      isCollapsed ? 'justify-center px-0 py-3' : 'gap-3 px-3.5 py-2.5'
                    } rounded-2xl text-xs font-bold tracking-wide transition-all ${
                      isActive
                        ? 'bg-brand-navy text-white shadow-xs'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    {!isCollapsed && <span className="truncate">{item.label}</span>}
                  </Link>
                );
              })}
            </div>
          </div>

          {/* Desktop Collapse Toggle Button */}
          <div className="p-3 border-t border-slate-100">
            <button
              onClick={() => {
                const nextState = !isCollapsed;
                setIsCollapsed(nextState);
                localStorage.setItem('admin_sidebar_collapsed', String(nextState));
              }}
              className={`w-full flex items-center ${
                isCollapsed ? 'justify-center p-2.5' : 'justify-between px-3.5 py-2.5'
              } rounded-2xl border border-slate-200/80 bg-slate-50 hover:bg-slate-100 text-slate-600 text-xs font-bold transition-all cursor-pointer`}
              title={isCollapsed ? 'Expandir panel lateral' : 'Contraer panel lateral'}
            >
              {!isCollapsed && <span>Contraer menú</span>}
              {isCollapsed ? (
                <ChevronRight className="h-4 w-4 shrink-0" />
              ) : (
                <ChevronLeft className="h-4 w-4 shrink-0" />
              )}
            </button>
          </div>
        </aside>

        {/* Main Content Area */}
        <main className="flex-grow min-w-0 p-4 sm:p-6 md:p-10 overflow-y-auto overflow-x-hidden">
          <div className="max-w-5xl mx-auto min-w-0">{children}</div>
        </main>
      </div>
    </div>
  );
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={
      <div className="flex flex-col items-center justify-center min-h-screen gap-4">
        <Loader2 className="h-10 w-10 text-brand-red animate-spin" />
      </div>
    }>
      <AdminLayoutInner>{children}</AdminLayoutInner>
    </Suspense>
  );
}
