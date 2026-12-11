import React, { useMemo, useState } from 'react';
import { Clock, Egg, Plus, Send, Sparkles } from 'lucide-react';
import {
  BREEDS,
  BreedType,
  Coop,
  EggBreedType,
  EggLog,
  IncubatorBatch,
  IncubatorUnit,
  SexType,
} from '../types/farm';
import {
  extractReadableError,
  getEggAvailableCount,
  getIncubatorBatchRemaining,
  getIncubatorOccupancy,
  getTodayISO,
  groupIncubatorBatchesByPeriod,
} from '../utils/farmCalculations';

interface EggsAndIncubatorSectionProps {
  coops: Coop[];
  eggLogs: EggLog[];
  incubators: IncubatorUnit[];
  incubatorBatches: IncubatorBatch[];
  onAddEggLog: (input: {
    harvestDate: string;
    coopId: string;
    breed: EggBreedType;
    totalCollected: number;
    damagedBroken: number;
    eatenByRat: number;
    badQuality: number;
    notes: string;
  }) => Promise<unknown>;
  onAddIncubatorUnit: (input: { name: string; capacity?: number; notes?: string }) => Promise<unknown>;
  onTransferEggs: (input: {
    eggLog: EggLog;
    incubatorId: string;
    entryDate: string;
    goodEggsCount: number;
    transitBroken: number;
    transitRat: number;
    transitBad: number;
    notes: string;
  }) => Promise<unknown>;
  onUpdateIncubatorCondition: (input: {
    batch: IncubatorBatch;
    addInfertile: number;
    addCracked: number;
    markDone?: boolean;
  }) => Promise<void>;
  onHatchToDocCoop: (input: {
    batch: IncubatorBatch;
    hatchedCount: number;
    hatchDate: string;
    targetCoopId: string;
    breed: BreedType;
    sex: SexType;
    docUnitCost: number;
    notes: string;
  }) => Promise<unknown>;
}

export const EggsAndIncubatorSection: React.FC<EggsAndIncubatorSectionProps> = ({
  coops,
  eggLogs,
  incubators,
  incubatorBatches,
  onAddEggLog,
  onAddIncubatorUnit,
  onTransferEggs,
  onUpdateIncubatorCondition,
  onHatchToDocCoop,
}) => {
  const today = getTodayISO();
  const indukanCoops = coops.filter((c) => c.type === 'INDUKAN');
  const docCoops = coops.filter((c) => c.type === 'DOC');

  // Egg form
  const [eggDate, setEggDate] = useState(today);
  const [eggCoopId, setEggCoopId] = useState('');
  const [eggBreed, setEggBreed] = useState<EggBreedType>('Sengkuni 1');
  const [eggTotal, setEggTotal] = useState('20');
  const [eggBroken, setEggBroken] = useState('0');
  const [eggRat, setEggRat] = useState('0');
  const [eggBad, setEggBad] = useState('0');
  const [eggNotes, setEggNotes] = useState('');
  const [eggError, setEggError] = useState<string | null>(null);

  // Incubator unit form
  const [incName, setIncName] = useState('');
  const [incCapacity, setIncCapacity] = useState('100');

  // Transfer modal
  const [transferSource, setTransferSource] = useState<EggLog | null>(null);
  const [transferIncId, setTransferIncId] = useState('');
  const [transferDate, setTransferDate] = useState(today);
  const [transferGoodCount, setTransferGoodCount] = useState('10');
  const [transitBroken, setTransitBroken] = useState('0');
  const [transitRat, setTransitRat] = useState('0');
  const [transitBad, setTransitBad] = useState('0');
  const [transferError, setTransferError] = useState<string | null>(null);

  // Condition modal (infertil / pecah di mesin)
  const [condBatch, setCondBatch] = useState<IncubatorBatch | null>(null);
  const [addInfertile, setAddInfertile] = useState('0');
  const [addCracked, setAddCracked] = useState('0');

  // Staged hatch modal
  const [hatchBatch, setHatchBatch] = useState<IncubatorBatch | null>(null);
  const [hatchDate, setHatchDate] = useState(today);
  const [hatchCount, setHatchCount] = useState('5');
  const [hatchCoopId, setHatchCoopId] = useState('');
  const [hatchBreed, setHatchBreed] = useState<BreedType>('Sengkuni 1');
  const [hatchDocCost, setHatchDocCost] = useState('4000');

  const [incError, setIncError] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const selectedEggCoopId = eggCoopId || indukanCoops[0]?.id || coops[0]?.id || '';

  const periodGroups = useMemo(
    () => groupIncubatorBatchesByPeriod(incubatorBatches, incubators, today),
    [incubatorBatches, incubators, today]
  );

  const urgentHatchPeriods = useMemo(
    () =>
      periodGroups.filter(
        (g) =>
          g.status === 'aktif' &&
          g.remainingEggs > 0 &&
          g.countdown.daysRemaining <= 5
      ),
    [periodGroups]
  );

  const handleEggSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEggError(null);
    if (!selectedEggCoopId) {
      setEggError('Tambahkan Kandang Indukan terlebih dahulu di menu Kandang & Ayam.');
      return;
    }
    const total = Number(eggTotal) || 0;
    const broken = Number(eggBroken) || 0;
    const rat = Number(eggRat) || 0;
    const bad = Number(eggBad) || 0;
    if (total <= 0) {
      setEggError('Total panen telur harus lebih dari 0.');
      return;
    }
    if (broken + rat + bad > total) {
      setEggError('Jumlah telur pecah, dimakan tikus, dan jelek melebihi total panen.');
      return;
    }
    setBusy(true);
    try {
      await onAddEggLog({
        harvestDate: eggDate,
        coopId: selectedEggCoopId,
        breed: eggBreed,
        totalCollected: total,
        damagedBroken: broken,
        eatenByRat: rat,
        badQuality: bad,
        notes: eggNotes,
      });
      setEggBroken('0');
      setEggRat('0');
      setEggBad('0');
      setEggNotes('');
    } catch (err) {
      setEggError(extractReadableError(err, 'Gagal mencatat panen telur.'));
    } finally {
      setBusy(false);
    }
  };

  const handleCreateIncubator = async (e: React.FormEvent) => {
    e.preventDefault();
    setIncError(null);
    if (!incName.trim()) {
      setIncError('Nama mesin tetas wajib diisi.');
      return;
    }
    setBusy(true);
    try {
      await onAddIncubatorUnit({
        name: incName,
        capacity: Number(incCapacity) || 100,
      });
      setIncName('');
      setIncCapacity('100');
    } catch (err) {
      setIncError(extractReadableError(err, 'Gagal menambahkan mesin tetas.'));
    } finally {
      setBusy(false);
    }
  };

  const handleTransferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferSource) return;
    setTransferError(null);
    const targetIncId = transferIncId || incubators[0]?.id;
    if (!targetIncId) {
      setTransferError('Tambahkan unit Mesin Tetas terlebih dahulu.');
      return;
    }
    const available = getEggAvailableCount(transferSource);
    const good = Number(transferGoodCount) || 0;
    const tBroken = Number(transitBroken) || 0;
    const tRat = Number(transitRat) || 0;
    const tBad = Number(transitBad) || 0;

    if (good <= 0) {
      setTransferError('Jumlah telur masuk mesin tetas harus lebih dari 0.');
      return;
    }
    if (good + tBroken + tRat + tBad > available) {
      setTransferError(
        `Total telur masuk & susut (${good + tBroken + tRat + tBad}) melebihi sisa telur tersedia (${available} butir).`
      );
      return;
    }

    const unit = incubators.find((i) => i.id === targetIncId);
    const occ = getIncubatorOccupancy(targetIncId, incubatorBatches);
    if (unit && occ + good > unit.capacity) {
      setTransferError(
        `Kapasitas ${unit.name} tidak mencukupi (tersisa ${unit.capacity - occ} dari ${unit.capacity} butir).`
      );
      return;
    }

    setBusy(true);
    try {
      await onTransferEggs({
        eggLog: transferSource,
        incubatorId: targetIncId,
        entryDate: transferDate,
        goodEggsCount: good,
        transitBroken: tBroken,
        transitRat: tRat,
        transitBad: tBad,
        notes: `Dari panen ${transferSource.harvestDate}`,
      });
      setTransferSource(null);
    } catch (err) {
      setTransferError(extractReadableError(err, 'Gagal mentransfer telur ke mesin tetas.'));
    } finally {
      setBusy(false);
    }
  };

  const handleConditionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!condBatch) return;
    setModalError(null);
    const remaining = getIncubatorBatchRemaining(condBatch);
    const inf = Math.max(0, Math.round(Number(addInfertile) || 0));
    const crk = Math.max(0, Math.round(Number(addCracked) || 0));
    if (inf + crk <= 0) {
      setModalError('Masukkan minimal 1 telur infertil atau pecah.');
      return;
    }
    if (inf + crk > remaining) {
      setModalError(
        `Total infertil dan pecah (${inf + crk}) melebihi sisa telur di mesin (${remaining} butir).`
      );
      return;
    }
    setBusy(true);
    try {
      await onUpdateIncubatorCondition({
        batch: condBatch,
        addInfertile: inf,
        addCracked: crk,
      });
      setCondBatch(null);
    } catch (err) {
      setModalError(extractReadableError(err, 'Gagal memperbarui kondisi telur mesin tetas.'));
    } finally {
      setBusy(false);
    }
  };

  const handleHatchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hatchBatch) return;
    setModalError(null);
    const targetCoop = hatchCoopId || docCoops[0]?.id || coops[0]?.id;
    if (!targetCoop) {
      setModalError('Buat minimal 1 Kandang DOC terlebih dahulu di menu Kandang & Ayam.');
      return;
    }
    const remaining = getIncubatorBatchRemaining(hatchBatch);
    const count = Math.round(Number(hatchCount) || 0);
    if (count < 1 || count > remaining) {
      setModalError(
        `Jumlah DOC menetas harus antara 1 dan ${remaining} butir.`
      );
      return;
    }

    setBusy(true);
    try {
      await onHatchToDocCoop({
        batch: hatchBatch,
        hatchedCount: count,
        hatchDate,
        targetCoopId: targetCoop,
        breed: hatchBreed,
        sex: 'Campuran',
        docUnitCost: Number(hatchDocCost) || 0,
        notes: `Menetas bertahap dari batch ${hatchBatch.entryDate}`,
      });
      setHatchBatch(null);
    } catch (err) {
      setModalError(extractReadableError(err, 'Gagal memanen DOC ke kandang.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* 1. Data Panen Telur Harian */}
      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-bold text-stone-900">
            Data Panen Telur Kandang Indukan
          </h2>
          <p className="text-xs text-stone-500 mt-0.5">
            Catat panen telur harian beserta penyusutan (pecah, dimakan tikus, telur jelek), lalu
            transfer telur layak ke Mesin Tetas.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleEggSubmit}
            className="lg:col-span-4 bg-white border border-stone-200 rounded-xl p-5 space-y-3.5"
          >
            <h3 className="text-sm font-bold text-stone-900">Catat Panen Telur Harian</h3>
            {eggError && (
              <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {eggError}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="eg-date" className="block text-xs font-medium text-stone-700 mb-1">
                  Tanggal Panen
                </label>
                <input
                  id="eg-date"
                  type="date"
                  value={eggDate}
                  onChange={(e) => setEggDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg font-mono-tabular"
                />
              </div>
              <div>
                <label htmlFor="eg-breed" className="block text-xs font-medium text-stone-700 mb-1">
                  Galur / Jenis
                </label>
                <select
                  id="eg-breed"
                  value={eggBreed}
                  onChange={(e) => setEggBreed(e.target.value as EggBreedType)}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg bg-white"
                >
                  {BREEDS.map((b) => (
                    <option key={b.name} value={b.name}>
                      {b.name}
                    </option>
                  ))}
                  <option value="Campuran">Campuran</option>
                </select>
              </div>
            </div>
            <div>
              <label htmlFor="eg-coop" className="block text-xs font-medium text-stone-700 mb-1">
                Kandang Indukan
              </label>
              <select
                id="eg-coop"
                value={selectedEggCoopId}
                onChange={(e) => setEggCoopId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg bg-white"
              >
                {indukanCoops.length === 0 && coops.length === 0 ? (
                  <option value="">-- Belum ada Kandang Indukan --</option>
                ) : (
                  (indukanCoops.length > 0 ? indukanCoops : coops).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))
                )}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="eg-total" className="block text-xs font-medium text-stone-700 mb-1">
                  Total Dipanen (butir)
                </label>
                <input
                  id="eg-total"
                  type="number"
                  min={1}
                  value={eggTotal}
                  onChange={(e) => setEggTotal(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg font-mono-tabular"
                />
              </div>
              <div>
                <label htmlFor="eg-broken" className="block text-xs font-medium text-stone-700 mb-1">
                  Pecah Saat Panen
                </label>
                <input
                  id="eg-broken"
                  type="number"
                  min={0}
                  value={eggBroken}
                  onChange={(e) => setEggBroken(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg font-mono-tabular"
                />
              </div>
              <div>
                <label htmlFor="eg-rat" className="block text-xs font-medium text-stone-700 mb-1">
                  Dimakan Tikus
                </label>
                <input
                  id="eg-rat"
                  type="number"
                  min={0}
                  value={eggRat}
                  onChange={(e) => setEggRat(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg font-mono-tabular"
                />
              </div>
              <div>
                <label htmlFor="eg-bad" className="block text-xs font-medium text-stone-700 mb-1">
                  Telur Jelek / Retak
                </label>
                <input
                  id="eg-bad"
                  type="number"
                  min={0}
                  value={eggBad}
                  onChange={(e) => setEggBad(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg font-mono-tabular"
                />
              </div>
            </div>
            <div>
              <label htmlFor="eg-notes" className="block text-xs font-medium text-stone-700 mb-1">
                Catatan (opsional)
              </label>
              <input
                id="eg-notes"
                type="text"
                value={eggNotes}
                onChange={(e) => setEggNotes(e.target.value)}
                placeholder="Contoh: Panen pagi dan sore"
                className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2 px-4 bg-emerald-700 text-white text-xs font-medium rounded-lg hover:bg-emerald-800 transition-colors flex items-center justify-center gap-1.5"
            >
              <Egg className="w-4 h-4" />
              Simpan Panen Telur
            </button>
          </form>

          <div className="lg:col-span-8 bg-white border border-stone-200 rounded-xl overflow-hidden">
            {eggLogs.length === 0 ? (
              <div className="p-8 text-center text-sm text-stone-500">
                Belum ada catatan panen telur.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-stone-200 bg-stone-50 text-xs text-stone-500">
                      <th className="py-3 px-4 font-medium">Tgl Panen</th>
                      <th className="py-3 px-4 font-medium">Kandang &amp; Galur</th>
                      <th className="py-3 px-4 font-medium text-right">Panen</th>
                      <th className="py-3 px-4 font-medium text-right">Susut (Pecah/Tikus/Jelek)</th>
                      <th className="py-3 px-4 font-medium text-right">Masuk Tetas</th>
                      <th className="py-3 px-4 font-medium text-right">Sisa Siap</th>
                      <th className="py-3 px-4 font-medium text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 text-xs sm:text-sm">
                    {eggLogs.map((log) => {
                      const coop = coops.find((c) => c.id === log.coopId);
                      const avail = getEggAvailableCount(log);
                      const lost = log.damagedBroken + log.eatenByRat + log.badQuality;
                      return (
                        <tr key={log.id} className="hover:bg-stone-50/70">
                          <td className="py-3 px-4 font-mono-tabular text-stone-700 whitespace-nowrap">
                            {log.harvestDate}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-medium text-stone-900">
                              {coop?.name || 'Kandang'}
                            </div>
                            <div className="text-xs text-stone-500">{log.breed}</div>
                          </td>
                          <td className="py-3 px-4 text-right font-mono-tabular">
                            {log.totalCollected}
                          </td>
                          <td className="py-3 px-4 text-right font-mono-tabular text-red-700">
                            {lost} ({log.damagedBroken}/{log.eatenByRat}/{log.badQuality})
                          </td>
                          <td className="py-3 px-4 text-right font-mono-tabular text-stone-700">
                            {log.transferredToIncubator}
                          </td>
                          <td className="py-3 px-4 text-right font-mono-tabular font-bold text-emerald-700">
                            {avail}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              disabled={avail <= 0}
                              onClick={() => {
                                setTransferSource(log);
                                setTransferIncId(incubators[0]?.id ?? '');
                                setTransferGoodCount(String(avail));
                                setTransitBroken('0');
                                setTransitRat('0');
                                setTransitBad('0');
                                setTransferError(null);
                              }}
                              className="px-2.5 py-1 text-xs font-medium bg-stone-900 text-white rounded-md hover:bg-stone-800 disabled:opacity-40 inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <Send className="w-3 h-3" />
                              Ke Mesin Tetas
                            </button>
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

      {/* 2. Mesin Penetas Telur (Kapasitas 100 butir) */}
      <section className="space-y-4">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-stone-900">
              Mesin Penetas Telur (Kapasitas 100 Telur)
            </h2>
            <p className="text-xs text-stone-500 mt-0.5">
              Pantau telur infertil, pecah, dan masukkan DOC yang menetas secara bertahap ke
              Kandang DOC dengan tanggal menetas masing-masing.
            </p>
          </div>

          <form onSubmit={handleCreateIncubator} className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            <input
              type="text"
              aria-label="Nama mesin tetas baru"
              value={incName}
              onChange={(e) => setIncName(e.target.value)}
              placeholder="Nama mesin (mis. Mesin Tetas 1)"
              className="w-full sm:w-56 px-3 py-1.5 text-xs border border-stone-300 rounded-lg bg-white"
            />
            <input
              type="number"
              aria-label="Kapasitas mesin tetas"
              min={1}
              value={incCapacity}
              onChange={(e) => setIncCapacity(e.target.value)}
              className="w-20 px-2.5 py-1.5 text-xs border border-stone-300 rounded-lg font-mono-tabular bg-white"
            />
            <button
              type="submit"
              disabled={busy}
              className="px-3 py-1.5 text-xs font-medium bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 inline-flex items-center gap-1 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Tambah Mesin
            </button>
          </form>
        </div>

        {incError && (
          <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
            {incError}
          </div>
        )}

        {/* Unit Cards */}
        {incubators.length === 0 ? (
          <div className="bg-white border border-stone-200 rounded-xl p-6 text-center text-sm text-stone-500">
            Belum ada unit mesin tetas. Tambahkan &ldquo;Mesin Tetas 1&rdquo; kapasitas 100 butir
            di kanan atas.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {incubators.map((inc) => {
              const occ = getIncubatorOccupancy(inc.id, incubatorBatches);
              const pct = Math.min(100, Math.round((occ / inc.capacity) * 100));
              return (
                <div
                  key={inc.id}
                  className="bg-white border border-stone-200 rounded-xl p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-stone-900">{inc.name}</span>
                    <span className="font-mono-tabular text-xs font-semibold text-stone-700">
                      {occ} / {inc.capacity} telur
                    </span>
                  </div>
                  <div className="w-full h-2 bg-stone-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-emerald-700 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="text-xs text-stone-500">
                    Sisa ruang: {Math.max(0, inc.capacity - occ)} butir
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Alert Persiapan Kandang DOC (H-5 ke bawah) */}
        {urgentHatchPeriods.length > 0 && (
          <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
              <Clock className="w-4 h-4 text-amber-700 shrink-0" />
              Perhatian Persiapan Kandang DOC ({urgentHatchPeriods.length} periode mendekati jadwal tetas)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {urgentHatchPeriods.map((g) => (
                <div
                  key={g.periodKey}
                  className="bg-white/90 border border-amber-200 rounded-lg px-3 py-2 text-xs"
                >
                  <div className="font-semibold text-stone-900">
                    {g.incubatorName} · Masuk {g.entryDate}
                  </div>
                  <div className="text-amber-800 font-medium mt-0.5">
                    {g.countdown.label} ({g.remainingEggs} butir siap menetas {g.countdown.estimatedHatchDate})
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Batch Dalam Mesin Tetas (Disatukan per Periode Masuk) */}
        <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
          {periodGroups.length === 0 ? (
            <div className="p-8 text-center text-sm text-stone-500">
              Belum ada batch telur masuk ke mesin penetas.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-stone-200 bg-stone-50 text-xs text-stone-500">
                    <th className="py-3 px-4 font-medium">Periode Masuk &amp; Rincian Galur</th>
                    <th className="py-3 px-4 font-medium">Est. Menetas &amp; Downtime</th>
                    <th className="py-3 px-4 font-medium text-right">Total Masuk</th>
                    <th className="py-3 px-4 font-medium text-right">Infertil / Pecah</th>
                    <th className="py-3 px-4 font-medium text-right">Menetas</th>
                    <th className="py-3 px-4 font-medium text-right">Sisa di Mesin</th>
                    <th className="py-3 px-4 font-medium text-right">Aksi per Galur</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 text-xs sm:text-sm">
                  {periodGroups.map((group) => {
                    const cd = group.countdown;
                    const isUrgent =
                      group.status === 'aktif' &&
                      (cd.statusLevel === 'lewat_jadwal' ||
                        cd.statusLevel === 'menetas_hari_ini' ||
                        cd.statusLevel === 'segera_siapkan_doc');
                    const isMid = group.status === 'aktif' && cd.statusLevel === 'siapkan_doc';

                    return (
                      <tr key={group.periodKey} className="hover:bg-stone-50/70 align-top">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-stone-900">
                            {group.incubatorName} · Periode {group.entryDate}
                          </div>
                          <div className="flex flex-wrap gap-1.5 mt-1">
                            {group.breedBreakdown.map((br) => (
                              <span
                                key={br.breed}
                                className="text-[11px] font-medium px-2 py-0.5 rounded bg-stone-100 text-stone-700"
                              >
                                {br.totalEggs} {br.breed}
                                {br.remainingEggs !== br.totalEggs
                                  ? ` (sisa ${br.remainingEggs})`
                                  : ''}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-mono-tabular text-xs font-semibold text-stone-900">
                            {cd.estimatedHatchDate}
                          </div>
                          {group.status === 'selesai' ? (
                            <div className="text-[11px] text-stone-500 mt-0.5">Periode selesai</div>
                          ) : (
                            <div
                              className={`text-[11px] font-medium mt-0.5 ${
                                isUrgent
                                  ? 'text-red-700'
                                  : isMid
                                  ? 'text-amber-700'
                                  : 'text-emerald-700'
                              }`}
                            >
                              {cd.label}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-stone-900">
                          {group.totalEggs} btr
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular text-amber-700">
                          {group.infertileCount} / {group.crackedCount}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-emerald-700">
                          {group.hatchedTotal}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular font-bold text-stone-900">
                          {group.remainingEggs} ({group.status})
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="flex flex-col items-end gap-1.5">
                            {group.batches.map((b) => {
                              const rem = getIncubatorBatchRemaining(b);
                              return (
                                <div key={b.id} className="inline-flex items-center gap-1">
                                  {group.batches.length > 1 && (
                                    <span className="text-[11px] text-stone-500 mr-1">
                                      {b.breed} ({rem}):
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    disabled={b.status === 'selesai' || rem <= 0}
                                    onClick={() => {
                                      setModalError(null);
                                      setCondBatch(b);
                                      setAddInfertile('0');
                                      setAddCracked('0');
                                    }}
                                    className="px-2 py-1 text-[11px] border border-stone-300 rounded-md hover:bg-stone-100 text-stone-700 disabled:opacity-40 whitespace-nowrap"
                                  >
                                    Infertil/Pecah
                                  </button>
                                  <button
                                    type="button"
                                    disabled={b.status === 'selesai' || rem <= 0}
                                    onClick={() => {
                                      setModalError(null);
                                      setHatchBatch(b);
                                      setHatchDate(today);
                                      setHatchCount(String(Math.min(rem, 10)));
                                      setHatchCoopId(docCoops[0]?.id || coops[0]?.id || '');
                                      setHatchBreed(
                                        b.breed === 'Campuran' ? 'Sengkuni 1' : b.breed
                                      );
                                    }}
                                    className="px-2 py-1 text-[11px] font-medium bg-emerald-700 text-white rounded-md hover:bg-emerald-800 disabled:opacity-40 inline-flex items-center gap-1 whitespace-nowrap"
                                  >
                                    <Sparkles className="w-3 h-3" />
                                    Panen DOC
                                  </button>
                                </div>
                              );
                            })}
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

      {/* Modal Transfer ke Mesin Tetas */}
      {transferSource && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Transfer Telur ke Mesin Tetas"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleTransferSubmit}
            className="bg-white border border-stone-200 rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-stone-900">
              Transfer Telur ke Mesin Tetas
            </h3>
            <p className="text-xs text-stone-500">
              Sisa telur layak tersedia dari panen {transferSource.harvestDate}:{' '}
              <strong className="font-mono-tabular">
                {getEggAvailableCount(transferSource)} butir
              </strong>
              .
            </p>
            {transferError && (
              <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {transferError}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="tr-inc" className="block text-xs font-medium text-stone-700 mb-1">
                  Mesin Tetas Tujuan
                </label>
                <select
                  id="tr-inc"
                  value={transferIncId}
                  onChange={(e) => setTransferIncId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg bg-white"
                >
                  {incubators.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} (sisa {i.capacity - getIncubatorOccupancy(i.id, incubatorBatches)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="tr-date" className="block text-xs font-medium text-stone-700 mb-1">
                  Tanggal Masuk Mesin
                </label>
                <input
                  id="tr-date"
                  type="date"
                  value={transferDate}
                  onChange={(e) => setTransferDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg font-mono-tabular"
                />
              </div>
            </div>
            <div>
              <label htmlFor="tr-good" className="block text-xs font-medium text-stone-700 mb-1">
                Jumlah Telur Baik Masuk Mesin
              </label>
              <input
                id="tr-good"
                type="number"
                min={1}
                value={transferGoodCount}
                onChange={(e) => setTransferGoodCount(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg font-mono-tabular"
              />
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label htmlFor="tr-brk" className="block text-[11px] font-medium text-stone-700 mb-1">
                  Pecah Kirim
                </label>
                <input
                  id="tr-brk"
                  type="number"
                  min={0}
                  value={transitBroken}
                  onChange={(e) => setTransitBroken(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm border border-stone-300 rounded-lg font-mono-tabular"
                />
              </div>
              <div>
                <label htmlFor="tr-rat" className="block text-[11px] font-medium text-stone-700 mb-1">
                  Dimakan Tikus
                </label>
                <input
                  id="tr-rat"
                  type="number"
                  min={0}
                  value={transitRat}
                  onChange={(e) => setTransitRat(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm border border-stone-300 rounded-lg font-mono-tabular"
                />
              </div>
              <div>
                <label htmlFor="tr-bad" className="block text-[11px] font-medium text-stone-700 mb-1">
                  Telur Jelek
                </label>
                <input
                  id="tr-bad"
                  type="number"
                  min={0}
                  value={transitBad}
                  onChange={(e) => setTransitBad(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm border border-stone-300 rounded-lg font-mono-tabular"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setTransferSource(null)}
                className="px-4 py-2 text-xs border border-stone-300 rounded-lg text-stone-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-medium bg-emerald-700 text-white rounded-lg hover:bg-emerald-800"
              >
                Masukkan ke Mesin
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Infertil / Pecah */}
      {condBatch && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Catat Infertil dan Pecah di Mesin"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleConditionSubmit}
            className="bg-white border border-stone-200 rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-stone-900">
              Catat Telur Infertil / Pecah (Sisa {getIncubatorBatchRemaining(condBatch)} butir)
            </h3>
            {modalError && (
              <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {modalError}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="cd-inf" className="block text-xs font-medium text-stone-700 mb-1">
                  Tambah Infertil
                </label>
                <input
                  id="cd-inf"
                  type="number"
                  min={0}
                  value={addInfertile}
                  onChange={(e) => setAddInfertile(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg font-mono-tabular"
                />
              </div>
              <div>
                <label htmlFor="cd-crk" className="block text-xs font-medium text-stone-700 mb-1">
                  Tambah Pecah di Mesin
                </label>
                <input
                  id="cd-crk"
                  type="number"
                  min={0}
                  value={addCracked}
                  onChange={(e) => setAddCracked(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg font-mono-tabular"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCondBatch(null)}
                className="px-4 py-2 text-xs border border-stone-300 rounded-lg text-stone-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-medium bg-amber-700 text-white rounded-lg hover:bg-amber-800"
              >
                Simpan Kondisi
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Panen DOC Bertahap */}
      {hatchBatch && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Panen DOC ke Kandang DOC"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleHatchSubmit}
            className="bg-white border border-stone-200 rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-stone-900">
              Panen DOC Bertahap ke Kandang DOC
            </h3>
            {modalError && (
              <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {modalError}
              </div>
            )}
            <p className="text-xs text-stone-500">
              Penetasan bisa dicatat bertahap di tanggal berbeda dalam Kandang DOC yang sama. Data
              usia setiap DOC akan dihitung sesuai tanggal menetasnya masing-masing.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="ht-date" className="block text-xs font-medium text-stone-700 mb-1">
                  Tanggal Menetas DOC
                </label>
                <input
                  id="ht-date"
                  type="date"
                  value={hatchDate}
                  onChange={(e) => setHatchDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg font-mono-tabular"
                />
              </div>
              <div>
                <label htmlFor="ht-qty" className="block text-xs font-medium text-stone-700 mb-1">
                  Jumlah Menetas (maks {getIncubatorBatchRemaining(hatchBatch)})
                </label>
                <input
                  id="ht-qty"
                  type="number"
                  min={1}
                  max={getIncubatorBatchRemaining(hatchBatch)}
                  value={hatchCount}
                  onChange={(e) => setHatchCount(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg font-mono-tabular"
                />
              </div>
            </div>
            <div>
              <label htmlFor="ht-coop" className="block text-xs font-medium text-stone-700 mb-1">
                Kandang DOC Tujuan
              </label>
              <select
                id="ht-coop"
                value={hatchCoopId}
                onChange={(e) => setHatchCoopId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg bg-white"
              >
                {(docCoops.length > 0 ? docCoops : coops).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="ht-breed" className="block text-xs font-medium text-stone-700 mb-1">
                  Jenis Ayam
                </label>
                <select
                  id="ht-breed"
                  value={hatchBreed}
                  onChange={(e) => setHatchBreed(e.target.value as BreedType)}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg bg-white"
                >
                  {BREEDS.map((b) => (
                    <option key={b.name} value={b.name}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="ht-cost" className="block text-xs font-medium text-stone-700 mb-1">
                  HPP Awal / DOC (Rp)
                </label>
                <input
                  id="ht-cost"
                  type="number"
                  min={0}
                  value={hatchDocCost}
                  onChange={(e) => setHatchDocCost(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg font-mono-tabular"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setHatchBatch(null)}
                className="px-4 py-2 text-xs border border-stone-300 rounded-lg text-stone-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-medium bg-emerald-700 text-white rounded-lg hover:bg-emerald-800"
              >
                Masukkan ke Kandang DOC
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
