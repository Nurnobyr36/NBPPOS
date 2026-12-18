import React, { useState, useRef, useEffect } from 'react';
import {
  Menu,
  Sun,
  Moon,
  Globe,
  PlusCircle,
  Search,
  Store,
  ShoppingCart,
  X,
  Package,
  Receipt,
  ArrowRight,
  Cloud,
  CheckCircle2,
  RefreshCw,
  User,
  ShieldCheck,
  Crown,
} from 'lucide-react';
import { Language, Product, Sale } from '../types';
import { formatMoney } from '../utils/formatters';
import { useAuth } from '../context/AuthContext';
import { PWAInstallButton } from './PWAInstallButton';

interface TopbarProps {
  onToggleMobileMenu: () => void;
  lang: Language;
  onToggleLang: () => void;
  isDark: boolean;
  onToggleTheme: () => void;
  onQuickAddProduct: () => void;
  onQuickPos?: () => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  shopName: string;
  currencySymbol: string;
  products?: Product[];
  sales?: Sale[];
  onSelectProduct?: (product: Product) => void;
  onSelectSale?: (sale: Sale) => void;
  cloudStatus?: 'connected' | 'syncing' | 'offline';
  onOpenAuthModal?: () => void;
  onRefreshData?: () => void;
  currentTab?: string;
  onToggleCollapseDesktop?: () => void;
  isDesktopCollapsed?: boolean;
}

export const Topbar: React.FC<TopbarProps> = ({
  onToggleMobileMenu,
  lang,
  onToggleLang,
  isDark,
  onToggleTheme,
  onQuickAddProduct,
  onQuickPos,
  searchQuery,
  onSearchChange,
  shopName,
  currencySymbol,
  products = [],
  sales = [],
  onSelectProduct,
  onSelectSale,
  cloudStatus = 'connected',
  onOpenAuthModal,
  onRefreshData,
  currentTab,
  onToggleCollapseDesktop,
  isDesktopCollapsed = false,
}) => {
  const { sellerName, currentUser, userProfile } = useAuth();
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  // Close search popover on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(event.target as Node)
      ) {
        setIsSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const q = searchQuery.toLowerCase().trim();

  const matchedProducts = q
    ? (products || [])
        .filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            p.sku.toLowerCase().includes(q) ||
            p.barcode.toLowerCase().includes(q)
        )
        .slice(0, 5)
    : [];

  const matchedSales = q
    ? (sales || [])
        .filter(
          (s) =>
            s.invoiceNo.toLowerCase().includes(q) ||
            (s.customerName || '').toLowerCase().includes(q) ||
            (s.customerPhone || '').includes(q)
        )
        .slice(0, 4)
    : [];

  const hasResults = matchedProducts.length > 0 || matchedSales.length > 0;

  return (
    <header
      id="app-topbar"
      className="no-print h-16 bg-gradient-to-r from-emerald-950 via-emerald-900 to-emerald-950 border-b border-emerald-800/80 text-emerald-50 px-3 sm:px-4 flex items-center justify-between sticky top-0 z-30 shadow-md transition-colors duration-200"
    >
      {/* Left: Mobile Drawer / Desktop Collapse Toggle & Search */}
      <div className="flex items-center gap-2 sm:gap-3 flex-1 max-w-lg">
        <button
          type="button"
          id="topbar-menu-toggle-btn"
          onClick={() => {
            if (window.innerWidth < 1024) {
              onToggleMobileMenu();
            } else if (onToggleCollapseDesktop) {
              onToggleCollapseDesktop();
            }
          }}
          className="p-2 rounded-xl text-emerald-200 hover:text-white hover:bg-emerald-800/60 cursor-pointer transition-colors"
          title="মেনু বা সাইডবার লুকান/দেখান"
          aria-label="Toggle menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        {/* Global Search Bar */}
        <div ref={searchContainerRef} className="relative w-full">
          <Search className="w-4 h-4 text-emerald-300/80 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            id="topbar-search-input"
            value={searchQuery}
            onFocus={() => setIsSearchOpen(true)}
            onChange={(e) => {
              onSearchChange(e.target.value);
              setIsSearchOpen(true);
            }}
            placeholder={
              lang === 'bn'
                ? 'পণ্য, বারকোড বা ইনভয়েস নম্বর দিয়ে খুঁজুন...'
                : 'Search product, barcode or invoice...'
            }
            className="w-full text-xs pl-9 pr-8 py-2 bg-emerald-900/50 border border-emerald-700/60 rounded-xl focus:bg-emerald-900/90 focus:border-emerald-400 focus:ring-1 focus:ring-emerald-400 text-white placeholder:text-emerald-300/60 transition-all"
          />
          {searchQuery && (
            <button
              type="button"
              id="topbar-clear-search-btn"
              onClick={() => {
                onSearchChange('');
                setIsSearchOpen(false);
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-emerald-300 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}

          {/* Search Results Dropdown */}
          {isSearchOpen && q && (
            <div
              id="topbar-search-results-dropdown"
              className="absolute left-0 right-0 top-full mt-1.5 bg-slate-900 border border-emerald-700/80 rounded-2xl shadow-2xl z-50 overflow-hidden text-xs max-h-96 overflow-y-auto text-slate-100"
            >
              {!hasResults ? (
                <div className="p-4 text-center text-slate-400">
                  {lang === 'bn'
                    ? `"${searchQuery}" এর জন্য কিছু পাওয়া যায়নি`
                    : `No results found for "${searchQuery}"`}
                </div>
              ) : (
                <div className="p-2 space-y-2">
                  {/* Matching Products */}
                  {matchedProducts.length > 0 && (
                    <div>
                      <div className="px-2 py-1 text-[11px] font-bold text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
                        <Package className="w-3.5 h-3.5 text-emerald-400" />
                        <span>{lang === 'bn' ? 'পণ্যসমূহ' : 'Products'}</span>
                      </div>
                      <div className="space-y-0.5">
                        {matchedProducts.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              onSelectProduct?.(p);
                              setIsSearchOpen(false);
                            }}
                            className="w-full text-left p-2 rounded-xl hover:bg-slate-800/80 flex items-center justify-between transition-colors cursor-pointer"
                          >
                            <div className="min-w-0 pr-2">
                              <p className="font-semibold text-slate-100 truncate">
                                {p.name}
                              </p>
                              <p className="text-[10px] text-slate-400">
                                SKU: {p.sku} • স্টক: {p.currentStock || 0}{' '}
                                {p.unitName}
                              </p>
                            </div>
                            <span className="font-bold text-emerald-400 shrink-0">
                              {formatMoney(p.salePrice, currencySymbol)}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Matching Sales / Invoices */}
                  {matchedSales.length > 0 && (
                    <div className="border-t border-slate-800 pt-1.5">
                      <div className="px-2 py-1 text-[11px] font-bold text-blue-400 uppercase tracking-wider flex items-center gap-1.5">
                        <Receipt className="w-3.5 h-3.5 text-blue-400" />
                        <span>
                          {lang === 'bn' ? 'বিক্রয় ইনভয়েস' : 'Sales Invoices'}
                        </span>
                      </div>
                      <div className="space-y-0.5">
                        {matchedSales.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => {
                              onSelectSale?.(s);
                              setIsSearchOpen(false);
                            }}
                            className="w-full text-left p-2 rounded-xl hover:bg-slate-800/80 flex items-center justify-between transition-colors cursor-pointer"
                          >
                            <div className="min-w-0 pr-2">
                              <p className="font-bold text-emerald-400 font-mono truncate">
                                #{s.invoiceNo}
                              </p>
                              <p className="text-[10px] text-slate-400 truncate">
                                কাস্টমার: {s.customerName || 'Walk-in'}
                              </p>
                            </div>
                            <div className="text-right shrink-0">
                              <span className="font-bold text-slate-100">
                                {formatMoney(s.total, currencySymbol)}
                              </span>
                              <ArrowRight className="w-3.5 h-3.5 text-slate-400 inline-block ml-1" />
                            </div>
                          </button>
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

      {/* Right: Quick actions, Lang, Theme */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {/* Firebase Cloud Real-time Status Indicator (Visible on all devices/mobiles) */}
        <button
          type="button"
          id="topbar-cloud-status"
          onClick={onRefreshData}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-all select-none cursor-pointer bg-emerald-900/60 text-emerald-100 border-emerald-700/60 hover:bg-emerald-800/80 active:scale-95 shadow-2xs"
          title={
            cloudStatus === 'connected'
              ? 'লাইভ ক্লাউড সক্রিয় (ক্লিক করলে এখনই রিফ্রেশ হবে)'
              : cloudStatus === 'syncing'
              ? 'ক্লাউডে সিঙ্ক হচ্ছে...'
              : 'অফলাইন মোড (ক্লিক করে পুনরায় চেষ্টা করুন)'
          }
        >
          {cloudStatus === 'syncing' ? (
            <RefreshCw className="w-3.5 h-3.5 animate-spin text-amber-400" />
          ) : cloudStatus === 'connected' ? (
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400"></span>
            </span>
          ) : (
            <Cloud className="w-3.5 h-3.5 text-emerald-300/70" />
          )}
          <span className="text-[11px] font-medium hidden xs:inline sm:inline">
            {cloudStatus === 'connected' ? (lang === 'bn' ? 'লাইভ সিঙ্ক' : 'Live Sync') : (lang === 'bn' ? 'অফলাইন' : 'Offline')}
          </span>
          <span className="text-[10px] text-emerald-300 font-bold sm:hidden">
            {cloudStatus === 'connected' ? 'লাইভ' : 'অফলাইন'}
          </span>
        </button>

        {/* PWA Install Button */}
        <PWAInstallButton variant="compact" />

        {/* Quick POS Launch Button (Only show if NOT already in POS tab) */}
        {onQuickPos && currentTab !== 'pos' && (
          <button
            type="button"
            id="topbar-quick-pos-btn"
            onClick={onQuickPos}
            className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-bold rounded-xl text-xs shadow-md transition-colors cursor-pointer"
          >
            <ShoppingCart className="w-3.5 h-3.5" />
            <span>{lang === 'bn' ? 'POS বিক্রয়' : 'POS Terminal'}</span>
          </button>
        )}

        {/* Quick Add Product Button */}
        <button
          type="button"
          id="topbar-quick-add-btn"
          onClick={onQuickAddProduct}
          className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-semibold shadow-xs transition-colors cursor-pointer border border-emerald-500/50"
        >
          <PlusCircle className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">
            {lang === 'bn' ? 'পণ্য যোগ' : 'Add Product'}
          </span>
          <span className="sm:hidden">{lang === 'bn' ? 'পণ্য' : 'Add'}</span>
        </button>

        {/* Shop Name Tag (on extra large displays only to save space) */}
        <div className="hidden 2xl:flex items-center gap-1.5 px-2.5 py-1 bg-emerald-900/60 text-emerald-100 border border-emerald-700/60 rounded-lg text-xs font-medium">
          <Store className="w-3.5 h-3.5 text-amber-400" />
          <span className="truncate max-w-[120px]">{shopName}</span>
          <span className="font-bold text-amber-400">({currencySymbol})</span>
        </div>

        {/* Active Seller / Cashier Badge & Login Trigger */}
        <button
          type="button"
          id="topbar-seller-auth-btn"
          onClick={onOpenAuthModal}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-emerald-900/60 hover:bg-emerald-800/80 border border-emerald-700/60 rounded-xl text-xs font-semibold text-emerald-100 transition-colors cursor-pointer"
          title="ক্যাশিয়ার বা বিক্রেতা প্রোফাইল / লগইন"
        >
          {currentUser?.photoURL ? (
            <img
              src={currentUser.photoURL}
              alt={sellerName}
              referrerPolicy="no-referrer"
              className="w-4 h-4 rounded-full object-cover"
            />
          ) : (
            <div className={`w-4 h-4 rounded-full text-white text-[9px] font-black flex items-center justify-center ${
              userProfile?.role === 'super_admin' ? 'bg-amber-600' : 'bg-emerald-600'
            }`}>
              {sellerName.charAt(0)}
            </div>
          )}
          <span className="max-w-[75px] sm:max-w-[110px] truncate font-bold flex items-center gap-1">
            {sellerName}
            {userProfile?.role === 'super_admin' && (
              <Crown className="w-3 h-3 text-amber-400 shrink-0" />
            )}
          </span>
          <span className="hidden sm:inline text-[10px] text-emerald-300 font-normal">
            {userProfile?.role === 'super_admin' ? '(সুপার এডমিন)' : (userProfile?.role === 'admin' || userProfile?.staffCode) ? '(এডমিন)' : '(বিক্রেতা)'}
          </span>
        </button>

        {/* Language Toggle */}
        <button
          type="button"
          id="topbar-lang-toggle-btn"
          onClick={onToggleLang}
          className="px-2.5 py-1.5 rounded-lg border border-emerald-700/60 text-emerald-100 hover:bg-emerald-900/70 hover:text-white text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer"
          title="ভাষা পরিবর্তন করুন / Switch language"
        >
          <Globe className="w-3.5 h-3.5 text-emerald-300" />
          <span>{lang === 'bn' ? 'EN' : 'বাংলা'}</span>
        </button>

        {/* Clear Theme Toggle with Text */}
        <button
          type="button"
          id="topbar-theme-toggle-btn"
          onClick={onToggleTheme}
          className="px-2.5 py-1.5 rounded-lg border border-emerald-700/60 text-emerald-100 hover:bg-emerald-900/70 hover:text-white transition-colors cursor-pointer flex items-center gap-1.5 text-xs font-bold"
          aria-label="Toggle theme"
          title={isDark ? 'লাইট মোড অন করুন' : 'ডার্ক মোড অন করুন'}
        >
          {isDark ? (
            <>
              <Sun className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden sm:inline text-[11px] text-amber-300">লাইট</span>
            </>
          ) : (
            <>
              <Moon className="w-3.5 h-3.5 text-emerald-300" />
              <span className="hidden sm:inline text-[11px] text-emerald-200">ডার্ক</span>
            </>
          )}
        </button>
      </div>
    </header>
  );
};
