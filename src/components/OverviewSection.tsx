import React, { useState } from 'react';
import { ArrowRight, Download, Egg, FileSpreadsheet, TrendingUp, Users } from 'lucide-react';
import { BREEDS, Coop, EggLog, FlockBatch, IncubatorBatch } from '../types/farm';
import {
  formatRupiah,
  getEggAvailableCount,
  getIncubatorBatchRemaining,
  isFlockHarvestReady,
} from '../utils/farmCalculations';

interface OverviewSectionProps {
  farmName: string;
  ownerEmail: string;
  coops: Coop[];
  flocks: FlockBatch[];
  eggLogs: EggLog[];
  incubatorBatches: IncubatorBatch[];
  saldoModal: number;
  onNavigate: (tab: 'kandang' | 'telur' | 'pakan' | 'keuangan' | 'laporan') => void;
  onDownloadExcelTemplate: () => void;
}

export const OverviewSection: React.FC<OverviewSectionProps> = ({
  farmName,
  ownerEmail,
  coops,
  flocks,
  eggLogs,
  incubatorBatches,
  saldoModal,
  onNavigate,
  onDownloadExcelTemplate,
}) => {
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const activeFlocks = flocks.filter((f) => f.quantity > 0);
  const totalChickens = activeFlocks.reduce((sum, f) => sum + f.quantity, 0);
  const harvestReadyCount = activeFlocks
    .filter((f) => isFlockHarvestReady(f, coops))
    .reduce((sum, f) => sum + f.quantity, 0);
  const eggsInIncubator = incubatorBatches
    .filter((b) => b.status === 'aktif')
    .reduce((sum, b) => sum + getIncubatorBatchRemaining(b), 0);
  const eggsAvailable = eggLogs.reduce((sum, e) => sum + getEggAvailableCount(e), 0);

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div>
          <p className="text-xs text-slate-500">
            {ownerEmail} · {coops.length} kandang terdaftar
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 mt-1">
            {farmName}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onDownloadExcelTemplate}
            className="px-3.5 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Template Excel (.xls)
          </button>
          <button
            type="button"
            onClick={() => onNavigate('laporan')}
            className="px-3.5 py-2 text-xs font-medium bg-teal-700 text-white rounded-lg hover:bg-teal-800 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Impor Excel / Laporan PDF
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200/90 shadow-xs rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Total Populasi Hidup</span>
            <Users className="w-4 h-4 text-teal-700" />
          </div>
          <div className="font-mono-tabular text-2xl font-bold text-slate-900 mt-2">
            {totalChickens} ekor
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Tersebar di {coops.length} kandang
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 shadow-xs rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Siap Panen (&ge; 100 Hari)</span>
            <TrendingUp className="w-4 h-4 text-amber-600" />
          </div>
          <div className="font-mono-tabular text-2xl font-bold text-slate-900 mt-2">
            {harvestReadyCount} ekor
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Target umur panen 100 hari
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 shadow-xs rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Telur &amp; Mesin Tetas</span>
            <Egg className="w-4 h-4 text-teal-700" />
          </div>
          <div className="font-mono-tabular text-2xl font-bold text-slate-900 mt-2">
            {eggsInIncubator} di mesin
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {eggsAvailable} butir telur siap masuk/jual
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 shadow-xs rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Saldo Modal Peternakan</span>
            <TrendingUp className="w-4 h-4 text-teal-700" />
          </div>
          <div className="font-mono-tabular text-2xl font-bold text-slate-900 mt-2">
            {formatRupiah(saldoModal)}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Modal pribadi + penjualan - biaya
          </div>
        </div>
      </div>

      {/* Empty Getting Started Guide when farm starts from zero */}
      {coops.length === 0 && totalChickens === 0 && (
        <div className="bg-white border border-slate-200/90 shadow-xs rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-slate-900">
              Data Peternakan Masih Kosong — Mulai Langkah Pertama
            </h2>
            <p className="text-sm text-slate-600 max-w-2xl">
              Buat kandang pertama Anda (DOC, Pembesaran, Umbaran, Panen, atau Indukan), atau
              unggah cepat file Excel (.xls) agar seluruh kandang, ayam, pakan, dan modal terisi
              otomatis.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('kandang')}
              className="px-4 py-2 text-xs font-medium bg-teal-700 text-white rounded-lg hover:bg-teal-800 transition-colors flex items-center gap-1.5 whitespace-nowrap"
            >
              Buat Kandang Pertama
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('laporan')}
              className="px-4 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              Upload Cepat Excel (.xls)
            </button>
          </div>
        </div>
      )}

      {/* 4 Jenis Ayam Kampung */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Populasi Berdasarkan Jenis Ayam Kampung
            </h2>
            <p className="text-xs text-slate-500">
              Pemantauan jumlah ekor hidup untuk 4 galur ayam kampung peternakan
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('kandang')}
            className="text-xs font-medium text-teal-700 hover:text-teal-800 hover:underline whitespace-nowrap"
          >
            Kelola Data Ayam &rarr;
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {BREEDS.map((breed) => {
            const count = activeFlocks
              .filter((f) => f.breed === breed.name)
              .reduce((sum, f) => sum + f.quantity, 0);
            const male = activeFlocks
              .filter((f) => f.breed === breed.name && f.sex === 'Jantan')
              .reduce((sum, f) => sum + f.quantity, 0);
            const female = activeFlocks
              .filter((f) => f.breed === breed.name && f.sex === 'Betina')
              .reduce((sum, f) => sum + f.quantity, 0);

            return (
              <div
                key={breed.name}
                className="bg-white border border-slate-200/90 shadow-xs rounded-xl overflow-hidden flex flex-col"
              >
                <div className="aspect-square bg-slate-100 overflow-hidden flex items-center justify-center">
                  {failedImages[breed.name] ? (
                    <div className="w-full h-full bg-gradient-to-br from-slate-100 to-slate-200 flex flex-col items-center justify-center p-4 text-center">
                      <span className="text-sm font-bold text-slate-700">{breed.name}</span>
                      <span className="text-xs text-slate-500 mt-1">{breed.character}</span>
                    </div>
                  ) : (
                    <img
                      src={breed.image}
                      alt={`Ayam Kampung ${breed.name}`}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedImages((prev) => ({ ...prev, [breed.name]: true }))
                      }
                      className="w-full h-full object-cover"
                    />
                  )}
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="text-sm font-bold text-slate-900">{breed.name}</h3>
                      <span className="font-mono-tabular text-sm font-bold text-teal-700">
                        {count} ekor
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                      {breed.character}
                    </p>
                  </div>
                  <div className="text-[11px] text-slate-500 pt-3 mt-3 border-t border-slate-100 font-mono-tabular">
                    Jantan: {male} · Betina: {female}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
