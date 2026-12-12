import React, { useMemo, useState } from 'react';
import { ArrowRightLeft, Pencil, Plus, ShoppingBag, Skull, Trash2 } from 'lucide-react';
import {
  BREEDS,
  BreedType,
  COOP_TYPE_META,
  Coop,
  CoopType,
  FeedStock,
  FlockBatch,
  FlockMovement,
  FlockSource,
  PriceReference,
  SexType,
} from '../types/farm';
import {
  buildAgeGroupHppMatrix,
  calculateAgeDays,
  calculateFlockEconomics,
  extractReadableError,
  formatChickenAge,
  formatRupiah,
  getCoopDefaultCapacity,
  getCoopLiveOccupancy,
  getCoopMaxCapacity,
  getEffectiveCoopCapacity,
  getHatchDateFromAgeDays,
  getIndukanFeedingRecommendation,
  getTodayISO,
  resolveFlockOriginCoopName,
  validateCoopCapacityValue,
  validateCoopPlacement,
} from '../utils/farmCalculations';

interface CoopsAndFlocksSectionProps {
  coops: Coop[];
  flocks: FlockBatch[];
  movements: FlockMovement[];
  feedStocks: FeedStock[];
  priceReferences: PriceReference[];
  onAddCoop: (input: { name: string; type: CoopType; capacity: number; notes: string }) => Promise<unknown>;
  onUpdateCoop: (input: {
    coopId: string;
    name: string;
    type: CoopType;
    capacity: number;
    notes: string;
  }) => Promise<void>;
  onDeleteCoop: (coopId: string) => Promise<void>;
  onAddFlock: (input: {
    coopId: string;
    breed: BreedType;
    sex: SexType;
    hatchDate: string;
    quantity: number;
    source: FlockSource;
    acquisitionCostPerBird: number;
    notes: string;
    recordFinanceExpense?: boolean;
  }) => Promise<unknown>;
  onUpdateFlock: (input: {
    flock: FlockBatch;
    breed: BreedType;
    sex: SexType;
    hatchDate: string;
    quantity: number;
    acquisitionCostPerBird: number;
    notes: string;
  }) => Promise<void>;
  onMoveFlock: (input: {
    flock: FlockBatch;
    targetCoopId: string;
    quantity: number;
    date: string;
    reason: string;
  }) => Promise<void>;
  onRecordMortality: (input: {
    flock: FlockBatch;
    quantity: number;
    date: string;
    reason: string;
  }) => Promise<void>;
  onQuickSellFlock: (input: {
    flock: FlockBatch;
    quantity: number;
    unitPrice: number;
    buyer: string;
    date: string;
  }) => Promise<void>;
}

export const CoopsAndFlocksSection: React.FC<CoopsAndFlocksSectionProps> = ({
  coops,
  flocks,
  movements,
  feedStocks,
  priceReferences,
  onAddCoop,
  onUpdateCoop,
  onDeleteCoop,
  onAddFlock,
  onUpdateFlock,
  onMoveFlock,
  onRecordMortality,
  onQuickSellFlock,
}) => {
  const today = getTodayISO();

  // Coop form
  const [coopName, setCoopName] = useState('');
  const [coopType, setCoopType] = useState<CoopType>('DOC');
  const [coopCapacity, setCoopCapacity] = useState(
    String(getCoopDefaultCapacity('DOC'))
  );
  const [coopNotes, setCoopNotes] = useState('');
  const [coopError, setCoopError] = useState<string | null>(null);

  // Flock form
  const [flockCoopId, setFlockCoopId] = useState('');
  const [flockBreed, setFlockBreed] = useState<BreedType>('Sengkuni 1');
  const [flockSex, setFlockSex] = useState<SexType>('Campuran');
  const [flockHatchDate, setFlockHatchDate] = useState(today);
  const [flockQty, setFlockQty] = useState('25');
  const [flockSource, setFlockSource] = useState<FlockSource>('beli_peternak');
  const [flockCost, setFlockCost] = useState('8500');
  const [flockRecordExpense, setFlockRecordExpense] = useState(true);
  const [flockNotes, setFlockNotes] = useState('');
  const [flockError, setFlockError] = useState<string | null>(null);

  // Filters
  const [filterCoop, setFilterCoop] = useState('ALL');
  const [filterBreed, setFilterBreed] = useState('ALL');
  const [onlyHarvestReady, setOnlyHarvestReady] = useState(false);

  // Action Modals
  const [moveTarget, setMoveTarget] = useState<FlockBatch | null>(null);
  const [moveToCoopId, setMoveToCoopId] = useState('');
  const [moveQty, setMoveQty] = useState('1');
  const [moveReason, setMoveReason] = useState('Pindah fase / optimasi pakan');

  const [mortTarget, setMortTarget] = useState<FlockBatch | null>(null);
  const [mortQty, setMortQty] = useState('1');
  const [mortReason, setMortReason] = useState('Sakit / Kematian wajar');

  const [sellTarget, setSellTarget] = useState<FlockBatch | null>(null);
  const [sellQty, setSellQty] = useState('1');
  const [sellPrice, setSellPrice] = useState('35000');
  const [sellBuyer, setSellBuyer] = useState('');

  // Edit Coop Modal
  const [editCoopTarget, setEditCoopTarget] = useState<Coop | null>(null);
  const [editCoopName, setEditCoopName] = useState('');
  const [editCoopType, setEditCoopType] = useState<CoopType>('DOC');
  const [editCoopCap, setEditCoopCap] = useState('50');
  const [editCoopNotes, setEditCoopNotes] = useState('');

  // Edit Flock Modal
  const [editFlockTarget, setEditFlockTarget] = useState<FlockBatch | null>(null);
  const [editFlockBreed, setEditFlockBreed] = useState<BreedType>('Sengkuni 1');
  const [editFlockSex, setEditFlockSex] = useState<SexType>('Campuran');
  const [editFlockQty, setEditFlockQty] = useState('1');
  const [editFlockHatchDate, setEditFlockHatchDate] = useState(today);
  const [editFlockAgeDays, setEditFlockAgeDays] = useState('0');
  const [editFlockCost, setEditFlockCost] = useState('0');
  const [editFlockNotes, setEditFlockNotes] = useState('');

  const [modalError, setModalError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const sortedCoops = useMemo(
    () =>
      [...coops].sort((a, b) =>
        a.name.localeCompare(b.name, 'id', { numeric: true, sensitivity: 'base' })
      ),
    [coops]
  );

  const effectiveCoopId = flockCoopId || sortedCoops[0]?.id || '';

  const indukanRec = useMemo(
    () => getIndukanFeedingRecommendation(feedStocks),
    [feedStocks]
  );

  const econOptions = useMemo(
    () => ({
      coops,
      allFlocks: flocks,
      feedStocks,
      indukanSessionsPerDay: indukanRec.recommendedSessionsPerDay,
    }),
    [coops, flocks, feedStocks, indukanRec.recommendedSessionsPerDay]
  );

  const enrichedFlocks = useMemo(() => {
    return flocks
      .filter((f) => f.quantity > 0)
      .map((f) => {
        const coop = coops.find((c) => c.id === f.coopId);
        const econ = calculateFlockEconomics(f, priceReferences, today, econOptions);
        const isIndukan = coop?.type === 'INDUKAN';
        const originCoopName = resolveFlockOriginCoopName(f, movements, coops);
        return {
          flock: f,
          coop,
          coopName: coop?.name ?? 'Tanpa Kandang',
          originCoopName,
          isIndukan,
          harvestReady: !isIndukan && econ.harvestReady,
          econ,
        };
      })
      .filter((item) => {
        if (filterCoop !== 'ALL' && item.flock.coopId !== filterCoop) return false;
        if (filterBreed !== 'ALL' && item.flock.breed !== filterBreed) return false;
        if (onlyHarvestReady && !item.harvestReady) return false;
        return true;
      })
      .sort((a, b) => {
        const byCoop = a.coopName.localeCompare(b.coopName, 'id', {
          numeric: true,
          sensitivity: 'base',
        });
        if (byCoop !== 0) return byCoop;
        const byHatch = a.flock.hatchDate.localeCompare(b.flock.hatchDate);
        if (byHatch !== 0) return byHatch;
        return a.flock.breed.localeCompare(b.flock.breed, 'id');
      });
  }, [flocks, coops, movements, priceReferences, today, econOptions, filterCoop, filterBreed, onlyHarvestReady]);

  const coopRecapGroups = useMemo(() => {
    return sortedCoops
      .filter((coop) => filterCoop === 'ALL' || coop.id === filterCoop)
      .map((coop) => {
        const items = enrichedFlocks.filter((item) => item.flock.coopId === coop.id);
        const totalBirds = flocks
          .filter((f) => f.coopId === coop.id && f.quantity > 0)
          .reduce((sum, f) => sum + f.quantity, 0);
        const filteredBirds = items.reduce((sum, item) => sum + item.flock.quantity, 0);
        return {
          coop,
          items,
          totalBirds,
          filteredBirds,
        };
      })
      .filter((group) => {
        if (filterBreed === 'ALL' && !onlyHarvestReady) return true;
        return group.items.length > 0;
      });
  }, [sortedCoops, enrichedFlocks, flocks, filterCoop, filterBreed, onlyHarvestReady]);

  const ageHppMatrix = useMemo(
    () => buildAgeGroupHppMatrix(flocks, priceReferences, today, econOptions),
    [flocks, priceReferences, today, econOptions]
  );

  const handleCreateCoop = async (e: React.FormEvent) => {
    e.preventDefault();
    setCoopError(null);
    if (!coopName.trim()) {
      setCoopError('Nama kandang wajib diisi.');
      return;
    }
    let validatedCap: number;
    try {
      validatedCap = validateCoopCapacityValue(coopType, Number(coopCapacity));
    } catch (err) {
      setCoopError(extractReadableError(err, 'Kapasitas kandang tidak valid.'));
      return;
    }
    setBusy(true);
    try {
      await onAddCoop({
        name: coopName,
        type: coopType,
        capacity: validatedCap,
        notes: coopNotes,
      });
      setCoopName('');
      setCoopNotes('');
      setCoopCapacity(String(getCoopDefaultCapacity(coopType)));
    } catch (err) {
      setCoopError(extractReadableError(err, 'Gagal menyimpan kandang.'));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCoop = async (coop: Coop) => {
    const liveCount = getCoopLiveOccupancy(coop.id, flocks);
    if (liveCount > 0) {
      setCoopError(
        `Kandang "${coop.name}" masih berisi ${liveCount} ekor ayam. Pindahkan atau jual ayam terlebih dahulu.`
      );
      return;
    }
    setCoopError(null);
    setBusy(true);
    try {
      await onDeleteCoop(coop.id);
    } catch (err) {
      setCoopError(extractReadableError(err, 'Gagal menghapus kandang.'));
    } finally {
      setBusy(false);
    }
  };

  const handleCreateFlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setFlockError(null);
    if (!effectiveCoopId) {
      setFlockError('Buat minimal 1 kandang terlebih dahulu.');
      return;
    }
    const qty = Math.round(Number(flockQty) || 0);
    if (qty <= 0) {
      setFlockError('Jumlah ayam harus lebih dari 0.');
      return;
    }
    const targetCoop = coops.find((c) => c.id === effectiveCoopId);
    if (targetCoop) {
      try {
        validateCoopPlacement(
          targetCoop,
          getCoopLiveOccupancy(targetCoop.id, flocks),
          qty
        );
      } catch (err) {
        setFlockError(extractReadableError(err, 'Kapasitas kandang tujuan tidak mencukupi.'));
        return;
      }
    }
    setBusy(true);
    try {
      await onAddFlock({
        coopId: effectiveCoopId,
        breed: flockBreed,
        sex: flockSex,
        hatchDate: flockHatchDate,
        quantity: qty,
        source: flockSource,
        acquisitionCostPerBird: Number(flockCost) || 0,
        notes: flockNotes,
        recordFinanceExpense: flockSource === 'beli_peternak' && flockRecordExpense,
      });
      setFlockQty('10');
      setFlockNotes('');
    } catch (err) {
      setFlockError(extractReadableError(err, 'Gagal menambahkan data ayam.'));
    } finally {
      setBusy(false);
    }
  };

  const submitMove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moveTarget || !moveToCoopId) return;
    setModalError(null);
    if (moveToCoopId === moveTarget.coopId) {
      setModalError('Pilih kandang tujuan yang berbeda dari kandang asal.');
      return;
    }
    const qty = Math.round(Number(moveQty) || 0);
    if (qty < 1 || qty > moveTarget.quantity) {
      setModalError(`Jumlah pindah harus antara 1 dan ${moveTarget.quantity} ekor.`);
      return;
    }
    const targetCoop = coops.find((c) => c.id === moveToCoopId);
    if (targetCoop) {
      try {
        validateCoopPlacement(
          targetCoop,
          getCoopLiveOccupancy(targetCoop.id, flocks),
          qty
        );
      } catch (err) {
        setModalError(extractReadableError(err, 'Kapasitas kandang tujuan tidak mencukupi.'));
        return;
      }
    }
    setBusy(true);
    try {
      await onMoveFlock({
        flock: moveTarget,
        targetCoopId: moveToCoopId,
        quantity: qty,
        date: today,
        reason: moveReason,
      });
      setMoveTarget(null);
    } catch (err) {
      setModalError(extractReadableError(err, 'Gagal memindahkan ayam.'));
    } finally {
      setBusy(false);
    }
  };

  const submitMortality = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mortTarget) return;
    setModalError(null);
    const qty = Math.round(Number(mortQty) || 0);
    if (qty < 1 || qty > mortTarget.quantity) {
      setModalError(`Jumlah ayam mati harus antara 1 dan ${mortTarget.quantity} ekor.`);
      return;
    }
    setBusy(true);
    try {
      await onRecordMortality({
        flock: mortTarget,
        quantity: qty,
        date: today,
        reason: mortReason,
      });
      setMortTarget(null);
    } catch (err) {
      setModalError(extractReadableError(err, 'Gagal mencatat kematian ayam.'));
    } finally {
      setBusy(false);
    }
  };

  const submitQuickSell = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sellTarget) return;
    setModalError(null);
    const qty = Math.round(Number(sellQty) || 0);
    if (qty < 1 || qty > sellTarget.quantity) {
      setModalError(`Jumlah penjualan harus antara 1 dan ${sellTarget.quantity} ekor.`);
      return;
    }
    setBusy(true);
    try {
      await onQuickSellFlock({
        flock: sellTarget,
        quantity: qty,
        unitPrice: Number(sellPrice) || 0,
        buyer: sellBuyer,
        date: today,
      });
      setSellTarget(null);
      setSellBuyer('');
    } catch (err) {
      setModalError(extractReadableError(err, 'Gagal mencatat penjualan ayam.'));
    } finally {
      setBusy(false);
    }
  };

  const openEditCoopModal = (coop: Coop) => {
    setModalError(null);
    setEditCoopTarget(coop);
    setEditCoopName(coop.name);
    setEditCoopType(coop.type);
    setEditCoopCap(String(coop.capacity));
    setEditCoopNotes(coop.notes);
  };

  const submitEditCoop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editCoopTarget) return;
    setModalError(null);
    if (!editCoopName.trim()) {
      setModalError('Nama kandang wajib diisi.');
      return;
    }
    let cap: number;
    try {
      cap = validateCoopCapacityValue(
        editCoopType,
        Number(editCoopCap),
        getCoopLiveOccupancy(editCoopTarget.id, flocks)
      );
    } catch (err) {
      setModalError(extractReadableError(err, 'Kapasitas kandang tidak valid.'));
      return;
    }
    setBusy(true);
    try {
      await onUpdateCoop({
        coopId: editCoopTarget.id,
        name: editCoopName,
        type: editCoopType,
        capacity: cap,
        notes: editCoopNotes,
      });
      setEditCoopTarget(null);
    } catch (err) {
      setModalError(extractReadableError(err, 'Gagal memperbarui info kandang.'));
    } finally {
      setBusy(false);
    }
  };

  const openEditFlockModal = (flock: FlockBatch) => {
    setModalError(null);
    setEditFlockTarget(flock);
    setEditFlockBreed(flock.breed);
    setEditFlockSex(flock.sex);
    setEditFlockQty(String(flock.quantity));
    setEditFlockHatchDate(flock.hatchDate);
    setEditFlockAgeDays(String(calculateAgeDays(flock.hatchDate, today)));
    setEditFlockCost(String(flock.acquisitionCostPerBird));
    setEditFlockNotes(flock.notes);
  };

  const submitEditFlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editFlockTarget) return;
    setModalError(null);
    const qty = Math.round(Number(editFlockQty));
    if (!Number.isFinite(qty) || qty < 0) {
      setModalError('Jumlah ayam tidak boleh negatif.');
      return;
    }
    if (qty > editFlockTarget.quantity) {
      const coop = coops.find((c) => c.id === editFlockTarget.coopId);
      if (coop) {
        try {
          const otherOccupancy = Math.max(
            0,
            getCoopLiveOccupancy(coop.id, flocks) - editFlockTarget.quantity
          );
          validateCoopPlacement(coop, otherOccupancy, qty);
        } catch (err) {
          setModalError(extractReadableError(err, 'Jumlah melebihi kapasitas kandang.'));
          return;
        }
      }
    }
    if (!editFlockHatchDate) {
      setModalError('Tanggal menetas wajib diisi.');
      return;
    }
    const cost = Number(editFlockCost);
    if (!Number.isFinite(cost) || cost < 0) {
      setModalError('HPP awal per ekor tidak valid.');
      return;
    }
    setBusy(true);
    try {
      await onUpdateFlock({
        flock: editFlockTarget,
        breed: editFlockBreed,
        sex: editFlockSex,
        hatchDate: editFlockHatchDate,
        quantity: qty,
        acquisitionCostPerBird: cost,
        notes: editFlockNotes,
      });
      setEditFlockTarget(null);
    } catch (err) {
      setModalError(extractReadableError(err, 'Gagal memperbarui data ayam.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* 1. Manajemen Kandang */}
      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            Kandang Ayam Kampung
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Tambah atau kurangi kandang sesuai kebutuhan fase usia (DOC 1–21h, Pembesaran 22–32h,
            Umbaran 33–60h, Panen 61–100h, dan Indukan).
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleCreateCoop}
            className="lg:col-span-4 bg-white border border-slate-200/90 shadow-xs rounded-xl p-5 space-y-3.5"
          >
            <h3 className="text-sm font-bold text-slate-900">Tambah Kandang Baru</h3>
            {coopError && (
              <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {coopError}
              </div>
            )}
            <div>
              <label htmlFor="coop-name" className="block text-xs font-medium text-slate-700 mb-1">
                Nama Kandang
              </label>
              <input
                id="coop-name"
                type="text"
                value={coopName}
                onChange={(e) => setCoopName(e.target.value)}
                placeholder="Contoh: Kandang DOC 1"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label htmlFor="coop-type" className="block text-xs font-medium text-slate-700 mb-1">
                  Jenis Kandang
                </label>
                <select
                  id="coop-type"
                  value={coopType}
                  onChange={(e) => {
                    const nextType = e.target.value as CoopType;
                    setCoopType(nextType);
                    setCoopCapacity(String(getCoopDefaultCapacity(nextType)));
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-700"
                >
                  {(Object.keys(COOP_TYPE_META) as CoopType[]).map((key) => (
                    <option key={key} value={key}>
                      {COOP_TYPE_META[key].label} ({COOP_TYPE_META[key].ageRange})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="coop-cap" className="block text-xs font-medium text-slate-700 mb-1">
                  Kapasitas (ekor)
                </label>
                <input
                  id="coop-cap"
                  type="number"
                  min={1}
                  max={getCoopMaxCapacity(coopType) ?? undefined}
                  value={coopCapacity}
                  onChange={(e) => setCoopCapacity(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular focus:outline-none focus:ring-2 focus:ring-teal-700"
                />
                {getCoopMaxCapacity(coopType) !== null && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    Maksimal {getCoopMaxCapacity(coopType)} ekor
                  </p>
                )}
              </div>
            </div>
            <div>
              <label htmlFor="coop-notes" className="block text-xs font-medium text-slate-700 mb-1">
                Catatan (opsional)
              </label>
              <input
                id="coop-notes"
                type="text"
                value={coopNotes}
                onChange={(e) => setCoopNotes(e.target.value)}
                placeholder="Contoh: Lampu pemanas 40W"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2 px-4 bg-teal-700 text-white text-xs font-medium rounded-lg hover:bg-teal-800 transition-colors flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              Simpan Kandang
            </button>
          </form>

          <div className="lg:col-span-8 bg-white border border-slate-200/90 shadow-xs rounded-xl overflow-hidden">
            {coops.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Belum ada kandang terdaftar. Tambahkan kandang di sebelah kiri untuk mulai
                mencatat ayam.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                      <th className="py-3 px-4 font-medium">Nama Kandang</th>
                      <th className="py-3 px-4 font-medium">Fase / Jenis</th>
                      <th className="py-3 px-4 font-medium text-right">Terisi / Kapasitas</th>
                      <th className="py-3 px-4 font-medium">Catatan</th>
                      <th className="py-3 px-4 font-medium text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {sortedCoops.map((c) => {
                      const filled = flocks
                        .filter((f) => f.coopId === c.id && f.quantity > 0)
                        .reduce((s, f) => s + f.quantity, 0);
                      const meta = COOP_TYPE_META[c.type];
                      return (
                        <tr key={c.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4 font-semibold text-slate-900">{c.name}</td>
                          <td className="py-3 px-4 text-xs text-slate-600">
                            {meta.label} · {meta.ageRange}
                          </td>
                          <td className="py-3 px-4 text-right font-mono-tabular text-slate-900 whitespace-nowrap">
                            {filled} / {c.capacity} ekor
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-500">{c.notes || '-'}</td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center justify-end gap-1">
                              <button
                                type="button"
                                aria-label={`Edit kandang ${c.name}`}
                                onClick={() => openEditCoopModal(c)}
                                className="px-2 py-1 text-xs border border-slate-300 rounded-md hover:bg-slate-100 text-slate-700 inline-flex items-center gap-1 whitespace-nowrap"
                              >
                                <Pencil className="w-3 h-3" />
                                Edit
                              </button>
                              <button
                                type="button"
                                aria-label={`Hapus ${c.name}`}
                                onClick={() => handleDeleteCoop(c)}
                                className="p-1.5 text-slate-400 hover:text-red-600 rounded-md transition-colors"
                              >
                                <Trash2 className="w-4 h-4" />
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
        </div>
      </section>

      {/* 2. Rekap Ayam per Kandang + Form Tambah */}
      <section className="space-y-4">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              Rekap Ayam per Kandang &amp; HPP/BEP
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Setiap kartu menampilkan isi kandang beserta jenis, jumlah, usia ayam, dan tombol
              edit atau mutasi langsung.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter kandang"
              value={filterCoop}
              onChange={(e) => setFilterCoop(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="ALL">Semua Kandang</option>
              {sortedCoops.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter jenis ayam"
              value={filterBreed}
              onChange={(e) => setFilterBreed(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="ALL">Semua Jenis Ayam</option>
              {BREEDS.map((b) => (
                <option key={b.name} value={b.name}>
                  {b.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setOnlyHarvestReady((v) => !v)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                onlyHarvestReady
                  ? 'bg-amber-700 text-white border-amber-700'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              Siap Panen (&ge; 100 Hari)
            </button>
          </div>
        </div>

        {/* Form Tambah Kelompok Ayam */}
        <form
          onSubmit={handleCreateFlock}
          className="bg-white border border-slate-200/90 shadow-xs rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              Tambah Ayam (Dari Kandang Sendiri atau Beli Peternak Lain)
            </h3>
          </div>
          {flockError && (
            <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {flockError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div>
              <label htmlFor="fl-coop" className="block text-xs font-medium text-slate-700 mb-1">
                Kandang Tujuan
              </label>
              <select
                id="fl-coop"
                value={effectiveCoopId}
                onChange={(e) => setFlockCoopId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {sortedCoops.length === 0 ? (
                  <option value="">-- Buat kandang dahulu --</option>
                ) : (
                  sortedCoops.map((c) => {
                    const occ = getCoopLiveOccupancy(c.id, flocks);
                    const cap = getEffectiveCoopCapacity(c);
                    return (
                      <option key={c.id} value={c.id}>
                        {c.name} ({occ}/{cap} ekor)
                      </option>
                    );
                  })
                )}
              </select>
            </div>
            <div>
              <label htmlFor="fl-breed" className="block text-xs font-medium text-slate-700 mb-1">
                Jenis Ayam Kampung
              </label>
              <select
                id="fl-breed"
                value={flockBreed}
                onChange={(e) => setFlockBreed(e.target.value as BreedType)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {BREEDS.map((b) => (
                  <option key={b.name} value={b.name}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="fl-sex" className="block text-xs font-medium text-slate-700 mb-1">
                Jenis Kelamin
              </label>
              <select
                id="fl-sex"
                value={flockSex}
                onChange={(e) => setFlockSex(e.target.value as SexType)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Campuran">Campuran (Unsexed)</option>
                <option value="Jantan">Jantan</option>
                <option value="Betina">Betina</option>
              </select>
            </div>
            <div>
              <label htmlFor="fl-hatch" className="block text-xs font-medium text-slate-700 mb-1">
                Tanggal Menetas
              </label>
              <input
                id="fl-hatch"
                type="date"
                value={flockHatchDate}
                onChange={(e) => setFlockHatchDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
              />
            </div>
            <div>
              <label htmlFor="fl-qty" className="block text-xs font-medium text-slate-700 mb-1">
                Jumlah Ekor
              </label>
              <input
                id="fl-qty"
                type="number"
                min={1}
                value={flockQty}
                onChange={(e) => setFlockQty(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
              />
            </div>
            <div>
              <label htmlFor="fl-source" className="block text-xs font-medium text-slate-700 mb-1">
                Asal Ayam
              </label>
              <select
                id="fl-source"
                value={flockSource}
                onChange={(e) => setFlockSource(e.target.value as FlockSource)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="beli_peternak">Beli dari Peternak Lain</option>
                <option value="tetas_sendiri">Dari Kandang / Tetas Sendiri</option>
              </select>
            </div>
            <div>
              <label htmlFor="fl-cost" className="block text-xs font-medium text-slate-700 mb-1">
                Harga / HPP Awal per Ekor (Rp)
              </label>
              <input
                id="fl-cost"
                type="number"
                min={0}
                value={flockCost}
                onChange={(e) => setFlockCost(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
              />
            </div>
            <div>
              <label htmlFor="fl-notes" className="block text-xs font-medium text-slate-700 mb-1">
                Catatan
              </label>
              <input
                id="fl-notes"
                type="text"
                value={flockNotes}
                onChange={(e) => setFlockNotes(e.target.value)}
                placeholder="Keterangan batch"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            {flockSource === 'beli_peternak' ? (
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={flockRecordExpense}
                  onChange={(e) => setFlockRecordExpense(e.target.checked)}
                  className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                />
                Catat pembelian ini sebagai pengeluaran Modal Peternakan
              </label>
            ) : (
              <span />
            )}
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 bg-teal-700 text-white text-xs font-medium rounded-lg hover:bg-teal-800 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Tambahkan Ayam ke Kandang
            </button>
          </div>
        </form>

        {/* Daftar Rekap per Kandang */}
        {coopRecapGroups.length === 0 ? (
          <div className="bg-white border border-slate-200/90 shadow-xs rounded-xl p-8 text-center text-sm text-slate-500">
            Belum ada kandang atau data ayam yang sesuai filter.
          </div>
        ) : (
          <div className="space-y-4">
            {coopRecapGroups.map(({ coop, items, totalBirds }) => {
              const meta = COOP_TYPE_META[coop.type];
              const ageSummaryMap = new Map<string, number>();
              for (const item of items) {
                const key = `${item.econ.ageDays} hr (tetas ${item.flock.hatchDate})`;
                ageSummaryMap.set(key, (ageSummaryMap.get(key) ?? 0) + item.flock.quantity);
              }
              return (
                <div
                  key={coop.id}
                  className="bg-white border border-slate-200/90 shadow-xs rounded-xl overflow-hidden"
                >
                  <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm sm:text-base font-bold text-slate-900">
                          {coop.name}
                        </h3>
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-slate-200/70 text-slate-700">
                          {meta.label} · {meta.ageRange}
                        </span>
                      </div>
                      {coop.notes && (
                        <p className="text-xs text-slate-500 mt-0.5">{coop.notes}</p>
                      )}
                      {ageSummaryMap.size > 1 && (
                        <p className="text-[11px] font-medium text-teal-800 mt-0.5 font-mono-tabular">
                          Kelompok usia: {Array.from(ageSummaryMap.entries()).map(([k, q]) => `${k}: ${q} ekor`).join(' · ')}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-xs font-mono-tabular font-semibold text-slate-800 bg-white border border-slate-200 rounded-lg px-2.5 py-1">
                        Total: {totalBirds} / {coop.capacity} ekor
                      </span>
                      <button
                        type="button"
                        aria-label={`Edit info kandang ${coop.name}`}
                        onClick={() => openEditCoopModal(coop)}
                        className="px-2.5 py-1 text-xs font-medium border border-slate-300 bg-white rounded-lg hover:bg-slate-100 text-slate-700 inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <Pencil className="w-3 h-3" />
                        Edit Info Kandang
                      </button>
                    </div>
                  </div>

                  {items.length === 0 ? (
                    <div className="px-4 py-5 text-xs text-slate-500">
                      Belum ada ayam di kandang ini.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 bg-white text-xs text-slate-500">
                            <th className="py-2.5 px-4 font-medium">Jenis Ayam</th>
                            <th className="py-2.5 px-4 font-medium text-right">Jumlah</th>
                            <th className="py-2.5 px-4 font-medium">Usia &amp; Menetas</th>
                            <th className="py-2.5 px-4 font-medium text-right">HPP / BEP</th>
                            <th className="py-2.5 px-4 font-medium text-right">Acuan Pasar</th>
                            <th className="py-2.5 px-4 font-medium text-right">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                          {items.map(
                            ({ flock, originCoopName, isIndukan, harvestReady, econ }) => (
                              <tr key={flock.id} className="hover:bg-slate-50/70">
                                <td className="py-3 px-4">
                                  <div className="font-semibold text-slate-900">
                                    {flock.breed}
                                  </div>
                                  <div className="text-xs text-slate-500">{flock.sex}</div>
                                  {originCoopName && (
                                    <div className="text-[11px] font-medium text-amber-800 mt-0.5">
                                      Pindahan dari: {originCoopName}
                                    </div>
                                  )}
                                  {flock.notes && !flock.notes.startsWith('[Asal:') && (
                                    <div className="text-[11px] text-slate-500 mt-0.5">
                                      {flock.notes}
                                    </div>
                                  )}
                                </td>
                                <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-slate-900 whitespace-nowrap">
                                  {flock.quantity} ekor
                                </td>
                                <td className="py-3 px-4 whitespace-nowrap">
                                  <div className="font-mono-tabular font-semibold text-slate-900">
                                    {formatChickenAge(econ.ageDays)}{' '}
                                    <span className="text-xs font-normal text-slate-500">
                                      ({econ.ageDays} hr)
                                    </span>
                                  </div>
                                  <div className="text-[11px] font-mono-tabular text-slate-500">
                                    Menetas: {flock.hatchDate}
                                  </div>
                                  {isIndukan ? (
                                    <div className="text-[11px] font-medium text-teal-700">
                                      {econ.ageDays >= 180 ? 'Indukan Aktif' : 'Calon Indukan'}
                                    </div>
                                  ) : harvestReady ? (
                                    <div className="text-[11px] font-medium text-amber-700">
                                      Siap Panen
                                    </div>
                                  ) : null}
                                </td>
                                <td className="py-3 px-4 text-right whitespace-nowrap">
                                  <div className="font-mono-tabular font-semibold text-teal-800">
                                    {formatRupiah(econ.hppPerBird)}
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    Std pakan {econ.ageDays} hr
                                  </div>
                                </td>
                                <td className="py-3 px-4 text-right font-mono-tabular text-xs text-slate-600 whitespace-nowrap">
                                  {formatRupiah(econ.referenceMinPrice)}–
                                  {formatRupiah(econ.referenceMaxPrice)}
                                </td>
                                <td className="py-3 px-4 text-right">
                                  <div className="inline-flex flex-wrap items-center justify-end gap-1">
                                    <button
                                      type="button"
                                      aria-label={`Edit ${flock.breed} (${flock.hatchDate}) di ${coop.name}`}
                                      onClick={() => openEditFlockModal(flock)}
                                      className="px-2 py-1 text-xs border border-slate-300 rounded-md hover:bg-slate-100 text-slate-700 inline-flex items-center gap-1 whitespace-nowrap"
                                    >
                                      <Pencil className="w-3 h-3" />
                                      Edit
                                    </button>
                                    <button
                                      type="button"
                                      aria-label={`Pindah ${flock.breed} (${flock.hatchDate}) di ${coop.name}`}
                                      onClick={() => {
                                        setModalError(null);
                                        setMoveTarget(flock);
                                        const others = sortedCoops.filter((c) => c.id !== flock.coopId);
                                        const firstWithSpace =
                                          others.find(
                                            (c) =>
                                              getCoopLiveOccupancy(c.id, flocks) <
                                              getEffectiveCoopCapacity(c)
                                          ) ?? others[0];
                                        setMoveToCoopId(firstWithSpace?.id ?? flock.coopId);
                                        setMoveQty(String(flock.quantity));
                                      }}
                                      className="px-2 py-1 text-xs border border-slate-300 rounded-md hover:bg-slate-100 text-slate-700 inline-flex items-center gap-1 whitespace-nowrap"
                                    >
                                      <ArrowRightLeft className="w-3 h-3" />
                                      Pindah
                                    </button>
                                    <button
                                      type="button"
                                      aria-label={`Catat mati ${flock.breed} (${flock.hatchDate}) di ${coop.name}`}
                                      onClick={() => {
                                        setModalError(null);
                                        setMortTarget(flock);
                                        setMortQty('1');
                                      }}
                                      className="px-2 py-1 text-xs border border-slate-300 rounded-md hover:bg-red-50 text-red-700 inline-flex items-center gap-1 whitespace-nowrap"
                                    >
                                      <Skull className="w-3 h-3" />
                                      Mati
                                    </button>
                                    <button
                                      type="button"
                                      aria-label={`Jual ${flock.breed} (${flock.hatchDate}) di ${coop.name}`}
                                      onClick={() => {
                                        setModalError(null);
                                        setSellTarget(flock);
                                        setSellQty(String(flock.quantity));
                                        setSellPrice(String(econ.referenceMinPrice || 35000));
                                      }}
                                      className="px-2 py-1 text-xs bg-teal-700 text-white rounded-md hover:bg-teal-800 inline-flex items-center gap-1 whitespace-nowrap"
                                    >
                                      <ShoppingBag className="w-3 h-3" />
                                      Jual
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            )
                          )}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. Matriks HPP & BEP Berdasarkan Usia Ayam */}
      <section className="space-y-3">
        <div>
          <h3 className="text-lg font-bold text-slate-900">
            Ringkasan HPP &amp; BEP per Kelompok Usia Ayam
          </h3>
          <p className="text-xs text-slate-500">
            Perbandingan biaya pokok rata-rata (HPP), titik impas harga jual (BEP), dan harga pasar
            sekitar.
          </p>
        </div>
        <div className="bg-white border border-slate-200/90 shadow-xs rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                  <th className="py-3 px-4 font-medium">Kelompok Usia</th>
                  <th className="py-3 px-4 font-medium text-right">Populasi</th>
                  <th className="py-3 px-4 font-medium text-right">HPP Rata-rata</th>
                  <th className="py-3 px-4 font-medium text-right">BEP Harga Jual</th>
                  <th className="py-3 px-4 font-medium text-right">Harga Acuan Pasar</th>
                  <th className="py-3 px-4 font-medium text-right">Est. Laba Minimum</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                {ageHppMatrix.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-medium text-slate-900">{row.label}</td>
                    <td className="py-3 px-4 text-right font-mono-tabular">
                      {row.liveCount} ekor
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular">
                      {row.liveCount > 0 ? formatRupiah(row.avgHppPerBird) : '-'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-teal-800">
                      {row.liveCount > 0 ? formatRupiah(row.bepHargaJual) : '-'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular text-slate-600">
                      {row.marketRefRange}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono-tabular font-medium ${
                        row.estProfitPerBird >= 0 ? 'text-teal-700' : 'text-red-700'
                      }`}
                    >
                      {row.liveCount > 0 ? `${formatRupiah(row.estProfitPerBird)} / ekor` : '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* 4. Riwayat Mutasi Ayam */}
      {movements.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-lg font-bold text-slate-900">Riwayat Mutasi Populasi Terbaru</h3>
          <div className="bg-white border border-slate-200/90 shadow-xs rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                    <th className="py-2.5 px-4 font-medium">Tanggal</th>
                    <th className="py-2.5 px-4 font-medium">Jenis Mutasi</th>
                    <th className="py-2.5 px-4 font-medium text-right">Jumlah</th>
                    <th className="py-2.5 px-4 font-medium">Keterangan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {movements.slice(0, 12).map((m) => (
                    <tr key={m.id}>
                      <td className="py-2.5 px-4 font-mono-tabular text-slate-600">{m.date}</td>
                      <td className="py-2.5 px-4 font-medium capitalize text-slate-900">
                        {m.type}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-tabular">{m.quantity} ekor</td>
                      <td className="py-2.5 px-4 text-slate-600">{m.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* Modal Pindah Kandang */}
      {moveTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Pindah Kandang"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
        >
          <form
            onSubmit={submitMove}
            className="bg-white border border-slate-200/90 shadow-xs rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-slate-900">
              Pindah Kandang ({moveTarget.breed})
            </h3>
            {modalError && (
              <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {modalError}
              </div>
            )}
            <p className="text-xs text-slate-500">
              Tanggal menetas awal ({moveTarget.hatchDate}) tetap tersimpan otomatis agar usia ayam
              tetap akurat.
            </p>
            <div>
              <label htmlFor="mv-coop" className="block text-xs font-medium text-slate-700 mb-1">
                Kandang Tujuan
              </label>
              <select
                id="mv-coop"
                value={moveToCoopId}
                onChange={(e) => setMoveToCoopId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {sortedCoops
                  .filter((c) => c.id !== moveTarget.coopId)
                  .map((c) => {
                    const occ = getCoopLiveOccupancy(c.id, flocks);
                    const cap = getEffectiveCoopCapacity(c);
                    const space = Math.max(0, cap - occ);
                    return (
                      <option key={c.id} value={c.id}>
                        {c.name} ({occ}/{cap} ekor · sisa {space})
                      </option>
                    );
                  })}
              </select>
            </div>
            <div>
              <label htmlFor="mv-qty" className="block text-xs font-medium text-slate-700 mb-1">
                Jumlah Pindah (maks {moveTarget.quantity} ekor)
              </label>
              <input
                id="mv-qty"
                type="number"
                min={1}
                max={moveTarget.quantity}
                value={moveQty}
                onChange={(e) => setMoveQty(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
              />
            </div>
            <div>
              <label htmlFor="mv-reason" className="block text-xs font-medium text-slate-700 mb-1">
                Alasan Pemindahan
              </label>
              <input
                id="mv-reason"
                type="text"
                value={moveReason}
                onChange={(e) => setMoveReason(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setMoveTarget(null)}
                className="px-4 py-2 text-xs border border-slate-300 rounded-lg text-slate-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-medium bg-teal-700 text-white rounded-lg hover:bg-teal-800"
              >
                Simpan Pemindahan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Mati */}
      {mortTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Catat Kematian Ayam"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
        >
          <form
            onSubmit={submitMortality}
            className="bg-white border border-slate-200/90 shadow-xs rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-slate-900">
              Catat Ayam Mati ({mortTarget.breed})
            </h3>
            {modalError && (
              <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {modalError}
              </div>
            )}
            <div>
              <label htmlFor="mt-qty" className="block text-xs font-medium text-slate-700 mb-1">
                Jumlah Ekor Mati (maks {mortTarget.quantity})
              </label>
              <input
                id="mt-qty"
                type="number"
                min={1}
                max={mortTarget.quantity}
                value={mortQty}
                onChange={(e) => setMortQty(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
              />
            </div>
            <div>
              <label htmlFor="mt-reason" className="block text-xs font-medium text-slate-700 mb-1">
                Penyebab / Catatan
              </label>
              <input
                id="mt-reason"
                type="text"
                value={mortReason}
                onChange={(e) => setMortReason(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setMortTarget(null)}
                className="px-4 py-2 text-xs border border-slate-300 rounded-lg text-slate-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-medium bg-red-700 text-white rounded-lg hover:bg-red-800"
              >
                Catat Pengurangan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Jual Cepat */}
      {sellTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Jual Ayam"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
        >
          <form
            onSubmit={submitQuickSell}
            className="bg-white border border-slate-200/90 shadow-xs rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-slate-900">
              Jual Ayam ({sellTarget.breed})
            </h3>
            {modalError && (
              <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {modalError}
              </div>
            )}
            <p className="text-xs text-slate-500">
              Hasil penjualan otomatis mengurangi populasi kandang dan masuk ke Modal Peternakan.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="sl-qty" className="block text-xs font-medium text-slate-700 mb-1">
                  Jumlah Jual (maks {sellTarget.quantity})
                </label>
                <input
                  id="sl-qty"
                  type="number"
                  min={1}
                  max={sellTarget.quantity}
                  value={sellQty}
                  onChange={(e) => setSellQty(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                />
              </div>
              <div>
                <label htmlFor="sl-price" className="block text-xs font-medium text-slate-700 mb-1">
                  Harga per Ekor (Rp)
                </label>
                <input
                  id="sl-price"
                  type="number"
                  min={0}
                  value={sellPrice}
                  onChange={(e) => setSellPrice(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                />
              </div>
            </div>
            <div>
              <label htmlFor="sl-buyer" className="block text-xs font-medium text-slate-700 mb-1">
                Nama Pembeli (opsional)
              </label>
              <input
                id="sl-buyer"
                type="text"
                value={sellBuyer}
                onChange={(e) => setSellBuyer(e.target.value)}
                placeholder="Contoh: Pak Budi / Pasar Desa"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="text-xs font-medium text-slate-800 font-mono-tabular">
              Total Pendapatan: {formatRupiah((Number(sellQty) || 0) * (Number(sellPrice) || 0))}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSellTarget(null)}
                className="px-4 py-2 text-xs border border-slate-300 rounded-lg text-slate-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-medium bg-teal-700 text-white rounded-lg hover:bg-teal-800"
              >
                Konfirmasi Penjualan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Edit Info Kandang */}
      {editCoopTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Edit Info Kandang"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
        >
          <form
            onSubmit={submitEditCoop}
            className="bg-white border border-slate-200/90 shadow-xs rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-slate-900">
              Edit Info Kandang ({editCoopTarget.name})
            </h3>
            {modalError && (
              <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {modalError}
              </div>
            )}
            <div>
              <label htmlFor="ed-cp-name" className="block text-xs font-medium text-slate-700 mb-1">
                Nama Kandang
              </label>
              <input
                id="ed-cp-name"
                type="text"
                value={editCoopName}
                onChange={(e) => setEditCoopName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="ed-cp-type" className="block text-xs font-medium text-slate-700 mb-1">
                  Jenis / Fase Kandang
                </label>
                <select
                  id="ed-cp-type"
                  value={editCoopType}
                  onChange={(e) => {
                    const nextType = e.target.value as CoopType;
                    setEditCoopType(nextType);
                    const maxCap = getCoopMaxCapacity(nextType);
                    const currentNum = Number(editCoopCap) || 0;
                    if (maxCap !== null && currentNum > maxCap) {
                      setEditCoopCap(String(maxCap));
                    }
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {(Object.keys(COOP_TYPE_META) as CoopType[]).map((key) => (
                    <option key={key} value={key}>
                      {COOP_TYPE_META[key].label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="ed-cp-cap" className="block text-xs font-medium text-slate-700 mb-1">
                  Kapasitas (ekor)
                </label>
                <input
                  id="ed-cp-cap"
                  type="number"
                  min={1}
                  max={getCoopMaxCapacity(editCoopType) ?? undefined}
                  value={editCoopCap}
                  onChange={(e) => setEditCoopCap(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                />
                {getCoopMaxCapacity(editCoopType) !== null && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    Maksimal {getCoopMaxCapacity(editCoopType)} ekor
                  </p>
                )}
              </div>
            </div>
            <div>
              <label htmlFor="ed-cp-notes" className="block text-xs font-medium text-slate-700 mb-1">
                Catatan Kandang
              </label>
              <input
                id="ed-cp-notes"
                type="text"
                value={editCoopNotes}
                onChange={(e) => setEditCoopNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditCoopTarget(null)}
                className="px-4 py-2 text-xs border border-slate-300 rounded-lg text-slate-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-medium bg-teal-700 text-white rounded-lg hover:bg-teal-800 disabled:opacity-50"
              >
                Simpan Info Kandang
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Edit Data Ayam */}
      {editFlockTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Edit Data Ayam"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
        >
          <form
            onSubmit={submitEditFlock}
            className="bg-white border border-slate-200/90 shadow-xs rounded-xl max-w-md w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Edit Data Ayam ({editFlockTarget.breed})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Koreksi jenis, kelamin, jumlah ekor, atau usia / tanggal menetas apabila ada
                kesalahan hitung.
              </p>
            </div>
            {modalError && (
              <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {modalError}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="ed-fl-breed" className="block text-xs font-medium text-slate-700 mb-1">
                  Jenis Ayam Kampung
                </label>
                <select
                  id="ed-fl-breed"
                  value={editFlockBreed}
                  onChange={(e) => setEditFlockBreed(e.target.value as BreedType)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {BREEDS.map((b) => (
                    <option key={b.name} value={b.name}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="ed-fl-sex" className="block text-xs font-medium text-slate-700 mb-1">
                  Jenis Kelamin
                </label>
                <select
                  id="ed-fl-sex"
                  value={editFlockSex}
                  onChange={(e) => setEditFlockSex(e.target.value as SexType)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Campuran">Campuran</option>
                  <option value="Jantan">Jantan</option>
                  <option value="Betina">Betina</option>
                </select>
              </div>
              <div>
                <label htmlFor="ed-fl-qty" className="block text-xs font-medium text-slate-700 mb-1">
                  Jumlah Ayam (ekor)
                </label>
                <input
                  id="ed-fl-qty"
                  type="number"
                  min={0}
                  value={editFlockQty}
                  onChange={(e) => setEditFlockQty(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                />
              </div>
              <div>
                <label htmlFor="ed-fl-age" className="block text-xs font-medium text-slate-700 mb-1">
                  Usia Ayam (hari)
                </label>
                <input
                  id="ed-fl-age"
                  type="number"
                  min={0}
                  value={editFlockAgeDays}
                  onChange={(e) => {
                    const val = e.target.value;
                    setEditFlockAgeDays(val);
                    const parsed = Number(val);
                    if (val !== '' && Number.isFinite(parsed) && parsed >= 0) {
                      setEditFlockHatchDate(getHatchDateFromAgeDays(parsed, today));
                    }
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                />
              </div>
              <div>
                <label htmlFor="ed-fl-hatch" className="block text-xs font-medium text-slate-700 mb-1">
                  Tanggal Menetas
                </label>
                <input
                  id="ed-fl-hatch"
                  type="date"
                  value={editFlockHatchDate}
                  onChange={(e) => {
                    const val = e.target.value;
                    setEditFlockHatchDate(val);
                    if (val) {
                      setEditFlockAgeDays(String(calculateAgeDays(val, today)));
                    }
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                />
              </div>
              <div>
                <label htmlFor="ed-fl-cost" className="block text-xs font-medium text-slate-700 mb-1">
                  HPP Awal / Ekor (Rp)
                </label>
                <input
                  id="ed-fl-cost"
                  type="number"
                  min={0}
                  value={editFlockCost}
                  onChange={(e) => setEditFlockCost(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                />
              </div>
            </div>
            <div>
              <label htmlFor="ed-fl-notes" className="block text-xs font-medium text-slate-700 mb-1">
                Catatan Batch
              </label>
              <input
                id="ed-fl-notes"
                type="text"
                value={editFlockNotes}
                onChange={(e) => setEditFlockNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditFlockTarget(null)}
                className="px-4 py-2 text-xs border border-slate-300 rounded-lg text-slate-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-medium bg-teal-700 text-white rounded-lg hover:bg-teal-800 disabled:opacity-50"
              >
                Simpan Data Ayam
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
