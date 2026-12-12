import React from 'react';
import { AlertTriangle, CheckCircle2, PackagePlus } from 'lucide-react';
import { FeedStockForecast } from '../utils/farmCalculations';

interface FeedStockBannerProps {
  forecasts: FeedStockForecast[];
  onQuickRestock: () => void;
}

export const FeedStockBanner: React.FC<FeedStockBannerProps> = ({
  forecasts,
  onQuickRestock,
}) => {
  return (
    <section
      aria-label="Monitor Stok Gudang Pakan"
      className="bg-white border-b border-slate-200/90 px-4 sm:px-6 lg:px-8 py-3"
    >
      <div className="max-w-7xl mx-auto flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 flex-1">
          {forecasts.map((item) => {
            const isOut = item.status === 'Habis';
            const isLow = item.status === 'Perlu Restok';

            return (
              <div
                key={item.feedType}
                className="flex flex-col justify-between gap-1 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50/80"
              >
                <div className="text-xs font-semibold text-slate-800">
                  {item.feedType}
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 text-[11px] text-slate-500 min-w-0">
                    {isOut || isLow ? (
                      <AlertTriangle
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isOut ? 'text-red-600' : 'text-amber-600'
                        }`}
                      />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                    )}
                    <span
                      className={`font-medium whitespace-nowrap ${
                        isOut
                          ? 'text-red-700'
                          : isLow
                          ? 'text-amber-700'
                          : 'text-emerald-700'
                      }`}
                    >
                      {item.status}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="whitespace-nowrap">
                      {item.daysRemaining !== null
                        ? `~${item.daysRemaining} hr`
                        : item.stockKg > 0
                        ? 'Baru'
                        : '0 hr'}
                    </span>
                  </div>
                  <div className="font-mono-tabular text-xs sm:text-sm font-semibold text-slate-900 whitespace-nowrap shrink-0">
                    {item.stockKg.toFixed(1)} kg
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onQuickRestock}
          className="px-3.5 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <PackagePlus className="w-3.5 h-3.5" />
          Restok Pakan
        </button>
      </div>
    </section>
  );
};
