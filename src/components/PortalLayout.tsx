import React, { useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { LogOut, Menu, MessageCircle, X } from 'lucide-react';
import { BrandLogo } from './Brand.tsx';
import { useAuth } from '../context/AuthContext.tsx';

export function CustomerLayout({
  children,
  whatsappNumber = '2348000000000',
}: {
  children: React.ReactNode;
  whatsappNumber?: string;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();

  const navItems = [
    { label: 'Properties', to: '/properties' },
    { label: 'Investment', to: '/investment' },
    { label: 'Consultation', to: '/consultation' },
    { label: 'About', to: '/about' },
    { label: 'Contact', to: '/contact' },
  ];

  const waHref = `https://wa.me/${whatsappNumber.replace(/\D/g, '')}?text=${encodeURIComponent(
    'Hello Pinnacle Garden Estate, I would like to make an enquiry.'
  )}`;

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAF9] text-[#0F172A]">
      {/* Clean 3-zone top bar: Brand — 5 single-line nav links — 1 primary action */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-[#E2E8F0]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <Link to="/" className="whitespace-nowrap shrink-0">
            <BrandLogo compact />
          </Link>

          <nav className="hidden lg:flex items-center gap-7 text-sm font-medium text-[#475569]">
            {navItems.map((item) => {
              const active = location.pathname.startsWith(item.to);
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={`whitespace-nowrap shrink-0 py-1 transition-colors border-b-2 ${
                    active
                      ? 'text-[#064E3B] border-[#047857]'
                      : 'border-transparent hover:text-[#064E3B] hover:border-[#10B981]/50'
                  }`}
                >
                  {item.label}
                </NavLink>
              );
            })}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#064E3B] text-white text-xs font-semibold hover:bg-[#047857] transition-colors whitespace-nowrap shrink-0"
            >
              <MessageCircle className="w-4 h-4" />
              WhatsApp
            </a>
            <button
              type="button"
              aria-label="Toggle navigation menu"
              onClick={() => setMobileOpen((v) => !v)}
              className="lg:hidden p-2 rounded-xl text-[#064E3B] hover:bg-[#F0FDF4] cursor-pointer"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile menu */}
        {mobileOpen && (
          <div className="lg:hidden border-t border-[#E2E8F0] bg-white px-4 py-3 space-y-1">
            {navItems.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className="block px-3 py-2.5 rounded-xl text-sm font-medium text-[#0F172A] hover:bg-[#F0FDF4] hover:text-[#064E3B]"
              >
                {item.label}
              </Link>
            ))}
            <div className="pt-2 border-t border-[#E2E8F0] flex flex-col gap-2">
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#064E3B] text-white text-sm font-semibold"
              >
                <MessageCircle className="w-4 h-4" />
                Chat on WhatsApp
              </a>
              <Link
                to="/staff/login"
                onClick={() => setMobileOpen(false)}
                className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl border border-[#E2E8F0] text-sm font-medium text-[#475569]"
              >
                Login (Administrative Use Only)
              </Link>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="bg-[#064E3B] text-white mt-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid gap-10 md:grid-cols-4">
          <div className="md:col-span-2">
            <BrandLogo light />
            <p className="mt-4 text-sm text-[#D1FAE5]/85 max-w-md leading-relaxed">
              Residential homes, serviced land, and investment planning across Phase 1, Phase 2, and Phase 3 in Ikeja, Lagos State, Nigeria.
            </p>
            <p className="mt-4 text-xs text-[#D1FAE5]/65">
              Demo notice: Sample listings, pricing, and illustrative return projections are demonstration records pending official company verification.
            </p>
          </div>
          <div>
            <h4 className="text-sm font-semibold text-white mb-3">Explore</h4>
            <ul className="space-y-2 text-sm text-[#D1FAE5]/80">
              <li><Link to="/properties" className="hover:text-white">Property Portal</Link></li>
              <li><Link to="/properties?listingType=Land" className="hover:text-white">Serviced Land</Link></li>
              <li><Link to="/properties?listingType=Rent" className="hover:text-white">Rentals</Link></li>
              <li><Link to="/investment" className="hover:text-white">Investment Calculator</Link></li>
              <li><Link to="/consultation" className="hover:text-white">Book Consultation</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="text-sm font-semibold text-white mb-3">Company</h4>
            <ul className="space-y-2 text-sm text-[#D1FAE5]/80">
              <li><Link to="/about" className="hover:text-white">About the Estate</Link></li>
              <li><Link to="/contact" className="hover:text-white">Contact & Enquiries</Link></li>
              <li><Link to="/" className="hover:text-white">Welcome Cover</Link></li>
              <li><Link to="/staff/login" className="hover:text-white">Staff & CEO Login</Link></li>
            </ul>
          </div>
        </div>
        <div className="border-t border-white/10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#D1FAE5]/70">
            <span>© {new Date().getFullYear()} Pinnacle Garden Estate. All rights reserved.</span>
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

  const handleLogout = () => {
    logout();
    navigate('/staff/login');
  };

  const SidebarContent = (
    <div className="flex flex-col h-full bg-[#064E3B] text-white">
      <div className="px-5 py-5 border-b border-white/10 flex items-center justify-between gap-2">
        <Link to="/" className="min-w-0">
          <BrandLogo light compact />
        </Link>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden p-1.5 text-[#D1FAE5] hover:text-white"
          aria-label="Close sidebar"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {user && (
        <div className="px-5 py-4 border-b border-white/10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[#10B981]/25 border border-[#D1FAE5]/30 flex items-center justify-center font-semibold text-sm text-white shrink-0">
              {user.fullName
                .split(' ')
                .slice(0, 2)
                .map((p) => p[0])
                .join('')
                .toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white truncate">{user.fullName}</p>
              <p className="text-xs text-[#D1FAE5]/75 truncate">
                {user.role === 'ceo' ? 'CEO / Administrator' : user.department}
              </p>
            </div>
          </div>
        </div>
      )}

      <nav className="flex-1 overflow-y-auto pge-scroll px-3 py-4 space-y-1">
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
              className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-[#047857] text-white shadow-xs'
                  : 'text-[#D1FAE5]/85 hover:bg-white/10 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <span className="shrink-0 opacity-90">{item.icon}</span>
                <span className="truncate">{item.label}</span>
              </span>
              {typeof item.badge === 'number' && item.badge > 0 && (
                <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#10B981] text-[#04382B] tabular-nums">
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
          className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-[#D1FAE5]/85 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          Log Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F4F8F6]">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {SidebarContent}
      </aside>

      {/* Mobile drawer */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-black/40 backdrop-blur-xs flex"
          onClick={() => setSidebarOpen(false)}
        >
          <aside className="w-72 max-w-[85vw] h-full" onClick={(e) => e.stopPropagation()}>
            {SidebarContent}
          </aside>
        </div>
      )}

      {/* Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-[#E2E8F0] px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-xl text-[#064E3B] hover:bg-[#F0FDF4] cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-[#0F172A] truncate">{title}</h1>
              {subtitle && <p className="text-xs text-[#64748B] truncate hidden sm:block">{subtitle}</p>}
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
