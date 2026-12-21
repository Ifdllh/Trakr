import { useState, useMemo, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Transaction, Category, BudgetPeriod, MasterAccount } from '@/types';
import { subscribeToCollection } from '@/services/dbServices';
import { 
  Trash2, Download, Edit2, Search, Filter, 
  ArrowLeftRight, BookOpen,
  ChevronDown, ChevronUp, Paperclip, Receipt, X, AlertTriangle
} from 'lucide-react';
import * as LucideIcons from 'lucide-react';
import * as XLSX from 'xlsx';
import { motion, AnimatePresence } from 'motion/react';
import { TransactionSkeleton } from '@/components/SkeletonLoader';
import CustomSelect from '@/components/ui/CustomSelect';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';

gsap.registerPlugin(ScrollTrigger);

interface TransactionListProps {
  user?: any;
  categories: Category[];
  periods: BudgetPeriod[];
  accounts?: MasterAccount[];
  onEdit: (transaction: Transaction) => void;
  onDelete: (id: string) => Promise<void>;
  transactions?: Transaction[];
}

const formatPeriodName = (name: string, lang: string) => {
  if (!name) return '';
  if (lang !== 'en') return name;
  const mapping: Record<string, string> = {
    'Januari': 'January',
    'Februari': 'February',
    'Maret': 'March',
    'April': 'April',
    'Mei': 'May',
    'Juni': 'June',
    'Juli': 'July',
    'Agustus': 'August',
    'September': 'September',
    'Oktober': 'October',
    'November': 'November',
    'Desember': 'December'
  };
  const parts = name.split(' ');
  if (parts.length === 2 && mapping[parts[0]]) {
    return `${mapping[parts[0]]} ${parts[1]}`;
  }
  return name;
};

export default function TransactionList({ user, categories, periods, accounts = [], onEdit, onDelete, transactions: allTransactions = [] }: TransactionListProps) {
  const { t, i18n } = useTranslation();

  const animateAndDelete = (
    targetBtn: HTMLElement,
    isLastInGroup: boolean,
    executeDelete: () => void | Promise<void>
  ) => {
    const groupContainer = targetBtn.closest('.date-group-container') as HTMLElement;
    const rowEl = targetBtn.closest('.transaction-row') as HTMLElement;
    const target = (isLastInGroup && groupContainer) ? groupContainer : (rowEl || groupContainer);

    if (target) {
      const currentHeight = target.offsetHeight;
      gsap.set(target, { overflow: 'hidden', height: currentHeight, boxSizing: 'border-box' });
      const tl = gsap.timeline({
        onComplete: async () => {
          await executeDelete();
        }
      });
      tl.to(target, {
        opacity: 0,
        x: -30,
        duration: 0.15,
        ease: 'power2.in'
      }).to(target, {
        height: 0,
        paddingTop: 0,
        paddingBottom: 0,
        marginTop: 0,
        marginBottom: 0,
        duration: 0.12,
        ease: 'power2.out'
      }, '-=0.03');
    } else {
      executeDelete();
    }
  };
  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState<'semua' | 'pemasukan' | 'pengeluaran' | 'transfer'>('semua');
  const [selectedAttachmentUrl, setSelectedAttachmentUrl] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState('semua');
  const [accountFilter, setAccountFilter] = useState('semua');
  const [periodFilter, setPeriodFilter] = useState('semua');
  const [transactionToDelete, setTransactionToDelete] = useState<{ id: string, targetBtn: HTMLElement, isLastInGroup: boolean } | null>(null);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());

  const [loading, setLoading] = useState(true);
  const [localTransactions, setLocalTransactions] = useState<Transaction[]>(allTransactions);

  useEffect(() => {
    if (!user?.uid) {
      setLocalTransactions(allTransactions);
      setLoading(false);
      return;
    }
    setLoading(true);
    const unsubscribe = subscribeToCollection(user.uid, 'transactions', (data) => {
      setLocalTransactions(data as Transaction[]);
      setLoading(false);
    });
    return () => unsubscribe();
  }, [user?.uid]);

  useEffect(() => {
    if (!user || !user.uid) {
      setLocalTransactions(allTransactions);
    }
  }, [allTransactions, user]);

  const toggleGroup = (groupId: string) => {
    setExpandedGroups(prev => {
      const next = new Set(prev);
      if (next.has(groupId)) {
        next.delete(groupId);
      } else {
        next.add(groupId);
      }
      return next;
    });
  };

  const isLoading = loading;
  const isError = false;
  
  const transactions = useMemo(() => {
    let filtered = [...localTransactions];
    
    if (typeFilter !== 'semua') {
      if (typeFilter === 'pemasukan') filtered = filtered.filter(t => String(t.type) === 'Cr' || t.type?.toLowerCase() === 'pemasukan');
      else if (typeFilter === 'pengeluaran') filtered = filtered.filter(t => String(t.type) === 'Dr' || t.type?.toLowerCase() === 'pengeluaran');
      else if (typeFilter === 'transfer') filtered = filtered.filter(t => t.type?.toLowerCase() === 'transfer');
    }
    
    if (categoryFilter !== 'semua') {
      filtered = filtered.filter(t => t.category === categoryFilter || (t as any).categoryId === categoryFilter);
    }

    if (accountFilter !== 'semua') {
      filtered = filtered.filter(
        t => String(t.accountId || '') === String(accountFilter) || String(t.destinationAccountId || '') === String(accountFilter)
      );
    }
    
    if (periodFilter !== 'semua') {
      filtered = filtered.filter(t => t.periodId === periodFilter);
    }
    
    if (searchTerm) {
      const q = searchTerm.toLowerCase();
      filtered = filtered.filter(t => 
        (t.description || '').toLowerCase().includes(q) ||
        (t.category || '').toLowerCase().includes(q)
      );
    }
    
    return filtered;
  }, [localTransactions, typeFilter, categoryFilter, accountFilter, periodFilter, searchTerm]);

  // Extract unique categories currently used in transactions to populate filter dropdown
  const uniqueCategoriesUsed = useMemo(() => {
    const cats = new Set<string>();
    transactions.forEach(t => cats.add(t.category));
    return Array.from(cats);
  }, [transactions]);

  // Filter transactions based on type, category, and search text
  const filteredTransactions = useMemo(() => {
    return transactions
      .filter(t => {
        const matchesType = typeFilter === 'semua' || t.type === typeFilter;
        const matchesCategory = categoryFilter === 'semua' || t.category === categoryFilter;
        const searchLower = (searchTerm || '').toLowerCase();
        const matchesSearch = 
          (t.description || '').toLowerCase().includes(searchLower) ||
          (t.subcategory || '').toLowerCase().includes(searchLower) ||
          (t.category || '').toLowerCase().includes(searchLower);
        let matchesPeriod = true;
        if (periodFilter !== 'semua') {
            const selectedPeriod = periods.find(p => p.id === periodFilter);
            if (selectedPeriod) {
                const tDate = new Date(t.date);
                const sDate = new Date(selectedPeriod.startDate);
                const eDate = new Date(selectedPeriod.endDate);
                matchesPeriod = tDate >= sDate && tDate <= eDate;
            }
        }
        return matchesType && matchesCategory && matchesSearch && matchesPeriod;
      })
      .sort((a, b) => {
        const dateA = new Date(a.date).getTime();
        const dateB = new Date(b.date).getTime();
        if (dateA !== dateB) {
          return dateB - dateA; // Primary Sort: date descending
        }
        
        // Secondary Sort: createdAt descending
        const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        if (timeA !== timeB) {
          return timeB - timeA;
        }
        
        return (b.id || '').localeCompare(a.id || '');
      });
  }, [transactions, searchTerm, typeFilter, categoryFilter, periodFilter, periods]);

  // Group transactions by date

  const handleExportExcel = () => {
    const locale = i18n.language === 'en' ? 'en-US' : 'id-ID';
    const dataToExport = filteredTransactions.map(t => ({
      'Tanggal': new Date(t.date).toLocaleDateString(locale, { day: '2-digit', month: 'long', year: 'numeric' }),
      'Tipe': t.type === 'pemasukan' ? 'Pemasukan' : t.type === 'transfer' ? 'Transfer' : 'Pengeluaran',
      'Kategori': t.category,
      'Sumber Dana': t.accountId,
      'Catatan': t.description,
      'Nominal': t.amount,
    }));

    const worksheet = XLSX.utils.json_to_sheet(dataToExport);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Transaksi");
    
    XLSX.writeFile(workbook, "Laporan_Transaksi.xlsx");
  };
  const groupedTransactions = useMemo(() => {
    const groups: Record<string, Transaction[]> = {};
    filteredTransactions.forEach(t => {
      const dateStr = t.date;
      if (dateStr) {
        if (!groups[dateStr]) groups[dateStr] = [];
        groups[dateStr].push(t);
      }
    });

    // Actively filter out any date groups that have zero transactions
    const activeGroups: Record<string, Transaction[]> = {};
    Object.keys(groups).forEach(date => {
      if (groups[date] && groups[date].length > 0) {
        activeGroups[date] = groups[date];
      }
    });
    return activeGroups;
  }, [filteredTransactions]);

  const sortedDates = useMemo(() => {
    return Object.keys(groupedTransactions)
      .filter(date => Array.isArray(groupedTransactions[date]) && groupedTransactions[date].length > 0)
      .sort((a, b) => new Date(b).getTime() - new Date(a).getTime());
  }, [groupedTransactions]);

  const listRef = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    if (!listRef.current) return;

    const rows = listRef.current.querySelectorAll('.transaction-row');
    if (rows.length === 0) return;

    const batchTriggers = ScrollTrigger.batch(rows, {
      start: 'top 95%',
      onEnter: (batch) => {
        gsap.fromTo(
          batch,
          { opacity: 0, y: 12 },
          {
            opacity: 1,
            y: 0,
            duration: 0.25,
            stagger: { amount: 0.3 },
            ease: 'power2.out',
            overwrite: 'auto'
          }
        );
      },
      once: true
    });

    ScrollTrigger.refresh();

    return () => {
      if (Array.isArray(batchTriggers)) {
        batchTriggers.forEach(t => t.kill());
      }
    };
  }, { scope: listRef, dependencies: [sortedDates, groupedTransactions, loading] });

  const formatDateHeader = (dateString: string) => {
    const locale = i18n.language === 'en' ? 'en-US' : 'id-ID';
    if (typeof dateString === 'string' && dateString.includes('-')) {
        const parts = dateString.split('T')[0].split('-');
        if (parts.length === 3) {
            const d = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
            return d.toLocaleDateString(locale, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
        }
    }
    const dateObj = new Date(dateString);
    if (isNaN(dateObj.getTime())) return dateString;
    return dateObj.toLocaleDateString(locale, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  };

  const formatIDR = (num: number) => {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0
    }).format(num);
  };

  const getAccountName = (accountId: string | number | undefined) => {
    if (!accountId) return '';
    const idStr = accountId.toString();
    const acc = accounts.find(a => a.id === idStr);
    return acc ? acc.accountName : idStr;
  };

  // Dynamically map category names to Lucide icons
  const renderCategoryIcon = (categoryName: string, iconSize: number = 16) => {
    let iconName = 'HelpCircle';
    let color: string | undefined = undefined;
    const predefined = categories.find(c => c.name === categoryName || c.id === (categoryName || '').toLowerCase());
    
    if (predefined) {
      if (predefined.iconName) {
        iconName = predefined.iconName;
      }
      if (predefined.colorHex || predefined.color_hex) {
        color = predefined.colorHex || predefined.color_hex;
      }
    }
    
    const IconComponent = (LucideIcons as any)[iconName] || LucideIcons.HelpCircle;
    return <IconComponent size={iconSize} style={color ? { color } : undefined} />;
  };

  // Get color styles for the category badge
  const getCategoryColor = (categoryName: string) => {
    const predefined = categories.find(c => c.name === categoryName || c.id === (categoryName || '').toLowerCase());
    if (predefined) {
      if (predefined.colorHex || predefined.color_hex) {
        const hex = predefined.colorHex || predefined.color_hex;
        return {
          color: hex,
          backgroundColor: `${hex}15`,
          borderColor: `${hex}30`
        };
      }
      return predefined.colorClass;
    }
    
    return 'text-gray-600 bg-gray-50 border-gray-200';
  };

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-xs p-6 space-y-6 font-sans">
      {/* Title & Stats */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-extrabold text-gray-900">{t('transactions.title')}</h3>
          <p className="text-xs text-gray-400">{t('transactions.subtitle')}</p>
        </div>
        <div className="flex items-center gap-3 self-start">
          <div className="text-xs text-gray-500 font-semibold bg-gray-50 px-3.5 py-1.5 rounded-full border border-gray-100">
            {t('transactions.showing_count', { filtered_count: filteredTransactions.length, total_count: transactions.length })}
          </div>
          <button 
            onClick={handleExportExcel}
            className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-indigo-600 bg-white border border-gray-200 rounded-full hover:bg-indigo-50 hover:border-indigo-200 transition-colors"
          >
            <Download size={14} />
            {t('transactions.export_excel')}
          </button>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold text-gray-400 uppercase tracking-wider">
            <Filter size={14} />
            {t('transactions.filter_and_search')}
          </div>
          {(typeFilter !== 'semua' || categoryFilter !== 'semua' || accountFilter !== 'semua' || periodFilter !== 'semua') && (
            <button
              onClick={() => {
                setTypeFilter('semua');
                setCategoryFilter('semua');
                setAccountFilter('semua');
                setPeriodFilter('semua');
                setSearchTerm('');
              }}
              className="text-xs font-extrabold text-red-600 hover:text-red-700 flex items-center gap-1 transition-colors cursor-pointer"
            >
              <X size={14} />
              {t('transactions.reset_filter')}
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        {/* Search */}
        <div className="relative">
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400">
            <Search size={18} />
          </div>
          <input
            type="text"
            placeholder={t('transactions.search_placeholder')}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
          />
        </div>

        {/* Type Filter */}
        <div>
          <CustomSelect
            value={typeFilter}
            onChange={(val) => setTypeFilter(val as any)}
            options={[
              { value: 'semua', label: t('transactions.all_types') },
              { value: 'pengeluaran', label: t('transactions.only_expenses') },
              { value: 'pemasukan', label: t('transactions.only_income') },
              { value: 'transfer', label: t('transactions.only_transfers') }
            ]}
          />
        </div>

        {/* Category Filter */}
        <div>
          <CustomSelect
            value={categoryFilter}
            onChange={(val) => setCategoryFilter(val)}
            options={[
              { value: 'semua', label: t('transactions.all_categories') },
              ...uniqueCategoriesUsed.map(cat => ({ value: cat, label: cat }))
            ]}
          />
        </div>

        {/* Source of Funds Filter */}
        <div>
          <CustomSelect
            value={accountFilter}
            onChange={(val) => setAccountFilter(val)}
            options={[
              { value: 'semua', label: t('transactions.all_accounts') },
              ...accounts
                .filter(a => a.isActive !== false)
                .map(a => ({ value: String(a.id), label: a.accountName }))
            ]}
          />
        </div>
        
        {/* Period Filter */}
        <div>
          <CustomSelect
            value={periodFilter}
            onChange={(val) => setPeriodFilter(val)}
            options={[
              { value: 'semua', label: t('transactions.all_periods') },
              ...periods.map(p => ({ value: p.id, label: formatPeriodName(p.name, i18n.language) }))
            ]}
          />
        </div>
      </div>
    </div>

      {/* Summary Row */}
      {(() => {
        const totalIncome = filteredTransactions.filter(t => t.type === 'pemasukan').reduce((sum, t) => sum + t.amount, 0);
        const totalExpense = filteredTransactions.filter(t => t.type === 'pengeluaran').reduce((sum, t) => sum + t.amount, 0);
        const netBalance = totalIncome - totalExpense;

        return (
          <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-4 p-4 bg-gray-50 rounded-xl border border-gray-100">
            <div className="flex-1">
              <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-0.5">{t('transactions.total_income')}</p>
              <p className="text-base font-semibold text-emerald-600 tabular-nums">+{formatIDR(totalIncome)}</p>
            </div>
            <div className="w-px h-8 bg-gray-200 hidden sm:block"></div>
            <div className="flex-1 sm:text-center">
              <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-0.5">{t('transactions.total_expense')}</p>
              <p className="text-base font-semibold text-red-600 tabular-nums">-{formatIDR(totalExpense)}</p>
            </div>
            <div className="w-px h-8 bg-gray-200 hidden sm:block"></div>
            <div className="flex-1 sm:text-right">
              <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-0.5">{t('transactions.net_balance')}</p>
              <p className={`text-base font-semibold tabular-nums ${netBalance >= 0 ? 'text-indigo-600' : 'text-red-600'}`}>
                {netBalance >= 0 ? '+' : ''}{formatIDR(netBalance)}
              </p>
            </div>
          </div>
        );
      })()}

      {/* Transactions List */}
      <div className="overflow-hidden">
        {loading ? (
          <div className="space-y-4 pt-4">
            {Array.from({ length: 3 }).map((_, i) => (
              <TransactionSkeleton key={i} />
            ))}
          </div>
        ) : isError ? (
          <div className="py-12 text-center text-red-500">
            {t('transactions.error_loading')}
          </div>
        ) : sortedDates.length === 0 ? (
          <div className="py-12 text-center border-2 border-dashed border-gray-100 rounded-2xl">
            <BookOpen size={40} className="text-gray-300 mx-auto mb-2.5" />
            <p className="text-sm font-bold text-gray-500">{t('transactions.no_transactions_found')}</p>
            <p className="text-xs text-gray-400 mt-1 max-w-xs mx-auto">
              {t('transactions.no_transactions_desc')}
            </p>
          </div>
        ) : (
          <div ref={listRef} className="space-y-6 pb-32 md:pb-6">
            {sortedDates.map((date) => {
              const dayTransactions = groupedTransactions[date] || [];
              if (!dayTransactions || dayTransactions.length === 0) return null;

              const totalIncome = dayTransactions
                .filter(t => t.type === 'pemasukan' || String(t.type) === 'Cr')
                .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
              const totalExpense = dayTransactions
                .filter(t => t.type === 'pengeluaran' || String(t.type) === 'Dr')
                .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

              // Group day transactions by splitGroupId
              const itemsToRender: {
                id: string;
                isGroup: boolean;
                splitGroupId?: string;
                transaction?: Transaction;
                children?: Transaction[];
              }[] = [];

              const processedSplitGroups = new Set<string>();

              dayTransactions.forEach(t => {
                if (t.splitGroupId) {
                  if (!processedSplitGroups.has(t.splitGroupId)) {
                    processedSplitGroups.add(t.splitGroupId);
                    const groupChildren = dayTransactions.filter(item => item.splitGroupId === t.splitGroupId);
                    itemsToRender.push({
                      id: t.splitGroupId,
                      isGroup: true,
                      splitGroupId: t.splitGroupId,
                      children: groupChildren
                    });
                  }
                } else {
                  itemsToRender.push({
                    id: t.id,
                    isGroup: false,
                    transaction: t
                  });
                }
              });

              return (
                <div key={date} className="date-group-container border border-gray-200 rounded-xl overflow-hidden bg-white shadow-xs">
                  {/* Date Header */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 px-5 py-3.5 border-b border-gray-200 sticky top-0 z-10 w-full">
                    <span className="font-extrabold text-sm text-slate-800 flex items-center gap-2">
                      📅 {formatDateHeader(date)}
                    </span>
                    <div className="flex items-center gap-3 text-xs font-black">
                      {totalIncome > 0 && <span className="text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-100">+{formatIDR(totalIncome)}</span>}
                      {totalExpense > 0 && <span className="text-red-700 bg-red-50 px-2.5 py-1 rounded-md border border-red-100">-{formatIDR(totalExpense)}</span>}
                    </div>
                  </div>

                  {/* Transaction Items */}
                  <div className="divide-y divide-gray-100">
                    {itemsToRender.map((item, idx) => {
                      if (item.isGroup) {
                        const children = item.children || [];
                        const firstChild = children[0];
                        if (!firstChild) return null;
                        
                        const grandTotal = children.reduce((sum, c) => sum + c.amount, 0);
                        const isExpanded = expandedGroups.has(item.splitGroupId!);
                        const type = firstChild.type;
                        const hasAttachment = children.some(c => !!c.attachmentUrl);
                        const attachmentUrl = children.find(c => !!c.attachmentUrl)?.attachmentUrl;

                        return (
                          <div key={item.id} className="border-b border-gray-100 last:border-b-0">
                            {/* Parent Row */}
                            <div 
                              onClick={() => toggleGroup(item.splitGroupId!)}
                              className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 transition-all hover:bg-slate-50/80 cursor-pointer group select-none"
                            >
                              {/* Left block (Split Icon, Title, Parts count, Account) */}
                              <div className="flex items-start gap-3 sm:gap-4 flex-1 min-w-0">
                                <div className="h-10 w-10 sm:h-11 sm:w-11 rounded-xl flex items-center justify-center shrink-0 border bg-indigo-600 text-white border-indigo-700 shadow-sm">
                                  <Receipt size={18} />
                                </div>
                                
                                <div className="space-y-1 sm:space-y-1.5 flex-1 min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                                    <span className="font-bold text-sm text-gray-800 truncate">{t('transactions.multi_category_receipt')}</span>
                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border bg-indigo-50 text-indigo-700 border-indigo-200 shrink-0">
                                      {t('transactions.split_categories', { count: children.length })}
                                    </span>
                                  </div>
                                  
                                  <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 text-xs">
                                    {firstChild.accountId && (
                                      <span className="font-semibold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md border border-indigo-100 flex items-center gap-1 truncate max-w-[150px] sm:max-w-none">
                                        🏦 {getAccountName(firstChild.accountId)}
                                      </span>
                                    )}
                                    <span className="text-gray-400 font-medium truncate">{t('transactions.click_for_details')}</span>
                                  </div>
                                </div>
                              </div>

                              {/* Right block (Grand Total, Paperclip, and Chevron) */}
                              <div className="flex items-center justify-between sm:justify-end gap-3 sm:gap-4 pt-1 sm:pt-0 border-t sm:border-t-0 border-gray-100/60">
                                {hasAttachment && attachmentUrl && (
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedAttachmentUrl(attachmentUrl);
                                    }}
                                    className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg transition-colors cursor-pointer"
                                    title={t('transactions.view_receipt')}
                                  >
                                    <Paperclip size={16} />
                                  </button>
                                )}
                                <span className={`text-sm font-black tabular-nums ml-auto sm:ml-0 ${type === 'pemasukan' ? 'text-emerald-700' : 'text-red-600'}`}>
                                  {type === 'pemasukan' ? '+' : '-'} {formatIDR(grandTotal)}
                                </span>
                                <div className="text-gray-400 group-hover:text-gray-600 transition-colors shrink-0">
                                  {isExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                                </div>
                              </div>
                            </div>

                            {/* Children Expandable Section */}
                            <AnimatePresence initial={false}>
                              {isExpanded && (
                                <motion.div
                                  initial={{ height: 0, opacity: 0 }}
                                  animate={{ height: "auto", opacity: 1 }}
                                  exit={{ height: 0, opacity: 0 }}
                                  transition={{ duration: 0.2, ease: "easeInOut" }}
                                  className="overflow-hidden"
                                >
                                  <div className="bg-slate-50/50 pl-12 pr-4 py-2 border-t border-gray-100 divide-y divide-gray-100/60 border-l-4 border-indigo-500/60">
                                    {children.map((child) => (
                                      <div 
                                        key={child.id}
                                        className="transaction-row py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-4 group/child"
                                      >
                                        <div className="flex items-start gap-3 flex-1">
                                          {(() => {
                                            const colStyleOrClass = getCategoryColor(child.category);
                                            const isStyleObj = typeof colStyleOrClass === 'object';
                                            return (
                                              <div 
                                                className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 border ${isStyleObj ? '' : colStyleOrClass}`}
                                                style={isStyleObj ? colStyleOrClass : undefined}
                                              >
                                                {renderCategoryIcon(child.category)}
                                              </div>
                                            );
                                          })()}
                                          
                                          <div className="space-y-1 flex-1">
                                            <div className="flex flex-wrap items-center gap-2">
                                              <span className="font-bold text-xs text-gray-700">{child.subcategory}</span>
                                              {(() => {
                                                const colStyleOrClass = getCategoryColor(child.category);
                                                const isStyleObj = typeof colStyleOrClass === 'object';
                                                return (
                                                  <span 
                                                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[9px] font-bold border ${isStyleObj ? '' : colStyleOrClass}`}
                                                    style={isStyleObj ? colStyleOrClass : undefined}
                                                  >
                                                    {child.category}
                                                  </span>
                                                );
                                              })()}
                                            </div>
                                            {child.description && (
                                              <p className="text-[11px] text-gray-500 font-medium">💬 {child.description}</p>
                                            )}
                                          </div>
                                        </div>

                                        <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-center gap-2">
                                          <div className="flex items-center gap-1.5">
                                            {child.attachmentUrl && (
                                              <button
                                                onClick={(e) => {
                                                  e.stopPropagation();
                                                  setSelectedAttachmentUrl(child.attachmentUrl!);
                                                }}
                                                className="p-1 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded transition-colors cursor-pointer"
                                                title={t('transactions.view_receipt')}
                                              >
                                                <Paperclip size={12} />
                                              </button>
                                            )}
                                            <span className={`text-xs font-extrabold tabular-nums ${child.type === 'pemasukan' ? 'text-emerald-700' : 'text-red-600'}`}>
                                              {child.type === 'pemasukan' ? '+' : '-'} {formatIDR(child.amount)}
                                            </span>
                                          </div>
                                          
                                          {/* Actions */}
                                          <div className="flex items-center gap-1.5">
                                            <button
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                onEdit(child);
                                              }}
                                              className="p-2 rounded text-slate-300 hover:text-indigo-600 hover:bg-indigo-50 transition-colors cursor-pointer"
                                              title={t('transactions.edit_transaction')}
                                            >
                                              <Edit2 size={15} />
                                            </button>
                                            <button
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                const targetBtn = e.currentTarget as HTMLElement;
                                                const isLastInGroup = dayTransactions.length === 1;
                                                setTransactionToDelete({ id: child.id, targetBtn, isLastInGroup });
                                              }}
                                              className="p-2 rounded text-slate-300 hover:text-red-500 hover:bg-red-50 transition-colors cursor-pointer"
                                              title={t('transactions.delete_transaction')}
                                            >
                                              <Trash2 size={15} />
                                            </button>
                                          </div>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </motion.div>
                              )}
                            </AnimatePresence>
                          </div>
                        );
                      } else {
                        const tx = item.transaction!;
                        return (
                          <div 
                            key={`${tx.id}-${idx}`}
                            className="transaction-row p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 transition-all hover:bg-gray-50/50 group"
                          >
                            {/* Left block (Icon, Subcategory, Category, Notes) */}
                            <div className="flex items-start gap-3 sm:gap-4 flex-1 min-w-0">
                              {(() => {
                                if (tx.type === 'transfer') {
                                  return (
                                    <div className="h-10 w-10 sm:h-11 sm:w-11 rounded-xl flex items-center justify-center shrink-0 border bg-blue-50 text-blue-600 border-blue-100">
                                      <ArrowLeftRight size={18} className="sm:w-5 sm:h-5" />
                                    </div>
                                  );
                                }
                                const colStyleOrClass = getCategoryColor(tx.category);
                                const isStyleObj = typeof colStyleOrClass === 'object';
                                return (
                                  <div 
                                    className={`h-10 w-10 sm:h-11 sm:w-11 rounded-xl flex items-center justify-center shrink-0 border ${isStyleObj ? '' : colStyleOrClass}`}
                                    style={isStyleObj ? colStyleOrClass : undefined}
                                  >
                                    {renderCategoryIcon(tx.category, 18)}
                                  </div>
                                );
                              })()}
                              
                              <div className="space-y-1 sm:space-y-1.5 flex-1 min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                                  <span className="font-bold text-sm text-gray-800 truncate max-w-[160px] sm:max-w-none">{tx.subcategory}</span>
                                  {(() => {
                                    const colStyleOrClass = getCategoryColor(tx.category);
                                    const isStyleObj = typeof colStyleOrClass === 'object';
                                    return (
                                      <span 
                                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold border truncate max-w-[120px] sm:max-w-none ${isStyleObj ? '' : colStyleOrClass}`}
                                        style={isStyleObj ? colStyleOrClass : undefined}
                                      >
                                        {tx.category}
                                      </span>
                                    );
                                  })()}
                                </div>
                                
                                <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 text-xs">
                                  {tx.accountId && tx.type !== 'transfer' && (
                                    <span className="font-semibold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md border border-indigo-100 flex items-center gap-1 truncate max-w-[140px] sm:max-w-none">
                                      🏦 {getAccountName(tx.accountId)}
                                    </span>
                                  )}
                                  {tx.type === 'transfer' && tx.accountId && tx.destinationAccountId && (
                                    <span className="font-semibold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-100 flex items-center gap-1 truncate max-w-[200px] sm:max-w-none">
                                      🏦 {getAccountName(tx.accountId)} <ArrowLeftRight size={12} /> {getAccountName(tx.destinationAccountId)}
                                    </span>
                                  )}
                                  {tx.isRecurring && (
                                    <span className="font-bold text-violet-700 bg-violet-50 px-2 py-0.5 rounded-md border border-violet-100 flex items-center gap-1 shrink-0">
                                      🔄 {t('transactions.recurring')} ({tx.recurringFrequency === 'DAILY' ? t('transactions.daily') : tx.recurringFrequency === 'WEEKLY' ? t('transactions.weekly') : tx.recurringFrequency === 'MONTHLY' ? t('transactions.monthly') : tx.recurringFrequency === 'YEARLY' ? t('transactions.yearly') : t('transactions.recurring_other')}{tx.recurringEndDate ? `, ${t('transactions.until')} ${new Date(tx.recurringEndDate).toLocaleDateString(i18n.language === 'en' ? 'en-US' : 'id-ID')}` : ''})
                                    </span>
                                  )}
                                  {tx.description && (
                                    <span className="text-gray-500 font-medium truncate max-w-[180px] sm:max-w-xs">💬 {tx.description}</span>
                                  )}
                                </div>
                              </div>
                            </div>

                            {/* Right block (Amount and Actions) */}
                            <div className="flex items-center justify-between sm:justify-end gap-3 sm:flex-col sm:items-end pt-1 sm:pt-0 border-t sm:border-t-0 border-gray-100/60">
                              <div className="flex items-center gap-2 ml-auto sm:ml-0">
                                {tx.attachmentUrl && (
                                  <button
                                    onClick={() => setSelectedAttachmentUrl(tx.attachmentUrl!)}
                                    className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg transition-colors cursor-pointer"
                                    title={t('transactions.view_receipt')}
                                  >
                                    <Paperclip size={16} />
                                  </button>
                                )}
                                <span className={`text-sm font-black tabular-nums text-right ${tx.type === 'pemasukan' ? 'text-emerald-700' : tx.type === 'transfer' ? 'text-blue-600' : 'text-red-600'}`}>
                                  {tx.type === 'pemasukan' ? '+' : tx.type === 'transfer' ? '⇄' : '-'} {formatIDR(tx.amount)}
                                </span>
                              </div>
                              
                              {/* Actions */}
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  onClick={() => onEdit(tx)}
                                  className="p-2 rounded-lg text-slate-300 hover:text-indigo-600 hover:bg-indigo-50 transition-colors cursor-pointer"
                                  title={t('transactions.edit_transaction')}
                                >
                                  <Edit2 size={16} />
                                </button>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const targetBtn = e.currentTarget as HTMLElement;
                                    const isLastInGroup = dayTransactions.length === 1;
                                    setTransactionToDelete({ id: tx.id, targetBtn, isLastInGroup });
                                  }}
                                  className="p-2 rounded-lg text-slate-300 hover:text-red-500 hover:bg-red-50 transition-colors cursor-pointer"
                                  title={t('transactions.delete_transaction')}
                                >
                                  <Trash2 size={16} />
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      }
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Lightbox Modal for Receipt Attachment Viewer */}
      <AnimatePresence>
        {selectedAttachmentUrl && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
            onClick={() => setSelectedAttachmentUrl(null)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              transition={{ type: "spring", damping: 25, stiffness: 350 }}
              className="relative max-w-4xl w-full bg-slate-900 rounded-2xl overflow-hidden shadow-2xl border border-slate-800"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="flex items-center justify-between px-6 py-4 bg-slate-950 border-b border-slate-800">
                <span className="text-sm font-bold text-slate-200 flex items-center gap-2">
                  🧾 {t('transactions.receipt_proof')}
                </span>
                <div className="flex items-center gap-2">
                  <a
                    href={selectedAttachmentUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
                    title={t('transactions.open_new_tab')}
                  >
                    <Download size={18} />
                  </a>
                  <button
                    onClick={() => setSelectedAttachmentUrl(null)}
                    className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                    title={t('transactions.close')}
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>

              {/* Image body */}
              <div className="p-6 flex items-center justify-center bg-slate-900 max-h-[75vh] overflow-auto">
                <img
                  src={selectedAttachmentUrl}
                  alt="Struk Transaksi"
                  referrerPolicy="no-referrer"
                  className="max-h-[65vh] max-w-full rounded-lg object-contain shadow-md border border-slate-800"
                />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Transaction Delete Modal */}
      <AnimatePresence>
        {transactionToDelete && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-3xl p-6 w-full max-w-sm shadow-2xl"
            >
              <div className="flex items-center gap-3 mb-4 text-red-600">
                <AlertTriangle size={24} />
                <h3 className="font-bold text-lg text-slate-900">{t('confirm.delete.title')}</h3>
              </div>
              <p className="text-slate-600 text-sm mb-6">
                {t('transactions.delete_modal_desc')}
              </p>
              <div className="flex justify-end gap-3">
                <button 
                  onClick={() => setTransactionToDelete(null)}
                  className="px-4 py-2 font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                >
                  {t('transactions.cancel')}
                </button>
                <button 
                  onClick={() => {
                    const { targetBtn, isLastInGroup, id } = transactionToDelete;
                    setTransactionToDelete(null);
                    animateAndDelete(targetBtn, isLastInGroup, async () => {
                      setLocalTransactions(prev => prev.filter(t => String(t.id) !== String(id)));
                      await onDelete(id);
                    });
                  }}
                  className="px-4 py-2 bg-red-600 text-white font-bold rounded-xl hover:bg-red-700 transition-colors flex items-center justify-center cursor-pointer"
                >
                  {t('transactions.yes_delete')}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
