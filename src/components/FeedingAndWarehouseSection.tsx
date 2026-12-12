import React, { useMemo, useState } from 'react';
import { Check, ChevronDown, PackagePlus, Pencil, Scale, Trash2, Utensils } from 'lucide-react';
import {
  COOP_TYPE_META,
  Coop,
  FEED_DEFAULTS,
  FEEDING_STANDARDS,
  FeedAgeGroup,
  FeedSession,
  FeedStock,
  FeedType,
  FeedingLog,
} from '../types/farm';
import {
  FeedStockForecast,
  extractReadableError,
  formatRupiah,
  getIndukanFeedingRecommendation,
  getTodayISO,
} from '../utils/farmCalculations';

interface FeedingAndWarehouseSectionProps {
  coops: Coop[];
  feedingLogs: FeedingLog[];
  feedStocks: FeedStock[];
  forecasts: FeedStockForecast[];
  onLogFeedings: (
    entries: {
      date: string;
      session: FeedSession;
      coopId: string;
      ageGroup: FeedAgeGroup;
      feedType: FeedType;
      gramsUsed: number;
      containerNote: string;
      notes: string;
    }[]
  ) => Promise<void>;
  onUpdateFeedingLog: (input: {
    oldLog: FeedingLog;
    date: string;
    session: FeedSession;
    coopId: string;
    ageGroup: FeedAgeGroup;
    feedType: FeedType;
    gramsUsed: number;
    containerNote: string;
    notes: string;
  }) => Promise<void>;
  onDeleteFeedingLog: (log: FeedingLog) => Promise<void>;
  onRestockFeed: (input: {
    feedType: FeedType;
    addKg: number;
    unitPricePerKg: number;
    bagWeightKg: number;
    bagPrice: number;
    date: string;
    recordExpense: boolean;
    notes?: string;
  }) => Promise<void>;
  onCorrectFeedStock: (input: {
    feedType: FeedType;
    actualStockKg: number;
    unitPricePerKg?: number;
  }) => Promise<void>;
}

export const FeedingAndWarehouseSection: React.FC<FeedingAndWarehouseSectionProps> = ({
  coops,
  feedingLogs,
  feedStocks,
  forecasts,
  onLogFeedings,
  onUpdateFeedingLog,
  onDeleteFeedingLog,
  onRestockFeed,
  onCorrectFeedStock,
}) => {
  const today = getTodayISO();

  // Feeding log state
  const [feedDate, setFeedDate] = useState(today);
  const [session, setSession] = useState<FeedSession>('Pagi');
  const [coopId, setCoopId] = useState('');
  const [ageGroup, setAgeGroup] = useState<FeedAgeGroup>('0-21');
  const [primaryFeed, setPrimaryFeed] = useState<FeedType>('New Hope 811');
  const [primaryGrams, setPrimaryGrams] = useState('150');
  const [primaryContainer, setPrimaryContainer] = useState('1 cepuk kecil (150 g)');
  const [useComboDedak, setUseComboDedak] = useState(false);
  const [dedakGrams, setDedakGrams] = useState('600');
  const [dedakContainer, setDedakContainer] = useState('1 ember sedang (600 g)');
  const [useComboCorn, setUseComboCorn] = useState(false);
  const [cornGrams, setCornGrams] = useState('300');
  const [cornContainer, setCornContainer] = useState('1 takaran jagung giling (300 g)');
  const [feedNotes, setFeedNotes] = useState('');
  const [feedError, setFeedError] = useState<string | null>(null);
  const [feedSuccess, setFeedSuccess] = useState<string | null>(null);

  // History filter
  const [historyDateFilter, setHistoryDateFilter] = useState('');
  const [historyCoopFilter, setHistoryCoopFilter] = useState('ALL');

  // Restock state
  const [restockType, setRestockType] = useState<FeedType>('New Hope 811');
  const [restockMode, setRestockMode] = useState<'kg' | 'sak'>('sak');
  const [restockQty, setRestockQty] = useState('1');
  const [restockPrice, setRestockPrice] = useState('485000');
  const [restockDate, setRestockDate] = useState(today);
  const [restockExpense, setRestockExpense] = useState(true);
  const [restockNote, setRestockNote] = useState('');
  const [restockError, setRestockError] = useState<string | null>(null);
  const [restockSuccess, setRestockSuccess] = useState<string | null>(null);

  // Quick Simple & Flexible Input State
  const [quickDocCoopId, setQuickDocCoopId] = useState('');
  const [quickDocFeed, setQuickDocFeed] = useState<FeedType>('New Hope 811');
  const [quickDocGrams, setQuickDocGrams] = useState('150');
  const [quickDocMixEnabled, setQuickDocMixEnabled] = useState(false);
  const [quickDocMixFeed, setQuickDocMixFeed] = useState<FeedType>('Dedak Padi');
  const [quickDocMixGrams, setQuickDocMixGrams] = useState('50');

  const [quickGrowCoopId, setQuickGrowCoopId] = useState('');
  const [quickGrowFeed, setQuickGrowFeed] = useState<FeedType>('New Hope 811');
  const [quickGrowGrams, setQuickGrowGrams] = useState('220');
  const [quickGrowMixEnabled, setQuickGrowMixEnabled] = useState(false);
  const [quickGrowMixFeed, setQuickGrowMixFeed] = useState<FeedType>('Dedak Padi');
  const [quickGrowMixGrams, setQuickGrowMixGrams] = useState('150');

  const [quickFinisherCoopId, setQuickFinisherCoopId] = useState('');
  const [quickFinisherNh623Grams, setQuickFinisherNh623Grams] = useState('645');
  const [quickFinisherDedakGrams, setQuickFinisherDedakGrams] = useState('600');
  const [quickFinisherCornEnabled, setQuickFinisherCornEnabled] = useState(true);
  const [quickFinisherCornGrams, setQuickFinisherCornGrams] = useState('300');
  const [showCustomForm, setShowCustomForm] = useState(false);

  // Stock Correction & Feeding History Edit/Delete Modals
  const [correctStockTarget, setCorrectStockTarget] = useState<FeedStockForecast | null>(null);
  const [correctKg, setCorrectKg] = useState('0');
  const [correctPrice, setCorrectPrice] = useState('0');
  const [correctError, setCorrectError] = useState<string | null>(null);

  const [editLogTarget, setEditLogTarget] = useState<FeedingLog | null>(null);
  const [editLogDate, setEditLogDate] = useState(today);
  const [editLogSession, setEditLogSession] = useState<FeedSession>('Pagi');
  const [editLogCoopId, setEditLogCoopId] = useState('');
  const [editLogAgeGroup, setEditLogAgeGroup] = useState<FeedAgeGroup>('0-21');
  const [editLogFeedType, setEditLogFeedType] = useState<FeedType>('New Hope 811');
  const [editLogGrams, setEditLogGrams] = useState('150');
  const [editLogContainer, setEditLogContainer] = useState('');
  const [editLogNotes, setEditLogNotes] = useState('');
  const [editLogError, setEditLogError] = useState<string | null>(null);

  const [deleteLogTarget, setDeleteLogTarget] = useState<FeedingLog | null>(null);
  const [deleteLogError, setDeleteLogError] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);

  const docCoops = useMemo(() => coops.filter((c) => c.type === 'DOC'), [coops]);
  const growCoops = useMemo(() => {
    const pembesaran = coops.filter((c) => c.type === 'PEMBESARAN');
    if (pembesaran.length > 0) {
      return [...pembesaran, ...coops.filter((c) => c.type === 'UMBARAN')];
    }
    return coops.filter((c) => c.type === 'UMBARAN');
  }, [coops]);
  const finisherCoops = useMemo(
    () => coops.filter((c) => c.type === 'UMBARAN' || c.type === 'PANEN'),
    [coops]
  );
  const indukanCoops = useMemo(() => coops.filter((c) => c.type === 'INDUKAN'), [coops]);

  const effectiveQuickDocCoopId = quickDocCoopId || docCoops[0]?.id || coops[0]?.id || '';
  const effectiveQuickGrowCoopId = quickGrowCoopId || growCoops[0]?.id || coops[0]?.id || '';
  const effectiveQuickFinisherCoopId =
    quickFinisherCoopId || finisherCoops[0]?.id || coops[0]?.id || '';
  const effectiveIndukanCoopId = indukanCoops[0]?.id || coops[0]?.id || '';

  const indukanRec = useMemo(
    () => getIndukanFeedingRecommendation(feedStocks),
    [feedStocks]
  );

  const selectedCoopId = coopId || coops[0]?.id || '';

  const applyStandardPreset = (group: FeedAgeGroup, multiplier = 1) => {
    setAgeGroup(group);
    if (group === '0-21') {
      setPrimaryFeed('New Hope 811');
      setPrimaryGrams('150');
      setPrimaryContainer('1 cepuk kecil (150 g)');
      setUseComboDedak(false);
      setUseComboCorn(false);
    } else if (group === '21-45') {
      setPrimaryFeed('New Hope 811');
      setPrimaryGrams(String(220 * multiplier));
      setPrimaryContainer(`${multiplier} cepuk sedang (${220 * multiplier} g)`);
      setUseComboDedak(false);
      setUseComboCorn(false);
    } else if (group === '46-90') {
      setPrimaryFeed('New Hope 623');
      setPrimaryGrams('645');
      setPrimaryContainer('1 ember kecil (645 g)');
      setUseComboDedak(true);
      setDedakGrams('600');
      setDedakContainer('1 ember sedang (600 g)');
      setUseComboCorn(true);
      setCornGrams('300');
      setCornContainer('1 takaran jagung giling (300 g)');
    } else if (group === 'Indukan') {
      setPrimaryFeed('New Hope 623');
      setPrimaryGrams('1290');
      setPrimaryContainer('2 ember kecil (645 g × 2)');
      setUseComboDedak(true);
      setDedakGrams('1200');
      setDedakContainer('2 ember sedang (600 g × 2)');
      setUseComboCorn(false);
    }
    setShowCustomForm(true);
  };

  const handleQuickFeedAction = async (group: FeedAgeGroup) => {
    setFeedError(null);
    setFeedSuccess(null);

    let targetCoopId = '';
    const entries: {
      date: string;
      session: FeedSession;
      coopId: string;
      ageGroup: FeedAgeGroup;
      feedType: FeedType;
      gramsUsed: number;
      containerNote: string;
      notes: string;
    }[] = [];

    if (group === '0-21') {
      targetCoopId = effectiveQuickDocCoopId;
      if (!targetCoopId) {
        setFeedError('Tambahkan minimal 1 Kandang DOC terlebih dahulu.');
        return;
      }
      const g1 = Number(quickDocGrams);
      if (!Number.isFinite(g1) || g1 <= 0) {
        setFeedError('Takaran gram pakan DOC harus lebih dari 0.');
        return;
      }
      const containerLabel =
        quickDocFeed === 'New Hope 811' && g1 === 150
          ? '1 cepuk kecil (150 g)'
          : `Takaran fleksibel DOC (${g1} g)`;
      entries.push({
        date: feedDate,
        session,
        coopId: targetCoopId,
        ageGroup: '0-21',
        feedType: quickDocFeed,
        gramsUsed: g1,
        containerNote: containerLabel,
        notes: 'Pakan fleksibel DOC 0-21 hari',
      });
      if (quickDocMixEnabled) {
        const g2 = Number(quickDocMixGrams);
        if (!Number.isFinite(g2) || g2 <= 0) {
          setFeedError('Takaran gram campuran DOC harus lebih dari 0.');
          return;
        }
        entries.push({
          date: feedDate,
          session,
          coopId: targetCoopId,
          ageGroup: '0-21',
          feedType: quickDocMixFeed,
          gramsUsed: g2,
          containerNote: `Campuran DOC (${g2} g)`,
          notes: 'Pakan campuran fleksibel DOC 0-21 hari',
        });
      }
    } else if (group === '21-45') {
      targetCoopId = effectiveQuickGrowCoopId;
      if (!targetCoopId) {
        setFeedError('Tambahkan kandang pembesaran/umbaran terlebih dahulu.');
        return;
      }
      const g1 = Number(quickGrowGrams);
      if (!Number.isFinite(g1) || g1 <= 0) {
        setFeedError('Takaran gram pakan Pembesaran harus lebih dari 0.');
        return;
      }
      const containerLabel =
        quickGrowFeed === 'New Hope 811' && (g1 === 220 || g1 === 440)
          ? `${g1 / 220} cepuk sedang (${g1} g)`
          : `Takaran fleksibel Pembesaran (${g1} g)`;
      entries.push({
        date: feedDate,
        session,
        coopId: targetCoopId,
        ageGroup: '21-45',
        feedType: quickGrowFeed,
        gramsUsed: g1,
        containerNote: containerLabel,
        notes: 'Pakan fleksibel Pembesaran 21-45 hari',
      });
      if (quickGrowMixEnabled) {
        const g2 = Number(quickGrowMixGrams);
        if (!Number.isFinite(g2) || g2 <= 0) {
          setFeedError('Takaran gram campuran Pembesaran harus lebih dari 0.');
          return;
        }
        entries.push({
          date: feedDate,
          session,
          coopId: targetCoopId,
          ageGroup: '21-45',
          feedType: quickGrowMixFeed,
          gramsUsed: g2,
          containerNote: `Campuran Pembesaran (${g2} g)`,
          notes: 'Pakan campuran fleksibel Pembesaran 21-45 hari',
        });
      }
    } else if (group === '46-90') {
      targetCoopId = effectiveQuickFinisherCoopId;
      if (!targetCoopId) {
        setFeedError('Tambahkan kandang umbaran/panen terlebih dahulu.');
        return;
      }
      const gNh = Number(quickFinisherNh623Grams) || 0;
      const gDedak = Number(quickFinisherDedakGrams) || 0;
      const gCorn = quickFinisherCornEnabled ? Number(quickFinisherCornGrams) || 0 : 0;
      if (gNh < 0 || gDedak < 0 || gCorn < 0 || gNh + gDedak + gCorn <= 0) {
        setFeedError('Minimal salah satu takaran pakan usia 46–90 hari harus lebih dari 0 g.');
        return;
      }
      if (gNh > 0) {
        entries.push({
          date: feedDate,
          session,
          coopId: targetCoopId,
          ageGroup: '46-90',
          feedType: 'New Hope 623',
          gramsUsed: gNh,
          containerNote:
            gNh === 645 ? '1 ember kecil (645 g)' : `Takaran NH 623 (${gNh} g)`,
          notes: 'Pakan 46-90 hari',
        });
      }
      if (gDedak > 0) {
        entries.push({
          date: feedDate,
          session,
          coopId: targetCoopId,
          ageGroup: '46-90',
          feedType: 'Dedak Padi',
          gramsUsed: gDedak,
          containerNote:
            gDedak === 600 ? '1 ember sedang (600 g)' : `Takaran Dedak (${gDedak} g)`,
          notes: 'Pakan 46-90 hari',
        });
      }
      if (gCorn > 0) {
        entries.push({
          date: feedDate,
          session,
          coopId: targetCoopId,
          ageGroup: '46-90',
          feedType: 'Jagung Giling',
          gramsUsed: gCorn,
          containerNote: `Campuran Jagung Giling (${gCorn} g)`,
          notes: 'Tambahan jagung giling usia 46-90 hari',
        });
      }
    } else if (group === 'Indukan') {
      targetCoopId = effectiveIndukanCoopId;
      if (!targetCoopId) {
        setFeedError('Tambahkan Kandang Indukan terlebih dahulu.');
        return;
      }
      const modeNote = indukanRec.isStockTight
        ? 'Seluruh koloni indukan (mode hemat 1x/hari)'
        : 'Seluruh koloni indukan (2x/hari)';
      entries.push(
        {
          date: feedDate,
          session,
          coopId: targetCoopId,
          ageGroup: 'Indukan',
          feedType: 'New Hope 623',
          gramsUsed: 1290,
          containerNote: '2 ember kecil (645 g × 2)',
          notes: modeNote,
        },
        {
          date: feedDate,
          session,
          coopId: targetCoopId,
          ageGroup: 'Indukan',
          feedType: 'Dedak Padi',
          gramsUsed: 1200,
          containerNote: '2 ember sedang (600 g × 2)',
          notes: modeNote,
        }
      );
    }

    const targetCoopName = coops.find((c) => c.id === targetCoopId)?.name ?? 'Kandang';
    setBusy(true);
    try {
      await onLogFeedings(entries);
      const summary = entries.map((e) => `${e.feedType} ${e.gramsUsed} g`).join(' + ');
      setFeedSuccess(
        `Tercatat (${session}, ${feedDate}) untuk ${
          group === 'Indukan' ? 'Seluruh Koloni Indukan' : targetCoopName
        }: ${summary}.`
      );
    } catch (err) {
      setFeedError(extractReadableError(err, 'Gagal mencatat pemberian pakan.'));
    } finally {
      setBusy(false);
    }
  };

  const handleFeedSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedError(null);
    setFeedSuccess(null);
    if (!selectedCoopId) {
      setFeedError('Tambahkan minimal 1 kandang terlebih dahulu.');
      return;
    }
    const g1 = Number(primaryGrams);
    if (!Number.isFinite(g1) || g1 <= 0) {
      setFeedError('Takaran gram pakan harus lebih dari 0.');
      return;
    }

    const entries: {
      date: string;
      session: FeedSession;
      coopId: string;
      ageGroup: FeedAgeGroup;
      feedType: FeedType;
      gramsUsed: number;
      containerNote: string;
      notes: string;
    }[] = [
      {
        date: feedDate,
        session,
        coopId: selectedCoopId,
        ageGroup,
        feedType: primaryFeed,
        gramsUsed: g1,
        containerNote: primaryContainer,
        notes: feedNotes,
      },
    ];

    if (useComboDedak) {
      const g2 = Number(dedakGrams);
      if (Number.isFinite(g2) && g2 > 0) {
        entries.push({
          date: feedDate,
          session,
          coopId: selectedCoopId,
          ageGroup,
          feedType: 'Dedak Padi',
          gramsUsed: g2,
          containerNote: dedakContainer,
          notes: feedNotes,
        });
      }
    }

    if (useComboCorn) {
      const g3 = Number(cornGrams);
      if (Number.isFinite(g3) && g3 > 0) {
        entries.push({
          date: feedDate,
          session,
          coopId: selectedCoopId,
          ageGroup,
          feedType: 'Jagung Giling',
          gramsUsed: g3,
          containerNote: cornContainer,
          notes: feedNotes,
        });
      }
    }

    setBusy(true);
    try {
      await onLogFeedings(entries);
      setFeedSuccess('Pemberian pakan tercatat & stok gudang otomatis diperbarui.');
      setFeedNotes('');
    } catch (err) {
      setFeedError(extractReadableError(err, 'Gagal mencatat pemberian pakan.'));
    } finally {
      setBusy(false);
    }
  };

  const handleSelectRestockType = (ftype: FeedType) => {
    setRestockType(ftype);
    const def = FEED_DEFAULTS[ftype];
    if (def.bagWeightKg === 50) {
      setRestockMode('sak');
      setRestockQty('1');
      setRestockPrice(String(def.bagPrice));
    } else {
      setRestockMode('kg');
      setRestockQty('25');
      setRestockPrice(String(def.unitPricePerKg));
    }
  };

  const handleRestockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRestockError(null);
    setRestockSuccess(null);
    const qty = Math.max(0, Number(restockQty) || 0);
    const priceInput = Math.max(0, Number(restockPrice) || 0);
    if (qty <= 0) {
      setRestockError('Jumlah pembelian pakan harus lebih dari 0.');
      return;
    }

    const addKg = restockMode === 'sak' ? qty * 50 : qty;
    const unitPricePerKg =
      restockMode === 'sak' ? Math.round(priceInput / 50) : priceInput;
    const bagWeightKg = restockMode === 'sak' ? 50 : 1;
    const bagPrice = priceInput;

    setBusy(true);
    try {
      await onRestockFeed({
        feedType: restockType,
        addKg,
        unitPricePerKg,
        bagWeightKg,
        bagPrice,
        date: restockDate,
        recordExpense: restockExpense,
        notes: restockNote,
      });
      setRestockNote('');
      setRestockSuccess(`Stok ${restockType} berhasil ditambah ${addKg} kg.`);
    } catch (err) {
      setRestockError(extractReadableError(err, 'Gagal menyimpan restok pakan.'));
    } finally {
      setBusy(false);
    }
  };

  const openCorrectStockModal = (forecast: FeedStockForecast) => {
    setCorrectError(null);
    setCorrectStockTarget(forecast);
    setCorrectKg(String(forecast.stockKg));
    const stockObj = feedStocks.find((s) => s.feedType === forecast.feedType);
    setCorrectPrice(String(stockObj?.unitPricePerKg ?? FEED_DEFAULTS[forecast.feedType].unitPricePerKg));
  };

  const handleCorrectStockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctStockTarget) return;
    setCorrectError(null);
    const parsedKg = Number(correctKg);
    const parsedPrice = Number(correctPrice);
    if (!Number.isFinite(parsedKg) || parsedKg < 0) {
      setCorrectError('Stok fisik aktual harus bernilai 0 atau lebih.');
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setCorrectError('Harga per kg tidak valid.');
      return;
    }
    setBusy(true);
    try {
      await onCorrectFeedStock({
        feedType: correctStockTarget.feedType,
        actualStockKg: parsedKg,
        unitPricePerKg: parsedPrice,
      });
      setRestockSuccess(
        `Stok ${correctStockTarget.feedType} dikoreksi menjadi ${parsedKg.toFixed(2)} kg.`
      );
      setCorrectStockTarget(null);
    } catch (err) {
      setCorrectError(extractReadableError(err, 'Gagal mengoreksi stok gudang.'));
    } finally {
      setBusy(false);
    }
  };

  const openEditLogModal = (log: FeedingLog) => {
    setEditLogError(null);
    setEditLogTarget(log);
    setEditLogDate(log.date);
    setEditLogSession(log.session);
    setEditLogCoopId(log.coopId);
    setEditLogAgeGroup(log.ageGroup);
    setEditLogFeedType(log.feedType);
    setEditLogGrams(String(log.gramsUsed));
    setEditLogContainer(log.containerNote);
    setEditLogNotes(log.notes);
  };

  const handleEditLogSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editLogTarget) return;
    setEditLogError(null);
    const g = Number(editLogGrams);
    if (!Number.isFinite(g) || g <= 0) {
      setEditLogError('Takaran gram pakan harus lebih dari 0.');
      return;
    }
    if (!editLogCoopId) {
      setEditLogError('Pilih kandang terlebih dahulu.');
      return;
    }
    setBusy(true);
    try {
      await onUpdateFeedingLog({
        oldLog: editLogTarget,
        date: editLogDate,
        session: editLogSession,
        coopId: editLogCoopId,
        ageGroup: editLogAgeGroup,
        feedType: editLogFeedType,
        gramsUsed: g,
        containerNote: editLogContainer,
        notes: editLogNotes,
      });
      setFeedSuccess(
        `Riwayat pakan ${editLogDate} (${editLogFeedType} ${g} g) diperbarui. Stok & HPP ayam otomatis dihitung ulang.`
      );
      setEditLogTarget(null);
    } catch (err) {
      setEditLogError(extractReadableError(err, 'Gagal memperbarui riwayat pakan.'));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteLog = async () => {
    if (!deleteLogTarget) return;
    setDeleteLogError(null);
    setBusy(true);
    try {
      await onDeleteFeedingLog(deleteLogTarget);
      setFeedSuccess(
        `Riwayat pakan ${deleteLogTarget.date} (${deleteLogTarget.feedType} ${deleteLogTarget.gramsUsed} g) dihapus. Stok & HPP ayam dihitung ulang.`
      );
      setDeleteLogTarget(null);
    } catch (err) {
      setDeleteLogError(extractReadableError(err, 'Gagal menghapus riwayat pakan.'));
    } finally {
      setBusy(false);
    }
  };

  const filteredLogs = useMemo(() => {
    return feedingLogs
      .filter((l) => {
        if (historyDateFilter && l.date !== historyDateFilter) return false;
        if (historyCoopFilter !== 'ALL' && l.coopId !== historyCoopFilter) return false;
        return true;
      })
      .sort((a, b) => (a.date < b.date ? 1 : -1));
  }, [feedingLogs, historyDateFilter, historyCoopFilter]);

  return (
    <div className="space-y-8">
      {/* 1. Menu Simpel Pemberian Pakan Pagi / Sore */}
      <section className="space-y-4">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-stone-900">
              Menu Simpel Pemberian Pakan
            </h2>
            <p className="text-xs text-stone-500 mt-0.5">
              Pilih tanggal dan sesi (Pagi / Sore), lalu klik langsung tombol standar untuk mencatat
              pemberian pakan &amp; memotong stok gudang otomatis.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 bg-white border border-stone-200 rounded-xl px-3 py-2">
            <input
              type="date"
              aria-label="Tanggal pemberian pakan cepat"
              value={feedDate}
              onChange={(e) => setFeedDate(e.target.value)}
              className="px-2 py-1 text-xs border border-stone-300 rounded-md font-mono-tabular bg-white"
            />
            <div className="inline-flex rounded-lg border border-stone-300 overflow-hidden text-xs font-medium">
              <button
                type="button"
                onClick={() => setSession('Pagi')}
                className={`px-3 py-1.5 transition-colors ${
                  session === 'Pagi'
                    ? 'bg-emerald-700 text-white'
                    : 'bg-white text-stone-700 hover:bg-stone-50'
                }`}
              >
                Sesi Pagi
              </button>
              <button
                type="button"
                onClick={() => setSession('Sore')}
                className={`px-3 py-1.5 transition-colors ${
                  session === 'Sore'
                    ? 'bg-emerald-700 text-white'
                    : 'bg-white text-stone-700 hover:bg-stone-50'
                }`}
              >
                Sesi Sore
              </button>
            </div>
          </div>
        </div>

        {feedError && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
            {feedError}
          </div>
        )}
        {feedSuccess && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-1.5">
            <Check className="w-4 h-4 shrink-0" />
            {feedSuccess}
          </div>
        )}

        {/* 4 Kartu Input (DOC & Pembesaran Fleksibel, 46-90 & Indukan Standar) */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {/* 1. Anakan DOC 0-21 Hari (Fleksibel) */}
          <div className="bg-white border border-stone-200 rounded-xl p-4 flex flex-col justify-between gap-3">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-stone-900">1. Anakan DOC 0–21 Hari</div>
                <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                  Fleksibel
                </span>
              </div>
              <div className="text-[11px] text-stone-500">
                Acuan: NH 811 · 150 g (1 cepuk kecil), 2x/hari
              </div>
              <div>
                <label htmlFor="qk-doc" className="block text-[11px] font-medium text-stone-600 mb-0.5">
                  Kandang DOC
                </label>
                <select
                  id="qk-doc"
                  value={effectiveQuickDocCoopId}
                  onChange={(e) => setQuickDocCoopId(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs border border-stone-300 rounded-lg bg-white"
                >
                  {coops.length === 0 ? (
                    <option value="">-- Belum ada kandang --</option>
                  ) : (
                    (docCoops.length > 0 ? docCoops : coops).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <div>
                  <label htmlFor="qk-doc-feed" className="block text-[11px] font-medium text-stone-600 mb-0.5">
                    Jenis Pakan
                  </label>
                  <select
                    id="qk-doc-feed"
                    value={quickDocFeed}
                    onChange={(e) => setQuickDocFeed(e.target.value as FeedType)}
                    className="w-full px-2 py-1.5 text-xs border border-stone-300 rounded-lg bg-white"
                  >
                    <option value="New Hope 811">New Hope 811</option>
                    <option value="New Hope 623">New Hope 623</option>
                    <option value="Dedak Padi">Dedak Padi</option>
                    <option value="Jagung Giling">Jagung Giling</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="qk-doc-grams" className="block text-[11px] font-medium text-stone-600 mb-0.5">
                    Takaran (gram)
                  </label>
                  <input
                    id="qk-doc-grams"
                    type="number"
                    min={1}
                    step="any"
                    value={quickDocGrams}
                    onChange={(e) => setQuickDocGrams(e.target.value)}
                    className="w-full px-2 py-1.5 text-xs border border-stone-300 rounded-lg font-mono-tabular bg-white"
                  />
                </div>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {[100, 150, 200, 300].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setQuickDocGrams(String(preset))}
                    className={`py-1 text-[10px] rounded border font-medium font-mono-tabular ${
                      Number(quickDocGrams) === preset
                        ? 'bg-stone-900 text-white border-stone-900'
                        : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-50'
                    }`}
                  >
                    {preset}g
                  </button>
                ))}
              </div>
              <label className="inline-flex items-center gap-1.5 text-[11px] text-stone-700 cursor-pointer pt-0.5">
                <input
                  type="checkbox"
                  checked={quickDocMixEnabled}
                  onChange={(e) => setQuickDocMixEnabled(e.target.checked)}
                  className="rounded border-stone-300 text-emerald-700 focus:ring-emerald-700"
                />
                Campur pakan kedua
              </label>
              {quickDocMixEnabled && (
                <div className="grid grid-cols-2 gap-1.5 p-2 bg-stone-50 border border-stone-200 rounded-lg">
                  <select
                    aria-label="Jenis pakan campuran DOC"
                    value={quickDocMixFeed}
                    onChange={(e) => setQuickDocMixFeed(e.target.value as FeedType)}
                    className="w-full px-1.5 py-1 text-[11px] border border-stone-300 rounded bg-white"
                  >
                    <option value="Dedak Padi">Dedak Padi</option>
                    <option value="Jagung Giling">Jagung Giling</option>
                    <option value="New Hope 811">New Hope 811</option>
                    <option value="New Hope 623">New Hope 623</option>
                  </select>
                  <input
                    type="number"
                    aria-label="Takaran gram campuran DOC"
                    min={1}
                    step="any"
                    value={quickDocMixGrams}
                    onChange={(e) => setQuickDocMixGrams(e.target.value)}
                    placeholder="gram"
                    className="w-full px-1.5 py-1 text-[11px] border border-stone-300 rounded bg-white font-mono-tabular"
                  />
                </div>
              )}
            </div>
            <button
              type="button"
              disabled={busy || coops.length === 0}
              onClick={() => handleQuickFeedAction('0-21')}
              className="w-full py-2 px-3 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium rounded-lg transition-colors disabled:opacity-40"
            >
              Catat {session} ({Number(quickDocGrams) || 0} g
              {quickDocMixEnabled && Number(quickDocMixGrams) > 0
                ? ` + ${Number(quickDocMixGrams)} g`
                : ''}
              )
            </button>
          </div>

          {/* 2. Pembesaran 21-45 Hari (Fleksibel) */}
          <div className="bg-white border border-stone-200 rounded-xl p-4 flex flex-col justify-between gap-3">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-stone-900">2. Pembesaran 21–45 Hari</div>
                <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                  Fleksibel
                </span>
              </div>
              <div className="text-[11px] text-stone-500">
                Acuan: NH 811 · 220–440 g (1–2 cepuk sedang), 2x/hari
              </div>
              <div>
                <label htmlFor="qk-grow" className="block text-[11px] font-medium text-stone-600 mb-0.5">
                  Kandang Pembesaran
                </label>
                <select
                  id="qk-grow"
                  aria-label="Pilih Kandang Anakan 21-45 Hari"
                  value={effectiveQuickGrowCoopId}
                  onChange={(e) => setQuickGrowCoopId(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs border border-stone-300 rounded-lg bg-white"
                >
                  {coops.length === 0 ? (
                    <option value="">-- Belum ada kandang --</option>
                  ) : (
                    (growCoops.length > 0 ? growCoops : coops).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <div>
                  <label htmlFor="qk-grow-feed" className="block text-[11px] font-medium text-stone-600 mb-0.5">
                    Jenis Pakan
                  </label>
                  <select
                    id="qk-grow-feed"
                    value={quickGrowFeed}
                    onChange={(e) => setQuickGrowFeed(e.target.value as FeedType)}
                    className="w-full px-2 py-1.5 text-xs border border-stone-300 rounded-lg bg-white"
                  >
                    <option value="New Hope 811">New Hope 811</option>
                    <option value="New Hope 623">New Hope 623</option>
                    <option value="Dedak Padi">Dedak Padi</option>
                    <option value="Jagung Giling">Jagung Giling</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="qk-grow-grams" className="block text-[11px] font-medium text-stone-600 mb-0.5">
                    Takaran (gram)
                  </label>
                  <input
                    id="qk-grow-grams"
                    type="number"
                    min={1}
                    step="any"
                    value={quickGrowGrams}
                    onChange={(e) => setQuickGrowGrams(e.target.value)}
                    className="w-full px-2 py-1.5 text-xs border border-stone-300 rounded-lg font-mono-tabular bg-white"
                  />
                </div>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {[
                  { g: 220, label: '220g' },
                  { g: 440, label: '440g' },
                  { g: 300, label: '300g' },
                  { g: 600, label: '600g' },
                ].map((preset) => (
                  <button
                    key={preset.g}
                    type="button"
                    onClick={() => setQuickGrowGrams(String(preset.g))}
                    className={`py-1 text-[10px] rounded border font-medium font-mono-tabular ${
                      Number(quickGrowGrams) === preset.g
                        ? 'bg-stone-900 text-white border-stone-900'
                        : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-50'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <label className="inline-flex items-center gap-1.5 text-[11px] text-stone-700 cursor-pointer pt-0.5">
                <input
                  type="checkbox"
                  checked={quickGrowMixEnabled}
                  onChange={(e) => setQuickGrowMixEnabled(e.target.checked)}
                  className="rounded border-stone-300 text-emerald-700 focus:ring-emerald-700"
                />
                Campur pakan kedua
              </label>
              {quickGrowMixEnabled && (
                <div className="grid grid-cols-2 gap-1.5 p-2 bg-stone-50 border border-stone-200 rounded-lg">
                  <select
                    aria-label="Jenis pakan campuran Pembesaran"
                    value={quickGrowMixFeed}
                    onChange={(e) => setQuickGrowMixFeed(e.target.value as FeedType)}
                    className="w-full px-1.5 py-1 text-[11px] border border-stone-300 rounded bg-white"
                  >
                    <option value="Dedak Padi">Dedak Padi</option>
                    <option value="Jagung Giling">Jagung Giling</option>
                    <option value="New Hope 623">New Hope 623</option>
                    <option value="New Hope 811">New Hope 811</option>
                  </select>
                  <input
                    type="number"
                    aria-label="Takaran gram campuran Pembesaran"
                    min={1}
                    step="any"
                    value={quickGrowMixGrams}
                    onChange={(e) => setQuickGrowMixGrams(e.target.value)}
                    placeholder="gram"
                    className="w-full px-1.5 py-1 text-[11px] border border-stone-300 rounded bg-white font-mono-tabular"
                  />
                </div>
              )}
            </div>
            <button
              type="button"
              disabled={busy || coops.length === 0}
              onClick={() => handleQuickFeedAction('21-45')}
              className="w-full py-2 px-3 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium rounded-lg transition-colors disabled:opacity-40"
            >
              Catat {session} ({Number(quickGrowGrams) || 0} g
              {quickGrowMixEnabled && Number(quickGrowMixGrams) > 0
                ? ` + ${Number(quickGrowMixGrams)} g`
                : ''}
              )
            </button>
          </div>

          {/* 3. Anakan 46-90 Hari (NH 623 + Dedak + Jagung Giling) */}
          <div className="bg-white border border-stone-200 rounded-xl p-4 flex flex-col justify-between gap-3">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-stone-900">3. Anakan 46–90 Hari</div>
                <span className="text-[11px] font-medium text-emerald-700">2x/hari</span>
              </div>
              <div className="text-[11px] text-stone-500">
                Acuan: NH 623 (645 g) + Dedak (600 g) + Jagung Giling
              </div>
              <div>
                <label htmlFor="qk-finisher" className="block text-[11px] font-medium text-stone-600 mb-0.5">
                  Kandang 46–90 Hari
                </label>
                <select
                  id="qk-finisher"
                  aria-label="Pilih Kandang Anakan 46-90 Hari"
                  value={effectiveQuickFinisherCoopId}
                  onChange={(e) => setQuickFinisherCoopId(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs border border-stone-300 rounded-lg bg-white"
                >
                  {coops.length === 0 ? (
                    <option value="">-- Belum ada kandang --</option>
                  ) : (
                    (finisherCoops.length > 0 ? finisherCoops : coops).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <div>
                  <label htmlFor="qk-fin-nh" className="block text-[11px] font-medium text-stone-600 mb-0.5">
                    NH 623 (gram)
                  </label>
                  <input
                    id="qk-fin-nh"
                    type="number"
                    min={0}
                    step="any"
                    value={quickFinisherNh623Grams}
                    onChange={(e) => setQuickFinisherNh623Grams(e.target.value)}
                    className="w-full px-2 py-1.5 text-xs border border-stone-300 rounded-lg font-mono-tabular bg-white"
                  />
                </div>
                <div>
                  <label htmlFor="qk-fin-dedak" className="block text-[11px] font-medium text-stone-600 mb-0.5">
                    Dedak Padi (gram)
                  </label>
                  <input
                    id="qk-fin-dedak"
                    type="number"
                    min={0}
                    step="any"
                    value={quickFinisherDedakGrams}
                    onChange={(e) => setQuickFinisherDedakGrams(e.target.value)}
                    className="w-full px-2 py-1.5 text-xs border border-stone-300 rounded-lg font-mono-tabular bg-white"
                  />
                </div>
              </div>
              <label className="inline-flex items-center gap-1.5 text-[11px] text-stone-700 cursor-pointer pt-0.5">
                <input
                  type="checkbox"
                  checked={quickFinisherCornEnabled}
                  onChange={(e) => setQuickFinisherCornEnabled(e.target.checked)}
                  className="rounded border-stone-300 text-emerald-700 focus:ring-emerald-700"
                />
                Tambah Jagung Giling
              </label>
              {quickFinisherCornEnabled && (
                <div className="p-2 bg-stone-50 border border-stone-200 rounded-lg space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="qk-fin-corn"
                      className="text-[11px] font-medium text-stone-700 whitespace-nowrap"
                    >
                      Jagung Giling (g)
                    </label>
                    <input
                      id="qk-fin-corn"
                      type="number"
                      aria-label="Takaran gram Jagung Giling 46-90 hari"
                      min={1}
                      step="any"
                      value={quickFinisherCornGrams}
                      onChange={(e) => setQuickFinisherCornGrams(e.target.value)}
                      className="w-24 px-2 py-1 text-xs border border-stone-300 rounded bg-white font-mono-tabular text-right"
                    />
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {[150, 300, 450, 600].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setQuickFinisherCornGrams(String(preset))}
                        className={`py-0.5 text-[10px] rounded border font-medium font-mono-tabular ${
                          Number(quickFinisherCornGrams) === preset
                            ? 'bg-stone-900 text-white border-stone-900'
                            : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-50'
                        }`}
                      >
                        {preset}g
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <button
              type="button"
              disabled={busy || coops.length === 0}
              onClick={() => handleQuickFeedAction('46-90')}
              className="w-full py-2 px-3 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium rounded-lg transition-colors disabled:opacity-40"
            >
              Catat {session} (
              {[
                Number(quickFinisherNh623Grams) > 0 ? `${Number(quickFinisherNh623Grams)}g` : null,
                Number(quickFinisherDedakGrams) > 0 ? `${Number(quickFinisherDedakGrams)}g` : null,
                quickFinisherCornEnabled && Number(quickFinisherCornGrams) > 0
                  ? `${Number(quickFinisherCornGrams)}g`
                  : null,
              ]
                .filter(Boolean)
                .join(' + ') || '0g'}
              )
            </button>
          </div>

          {/* 4. Seluruh Koloni Indukan (Takaran Tetap) */}
          <div className="bg-white border border-stone-200 rounded-xl p-4 flex flex-col justify-between gap-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-stone-900">4. Seluruh Koloni Indukan</div>
                <span className="text-[10px] font-semibold text-stone-700 bg-stone-100 border border-stone-200 px-1.5 py-0.5 rounded">
                  Takaran Tetap
                </span>
              </div>
              <div
                className={`text-[11px] font-semibold ${
                  indukanRec.isStockTight ? 'text-amber-700' : 'text-emerald-700'
                }`}
              >
                {indukanRec.isStockTight
                  ? 'Stok menipis · Saran 1x/hari (hemat pakan)'
                  : 'Stok memadai · Bisa 2x/hari'}
              </div>
              <div className="text-xs text-stone-600 pt-1 space-y-0.5">
                <div>
                  <span className="font-semibold text-stone-800">NH 623:</span> 645 g × 2 (1.290 g)
                </div>
                <div>
                  <span className="font-semibold text-stone-800">Dedak:</span> 600 g × 2 (1.200 g)
                </div>
              </div>
              <p className="text-[11px] text-stone-500 leading-snug pt-0.5">
                Takaran baku gabungan untuk semua {indukanCoops.length || 1} koloni indukan per
                pemberian.
              </p>
            </div>
            <button
              type="button"
              disabled={busy || coops.length === 0}
              onClick={() => handleQuickFeedAction('Indukan')}
              className="w-full py-2 px-3 bg-stone-900 hover:bg-stone-800 text-white text-xs font-medium rounded-lg transition-colors disabled:opacity-40"
            >
              Catat Seluruh Indukan ({session})
            </button>
          </div>
        </div>

        {/* Input Manual / Kustom Opsional */}
        <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
          <button
            type="button"
            onClick={() => setShowCustomForm((v) => !v)}
            className="w-full px-5 py-3 flex items-center justify-between text-xs font-semibold text-stone-700 hover:bg-stone-50 transition-colors"
          >
            <span>Input Kustom / Takaran Manual (Jagung Giling atau Takaran Khusus)</span>
            <ChevronDown
              className={`w-4 h-4 transition-transform ${showCustomForm ? 'rotate-180' : ''}`}
            />
          </button>

          {showCustomForm && (
            <form onSubmit={handleFeedSubmit} className="p-5 pt-2 border-t border-stone-200 space-y-4">
              <div className="flex flex-wrap gap-1.5">
                {FEEDING_STANDARDS.map((std) => (
                  <button
                    key={std.ageGroup}
                    type="button"
                    onClick={() => applyStandardPreset(std.ageGroup, 1)}
                    className="px-2.5 py-1 text-[11px] bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-md"
                  >
                    Isi Template {std.ageGroup}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div>
                  <label htmlFor="fd-date" className="block text-xs font-medium text-stone-700 mb-1">
                    Tanggal
                  </label>
                  <input
                    id="fd-date"
                    type="date"
                    value={feedDate}
                    onChange={(e) => setFeedDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label htmlFor="fd-ses" className="block text-xs font-medium text-stone-700 mb-1">
                    Waktu Pemberian
                  </label>
                  <select
                    id="fd-ses"
                    value={session}
                    onChange={(e) => setSession(e.target.value as FeedSession)}
                    className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg bg-white"
                  >
                    <option value="Pagi">Pagi</option>
                    <option value="Sore">Sore</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="fd-coop" className="block text-xs font-medium text-stone-700 mb-1">
                    Kandang
                  </label>
                  <select
                    id="fd-coop"
                    value={selectedCoopId}
                    onChange={(e) => setCoopId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg bg-white"
                  >
                    {coops.length === 0 ? (
                      <option value="">-- Buat kandang dahulu --</option>
                    ) : (
                      coops.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({COOP_TYPE_META[c.type].label})
                        </option>
                      ))
                    )}
                  </select>
                </div>
                <div>
                  <label htmlFor="fd-age" className="block text-xs font-medium text-stone-700 mb-1">
                    Kelompok Usia
                  </label>
                  <select
                    id="fd-age"
                    value={ageGroup}
                    onChange={(e) => setAgeGroup(e.target.value as FeedAgeGroup)}
                    className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg bg-white"
                  >
                    <option value="0-21">Anakan 0–21 hari</option>
                    <option value="21-45">Anakan 21–45 hari</option>
                    <option value="46-90">Anakan 46–90 hari</option>
                    <option value="Indukan">Koloni Indukan</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label htmlFor="fd-type" className="block text-xs font-medium text-stone-700 mb-1">
                    Jenis Pakan Utama
                  </label>
                  <select
                    id="fd-type"
                    value={primaryFeed}
                    onChange={(e) => setPrimaryFeed(e.target.value as FeedType)}
                    className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg bg-white"
                  >
                    <option value="New Hope 811">New Hope 811</option>
                    <option value="New Hope 623">New Hope 623</option>
                    <option value="Dedak Padi">Dedak Padi</option>
                    <option value="Jagung Giling">Jagung Giling</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="fd-gram" className="block text-xs font-medium text-stone-700 mb-1">
                    Takaran (gram)
                  </label>
                  <input
                    id="fd-gram"
                    type="number"
                    min={1}
                    value={primaryGrams}
                    onChange={(e) => setPrimaryGrams(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label htmlFor="fd-cont" className="block text-xs font-medium text-stone-700 mb-1">
                    Takaran Wadah
                  </label>
                  <input
                    id="fd-cont"
                    type="text"
                    value={primaryContainer}
                    onChange={(e) => setPrimaryContainer(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-4">
                <label className="inline-flex items-center gap-2 text-xs text-stone-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useComboDedak}
                    onChange={(e) => setUseComboDedak(e.target.checked)}
                    className="rounded border-stone-300 text-emerald-700 focus:ring-emerald-700"
                  />
                  Tambahkan campuran Dedak Padi sekaligus (usia 46–90 hari / Indukan)
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-stone-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useComboCorn}
                    onChange={(e) => setUseComboCorn(e.target.checked)}
                    className="rounded border-stone-300 text-emerald-700 focus:ring-emerald-700"
                  />
                  Tambahkan campuran Jagung Giling sekaligus (usia 46–90 hari)
                </label>
              </div>

              {useComboDedak && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 p-3 bg-stone-50 border border-stone-200 rounded-lg">
                  <div>
                    <label htmlFor="fd-dedak-g" className="block text-xs font-medium text-stone-700 mb-1">
                      Takaran Dedak Padi (gram)
                    </label>
                    <input
                      id="fd-dedak-g"
                      type="number"
                      min={1}
                      value={dedakGrams}
                      onChange={(e) => setDedakGrams(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg bg-white font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label htmlFor="fd-dedak-c" className="block text-xs font-medium text-stone-700 mb-1">
                      Wadah Dedak
                    </label>
                    <input
                      id="fd-dedak-c"
                      type="text"
                      value={dedakContainer}
                      onChange={(e) => setDedakContainer(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg bg-white"
                    />
                  </div>
                </div>
              )}

              {useComboCorn && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 p-3 bg-stone-50 border border-stone-200 rounded-lg">
                  <div>
                    <label htmlFor="fd-corn-g" className="block text-xs font-medium text-stone-700 mb-1">
                      Takaran Jagung Giling (gram)
                    </label>
                    <input
                      id="fd-corn-g"
                      type="number"
                      min={1}
                      value={cornGrams}
                      onChange={(e) => setCornGrams(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg bg-white font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label htmlFor="fd-corn-c" className="block text-xs font-medium text-stone-700 mb-1">
                      Wadah Jagung Giling
                    </label>
                    <input
                      id="fd-corn-c"
                      type="text"
                      value={cornContainer}
                      onChange={(e) => setCornContainer(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg bg-white"
                    />
                  </div>
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                <input
                  type="text"
                  aria-label="Catatan pemberian pakan"
                  value={feedNotes}
                  onChange={(e) => setFeedNotes(e.target.value)}
                  placeholder="Catatan opsional (mis. pakan habis bersih)"
                  className="flex-1 px-3 py-2 text-sm border border-stone-300 rounded-lg"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 bg-emerald-700 text-white text-xs font-medium rounded-lg hover:bg-emerald-800 transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Utensils className="w-4 h-4" />
                  Catat Pakan Kustom
                </button>
              </div>
            </form>
          )}
        </div>
      </section>

      {/* 2. Gudang Pakan & Restok */}
      <section id="gudang-pakan" className="space-y-4">
        <div>
          <h2 className="text-xl font-bold text-stone-900">
            Gudang Pakan &amp; Prediksi Habis Stok
          </h2>
          <p className="text-xs text-stone-500 mt-0.5">
            Harga New Hope 811 &amp; 623 per sak 50 kg, serta Dedak &amp; Jagung Giling dengan
            harga fluktuatif per kg.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleRestockSubmit}
            className="lg:col-span-4 bg-white border border-stone-200 rounded-xl p-5 space-y-3.5"
          >
            <h3 className="text-sm font-bold text-stone-900">Tambah / Restok Gudang Pakan</h3>
            {restockError && (
              <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {restockError}
              </div>
            )}
            {restockSuccess && (
              <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-1.5">
                <Check className="w-4 h-4 shrink-0" />
                {restockSuccess}
              </div>
            )}
            <div>
              <label htmlFor="rs-type" className="block text-xs font-medium text-stone-700 mb-1">
                Jenis Pakan
              </label>
              <select
                id="rs-type"
                value={restockType}
                onChange={(e) => handleSelectRestockType(e.target.value as FeedType)}
                className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg bg-white"
              >
                <option value="New Hope 811">New Hope 811 (Protein 20%)</option>
                <option value="New Hope 623">New Hope 623 (Protein 17%)</option>
                <option value="Dedak Padi">Dedak Padi</option>
                <option value="Jagung Giling">Jagung Giling</option>
              </select>
              <p className="text-[11px] text-stone-500 mt-1">
                Acuan: {FEED_DEFAULTS[restockType].priceRangeNote}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="rs-mode" className="block text-xs font-medium text-stone-700 mb-1">
                  Satuan Beli
                </label>
                <select
                  id="rs-mode"
                  value={restockMode}
                  onChange={(e) => {
                    const next = e.target.value as 'kg' | 'sak';
                    setRestockMode(next);
                    const def = FEED_DEFAULTS[restockType];
                    setRestockPrice(
                      next === 'sak'
                        ? String(def.unitPricePerKg * 50)
                        : String(def.unitPricePerKg)
                    );
                  }}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg bg-white"
                >
                  <option value="sak">Sak (50 kg)</option>
                  <option value="kg">Kilogram (kg)</option>
                </select>
              </div>
              <div>
                <label htmlFor="rs-qty" className="block text-xs font-medium text-stone-700 mb-1">
                  Jumlah ({restockMode})
                </label>
                <input
                  id="rs-qty"
                  type="number"
                  min={0.1}
                  step="any"
                  value={restockQty}
                  onChange={(e) => setRestockQty(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg font-mono-tabular"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="rs-price" className="block text-xs font-medium text-stone-700 mb-1">
                  Harga per {restockMode} (Rp)
                </label>
                <input
                  id="rs-price"
                  type="number"
                  min={0}
                  value={restockPrice}
                  onChange={(e) => setRestockPrice(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg font-mono-tabular"
                />
              </div>
              <div>
                <label htmlFor="rs-date" className="block text-xs font-medium text-stone-700 mb-1">
                  Tanggal Beli
                </label>
                <input
                  id="rs-date"
                  type="date"
                  value={restockDate}
                  onChange={(e) => setRestockDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg font-mono-tabular"
                />
              </div>
            </div>
            <div>
              <label htmlFor="rs-note" className="block text-xs font-medium text-stone-700 mb-1">
                Keterangan Toko / Pemasok
              </label>
              <input
                id="rs-note"
                type="text"
                value={restockNote}
                onChange={(e) => setRestockNote(e.target.value)}
                placeholder="Contoh: Toko Pakan Jaya"
                className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg"
              />
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-stone-700 cursor-pointer">
              <input
                type="checkbox"
                checked={restockExpense}
                onChange={(e) => setRestockExpense(e.target.checked)}
                className="rounded border-stone-300 text-emerald-700 focus:ring-emerald-700"
              />
              Potong dari Modal Peternakan (catat pengeluaran pakan)
            </label>
            <div className="text-xs font-medium text-stone-800 font-mono-tabular">
              Total Belanja: {formatRupiah((Number(restockQty) || 0) * (Number(restockPrice) || 0))}
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2 px-4 bg-emerald-700 text-white text-xs font-medium rounded-lg hover:bg-emerald-800 transition-colors flex items-center justify-center gap-1.5"
            >
              <PackagePlus className="w-4 h-4" />
              Simpan Stok Pakan
            </button>
          </form>

          <div className="lg:col-span-8 bg-white border border-stone-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-stone-200 bg-stone-50 text-xs text-stone-500">
                    <th className="py-3 px-4 font-medium">Jenis Pakan</th>
                    <th className="py-3 px-4 font-medium text-right">Stok Tersedia</th>
                    <th className="py-3 px-4 font-medium text-right">Harga / Kg</th>
                    <th className="py-3 px-4 font-medium text-right">Pemakaian / Hari</th>
                    <th className="py-3 px-4 font-medium text-right">Perkiraan Habis</th>
                    <th className="py-3 px-4 font-medium text-right">Status</th>
                    <th className="py-3 px-4 font-medium text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 text-xs sm:text-sm">
                  {forecasts.map((f) => {
                    const stockObj = feedStocks.find((s) => s.feedType === f.feedType);
                    const def = FEED_DEFAULTS[f.feedType];
                    return (
                      <tr key={f.feedType} className="hover:bg-stone-50/70">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-stone-900">{f.feedType}</div>
                          <div className="text-[11px] text-stone-500">{def.proteinNote}</div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-stone-900 whitespace-nowrap">
                          {f.stockKg.toFixed(2)} kg
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular text-stone-700 whitespace-nowrap">
                          {formatRupiah(stockObj?.unitPricePerKg ?? def.unitPricePerKg)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular text-stone-600 whitespace-nowrap">
                          {f.dailyUsageKg > 0 ? `${f.dailyUsageKg.toFixed(2)} kg/hr` : '-'}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular text-stone-800 whitespace-nowrap">
                          {f.daysRemaining !== null ? `${f.daysRemaining} hari` : '-'}
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-semibold text-xs whitespace-nowrap ${
                            f.status === 'Habis'
                              ? 'text-red-700'
                              : f.status === 'Perlu Restok'
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                          }`}
                        >
                          {f.status}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            aria-label={`Koreksi stok ${f.feedType}`}
                            onClick={() => openCorrectStockModal(f)}
                            className="px-2.5 py-1 text-xs border border-stone-300 rounded-md hover:bg-stone-100 text-stone-700 inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <Scale className="w-3 h-3" />
                            Koreksi
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Riwayat Pemberian Pakan Harian (Di bawah Menu Pakan & Gudang) */}
      <section id="riwayat-pakan" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-stone-900">
              Riwayat Pemberian Pakan Harian
            </h2>
            <p className="text-xs text-stone-500 mt-0.5">
              Tinjau seluruh input pakan di bawah stok gudang; gunakan tombol Edit atau Hapus jika
              ada salah catat agar stok &amp; HPP otomatis disesuaikan.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              aria-label="Filter tanggal pakan"
              value={historyDateFilter}
              onChange={(e) => setHistoryDateFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-stone-300 rounded-lg font-mono-tabular bg-white"
            />
            <select
              aria-label="Filter kandang pakan"
              value={historyCoopFilter}
              onChange={(e) => setHistoryCoopFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-stone-300 rounded-lg bg-white"
            >
              <option value="ALL">Semua Kandang</option>
              {coops.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            {historyDateFilter && (
              <button
                type="button"
                onClick={() => setHistoryDateFilter('')}
                className="text-xs text-stone-500 hover:text-stone-900 underline"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
          {filteredLogs.length === 0 ? (
            <div className="p-8 text-center text-sm text-stone-500">
              Belum ada riwayat pemberian pakan tercatat.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-stone-200 bg-stone-50 text-xs text-stone-500">
                    <th className="py-3 px-4 font-medium">Tanggal</th>
                    <th className="py-3 px-4 font-medium">Sesi</th>
                    <th className="py-3 px-4 font-medium">Kandang</th>
                    <th className="py-3 px-4 font-medium">Usia</th>
                    <th className="py-3 px-4 font-medium">Pakan</th>
                    <th className="py-3 px-4 font-medium text-right">Takaran</th>
                    <th className="py-3 px-4 font-medium text-right">Biaya</th>
                    <th className="py-3 px-4 font-medium text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 text-xs sm:text-sm">
                  {filteredLogs.map((l) => {
                    const coop = coops.find((c) => c.id === l.coopId);
                    const isWholeIndukan =
                      l.ageGroup === 'Indukan' &&
                      l.notes.toLowerCase().includes('seluruh koloni indukan');
                    return (
                      <tr key={l.id} className="hover:bg-stone-50/70">
                        <td className="py-3 px-4 font-mono-tabular text-stone-700 whitespace-nowrap">
                          {l.date}
                        </td>
                        <td className="py-3 px-4 font-medium text-stone-900">{l.session}</td>
                        <td className="py-3 px-4 text-stone-700">
                          {isWholeIndukan
                            ? `Seluruh Koloni Indukan (${indukanCoops.length || 1} kandang)`
                            : coop?.name || '-'}
                        </td>
                        <td className="py-3 px-4 text-xs text-stone-600">{l.ageGroup}</td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-stone-900">{l.feedType}</div>
                          <div className="text-[11px] text-stone-500">{l.containerNote}</div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular whitespace-nowrap">
                          {l.gramsUsed} g
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular text-stone-700 whitespace-nowrap">
                          {formatRupiah(l.cost)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              aria-label={`Edit pakan ${l.date} ${l.session} ${l.feedType}`}
                              onClick={() => openEditLogModal(l)}
                              className="px-2 py-1 text-xs border border-stone-300 rounded-md hover:bg-stone-100 text-stone-700 inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <Pencil className="w-3 h-3" />
                              Edit
                            </button>
                            <button
                              type="button"
                              aria-label={`Hapus pakan ${l.date} ${l.session} ${l.feedType}`}
                              onClick={() => {
                                setDeleteLogError(null);
                                setDeleteLogTarget(l);
                              }}
                              className="px-2 py-1 text-xs border border-stone-300 rounded-md hover:bg-red-50 text-red-700 inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <Trash2 className="w-3 h-3" />
                              Hapus
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* Modal Koreksi Stok Gudang */}
      {correctStockTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Koreksi Stok Pakan"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleCorrectStockSubmit}
            className="bg-white border border-stone-200 rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <div>
              <h3 className="text-base font-bold text-stone-900">
                Koreksi Stok {correctStockTarget.feedType}
              </h3>
              <p className="text-xs text-stone-500 mt-0.5">
                Sesuaikan stok fisik gudang jika ada selisih timbang. Koreksi ini tidak mencatat
                pengeluaran baru di Keuangan.
              </p>
            </div>
            {correctError && (
              <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {correctError}
              </div>
            )}
            <div className="p-3 rounded-lg bg-stone-50 border border-stone-200 flex items-center justify-between text-xs">
              <span className="text-stone-600">Stok Tercatat Saat Ini</span>
              <span className="font-mono-tabular font-semibold text-stone-900">
                {correctStockTarget.stockKg.toFixed(2)} kg
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="kor-kg" className="block text-xs font-medium text-stone-700 mb-1">
                  Stok Fisik Aktual (kg)
                </label>
                <input
                  id="kor-kg"
                  type="number"
                  min={0}
                  step="any"
                  value={correctKg}
                  onChange={(e) => setCorrectKg(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg font-mono-tabular"
                />
              </div>
              <div>
                <label htmlFor="kor-price" className="block text-xs font-medium text-stone-700 mb-1">
                  Harga / Kg (Rp)
                </label>
                <input
                  id="kor-price"
                  type="number"
                  min={0}
                  value={correctPrice}
                  onChange={(e) => setCorrectPrice(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg font-mono-tabular"
                />
              </div>
            </div>
            {(() => {
              const diff = (Number(correctKg) || 0) - correctStockTarget.stockKg;
              return (
                <div className="text-xs text-stone-600 font-mono-tabular">
                  Selisih Penyesuaian:{' '}
                  <span
                    className={`font-semibold ${
                      diff > 0
                        ? 'text-emerald-700'
                        : diff < 0
                        ? 'text-amber-700'
                        : 'text-stone-700'
                    }`}
                  >
                    {diff > 0 ? `+${diff.toFixed(2)}` : diff.toFixed(2)} kg
                  </span>
                </div>
              );
            })()}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCorrectStockTarget(null)}
                className="px-4 py-2 text-xs border border-stone-300 rounded-lg text-stone-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-medium bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 disabled:opacity-50"
              >
                Simpan Koreksi
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Edit Riwayat Pakan */}
      {editLogTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Edit Riwayat Pakan"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleEditLogSubmit}
            className="bg-white border border-stone-200 rounded-xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div>
              <h3 className="text-base font-bold text-stone-900">Edit Riwayat Pemberian Pakan</h3>
              <p className="text-xs text-stone-500 mt-0.5">
                Perubahan jenis atau takaran pakan otomatis menghitung ulang stok gudang dan HPP
                ayam di kandang terkait.
              </p>
            </div>
            {editLogError && (
              <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {editLogError}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="ed-fd-date" className="block text-xs font-medium text-stone-700 mb-1">
                  Tanggal
                </label>
                <input
                  id="ed-fd-date"
                  type="date"
                  value={editLogDate}
                  onChange={(e) => setEditLogDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg font-mono-tabular"
                />
              </div>
              <div>
                <label htmlFor="ed-fd-ses" className="block text-xs font-medium text-stone-700 mb-1">
                  Sesi
                </label>
                <select
                  id="ed-fd-ses"
                  value={editLogSession}
                  onChange={(e) => setEditLogSession(e.target.value as FeedSession)}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg bg-white"
                >
                  <option value="Pagi">Pagi</option>
                  <option value="Sore">Sore</option>
                </select>
              </div>
              <div>
                <label htmlFor="ed-fd-coop" className="block text-xs font-medium text-stone-700 mb-1">
                  Kandang
                </label>
                <select
                  id="ed-fd-coop"
                  value={editLogCoopId}
                  onChange={(e) => setEditLogCoopId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg bg-white"
                >
                  {coops.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({COOP_TYPE_META[c.type].label})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="ed-fd-age" className="block text-xs font-medium text-stone-700 mb-1">
                  Kelompok Usia
                </label>
                <select
                  id="ed-fd-age"
                  value={editLogAgeGroup}
                  onChange={(e) => setEditLogAgeGroup(e.target.value as FeedAgeGroup)}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg bg-white"
                >
                  <option value="0-21">0-21 hari</option>
                  <option value="21-45">21-45 hari</option>
                  <option value="46-90">46-90 hari</option>
                  <option value="Indukan">Indukan</option>
                </select>
              </div>
              <div>
                <label htmlFor="ed-fd-type" className="block text-xs font-medium text-stone-700 mb-1">
                  Jenis Pakan
                </label>
                <select
                  id="ed-fd-type"
                  value={editLogFeedType}
                  onChange={(e) => setEditLogFeedType(e.target.value as FeedType)}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg bg-white"
                >
                  <option value="New Hope 811">New Hope 811</option>
                  <option value="New Hope 623">New Hope 623</option>
                  <option value="Dedak Padi">Dedak Padi</option>
                  <option value="Jagung Giling">Jagung Giling</option>
                </select>
              </div>
              <div>
                <label htmlFor="ed-fd-grams" className="block text-xs font-medium text-stone-700 mb-1">
                  Takaran (gram)
                </label>
                <input
                  id="ed-fd-grams"
                  type="number"
                  min={1}
                  step="any"
                  value={editLogGrams}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setEditLogGrams(nextVal);
                    if (editLogContainer.includes(`(${editLogGrams} g)`)) {
                      setEditLogContainer(
                        editLogContainer.replace(`(${editLogGrams} g)`, `(${nextVal || '0'} g)`)
                      );
                    }
                  }}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg font-mono-tabular"
                />
              </div>
            </div>
            <div>
              <label htmlFor="ed-fd-cont" className="block text-xs font-medium text-stone-700 mb-1">
                Keterangan Wadah
              </label>
              <input
                id="ed-fd-cont"
                type="text"
                value={editLogContainer}
                onChange={(e) => setEditLogContainer(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="ed-fd-notes" className="block text-xs font-medium text-stone-700 mb-1">
                Catatan
              </label>
              <input
                id="ed-fd-notes"
                type="text"
                value={editLogNotes}
                onChange={(e) => setEditLogNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg"
              />
            </div>
            {(() => {
              const st = feedStocks.find((s) => s.feedType === editLogFeedType);
              const price = st?.unitPricePerKg ?? FEED_DEFAULTS[editLogFeedType].unitPricePerKg;
              const estCost = Math.round(((Number(editLogGrams) || 0) / 1000) * price);
              return (
                <div className="p-3 rounded-lg bg-stone-50 border border-stone-200 flex items-center justify-between text-xs">
                  <span className="text-stone-600">Biaya Baru (Alokasi HPP)</span>
                  <span className="font-mono-tabular font-semibold text-emerald-800">
                    {formatRupiah(estCost)}
                  </span>
                </div>
              );
            })()}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditLogTarget(null)}
                className="px-4 py-2 text-xs border border-stone-300 rounded-lg text-stone-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-medium bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 disabled:opacity-50"
              >
                Simpan &amp; Hitung Ulang
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Konfirmasi Hapus Riwayat Pakan */}
      {deleteLogTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Hapus Riwayat Pakan"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-stone-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-bold text-stone-900">Hapus Riwayat Pakan?</h3>
            {deleteLogError && (
              <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {deleteLogError}
              </div>
            )}
            <p className="text-xs text-stone-600 leading-relaxed">
              Catatan pemberian pakan{' '}
              <span className="font-semibold text-stone-900">
                {deleteLogTarget.feedType} ({deleteLogTarget.gramsUsed} g)
              </span>{' '}
              pada <span className="font-mono-tabular">{deleteLogTarget.date}</span> ({deleteLogTarget.session}) akan dihapus.
            </p>
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
              Stok gudang akan dikembalikan{' '}
              <span className="font-mono-tabular font-semibold">
                +{(deleteLogTarget.gramsUsed / 1000).toFixed(2)} kg
              </span>{' '}
              dan biaya <span className="font-mono-tabular font-semibold">{formatRupiah(deleteLogTarget.cost)}</span> pada HPP ayam akan dikurangi otomatis.
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteLogTarget(null)}
                className="px-4 py-2 text-xs border border-stone-300 rounded-lg text-stone-700"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmDeleteLog}
                className="px-4 py-2 text-xs font-medium bg-red-700 text-white rounded-lg hover:bg-red-800 disabled:opacity-50"
              >
                Hapus &amp; Hitung Ulang
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
