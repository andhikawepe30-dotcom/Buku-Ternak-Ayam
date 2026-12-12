import React, { useMemo, useState } from 'react';
import {
  Calculator,
  Check,
  ChevronDown,
  PackagePlus,
  Pencil,
  RotateCcw,
  Scale,
  Trash2,
  Utensils,
} from 'lucide-react';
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
  FlockBatch,
} from '../types/farm';
import {
  FeedStockForecast,
  GrowerCoopFeedAnalysis,
  analyzeAllGrowerCoopsFeedStandards,
  extractReadableError,
  formatRupiah,
  getIndukanFeedingRecommendation,
  getTodayISO,
  summarizeGrowerFeedStandards,
} from '../utils/farmCalculations';

interface FeedingAndWarehouseSectionProps {
  coops: Coop[];
  flocks: FlockBatch[];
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

interface CoopFeedDraft {
  primaryFeed: FeedType;
  primaryGrams: string;
  mixEnabled: boolean;
  mixFeed: FeedType;
  mixGrams: string;
  nh623Grams: string;
  dedakGrams: string;
  cornEnabled: boolean;
  cornGrams: string;
}

function buildDefaultDraftForAnalysis(analysis: GrowerCoopFeedAnalysis): CoopFeedDraft {
  const isFinisher = analysis.recommendedAgeGroup === '46-90';
  const nh623 =
    analysis.sessionFeedBreakdown.find((b) => b.feedType === 'New Hope 623')?.grams ?? 0;
  const dedak =
    analysis.sessionFeedBreakdown.find((b) => b.feedType === 'Dedak Padi')?.grams ?? 0;
  const jagung =
    analysis.sessionFeedBreakdown.find((b) => b.feedType === 'Jagung Giling')?.grams ?? 0;
  const nh811 =
    analysis.sessionFeedBreakdown.find((b) => b.feedType === 'New Hope 811')?.grams ??
    analysis.sessionStandardGrams;

  return {
    primaryFeed: isFinisher ? 'New Hope 623' : 'New Hope 811',
    primaryGrams: String(Math.max(0, nh811)),
    mixEnabled: false,
    mixFeed: 'Dedak Padi',
    mixGrams: '50',
    nh623Grams: String(nh623 > 0 ? nh623 : 0),
    dedakGrams: String(dedak > 0 ? dedak : 0),
    cornEnabled: jagung > 0 || isFinisher,
    cornGrams: String(jagung > 0 ? jagung : 0),
  };
}

export const FeedingAndWarehouseSection: React.FC<FeedingAndWarehouseSectionProps> = ({
  coops,
  flocks,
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

  // Per-coop grower draft overrides (DOC -> Pembesaran -> Umbaran -> Panen)
  const [coopDrafts, setCoopDrafts] = useState<Record<string, CoopFeedDraft>>({});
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

  const indukanCoops = useMemo(() => coops.filter((c) => c.type === 'INDUKAN'), [coops]);
  const effectiveIndukanCoopId = indukanCoops[0]?.id || coops[0]?.id || '';

  const growerAnalyses = useMemo(
    () => analyzeAllGrowerCoopsFeedStandards(coops, flocks, feedingLogs, today, feedDate),
    [coops, flocks, feedingLogs, today, feedDate]
  );

  const growerSummary = useMemo(
    () => summarizeGrowerFeedStandards(growerAnalyses),
    [growerAnalyses]
  );

  const indukanRec = useMemo(
    () => getIndukanFeedingRecommendation(feedStocks),
    [feedStocks]
  );

  const selectedCoopId = coopId || coops[0]?.id || '';

  const getDraft = (analysis: GrowerCoopFeedAnalysis): CoopFeedDraft =>
    coopDrafts[analysis.coop.id] ?? buildDefaultDraftForAnalysis(analysis);

  const updateCoopDraft = (
    analysis: GrowerCoopFeedAnalysis,
    patch: Partial<CoopFeedDraft>
  ) => {
    setCoopDrafts((prev) => ({
      ...prev,
      [analysis.coop.id]: {
        ...(prev[analysis.coop.id] ?? buildDefaultDraftForAnalysis(analysis)),
        ...patch,
      },
    }));
  };

  const resetCoopDraft = (targetCoopId: string) => {
    setCoopDrafts((prev) => {
      const next = { ...prev };
      delete next[targetCoopId];
      return next;
    });
  };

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

  const handleGrowerCoopFeedAction = async (analysis: GrowerCoopFeedAnalysis) => {
    setFeedError(null);
    setFeedSuccess(null);
    const draft = getDraft(analysis);
    const isFinisher = analysis.recommendedAgeGroup === '46-90';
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

    if (isFinisher) {
      const gNh = Number(draft.nh623Grams) || 0;
      const gDedak = Number(draft.dedakGrams) || 0;
      const gCorn = draft.cornEnabled ? Number(draft.cornGrams) || 0 : 0;
      if (gNh < 0 || gDedak < 0 || gCorn < 0 || gNh + gDedak + gCorn <= 0) {
        setFeedError(`Minimal salah satu takaran pakan untuk ${analysis.coop.name} harus > 0 g.`);
        return;
      }
      const stdNote = `Standar usia ${analysis.avgAgeDays} hr (${analysis.totalBirds} ekor)`;
      if (gNh > 0) {
        entries.push({
          date: feedDate,
          session,
          coopId: analysis.coop.id,
          ageGroup: '46-90',
          feedType: 'New Hope 623',
          gramsUsed: gNh,
          containerNote: `NH 623 (${gNh} g)`,
          notes: stdNote,
        });
      }
      if (gDedak > 0) {
        entries.push({
          date: feedDate,
          session,
          coopId: analysis.coop.id,
          ageGroup: '46-90',
          feedType: 'Dedak Padi',
          gramsUsed: gDedak,
          containerNote: `Dedak Padi (${gDedak} g)`,
          notes: stdNote,
        });
      }
      if (gCorn > 0) {
        entries.push({
          date: feedDate,
          session,
          coopId: analysis.coop.id,
          ageGroup: '46-90',
          feedType: 'Jagung Giling',
          gramsUsed: gCorn,
          containerNote: `Jagung Giling (${gCorn} g)`,
          notes: stdNote,
        });
      }
    } else {
      const g1 = Number(draft.primaryGrams);
      if (!Number.isFinite(g1) || g1 <= 0) {
        setFeedError(`Takaran gram pakan untuk ${analysis.coop.name} harus lebih dari 0.`);
        return;
      }
      const stdNote =
        analysis.totalBirds > 0
          ? `Standar ${analysis.sessionStandardGrams} g (${analysis.totalBirds} ekor)`
          : `Pakan ${analysis.coop.name}`;
      entries.push({
        date: feedDate,
        session,
        coopId: analysis.coop.id,
        ageGroup: analysis.recommendedAgeGroup,
        feedType: draft.primaryFeed,
        gramsUsed: g1,
        containerNote: `Takaran ${analysis.coop.name} (${g1} g)`,
        notes: stdNote,
      });
      if (draft.mixEnabled) {
        const g2 = Number(draft.mixGrams);
        if (!Number.isFinite(g2) || g2 <= 0) {
          setFeedError(`Takaran gram campuran untuk ${analysis.coop.name} harus lebih dari 0.`);
          return;
        }
        entries.push({
          date: feedDate,
          session,
          coopId: analysis.coop.id,
          ageGroup: analysis.recommendedAgeGroup,
          feedType: draft.mixFeed,
          gramsUsed: g2,
          containerNote: `Campuran ${analysis.coop.name} (${g2} g)`,
          notes: stdNote,
        });
      }
    }

    setBusy(true);
    try {
      await onLogFeedings(entries);
      const summary = entries.map((e) => `${e.feedType} ${e.gramsUsed} g`).join(' + ');
      setFeedSuccess(
        `Tercatat (${session}, ${feedDate}) untuk ${analysis.coop.name}: ${summary}.`
      );
    } catch (err) {
      setFeedError(extractReadableError(err, 'Gagal mencatat pemberian pakan.'));
    } finally {
      setBusy(false);
    }
  };

  const handleBatchStandardGrowerFeed = async () => {
    setFeedError(null);
    setFeedSuccess(null);
    const pendingCoops = growerAnalyses.filter((a) => {
      if (a.totalBirds <= 0 || a.sessionStandardGrams <= 0) return false;
      const loggedSession = session === 'Pagi' ? a.loggedMorningGrams : a.loggedAfternoonGrams;
      return loggedSession === 0;
    });
    if (pendingCoops.length === 0) {
      setFeedError(`Semua kandang anakan aktif sudah tercatat pada sesi ${session} (${feedDate}).`);
      return;
    }

    const entries = pendingCoops.flatMap((a) =>
      a.sessionFeedBreakdown.map((part) => ({
        date: feedDate,
        session,
        coopId: a.coop.id,
        ageGroup: a.recommendedAgeGroup,
        feedType: part.feedType,
        gramsUsed: part.grams,
        containerNote: `Standar otomatis ${a.coop.name} (${part.grams} g)`,
        notes: `Standar usia & jumlah (${a.totalBirds} ekor · ${a.sessionStandardGrams} g/sesi)`,
      }))
    );

    setBusy(true);
    try {
      await onLogFeedings(entries);
      setFeedSuccess(
        `Tercatat sekaligus (${session}, ${feedDate}) untuk ${pendingCoops.length} kandang anakan sesuai standar (${pendingCoops
          .reduce((s, a) => s + a.sessionStandardGrams, 0)} g total).`
      );
    } catch (err) {
      setFeedError(extractReadableError(err, 'Gagal mencatat pakan standar massal.'));
    } finally {
      setBusy(false);
    }
  };

  const handleIndukanFeedAction = async () => {
    setFeedError(null);
    setFeedSuccess(null);
    if (!effectiveIndukanCoopId) {
      setFeedError('Tambahkan Kandang Indukan terlebih dahulu.');
      return;
    }
    const modeNote = indukanRec.isStockTight
      ? 'Seluruh koloni indukan (mode hemat 1x/hari)'
      : 'Seluruh koloni indukan (2x/hari)';
    const entries = [
      {
        date: feedDate,
        session,
        coopId: effectiveIndukanCoopId,
        ageGroup: 'Indukan' as FeedAgeGroup,
        feedType: 'New Hope 623' as FeedType,
        gramsUsed: 1290,
        containerNote: '2 ember kecil (645 g × 2)',
        notes: modeNote,
      },
      {
        date: feedDate,
        session,
        coopId: effectiveIndukanCoopId,
        ageGroup: 'Indukan' as FeedAgeGroup,
        feedType: 'Dedak Padi' as FeedType,
        gramsUsed: 1200,
        containerNote: '2 ember sedang (600 g × 2)',
        notes: modeNote,
      },
    ];

    setBusy(true);
    try {
      await onLogFeedings(entries);
      setFeedSuccess(
        `Tercatat (${session}, ${feedDate}) untuk Seluruh Koloni Indukan: New Hope 623 1290 g + Dedak Padi 1200 g.`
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
            <h2 className="text-xl font-bold text-slate-900">
              Menu Simpel Pemberian Pakan
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Pilih tanggal dan sesi (Pagi / Sore), lalu klik langsung tombol standar untuk mencatat
              pemberian pakan &amp; memotong stok gudang otomatis.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 bg-white border border-slate-200/90 shadow-xs rounded-xl px-3 py-2">
            <input
              type="date"
              aria-label="Tanggal pemberian pakan cepat"
              value={feedDate}
              onChange={(e) => setFeedDate(e.target.value)}
              className="px-2 py-1 text-xs border border-slate-300 rounded-md font-mono-tabular bg-white"
            />
            <div className="inline-flex rounded-lg border border-slate-300 overflow-hidden text-xs font-medium">
              <button
                type="button"
                onClick={() => setSession('Pagi')}
                className={`px-3 py-1.5 transition-colors ${
                  session === 'Pagi'
                    ? 'bg-teal-700 text-white'
                    : 'bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                Sesi Pagi
              </button>
              <button
                type="button"
                onClick={() => setSession('Sore')}
                className={`px-3 py-1.5 transition-colors ${
                  session === 'Sore'
                    ? 'bg-teal-700 text-white'
                    : 'bg-white text-slate-700 hover:bg-slate-50'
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
          <div className="p-3 rounded-lg bg-teal-50 border border-teal-200 text-xs text-teal-800 flex items-center gap-1.5">
            <Check className="w-4 h-4 shrink-0" />
            {feedSuccess}
          </div>
        )}

        {/* Analisa Standar Pemberian Pakan Anakan (Berdasarkan Usia & Jumlah Ekor) */}
        <div className="bg-white border border-slate-200/90 shadow-xs rounded-xl p-4 sm:p-5 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Calculator className="w-4 h-4 text-teal-700 shrink-0" />
                Analisa Standar Pakan Anakan (DOC s/d Umbaran)
              </div>
              <p className="text-xs text-slate-500">
                Dihitung otomatis dari jumlah ekor dan usia hari setiap kelompok ayam (1–7 hr: 10g,
                8–14 hr: 18g, 15–21 hr: 26g, 22–28 hr: 35g, 29–35 hr: 45g, 36–45 hr: 55g, 46–60 hr:
                68g, 61–90 hr: 82g per ekor/hari dibagi 2 sesi).
              </p>
            </div>
            {growerSummary.activeCoopsCount > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={handleBatchStandardGrowerFeed}
                className="px-3.5 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 disabled:opacity-40"
              >
                Catat Semua Anakan Sesuai Standar ({session})
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
            <div className="bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-2.5">
              <div className="text-[11px] text-slate-500">Populasi Anakan</div>
              <div className="font-mono-tabular text-base font-bold text-slate-900">
                {growerSummary.totalGrowerBirds} ekor
              </div>
              <div className="text-[11px] text-slate-500">
                di {growerSummary.activeCoopsCount} kandang aktif
              </div>
            </div>
            <div className="bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-2.5">
              <div className="text-[11px] text-slate-500">Standar Harian Total</div>
              <div className="font-mono-tabular text-base font-bold text-teal-800">
                {growerSummary.totalDailyGrams} g/hari
              </div>
              <div className="text-[11px] text-slate-500 font-mono-tabular">
                {(growerSummary.totalDailyGrams / 1000).toFixed(2)} kg/hari
              </div>
            </div>
            <div className="bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-2.5">
              <div className="text-[11px] text-slate-500">Standar per Sesi ({session})</div>
              <div className="font-mono-tabular text-base font-bold text-slate-900">
                {growerSummary.totalSessionGrams} g/sesi
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                {growerSummary.sessionNeedsByFeed
                  .map((i) => `${i.feedType === 'New Hope 811' ? 'NH 811' : i.feedType} ${i.grams}g`)
                  .join(' · ') || '-'}
              </div>
            </div>
            <div className="bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-2.5">
              <div className="text-[11px] text-slate-500">
                Progres (<span className="font-mono-tabular whitespace-nowrap">{feedDate}</span>)
              </div>
              <div className="font-mono-tabular text-base font-bold text-slate-900">
                {growerSummary.loggedTodayCoopsCount} / {growerSummary.activeCoopsCount} kandang
              </div>
              <div className="text-[11px] text-slate-500">Sudah tercatat pada tanggal ini</div>
            </div>
          </div>
        </div>

        {/* Input Pemberian Pakan Anakan Satu per Satu (DOC -> Pembesaran -> Umbaran -> Panen) */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900">
              Pemberian Pakan Anak Ayam per Kandang (DOC s/d Umbaran)
            </h3>
            <span className="text-xs text-slate-500 font-mono-tabular whitespace-nowrap shrink-0">
              {growerAnalyses.length} kandang anakan
            </span>
          </div>

          {growerAnalyses.length === 0 ? (
            <div className="bg-white border border-slate-200/90 shadow-xs rounded-xl p-6 text-center text-sm text-slate-500">
              Belum ada Kandang DOC, Pembesaran, atau Umbaran terdaftar.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {growerAnalyses.map((analysis) => {
                const draft = getDraft(analysis);
                const isCustom = Boolean(coopDrafts[analysis.coop.id]);
                const isFinisher = analysis.recommendedAgeGroup === '46-90';
                const currentSessionLogged =
                  session === 'Pagi'
                    ? analysis.loggedMorningGrams
                    : analysis.loggedAfternoonGrams;

                const statusBadgeClass =
                  analysis.complianceStatus === 'sesuai'
                    ? 'bg-teal-50 text-teal-800 border-teal-200'
                    : analysis.complianceStatus === 'kurang'
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : analysis.complianceStatus === 'berlebih'
                    ? 'bg-sky-50 text-sky-800 border-sky-200'
                    : 'bg-slate-100 text-slate-600 border-slate-200';

                const finisherTotalPreview =
                  (Number(draft.nh623Grams) || 0) +
                  (Number(draft.dedakGrams) || 0) +
                  (draft.cornEnabled ? Number(draft.cornGrams) || 0 : 0);

                return (
                  <div
                    key={analysis.coop.id}
                    data-testid={`grower-feed-card-${analysis.coop.id}`}
                    className="bg-white border border-slate-200/90 shadow-xs rounded-xl p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-bold text-slate-900">
                            {analysis.coop.name}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {COOP_TYPE_META[analysis.coop.type].label} ·{' '}
                            <span className="font-mono-tabular font-semibold text-slate-700">
                              {analysis.totalBirds} ekor
                            </span>
                            {analysis.totalBirds > 0 && (
                              <span>
                                {' '}
                                · Usia{' '}
                                {analysis.minAgeDays === analysis.maxAgeDays
                                  ? `${analysis.maxAgeDays} hr`
                                  : `${analysis.minAgeDays}–${analysis.maxAgeDays} hr`}
                              </span>
                            )}
                          </div>
                        </div>
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded border whitespace-nowrap ${statusBadgeClass}`}
                        >
                          {analysis.complianceStatus === 'sesuai'
                            ? 'Sesuai Standar'
                            : analysis.complianceStatus === 'kurang'
                            ? `Tercatat ${analysis.loggedDateGrams}g`
                            : analysis.complianceStatus === 'berlebih'
                            ? `Tercatat ${analysis.loggedDateGrams}g`
                            : analysis.complianceStatus === 'kosong'
                            ? 'Kosong'
                            : 'Belum Dicatat'}
                        </span>
                      </div>

                      {/* Analisa Standar Usia & Jumlah */}
                      <div className="bg-slate-50 border border-slate-200/80 rounded-lg p-2.5 space-y-1.5 text-[11px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-700">
                            Analisa Standar ({analysis.dailyStandardGrams} g/hari)
                          </span>
                          <span className="font-mono-tabular font-bold text-teal-800">
                            {analysis.sessionStandardGrams} g / sesi
                          </span>
                        </div>
                        {analysis.ageCohorts.length > 0 ? (
                          <div className="space-y-0.5 text-slate-600">
                            {analysis.ageCohorts.map((c) => (
                              <div
                                key={c.ageDays}
                                className="flex items-center justify-between gap-2 font-mono-tabular"
                              >
                                <span>
                                  {c.quantity} ekor ({c.ageDays} hr × {c.gramsPerBirdPerDay}g)
                                </span>
                                <span>
                                  {c.dailyGrams}g/hr ({c.sessionGrams}g/sesi)
                                </span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="text-slate-500">
                            Belum ada ayam di kandang ini.
                          </div>
                        )}
                        {(analysis.loggedMorningGrams > 0 || analysis.loggedAfternoonGrams > 0) && (
                          <div className="pt-1 border-t border-slate-200/70 flex items-center justify-between text-[10px] font-mono-tabular text-slate-600">
                            <span>Pagi: {analysis.loggedMorningGrams}g</span>
                            <span>Sore: {analysis.loggedAfternoonGrams}g</span>
                            <span className="font-semibold text-slate-800">
                              Total: {analysis.loggedDateGrams}/{analysis.dailyStandardGrams}g
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Form Input per Kandang */}
                      {isFinisher ? (
                        <div className="space-y-2">
                          <div className="grid grid-cols-2 gap-1.5">
                            <div>
                              <label
                                htmlFor={`nh623-${analysis.coop.id}`}
                                className="block text-[11px] font-medium text-slate-600 mb-0.5"
                              >
                                NH 623 (g)
                              </label>
                              <input
                                id={`nh623-${analysis.coop.id}`}
                                type="number"
                                min={0}
                                step="any"
                                value={draft.nh623Grams}
                                onChange={(e) =>
                                  updateCoopDraft(analysis, { nh623Grams: e.target.value })
                                }
                                className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg font-mono-tabular bg-white"
                              />
                            </div>
                            <div>
                              <label
                                htmlFor={`dedak-${analysis.coop.id}`}
                                className="block text-[11px] font-medium text-slate-600 mb-0.5"
                              >
                                Dedak Padi (g)
                              </label>
                              <input
                                id={`dedak-${analysis.coop.id}`}
                                type="number"
                                min={0}
                                step="any"
                                value={draft.dedakGrams}
                                onChange={(e) =>
                                  updateCoopDraft(analysis, { dedakGrams: e.target.value })
                                }
                                className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg font-mono-tabular bg-white"
                              />
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={draft.cornEnabled}
                                onChange={(e) =>
                                  updateCoopDraft(analysis, { cornEnabled: e.target.checked })
                                }
                                className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                              />
                              Jagung Giling (g)
                            </label>
                            <div className="flex items-center gap-2">
                              {isCustom && (
                                <button
                                  type="button"
                                  onClick={() => resetCoopDraft(analysis.coop.id)}
                                  className="text-[10px] font-medium text-slate-600 hover:text-slate-900 inline-flex items-center gap-0.5 whitespace-nowrap"
                                >
                                  <RotateCcw className="w-2.5 h-2.5" />
                                  Standar ({analysis.sessionStandardGrams}g)
                                </button>
                              )}
                              {draft.cornEnabled && (
                                <input
                                  type="number"
                                  aria-label={`Jagung Giling ${analysis.coop.name}`}
                                  min={0}
                                  step="any"
                                  value={draft.cornGrams}
                                  onChange={(e) =>
                                    updateCoopDraft(analysis, { cornGrams: e.target.value })
                                  }
                                  className="w-24 px-2 py-1 text-xs border border-slate-300 rounded-lg font-mono-tabular text-right bg-white"
                                />
                              )}
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <div className="grid grid-cols-2 gap-1.5">
                            <div>
                              <label
                                htmlFor={`feed-${analysis.coop.id}`}
                                className="block text-[11px] font-medium text-slate-600 mb-0.5"
                              >
                                Jenis Pakan
                              </label>
                              <select
                                id={`feed-${analysis.coop.id}`}
                                value={draft.primaryFeed}
                                onChange={(e) =>
                                  updateCoopDraft(analysis, {
                                    primaryFeed: e.target.value as FeedType,
                                  })
                                }
                                className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                              >
                                <option value="New Hope 811">New Hope 811</option>
                                <option value="New Hope 623">New Hope 623</option>
                                <option value="Dedak Padi">Dedak Padi</option>
                                <option value="Jagung Giling">Jagung Giling</option>
                              </select>
                            </div>
                            <div>
                              <label
                                htmlFor={`gram-${analysis.coop.id}`}
                                className="block text-[11px] font-medium text-slate-600 mb-0.5"
                              >
                                Takaran Sesi (g)
                              </label>
                              <input
                                id={`gram-${analysis.coop.id}`}
                                type="number"
                                min={1}
                                step="any"
                                value={draft.primaryGrams}
                                onChange={(e) =>
                                  updateCoopDraft(analysis, { primaryGrams: e.target.value })
                                }
                                className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg font-mono-tabular bg-white"
                              />
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={draft.mixEnabled}
                                onChange={(e) =>
                                  updateCoopDraft(analysis, { mixEnabled: e.target.checked })
                                }
                                className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                              />
                              Campur pakan kedua
                            </label>
                            {isCustom && (
                              <button
                                type="button"
                                onClick={() => resetCoopDraft(analysis.coop.id)}
                                className="text-[10px] font-medium text-slate-600 hover:text-slate-900 inline-flex items-center gap-0.5"
                              >
                                <RotateCcw className="w-2.5 h-2.5" />
                                Standar ({analysis.sessionStandardGrams}g)
                              </button>
                            )}
                          </div>

                          {draft.mixEnabled && (
                            <div className="grid grid-cols-2 gap-1.5 p-2 bg-slate-50 border border-slate-200 rounded-lg">
                              <select
                                aria-label={`Jenis pakan campuran ${analysis.coop.name}`}
                                value={draft.mixFeed}
                                onChange={(e) =>
                                  updateCoopDraft(analysis, {
                                    mixFeed: e.target.value as FeedType,
                                  })
                                }
                                className="w-full px-1.5 py-1 text-[11px] border border-slate-300 rounded bg-white"
                              >
                                <option value="Dedak Padi">Dedak Padi</option>
                                <option value="Jagung Giling">Jagung Giling</option>
                                <option value="New Hope 811">New Hope 811</option>
                                <option value="New Hope 623">New Hope 623</option>
                              </select>
                              <input
                                type="number"
                                aria-label={`Takaran campuran ${analysis.coop.name}`}
                                min={1}
                                step="any"
                                value={draft.mixGrams}
                                onChange={(e) =>
                                  updateCoopDraft(analysis, { mixGrams: e.target.value })
                                }
                                placeholder="gram"
                                className="w-full px-1.5 py-1 text-[11px] border border-slate-300 rounded bg-white font-mono-tabular"
                              />
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={busy || analysis.totalBirds === 0}
                      onClick={() => handleGrowerCoopFeedAction(analysis)}
                      className={`w-full py-2 px-3 text-xs font-medium rounded-lg transition-colors disabled:opacity-40 ${
                        currentSessionLogged > 0
                          ? 'bg-teal-50 text-teal-900 border border-teal-300 hover:bg-teal-100'
                          : 'bg-teal-700 hover:bg-teal-800 text-white'
                      }`}
                    >
                      {currentSessionLogged > 0
                        ? `Tambah ${session} Lagi (`
                        : `Catat ${session} (`}
                      {isFinisher
                        ? `${finisherTotalPreview} g`
                        : `${Number(draft.primaryGrams) || 0} g${
                            draft.mixEnabled && Number(draft.mixGrams) > 0
                              ? ` + ${Number(draft.mixGrams)} g`
                              : ''
                          }`}
                      )
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Pakan Indukan (Tetap Seperti Sekarang) */}
        <div className="bg-white border border-slate-200/90 shadow-xs rounded-xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                Pemberian Pakan Seluruh Koloni Indukan
              </h3>
              <span className="text-[10px] font-semibold text-slate-700 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded">
                Takaran Tetap
              </span>
              <span
                className={`text-[11px] font-semibold ${
                  indukanRec.isStockTight ? 'text-amber-700' : 'text-teal-700'
                }`}
              >
                ·{' '}
                {indukanRec.isStockTight
                  ? 'Stok menipis · Saran 1x/hari (hemat pakan)'
                  : 'Stok memadai · Bisa 2x/hari'}
              </span>
            </div>
            <p className="text-xs text-slate-600">
              <span className="font-semibold text-slate-800">NH 623:</span> 645 g × 2 (1.290 g) +{' '}
              <span className="font-semibold text-slate-800">Dedak Padi:</span> 600 g × 2 (1.200 g)
              — untuk seluruh {indukanCoops.length || 1} kandang indukan per pemberian.
            </p>
          </div>
          <button
            type="button"
            disabled={busy || coops.length === 0}
            onClick={handleIndukanFeedAction}
            className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium rounded-lg transition-colors disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            Catat Seluruh Indukan ({session})
          </button>
        </div>

        {/* Input Manual / Kustom Opsional */}
        <div className="bg-white border border-slate-200/90 shadow-xs rounded-xl overflow-hidden">
          <button
            type="button"
            onClick={() => setShowCustomForm((v) => !v)}
            className="w-full px-5 py-3 flex items-center justify-between text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <span>Input Kustom / Takaran Manual (Jagung Giling atau Takaran Khusus)</span>
            <ChevronDown
              className={`w-4 h-4 transition-transform ${showCustomForm ? 'rotate-180' : ''}`}
            />
          </button>

          {showCustomForm && (
            <form onSubmit={handleFeedSubmit} className="p-5 pt-2 border-t border-slate-200 space-y-4">
              <div className="flex flex-wrap gap-1.5">
                {FEEDING_STANDARDS.map((std) => (
                  <button
                    key={std.ageGroup}
                    type="button"
                    onClick={() => applyStandardPreset(std.ageGroup, 1)}
                    className="px-2.5 py-1 text-[11px] bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md"
                  >
                    Isi Template {std.ageGroup}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div>
                  <label htmlFor="fd-date" className="block text-xs font-medium text-slate-700 mb-1">
                    Tanggal
                  </label>
                  <input
                    id="fd-date"
                    type="date"
                    value={feedDate}
                    onChange={(e) => setFeedDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label htmlFor="fd-ses" className="block text-xs font-medium text-slate-700 mb-1">
                    Waktu Pemberian
                  </label>
                  <select
                    id="fd-ses"
                    value={session}
                    onChange={(e) => setSession(e.target.value as FeedSession)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Pagi">Pagi</option>
                    <option value="Sore">Sore</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="fd-coop" className="block text-xs font-medium text-slate-700 mb-1">
                    Kandang
                  </label>
                  <select
                    id="fd-coop"
                    value={selectedCoopId}
                    onChange={(e) => setCoopId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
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
                  <label htmlFor="fd-age" className="block text-xs font-medium text-slate-700 mb-1">
                    Kelompok Usia
                  </label>
                  <select
                    id="fd-age"
                    value={ageGroup}
                    onChange={(e) => setAgeGroup(e.target.value as FeedAgeGroup)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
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
                  <label htmlFor="fd-type" className="block text-xs font-medium text-slate-700 mb-1">
                    Jenis Pakan Utama
                  </label>
                  <select
                    id="fd-type"
                    value={primaryFeed}
                    onChange={(e) => setPrimaryFeed(e.target.value as FeedType)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="New Hope 811">New Hope 811</option>
                    <option value="New Hope 623">New Hope 623</option>
                    <option value="Dedak Padi">Dedak Padi</option>
                    <option value="Jagung Giling">Jagung Giling</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="fd-gram" className="block text-xs font-medium text-slate-700 mb-1">
                    Takaran (gram)
                  </label>
                  <input
                    id="fd-gram"
                    type="number"
                    min={1}
                    value={primaryGrams}
                    onChange={(e) => setPrimaryGrams(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label htmlFor="fd-cont" className="block text-xs font-medium text-slate-700 mb-1">
                    Takaran Wadah
                  </label>
                  <input
                    id="fd-cont"
                    type="text"
                    value={primaryContainer}
                    onChange={(e) => setPrimaryContainer(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-4">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useComboDedak}
                    onChange={(e) => setUseComboDedak(e.target.checked)}
                    className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                  />
                  Tambahkan campuran Dedak Padi sekaligus (usia 46–90 hari / Indukan)
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useComboCorn}
                    onChange={(e) => setUseComboCorn(e.target.checked)}
                    className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                  />
                  Tambahkan campuran Jagung Giling sekaligus (usia 46–90 hari)
                </label>
              </div>

              {useComboDedak && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <div>
                    <label htmlFor="fd-dedak-g" className="block text-xs font-medium text-slate-700 mb-1">
                      Takaran Dedak Padi (gram)
                    </label>
                    <input
                      id="fd-dedak-g"
                      type="number"
                      min={1}
                      value={dedakGrams}
                      onChange={(e) => setDedakGrams(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label htmlFor="fd-dedak-c" className="block text-xs font-medium text-slate-700 mb-1">
                      Wadah Dedak
                    </label>
                    <input
                      id="fd-dedak-c"
                      type="text"
                      value={dedakContainer}
                      onChange={(e) => setDedakContainer(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                </div>
              )}

              {useComboCorn && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <div>
                    <label htmlFor="fd-corn-g" className="block text-xs font-medium text-slate-700 mb-1">
                      Takaran Jagung Giling (gram)
                    </label>
                    <input
                      id="fd-corn-g"
                      type="number"
                      min={1}
                      value={cornGrams}
                      onChange={(e) => setCornGrams(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label htmlFor="fd-corn-c" className="block text-xs font-medium text-slate-700 mb-1">
                      Wadah Jagung Giling
                    </label>
                    <input
                      id="fd-corn-c"
                      type="text"
                      value={cornContainer}
                      onChange={(e) => setCornContainer(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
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
                  className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 bg-teal-700 text-white text-xs font-medium rounded-lg hover:bg-teal-800 transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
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
          <h2 className="text-xl font-bold text-slate-900">
            Gudang Pakan &amp; Prediksi Habis Stok
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Harga New Hope 811 &amp; 623 per sak 50 kg, serta Dedak &amp; Jagung Giling dengan
            harga fluktuatif per kg.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleRestockSubmit}
            className="lg:col-span-4 bg-white border border-slate-200/90 shadow-xs rounded-xl p-5 space-y-3.5"
          >
            <h3 className="text-sm font-bold text-slate-900">Tambah / Restok Gudang Pakan</h3>
            {restockError && (
              <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {restockError}
              </div>
            )}
            {restockSuccess && (
              <div className="p-2.5 rounded-lg bg-teal-50 border border-teal-200 text-xs text-teal-800 flex items-center gap-1.5">
                <Check className="w-4 h-4 shrink-0" />
                {restockSuccess}
              </div>
            )}
            <div>
              <label htmlFor="rs-type" className="block text-xs font-medium text-slate-700 mb-1">
                Jenis Pakan
              </label>
              <select
                id="rs-type"
                value={restockType}
                onChange={(e) => handleSelectRestockType(e.target.value as FeedType)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="New Hope 811">New Hope 811 (Protein 20%)</option>
                <option value="New Hope 623">New Hope 623 (Protein 17%)</option>
                <option value="Dedak Padi">Dedak Padi</option>
                <option value="Jagung Giling">Jagung Giling</option>
              </select>
              <p className="text-[11px] text-slate-500 mt-1">
                Acuan: {FEED_DEFAULTS[restockType].priceRangeNote}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="rs-mode" className="block text-xs font-medium text-slate-700 mb-1">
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
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="sak">Sak (50 kg)</option>
                  <option value="kg">Kilogram (kg)</option>
                </select>
              </div>
              <div>
                <label htmlFor="rs-qty" className="block text-xs font-medium text-slate-700 mb-1">
                  Jumlah ({restockMode})
                </label>
                <input
                  id="rs-qty"
                  type="number"
                  min={0.1}
                  step="any"
                  value={restockQty}
                  onChange={(e) => setRestockQty(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="rs-price" className="block text-xs font-medium text-slate-700 mb-1">
                  Harga per {restockMode} (Rp)
                </label>
                <input
                  id="rs-price"
                  type="number"
                  min={0}
                  value={restockPrice}
                  onChange={(e) => setRestockPrice(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                />
              </div>
              <div>
                <label htmlFor="rs-date" className="block text-xs font-medium text-slate-700 mb-1">
                  Tanggal Beli
                </label>
                <input
                  id="rs-date"
                  type="date"
                  value={restockDate}
                  onChange={(e) => setRestockDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                />
              </div>
            </div>
            <div>
              <label htmlFor="rs-note" className="block text-xs font-medium text-slate-700 mb-1">
                Keterangan Toko / Pemasok
              </label>
              <input
                id="rs-note"
                type="text"
                value={restockNote}
                onChange={(e) => setRestockNote(e.target.value)}
                placeholder="Contoh: Toko Pakan Jaya"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={restockExpense}
                onChange={(e) => setRestockExpense(e.target.checked)}
                className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
              />
              Potong dari Modal Peternakan (catat pengeluaran pakan)
            </label>
            <div className="text-xs font-medium text-slate-800 font-mono-tabular">
              Total Belanja: {formatRupiah((Number(restockQty) || 0) * (Number(restockPrice) || 0))}
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2 px-4 bg-teal-700 text-white text-xs font-medium rounded-lg hover:bg-teal-800 transition-colors flex items-center justify-center gap-1.5"
            >
              <PackagePlus className="w-4 h-4" />
              Simpan Stok Pakan
            </button>
          </form>

          <div className="lg:col-span-8 bg-white border border-slate-200/90 shadow-xs rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                    <th className="py-3 px-4 font-medium">Jenis Pakan</th>
                    <th className="py-3 px-4 font-medium text-right">Stok Tersedia</th>
                    <th className="py-3 px-4 font-medium text-right">Harga / Kg</th>
                    <th className="py-3 px-4 font-medium text-right">Pemakaian / Hari</th>
                    <th className="py-3 px-4 font-medium text-right">Perkiraan Habis</th>
                    <th className="py-3 px-4 font-medium text-right">Status</th>
                    <th className="py-3 px-4 font-medium text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                  {forecasts.map((f) => {
                    const stockObj = feedStocks.find((s) => s.feedType === f.feedType);
                    const def = FEED_DEFAULTS[f.feedType];
                    return (
                      <tr key={f.feedType} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{f.feedType}</div>
                          <div className="text-[11px] text-slate-500">{def.proteinNote}</div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-slate-900 whitespace-nowrap">
                          {f.stockKg.toFixed(2)} kg
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular text-slate-700 whitespace-nowrap">
                          {formatRupiah(stockObj?.unitPricePerKg ?? def.unitPricePerKg)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular text-slate-600 whitespace-nowrap">
                          {f.dailyUsageKg > 0 ? `${f.dailyUsageKg.toFixed(2)} kg/hr` : '-'}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular text-slate-800 whitespace-nowrap">
                          {f.daysRemaining !== null ? `${f.daysRemaining} hari` : '-'}
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-semibold text-xs whitespace-nowrap ${
                            f.status === 'Habis'
                              ? 'text-red-700'
                              : f.status === 'Perlu Restok'
                              ? 'text-amber-700'
                              : 'text-teal-700'
                          }`}
                        >
                          {f.status}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            aria-label={`Koreksi stok ${f.feedType}`}
                            onClick={() => openCorrectStockModal(f)}
                            className="px-2.5 py-1 text-xs border border-slate-300 rounded-md hover:bg-slate-100 text-slate-700 inline-flex items-center gap-1 whitespace-nowrap"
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
            <h2 className="text-xl font-bold text-slate-900">
              Riwayat Pemberian Pakan Harian
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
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
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono-tabular bg-white"
            />
            <select
              aria-label="Filter kandang pakan"
              value={historyCoopFilter}
              onChange={(e) => setHistoryCoopFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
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
                className="text-xs text-slate-500 hover:text-slate-900 underline"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 shadow-xs rounded-xl overflow-hidden">
          {filteredLogs.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Belum ada riwayat pemberian pakan tercatat.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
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
                <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                  {filteredLogs.map((l) => {
                    const coop = coops.find((c) => c.id === l.coopId);
                    const isWholeIndukan =
                      l.ageGroup === 'Indukan' &&
                      l.notes.toLowerCase().includes('seluruh koloni indukan');
                    return (
                      <tr key={l.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono-tabular text-slate-700 whitespace-nowrap">
                          {l.date}
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-900">{l.session}</td>
                        <td className="py-3 px-4 text-slate-700">
                          {isWholeIndukan
                            ? `Seluruh Koloni Indukan (${indukanCoops.length || 1} kandang)`
                            : coop?.name || '-'}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600">{l.ageGroup}</td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">{l.feedType}</div>
                          <div className="text-[11px] text-slate-500">{l.containerNote}</div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular whitespace-nowrap">
                          {l.gramsUsed} g
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular text-slate-700 whitespace-nowrap">
                          {formatRupiah(l.cost)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              aria-label={`Edit pakan ${l.date} ${l.session} ${l.feedType}`}
                              onClick={() => openEditLogModal(l)}
                              className="px-2 py-1 text-xs border border-slate-300 rounded-md hover:bg-slate-100 text-slate-700 inline-flex items-center gap-1 whitespace-nowrap"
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
                              className="px-2 py-1 text-xs border border-slate-300 rounded-md hover:bg-red-50 text-red-700 inline-flex items-center gap-1 whitespace-nowrap"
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
            className="bg-white border border-slate-200/90 shadow-xs rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Koreksi Stok {correctStockTarget.feedType}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Sesuaikan stok fisik gudang jika ada selisih timbang. Koreksi ini tidak mencatat
                pengeluaran baru di Keuangan.
              </p>
            </div>
            {correctError && (
              <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {correctError}
              </div>
            )}
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
              <span className="text-slate-600">Stok Tercatat Saat Ini</span>
              <span className="font-mono-tabular font-semibold text-slate-900">
                {correctStockTarget.stockKg.toFixed(2)} kg
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="kor-kg" className="block text-xs font-medium text-slate-700 mb-1">
                  Stok Fisik Aktual (kg)
                </label>
                <input
                  id="kor-kg"
                  type="number"
                  min={0}
                  step="any"
                  value={correctKg}
                  onChange={(e) => setCorrectKg(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                />
              </div>
              <div>
                <label htmlFor="kor-price" className="block text-xs font-medium text-slate-700 mb-1">
                  Harga / Kg (Rp)
                </label>
                <input
                  id="kor-price"
                  type="number"
                  min={0}
                  value={correctPrice}
                  onChange={(e) => setCorrectPrice(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                />
              </div>
            </div>
            {(() => {
              const diff = (Number(correctKg) || 0) - correctStockTarget.stockKg;
              return (
                <div className="text-xs text-slate-600 font-mono-tabular">
                  Selisih Penyesuaian:{' '}
                  <span
                    className={`font-semibold ${
                      diff > 0
                        ? 'text-teal-700'
                        : diff < 0
                        ? 'text-amber-700'
                        : 'text-slate-700'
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
                className="px-4 py-2 text-xs border border-slate-300 rounded-lg text-slate-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-medium bg-teal-700 text-white rounded-lg hover:bg-teal-800 disabled:opacity-50"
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
            className="bg-white border border-slate-200/90 shadow-xs rounded-xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div>
              <h3 className="text-base font-bold text-slate-900">Edit Riwayat Pemberian Pakan</h3>
              <p className="text-xs text-slate-500 mt-0.5">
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
                <label htmlFor="ed-fd-date" className="block text-xs font-medium text-slate-700 mb-1">
                  Tanggal
                </label>
                <input
                  id="ed-fd-date"
                  type="date"
                  value={editLogDate}
                  onChange={(e) => setEditLogDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                />
              </div>
              <div>
                <label htmlFor="ed-fd-ses" className="block text-xs font-medium text-slate-700 mb-1">
                  Sesi
                </label>
                <select
                  id="ed-fd-ses"
                  value={editLogSession}
                  onChange={(e) => setEditLogSession(e.target.value as FeedSession)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Pagi">Pagi</option>
                  <option value="Sore">Sore</option>
                </select>
              </div>
              <div>
                <label htmlFor="ed-fd-coop" className="block text-xs font-medium text-slate-700 mb-1">
                  Kandang
                </label>
                <select
                  id="ed-fd-coop"
                  value={editLogCoopId}
                  onChange={(e) => setEditLogCoopId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {coops.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({COOP_TYPE_META[c.type].label})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="ed-fd-age" className="block text-xs font-medium text-slate-700 mb-1">
                  Kelompok Usia
                </label>
                <select
                  id="ed-fd-age"
                  value={editLogAgeGroup}
                  onChange={(e) => setEditLogAgeGroup(e.target.value as FeedAgeGroup)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="0-21">0-21 hari</option>
                  <option value="21-45">21-45 hari</option>
                  <option value="46-90">46-90 hari</option>
                  <option value="Indukan">Indukan</option>
                </select>
              </div>
              <div>
                <label htmlFor="ed-fd-type" className="block text-xs font-medium text-slate-700 mb-1">
                  Jenis Pakan
                </label>
                <select
                  id="ed-fd-type"
                  value={editLogFeedType}
                  onChange={(e) => setEditLogFeedType(e.target.value as FeedType)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="New Hope 811">New Hope 811</option>
                  <option value="New Hope 623">New Hope 623</option>
                  <option value="Dedak Padi">Dedak Padi</option>
                  <option value="Jagung Giling">Jagung Giling</option>
                </select>
              </div>
              <div>
                <label htmlFor="ed-fd-grams" className="block text-xs font-medium text-slate-700 mb-1">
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
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                />
              </div>
            </div>
            <div>
              <label htmlFor="ed-fd-cont" className="block text-xs font-medium text-slate-700 mb-1">
                Keterangan Wadah
              </label>
              <input
                id="ed-fd-cont"
                type="text"
                value={editLogContainer}
                onChange={(e) => setEditLogContainer(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="ed-fd-notes" className="block text-xs font-medium text-slate-700 mb-1">
                Catatan
              </label>
              <input
                id="ed-fd-notes"
                type="text"
                value={editLogNotes}
                onChange={(e) => setEditLogNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            {(() => {
              const st = feedStocks.find((s) => s.feedType === editLogFeedType);
              const price = st?.unitPricePerKg ?? FEED_DEFAULTS[editLogFeedType].unitPricePerKg;
              const estCost = Math.round(((Number(editLogGrams) || 0) / 1000) * price);
              return (
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                  <span className="text-slate-600">Biaya Baru (Alokasi HPP)</span>
                  <span className="font-mono-tabular font-semibold text-teal-800">
                    {formatRupiah(estCost)}
                  </span>
                </div>
              );
            })()}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditLogTarget(null)}
                className="px-4 py-2 text-xs border border-slate-300 rounded-lg text-slate-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-medium bg-teal-700 text-white rounded-lg hover:bg-teal-800 disabled:opacity-50"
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
          <div className="bg-white border border-slate-200/90 shadow-xs rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900">Hapus Riwayat Pakan?</h3>
            {deleteLogError && (
              <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {deleteLogError}
              </div>
            )}
            <p className="text-xs text-slate-600 leading-relaxed">
              Catatan pemberian pakan{' '}
              <span className="font-semibold text-slate-900">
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
                className="px-4 py-2 text-xs border border-slate-300 rounded-lg text-slate-700"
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
