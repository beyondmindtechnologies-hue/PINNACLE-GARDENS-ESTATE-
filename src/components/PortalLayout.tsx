import React, { useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Lock, LogOut, Menu, X } from 'lucide-react';
import { BrandLogo } from './Brand.tsx';
import { useAuth } from '../context/AuthContext.tsx';

export function CustomerLayout({
  children,
}: {
  children: React.ReactNode;
  whatsappNumber?: string;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();

  const navItems = [
    { label: 'Home', to: '/' },
    { label: 'Properties', to: '/properties' },
    { label: 'Investment', to: '/investment' },
    { label: 'About', to: '/about' },
    { label: 'Contact', to: '/contact' },
  ];

  const isNavActive = (to: string) => {
    if (to === '/') return location.pathname === '/';
    return location.pathname.startsWith(to);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F3F6FC] text-[#172033]">
      {/* Clean 3-zone top bar: Brand — 5 single-line nav links — Admin Login */}
      <header className="sticky top-0 z-40 bg-white/88 backdrop-blur-md border-b border-[rgba(47,107,255,0.12)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-6">
          <Link to="/" className="whitespace-nowrap shrink-0">
            <BrandLogo compact />
          </Link>

          <nav className="hidden lg:flex items-center gap-1.5">
            {navItems.map((item) => {
              const active = isNavActive(item.to);
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={`whitespace-nowrap shrink-0 px-3.5 py-2 rounded-xl text-sm font-medium transition-colors ${
                    active
                      ? 'bg-[#2F6BFF] text-white shadow-[0_6px_16px_-10px_rgba(47,107,255,0.8)]'
                      : 'text-[#475467] hover:text-[#0B1530] hover:bg-[#F3F6FC]'
                  }`}
                >
                  {item.label}
                </NavLink>
              );
            })}
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <Link
              to="/staff/login"
              title="Administrative Use Only"
              className="hidden sm:inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0B1530] text-white text-sm font-semibold hover:bg-[#152447] transition-colors whitespace-nowrap shrink-0 shadow-[0_6px_18px_-10px_rgba(11,21,48,0.65)]"
            >
              <Lock className="w-3.5 h-3.5 text-[#93C5FD]" />
              Admin Login
            </Link>
            <button
              type="button"
              aria-label="Toggle navigation menu"
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen((v) => !v)}
              className="lg:hidden p-2 rounded-xl text-[#0B1530] hover:bg-[#F3F6FC] transition-colors cursor-pointer"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile menu */}
        {mobileOpen && (
          <div className="lg:hidden border-t border-[rgba(47,107,255,0.12)] bg-white px-4 py-4 space-y-1.5 shadow-lg pge-fade-up">
            {navItems.map((item) => {
              const active = isNavActive(item.to);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center min-h-[44px] px-4 rounded-xl text-sm font-medium transition-colors ${
                    active
                      ? 'bg-[#2F6BFF] text-white'
                      : 'text-[#172033] hover:bg-[#F3F6FC] hover:text-[#0B1530]'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            <div className="pt-3 mt-2 border-t border-[#E5ECF6]">
              <Link
                to="/staff/login"
                onClick={() => setMobileOpen(false)}
                className="flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-[#0B1530] text-white text-sm font-semibold hover:bg-[#152447] transition-colors"
              >
                <Lock className="w-4 h-4 text-[#93C5FD]" />
                Admin Login (Administrative Use Only)
              </Link>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="bg-[#0B1530] text-white mt-16 border-t border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid gap-10 md:grid-cols-4">
          <div className="md:col-span-2">
            <BrandLogo light />
            <p className="mt-4 text-sm text-[#CBD5E1] max-w-md leading-relaxed">
              Modern residential homes, serviced land, rentals, and structured real estate investments in Ikeja, Lagos State, Nigeria.
            </p>
          </div>
          <div>
            <h4 className="text-sm font-semibold text-white mb-3.5">Explore</h4>
            <ul className="space-y-2.5 text-sm text-[#CBD5E1]">
              <li><Link to="/properties" className="hover:text-[#60A5FA] transition-colors">All Properties</Link></li>
              <li><Link to="/properties?listingType=Land" className="hover:text-[#60A5FA] transition-colors">Serviced Land</Link></li>
              <li><Link to="/properties?listingType=Rent" className="hover:text-[#60A5FA] transition-colors">Rentals</Link></li>
              <li><Link to="/investment" className="hover:text-[#60A5FA] transition-colors">Investment Plans</Link></li>
              <li><Link to="/consultation" className="hover:text-[#60A5FA] transition-colors">Book Consultation</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="text-sm font-semibold text-white mb-3.5">Company</h4>
            <ul className="space-y-2.5 text-sm text-[#CBD5E1]">
              <li><Link to="/about" className="hover:text-[#60A5FA] transition-colors">About the Estate</Link></li>
              <li><Link to="/contact" className="hover:text-[#60A5FA] transition-colors">Contact Us</Link></li>
              <li>
                <Link
                  to="/staff/login"
                  className="inline-flex items-center gap-1.5 hover:text-[#60A5FA] transition-colors"
                >
                  <Lock className="w-3.5 h-3.5 text-[#60A5FA]" />
                  Administrative Login
                </Link>
              </li>
            </ul>
          </div>
        </div>
        <div className="border-t border-white/10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#94A3B8]">
            <span>© {new Date().getFullYear()} Pinnacle Gardens Estate. All rights reserved.</span>
            <span>Ikeja, Lagos State, Nigeria</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

export interface SidebarNavItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  to?: string;
  badge?: number;
}

export function DashboardShell({
  title,
  subtitle,
  items,
  activeId,
  onSelect,
  headerActions,
  children,
}: {
  title: string;
  subtitle?: string;
  items: SidebarNavItem[];
  activeId: string;
  onSelect: (item: SidebarNavItem) => void;
  headerActions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    navigate('/staff/login', { replace: true });
  };

  const SidebarContent = (
    <div className="flex flex-col h-full bg-[#0B1530] text-white">
      <div className="px-5 py-5 border-b border-white/10 flex items-center justify-between gap-2">
        <Link to="/" className="min-w-0">
          <BrandLogo light compact />
        </Link>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-[#CBD5E1] hover:text-white hover:bg-white/10"
          aria-label="Close sidebar"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {user && (
        <div className="px-5 py-4 border-b border-white/10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[#2F6BFF]/25 border border-[#60A5FA]/35 flex items-center justify-center font-bold text-sm text-white shrink-0">
              {user.fullName
                .split(' ')
                .slice(0, 2)
                .map((p) => p[0])
                .join('')
                .toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white truncate">{user.fullName}</p>
              <p className="text-xs text-[#93C5FD] truncate">
                {user.role === 'ceo'
                  ? 'CEO / Super Admin'
                  : user.role === 'manager'
                    ? 'Manager'
                    : user.department}
              </p>
            </div>
          </div>
        </div>
      )}

      <nav className="flex-1 overflow-y-auto pge-scroll-dark px-3 py-4 space-y-1">
        {items.map((item) => {
          const active = activeId === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelect(item);
                setSidebarOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer ${
                active
                  ? 'bg-[#2F6BFF] text-white shadow-[0_8px_20px_-10px_rgba(47,107,255,0.85)]'
                  : 'text-[#CBD5E1] hover:bg-white/8 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <span className={`shrink-0 ${active ? 'text-white' : 'text-[#93C5FD]/85'}`}>{item.icon}</span>
                <span className="truncate">{item.label}</span>
              </span>
              {typeof item.badge === 'number' && item.badge > 0 && (
                <span
                  className={`px-2 py-0.5 rounded-md text-xs font-semibold tabular-nums ${
                    active ? 'bg-white text-[#2F6BFF]' : 'bg-[#2F6BFF] text-white'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-white/10">
        <button
          type="button"
          onClick={handleLogout}
          className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-[#CBD5E1] hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4 text-[#93C5FD]" />
          Log Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F3F6FC]">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen shadow-[4px_0_24px_-12px_rgba(11,21,48,0.22)]">
        {SidebarContent}
      </aside>

      {/* Mobile drawer */}
      <div
        className={`fixed inset-0 z-50 lg:hidden flex transition-opacity duration-200 ${
          sidebarOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div
          className="absolute inset-0 bg-[#0B1530]/55 backdrop-blur-xs"
          onClick={() => setSidebarOpen(false)}
        />
        <aside
          className={`relative w-72 max-w-[85vw] h-full shadow-2xl transition-transform duration-200 ${
            sidebarOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          {SidebarContent}
        </aside>
      </div>

      {/* Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-white/92 backdrop-blur-md border-b border-[rgba(47,107,255,0.12)] px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-xl text-[#0B1530] hover:bg-[#F3F6FC] cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-[26px] font-semibold text-[#0B1530] leading-tight truncate">{title}</h1>
              {subtitle && <p className="text-xs sm:text-[13px] text-[#667085] truncate hidden sm:block">{subtitle}</p>}
            </div>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">{headerActions}</div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto min-w-0">
          {children}
        </main>
      </div>
    </div>
  );
}
