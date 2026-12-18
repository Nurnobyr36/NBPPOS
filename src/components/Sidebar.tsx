import React from 'react';
import {
  LayoutDashboard,
  ShoppingCart,
  Package,
  Boxes,
  ShoppingBag,
  Receipt,
  Users,
  Truck,
  Settings,
  X,
  AlertTriangle,
  Store,
  ShieldCheck,
  User,
  Crown,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { Language } from '../types';
import { translations } from '../utils/formatters';
import { useAuth } from '../context/AuthContext';
import { PWAInstallButton } from './PWAInstallButton';

interface SidebarProps {
  currentTab: string;
  onSelectTab: (tab: string) => void;
  lang: Language;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  lowStockCount?: number;
  shopName?: string;
  logoUrl?: string;
  onOpenAuthModal?: () => void;
  onOpenStaffManagement?: () => void;
  isCollapsedDesktop?: boolean;
  onToggleCollapseDesktop?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  onSelectTab,
  lang,
  isOpenMobile,
  onCloseMobile,
  lowStockCount = 0,
  shopName = 'SmartShop POS',
  logoUrl,
  onOpenAuthModal,
  onOpenStaffManagement,
  isCollapsedDesktop = false,
  onToggleCollapseDesktop,
}) => {
  const t = translations[lang];
  const { sellerName, currentUser, userProfile, canManageStaff, staffAccounts } = useAuth();

  const menuItems = [
    { id: 'dashboard', label: t.dashboard, icon: LayoutDashboard },
    { id: 'pos', label: t.pos, icon: ShoppingCart, highlight: true },
    { id: 'products', label: t.products, icon: Package },
    {
      id: 'stock',
      label: t.stock,
      icon: Boxes,
      badge: lowStockCount > 0 ? lowStockCount : undefined,
    },
    { id: 'purchases', label: t.purchases, icon: ShoppingBag },
    { id: 'sales', label: t.sales, icon: Receipt },
    { id: 'customers', label: t.customers, icon: Users },
    { id: 'suppliers', label: t.suppliers, icon: Truck },
    { id: 'settings', label: t.settings, icon: Settings },
  ];

  const isItemActive = (id: string) => {
    if (currentTab === id) return true;
    if (id === 'products' && (currentTab === 'product-new' || currentTab === 'product-edit')) return true;
    if (id === 'purchases' && currentTab === 'purchase-new') return true;
    if (id === 'sales' && currentTab === 'invoice-view') return true;
    return false;
  };

  const handleNav = (id: string) => {
    onSelectTab(id);
    onCloseMobile?.();
  };

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpenMobile && (
        <div
          id="sidebar-mobile-backdrop"
          onClick={onCloseMobile}
          className="no-print fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-xs lg:hidden transition-opacity"
        />
      )}

      {/* Sidebar Container */}
      <aside
        id="app-sidebar"
        className={`no-print fixed lg:static top-0 bottom-0 left-0 z-50 h-full shrink-0 bg-emerald-950 text-emerald-50 flex flex-col border-r border-emerald-900/70 shadow-xl lg:shadow-none transition-all duration-300 ease-in-out lg:translate-x-0 ${
          isOpenMobile ? 'translate-x-0' : '-translate-x-full'
        } ${isCollapsedDesktop ? 'w-64 lg:w-20' : 'w-64'}`}
      >
        {/* Brand Header */}
        <div className={`h-16 border-b border-emerald-800/80 bg-emerald-950 shrink-0 flex items-center ${
          isCollapsedDesktop ? 'justify-center px-2' : 'justify-between px-4'
        }`}>
          <button
            type="button"
            onClick={() => handleNav('dashboard')}
            className="flex items-center gap-2.5 min-w-0 text-left hover:opacity-90 transition-opacity cursor-pointer group"
            title={shopName}
          >
            {logoUrl ? (
              <img
                src={logoUrl}
                alt="Shop Logo"
                referrerPolicy="no-referrer"
                className="w-9 h-9 rounded-xl object-cover border border-emerald-700/60 shadow-md shrink-0 bg-white"
              />
            ) : (
              <div className="w-9 h-9 rounded-xl bg-emerald-600 group-hover:bg-emerald-500 text-white font-black text-sm flex items-center justify-center shadow-md shadow-emerald-900/40 shrink-0 transition-colors">
                {(shopName || 'S').charAt(0)}
              </div>
            )}
            {!isCollapsedDesktop && (
              <div className="min-w-0">
                <h1 className="font-bold text-sm tracking-tight text-white truncate max-w-[130px]">
                  {shopName || 'SmartShop POS'}
                </h1>
                <p className="text-[11px] text-emerald-400/90 font-medium">ডিজিটাল POS সিস্টেম</p>
              </div>
            )}
          </button>
          
          {/* Mobile close button */}
          <button
            type="button"
            id="sidebar-close-mobile-btn"
            onClick={onCloseMobile}
            className="lg:hidden p-1.5 text-emerald-400 hover:text-white rounded-lg hover:bg-emerald-900/50 cursor-pointer"
            aria-label="Close menu"
          >
            <X className="w-5 h-5" />
          </button>

          {/* Desktop collapse button */}
          {onToggleCollapseDesktop && !isCollapsedDesktop && (
            <button
              type="button"
              onClick={onToggleCollapseDesktop}
              className="hidden lg:flex p-1.5 text-emerald-400 hover:text-white rounded-lg hover:bg-emerald-900/60 cursor-pointer transition-colors"
              title="সাইডবার সংকুচিত করুন"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Desktop expand button banner if collapsed */}
        {isCollapsedDesktop && onToggleCollapseDesktop && (
          <div className="hidden lg:flex justify-center p-1.5 border-b border-emerald-900/40 bg-emerald-900/20">
            <button
              type="button"
              onClick={onToggleCollapseDesktop}
              className="p-1 rounded-lg bg-emerald-900/60 text-emerald-300 hover:text-white hover:bg-emerald-800 transition-colors cursor-pointer"
              title="সাইডবার বড় করুন"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Quick POS Launch Button */}
        <div className={`p-2 sm:p-3 ${isCollapsedDesktop ? 'flex justify-center' : ''}`}>
          <button
            type="button"
            id="sidebar-quick-pos-btn"
            onClick={() => handleNav('pos')}
            title="POS টার্মিনাল"
            className={`w-full rounded-xl font-bold text-sm flex items-center justify-center transition-all shadow-md cursor-pointer ${
              isCollapsedDesktop ? 'py-2.5 px-2' : 'py-2.5 px-3.5 gap-2'
            } ${
              currentTab === 'pos'
                ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 ring-2 ring-amber-300'
                : 'bg-emerald-600 hover:bg-emerald-500 text-white'
            }`}
          >
            <ShoppingCart className="w-4 h-4 shrink-0" />
            {!isCollapsedDesktop && <span>{t.pos} টার্মিনাল</span>}
          </button>
        </div>

        {/* Nav Links */}
        <nav className="flex-1 overflow-y-auto px-2 sm:px-3 py-1 space-y-1 scrollbar-thin">
          {menuItems.map((item) => {
            const Icon = item.icon;
            const isActive = isItemActive(item.id);
            return (
              <button
                key={item.id}
                id={`sidebar-nav-${item.id}`}
                type="button"
                onClick={() => handleNav(item.id)}
                title={item.label}
                className={`w-full flex items-center rounded-xl text-xs font-semibold transition-all cursor-pointer relative group ${
                  isCollapsedDesktop
                    ? 'justify-center p-2.5'
                    : 'justify-between px-3 py-2.5'
                } ${
                  isActive
                    ? 'bg-emerald-800 text-white shadow-inner font-bold'
                    : 'text-emerald-200/80 hover:bg-emerald-900/50 hover:text-white'
                }`}
              >
                <div className={`flex items-center ${isCollapsedDesktop ? '' : 'gap-3'}`}>
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-amber-400' : 'text-emerald-400'
                    }`}
                  />
                  {!isCollapsedDesktop && <span>{item.label}</span>}
                </div>
                {item.badge !== undefined && (
                  isCollapsedDesktop ? (
                    <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
                  ) : (
                    <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-rose-500 text-white animate-pulse">
                      {item.badge}
                    </span>
                  )
                )}
              </button>
            );
          })}
        </nav>

        {/* Footer Info */}
        <div className={`p-2 sm:p-3 border-t border-emerald-900/60 bg-emerald-950/90 text-xs space-y-2 ${
          isCollapsedDesktop ? 'flex flex-col items-center' : ''
        }`}>
          {/* PWA Install Button */}
          {!isCollapsedDesktop && <PWAInstallButton variant="sidebar" />}

          {/* Designated Admin: Staff Management Button */}
          {canManageStaff && (
            <button
              type="button"
              id="sidebar-staff-manage-btn"
              onClick={() => {
                if (onOpenStaffManagement) {
                  onOpenStaffManagement();
                  onCloseMobile();
                }
              }}
              className={`w-full rounded-xl bg-gradient-to-r from-amber-500/20 to-emerald-600/20 hover:from-amber-500/30 hover:to-emerald-600/30 border border-amber-400/40 text-amber-300 text-left flex items-center transition-colors cursor-pointer group ${
                isCollapsedDesktop ? 'justify-center p-2' : 'justify-between p-2 gap-2'
              }`}
              title="স্টাফ আইডি তৈরি ও পরিচালনা"
            >
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-6 h-6 rounded-lg bg-amber-500/30 text-amber-300 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-3.5 h-3.5" />
                </div>
                {!isCollapsedDesktop && (
                  <div className="min-w-0 text-xs font-bold truncate">
                    স্টাফ আইডি
                  </div>
                )}
              </div>
              {!isCollapsedDesktop && (
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-300 font-mono font-bold shrink-0">
                  {staffAccounts.length}
                </span>
              )}
            </button>
          )}

          {/* Active Seller Profile Switcher */}
          <button
            type="button"
            id="sidebar-seller-profile-btn"
            onClick={() => {
              if (onOpenAuthModal) {
                onOpenAuthModal();
                onCloseMobile();
              }
            }}
            className={`w-full rounded-xl bg-emerald-900/60 hover:bg-emerald-900 border border-emerald-800/80 text-left flex items-center transition-colors cursor-pointer group ${
              isCollapsedDesktop ? 'justify-center p-2' : 'justify-between p-2 gap-2'
            }`}
            title={`ক্যাশিয়ার: ${sellerName}`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {currentUser?.photoURL ? (
                <img
                  src={currentUser.photoURL}
                  alt={sellerName}
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 rounded-lg object-cover ring-1 ring-emerald-500/50 shrink-0"
                />
              ) : (
                <div className="w-7 h-7 rounded-lg bg-emerald-700 group-hover:bg-emerald-600 text-white font-black text-xs flex items-center justify-center shrink-0 shadow-xs">
                  {sellerName.charAt(0)}
                </div>
              )}
              {!isCollapsedDesktop && (
                <div className="min-w-0">
                  <div className="text-[10px] text-emerald-300/80 font-medium flex items-center gap-1">
                    {userProfile?.role === 'super_admin' ? (
                      <span className="text-amber-400 font-bold flex items-center gap-0.5">
                        <Crown className="w-3 h-3 text-amber-400" />
                        সুপার এডমিন
                      </span>
                    ) : userProfile?.role === 'admin' || userProfile?.staffCode ? (
                      <span className="text-emerald-300 font-bold">এডমিন</span>
                    ) : (
                      'ক্যাশিয়ার'
                    )}
                  </div>
                  <div className="text-xs font-bold text-white truncate max-w-[110px]">
                    {sellerName}
                  </div>
                </div>
              )}
            </div>
            {!isCollapsedDesktop && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-800/80 text-emerald-200 group-hover:bg-emerald-700 shrink-0">
                বদল
              </span>
            )}
          </button>

          {!isCollapsedDesktop && lowStockCount > 0 && (
            <button
              type="button"
              id="sidebar-low-stock-alert"
              onClick={() => handleNav('stock')}
              className="w-full mb-1 p-2 rounded-lg bg-rose-950/80 border border-rose-800/80 text-rose-200 flex items-center gap-2 cursor-pointer hover:bg-rose-900/80 transition-colors text-left"
            >
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span className="text-[11px] leading-tight">
                {lowStockCount} টি পণ্যের স্টক শেষ বা কম!
              </span>
            </button>
          )}

          {!isCollapsedDesktop && (
            <div className="flex items-center justify-between text-emerald-400/80 text-[11px]">
              <span className="flex items-center gap-1">
                <Store className="w-3.5 h-3.5" /> অনলাইন অ্যাক্টিভ
              </span>
              <span>v2.5 Pro</span>
            </div>
          )}
        </div>
      </aside>
    </>
  );
};
