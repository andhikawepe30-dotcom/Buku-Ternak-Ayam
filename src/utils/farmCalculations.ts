import {
  Coop,
  CoopType,
  EggBreedType,
  EggLog,
  FEED_DEFAULTS,
  FeedingLog,
  FeedStock,
  FeedType,
  FinanceTransaction,
  FlockBatch,
  FlockMovement,
  IncubatorBatch,
  IncubatorUnit,
  PriceReference,
  SaleRecord,
} from '../types/farm';

export function getTodayISO(referenceDate: Date = new Date()): string {
  const year = referenceDate.getFullYear();
  const month = String(referenceDate.getMonth() + 1).padStart(2, '0');
  const day = String(referenceDate.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function calculateAgeDays(hatchDate: string, todayISO: string = getTodayISO()): number {
  const h = new Date(`${hatchDate}T00:00:00Z`).getTime();
  const t = new Date(`${todayISO}T00:00:00Z`).getTime();
  if (Number.isNaN(h) || Number.isNaN(t)) return 0;
  const diff = Math.floor((t - h) / (1000 * 60 * 60 * 24));
  return Math.max(0, diff);
}

export function addDaysISO(dateISO: string, days: number): string {
  const d = new Date(`${dateISO}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateISO;
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function getHatchDateFromAgeDays(
  ageDays: number,
  todayISO: string = getTodayISO()
): string {
  const safeDays = Math.max(0, Math.round(Number.isFinite(ageDays) ? ageDays : 0));
  return addDaysISO(todayISO, -safeDays);
}

export function subtractMonthsISO(dateISO: string, months: number): string {
  const d = new Date(`${dateISO}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateISO;
  const origDay = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - months);
  const lastDayOfTargetMonth = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)
  ).getUTCDate();
  d.setUTCDate(Math.min(origDay, lastDayOfTargetMonth));
  return d.toISOString().slice(0, 10);
}

export function formatChickenAge(ageDays: number): string {
  if (ageDays < 60) return `${ageDays} hr`;
  const years = Math.floor(ageDays / 365);
  const remAfterYears = ageDays % 365;
  const months = Math.floor(remAfterYears / 30);
  if (years > 0 && months > 0) return `${years} thn ${months} bln`;
  if (years > 0) return `${years} thn`;
  return `${Math.floor(ageDays / 30)} bln`;
}

export function getRecommendedCoopType(ageDays: number): CoopType {
  if (ageDays <= 21) return 'DOC';
  if (ageDays <= 32) return 'PEMBESARAN';
  if (ageDays <= 60) return 'UMBARAN';
  if (ageDays <= 100) return 'PANEN';
  return 'INDUKAN';
}

export function isHarvestReady(ageDays: number): boolean {
  return ageDays >= 100;
}

export function isFlockHarvestReady(
  flock: FlockBatch,
  coops: Coop[],
  todayISO: string = getTodayISO()
): boolean {
  const coop = coops.find((c) => c.id === flock.coopId);
  if (coop?.type === 'INDUKAN') return false;
  return isHarvestReady(calculateAgeDays(flock.hatchDate, todayISO));
}

const ORIGIN_NOTE_REGEX = /\[Asal:\s*([^\]]+)\]/i;

export function extractOriginCoopName(notes: string): string | null {
  const match = notes.match(ORIGIN_NOTE_REGEX);
  return match ? match[1].trim() : null;
}

export function appendOriginCoopToNotes(notes: string, originCoopName: string): string {
  const cleanOrigin = originCoopName.trim().slice(0, 80);
  if (!cleanOrigin) return notes.trim().slice(0, 300);
  const withoutOld = notes.replace(ORIGIN_NOTE_REGEX, '').trim();
  const tag = `[Asal: ${cleanOrigin}]`;
  const combined = withoutOld ? `${tag} ${withoutOld}` : tag;
  return combined.slice(0, 300);
}

export function resolveFlockOriginCoopName(
  flock: FlockBatch,
  movements: FlockMovement[],
  coops: Coop[]
): string | null {
  const fromNotes = extractOriginCoopName(flock.notes);
  if (fromNotes) return fromNotes;

  const move = movements.find(
    (m) =>
      m.type === 'pindah' &&
      m.fromCoopId &&
      m.fromCoopId !== flock.coopId &&
      (m.flockId === flock.id || (flock.source === 'pindah_kandang' && m.toCoopId === flock.coopId))
  );
  if (move) {
    const origin = coops.find((c) => c.id === move.fromCoopId);
    if (origin) return origin.name;
  }
  return null;
}

export interface FlockEconomicsOptions {
  coops?: Coop[];
  allFlocks?: FlockBatch[];
  feedStocks?: FeedStock[];
  indukanSessionsPerDay?: 1 | 2;
}

export interface FlockEconomics {
  ageDays: number;
  harvestReady: boolean;
  colonySize: number;
  standardFeedCostPerBird: number;
  standardFeedCostTotal: number;
  totalBatchCost: number;
  hppPerBird: number;
  bepPricePerBird: number;
  referenceMinPrice: number;
  referenceMaxPrice: number;
  projectedMarginPerBird: number;
  bepUnitsAtMinPrice: number;
}

function getFeedPricePerKg(feedType: FeedType, feedStocks?: FeedStock[]): number {
  const stock = feedStocks?.find((s) => s.feedType === feedType);
  return stock?.unitPricePerKg ?? FEED_DEFAULTS[feedType].unitPricePerKg;
}

/**
 * Menghitung biaya pakan kumulatif per ekor & per batch berdasarkan takaran pakan standar
 * sampai usia ayam saat ini (0-21h, 21-45h, 46-90h, >90h Indukan).
 */
export function calculateStandardFeedCostForFlock(
  flock: FlockBatch,
  ageDays: number,
  options?: FlockEconomicsOptions
): { colonySize: number; perBird: number; totalBatch: number } {
  const liveQty = Math.max(0, flock.quantity);
  const coops = options?.coops ?? [];
  const allFlocks = options?.allFlocks ?? [flock];
  const coop = coops.find((c) => c.id === flock.coopId);
  const isIndukan = coop?.type === 'INDUKAN';

  let colonySize = Math.max(1, liveQty || flock.initialQuantity || 1);
  if (isIndukan) {
    const indukanCoopIds = new Set(coops.filter((c) => c.type === 'INDUKAN').map((c) => c.id));
    const totalIndukanBirds = allFlocks
      .filter((f) => indukanCoopIds.has(f.coopId) && f.quantity > 0)
      .reduce((sum, f) => sum + f.quantity, 0);
    colonySize = Math.max(1, totalIndukanBirds || liveQty || 1);
  } else if (coops.length > 0 && flock.coopId) {
    const coopBirds = allFlocks
      .filter((f) => f.coopId === flock.coopId && f.quantity > 0)
      .reduce((sum, f) => sum + f.quantity, 0);
    if (coopBirds > 0) colonySize = coopBirds;
  }

  if (ageDays <= 0) {
    return { colonySize, perBird: 0, totalBatch: 0 };
  }

  const price811PerG = getFeedPricePerKg('New Hope 811', options?.feedStocks) / 1000;
  const price623PerG = getFeedPricePerKg('New Hope 623', options?.feedStocks) / 1000;
  const priceDedakPerG = getFeedPricePerKg('Dedak Padi', options?.feedStocks) / 1000;

  // Takaran harian standar per koloni:
  // 0-21 hr : NH 811 150g x 2 = 300g/hari
  // 22-45 hr: NH 811 220g x 2 = 440g/hari (baseline 1 cepuk sedang x 2)
  // 46-90 hr: NH 623 645g x 2 (1290g) + Dedak 600g x 2 (1200g) / hari
  // >90 hr  : Seluruh koloni indukan 1x atau 2x x (NH 623 645g x 2 + Dedak 600g x 2)
  const daysPhase1 = Math.min(ageDays, 21);
  const daysPhase2 = Math.max(0, Math.min(ageDays, 45) - 21);
  const daysPhase3 = Math.max(0, Math.min(ageDays, 90) - 45);
  const daysPhase4 = Math.max(0, ageDays - 90);
  const indukanSessions = options?.indukanSessionsPerDay ?? 2;

  const costPhase1Colony = daysPhase1 * (300 * price811PerG);
  const costPhase2Colony = daysPhase2 * (440 * price811PerG);
  const sessionIndukanCost = 1290 * price623PerG + 1200 * priceDedakPerG;
  const costPhase3Colony = daysPhase3 * sessionIndukanCost;
  const costPhase4Colony = daysPhase4 * indukanSessions * sessionIndukanCost;

  const totalColonyCost =
    costPhase1Colony + costPhase2Colony + costPhase3Colony + costPhase4Colony;
  const perBird = Math.round(totalColonyCost / colonySize);
  const totalBatch = Math.round(perBird * liveQty);

  return { colonySize, perBird, totalBatch };
}

export function findPriceReferenceForAge(
  ageDays: number,
  references: PriceReference[]
): PriceReference | undefined {
  const effectiveAge = Math.max(1, ageDays);
  return (
    references.find((r) => effectiveAge >= r.minAgeDays && effectiveAge <= r.maxAgeDays) ??
    references[references.length - 1]
  );
}

export function calculateFlockEconomics(
  flock: FlockBatch,
  references: PriceReference[],
  todayISO: string = getTodayISO(),
  options?: FlockEconomicsOptions
): FlockEconomics {
  const ageDays = calculateAgeDays(flock.hatchDate, todayISO);
  const harvestReady = isHarvestReady(ageDays);
  const liveQty = Math.max(0, flock.quantity);
  const baseQty = Math.max(1, flock.initialQuantity || liveQty || 1);

  const acquisitionTotal = flock.acquisitionCostPerBird * baseQty;
  const stdFeed = calculateStandardFeedCostForFlock(flock, ageDays, options);
  const useStandardFeed = Boolean(
    options && (options.coops || options.allFlocks || options.feedStocks)
  );
  const effectiveFeedCost = useStandardFeed
    ? Math.max(stdFeed.totalBatch, flock.allocatedFeedCost)
    : flock.allocatedFeedCost;

  const totalBatchCost = Math.round(
    acquisitionTotal + effectiveFeedCost + flock.allocatedOpsCost
  );

  const hppPerBird =
    liveQty > 0
      ? Math.round(totalBatchCost / liveQty)
      : Math.round(flock.acquisitionCostPerBird + (useStandardFeed ? stdFeed.perBird : 0));
  const bepPricePerBird = hppPerBird;

  const ref = findPriceReferenceForAge(ageDays, references);
  const referenceMinPrice = ref?.minPrice ?? 0;
  const referenceMaxPrice = ref?.maxPrice ?? 0;
  const projectedMarginPerBird = referenceMinPrice - hppPerBird;
  const bepUnitsAtMinPrice =
    referenceMinPrice > 0 ? Math.ceil(totalBatchCost / referenceMinPrice) : liveQty;

  return {
    ageDays,
    harvestReady,
    colonySize: stdFeed.colonySize,
    standardFeedCostPerBird: stdFeed.perBird,
    standardFeedCostTotal: stdFeed.totalBatch,
    totalBatchCost,
    hppPerBird,
    bepPricePerBird,
    referenceMinPrice,
    referenceMaxPrice,
    projectedMarginPerBird,
    bepUnitsAtMinPrice,
  };
}

export interface AgeGroupHppRow {
  id: string;
  label: string;
  ageRangeDays: string;
  liveCount: number;
  totalCost: number;
  avgHppPerBird: number;
  bepHargaJual: number;
  marketRefRange: string;
  marketMin: number;
  marketMax: number;
  unit: 'ekor' | 'kg';
  estProfitPerBird: number;
}

export function buildAgeGroupHppMatrix(
  flocks: FlockBatch[],
  references: PriceReference[],
  todayISO: string = getTodayISO(),
  options?: FlockEconomicsOptions
): AgeGroupHppRow[] {
  const effectiveOpts: FlockEconomicsOptions | undefined = options
    ? { ...options, allFlocks: options.allFlocks ?? flocks }
    : undefined;

  return references.map((ref) => {
    const matching = flocks.filter((f) => {
      if (f.quantity <= 0) return false;
      const age = Math.max(1, calculateAgeDays(f.hatchDate, todayISO));
      return age >= ref.minAgeDays && age <= ref.maxAgeDays;
    });
    const liveCount = matching.reduce((sum, f) => sum + f.quantity, 0);
    const totalCost = matching.reduce((sum, f) => {
      const econ = calculateFlockEconomics(f, references, todayISO, effectiveOpts);
      return sum + econ.totalBatchCost;
    }, 0);
    const avgHppPerBird = liveCount > 0 ? Math.round(totalCost / liveCount) : 0;
    const estProfitPerBird = liveCount > 0 ? ref.minPrice - avgHppPerBird : 0;

    return {
      id: ref.id,
      label: ref.label,
      ageRangeDays: ref.maxAgeDays > 1000 ? `${ref.minAgeDays}+ hari` : `${ref.minAgeDays}–${ref.maxAgeDays} hari`,
      liveCount,
      totalCost,
      avgHppPerBird,
      bepHargaJual: avgHppPerBird,
      marketRefRange: `Rp ${formatRupiahNumber(ref.minPrice)} – Rp ${formatRupiahNumber(ref.maxPrice)} / ${ref.unit}`,
      marketMin: ref.minPrice,
      marketMax: ref.maxPrice,
      unit: ref.unit,
      estProfitPerBird,
    };
  });
}

export function getEggAvailableCount(log: EggLog): number {
  const usedOrLost =
    log.damagedBroken +
    log.eatenByRat +
    log.badQuality +
    log.transferredToIncubator +
    log.soldQuantity;
  return Math.max(0, log.totalCollected - usedOrLost);
}

export function getEggGoodTotal(log: EggLog): number {
  return Math.max(0, log.totalCollected - log.damagedBroken - log.eatenByRat - log.badQuality);
}

export function getIncubatorBatchRemaining(batch: IncubatorBatch): number {
  return Math.max(
    0,
    batch.totalEggs - batch.infertileCount - batch.crackedCount - batch.hatchedTotal
  );
}

export function getIncubatorOccupancy(
  incubatorId: string,
  batches: IncubatorBatch[]
): number {
  return batches
    .filter((b) => b.incubatorId === incubatorId && b.status === 'aktif')
    .reduce((sum, b) => sum + getIncubatorBatchRemaining(b), 0);
}

export interface IncubatorCountdownInfo {
  estimatedHatchDate: string;
  daysRemaining: number;
  incubationDay: number;
  statusLevel:
    | 'lewat_jadwal'
    | 'menetas_hari_ini'
    | 'segera_siapkan_doc'
    | 'siapkan_doc'
    | 'inkubasi_awal';
  label: string;
}

export function getIncubatorCountdown(
  entryDate: string,
  todayISO: string = getTodayISO()
): IncubatorCountdownInfo {
  const estimatedHatchDate = addDaysISO(entryDate, 21);
  const hatchMs = new Date(`${estimatedHatchDate}T00:00:00Z`).getTime();
  const todayMs = new Date(`${todayISO}T00:00:00Z`).getTime();
  const daysRemaining =
    Number.isNaN(hatchMs) || Number.isNaN(todayMs)
      ? 21
      : Math.round((hatchMs - todayMs) / (1000 * 60 * 60 * 24));
  const incubationDay = Math.max(0, calculateAgeDays(entryDate, todayISO));

  if (daysRemaining < 0) {
    return {
      estimatedHatchDate,
      daysRemaining,
      incubationDay,
      statusLevel: 'lewat_jadwal',
      label: `Lewat H+${Math.abs(daysRemaining)} · Pantau tetas & pindah ke Kandang DOC`,
    };
  }
  if (daysRemaining === 0) {
    return {
      estimatedHatchDate,
      daysRemaining,
      incubationDay,
      statusLevel: 'menetas_hari_ini',
      label: 'Hari Ini Menetas (H-0) · Siapkan Kandang DOC sekarang!',
    };
  }
  if (daysRemaining <= 5) {
    return {
      estimatedHatchDate,
      daysRemaining,
      incubationDay,
      statusLevel: 'segera_siapkan_doc',
      label: `${daysRemaining} hari lagi · Segera siapkan Kandang DOC & pemanas`,
    };
  }
  if (daysRemaining <= 10) {
    return {
      estimatedHatchDate,
      daysRemaining,
      incubationDay,
      statusLevel: 'siapkan_doc',
      label: `${daysRemaining} hari lagi · Mulai siapkan Kandang DOC`,
    };
  }
  return {
    estimatedHatchDate,
    daysRemaining,
    incubationDay,
    statusLevel: 'inkubasi_awal',
    label: `${daysRemaining} hari lagi (Hari ke-${incubationDay} inkubasi)`,
  };
}

export interface IncubatorPeriodGroup {
  periodKey: string;
  incubatorId: string;
  incubatorName: string;
  entryDate: string;
  countdown: IncubatorCountdownInfo;
  batches: IncubatorBatch[];
  breedBreakdown: {
    breed: EggBreedType;
    totalEggs: number;
    remainingEggs: number;
  }[];
  totalEggs: number;
  infertileCount: number;
  crackedCount: number;
  hatchedTotal: number;
  remainingEggs: number;
  status: 'aktif' | 'selesai';
}

export function groupIncubatorBatchesByPeriod(
  batches: IncubatorBatch[],
  incubators: IncubatorUnit[],
  todayISO: string = getTodayISO()
): IncubatorPeriodGroup[] {
  const map = new Map<string, IncubatorBatch[]>();
  for (const b of batches) {
    const key = `${b.incubatorId}__${b.entryDate}`;
    const list = map.get(key) ?? [];
    list.push(b);
    map.set(key, list);
  }

  const groups: IncubatorPeriodGroup[] = [];
  for (const [periodKey, groupBatches] of map.entries()) {
    const first = groupBatches[0];
    const unit = incubators.find((u) => u.id === first.incubatorId);
    const totalEggs = groupBatches.reduce((s, b) => s + b.totalEggs, 0);
    const infertileCount = groupBatches.reduce((s, b) => s + b.infertileCount, 0);
    const crackedCount = groupBatches.reduce((s, b) => s + b.crackedCount, 0);
    const hatchedTotal = groupBatches.reduce((s, b) => s + b.hatchedTotal, 0);
    const remainingEggs = groupBatches.reduce((s, b) => s + getIncubatorBatchRemaining(b), 0);
    const hasActive = groupBatches.some((b) => b.status === 'aktif' && getIncubatorBatchRemaining(b) > 0);

    const breedMap = new Map<EggBreedType, { totalEggs: number; remainingEggs: number }>();
    for (const b of groupBatches) {
      const cur = breedMap.get(b.breed) ?? { totalEggs: 0, remainingEggs: 0 };
      cur.totalEggs += b.totalEggs;
      cur.remainingEggs += getIncubatorBatchRemaining(b);
      breedMap.set(b.breed, cur);
    }

    groups.push({
      periodKey,
      incubatorId: first.incubatorId,
      incubatorName: unit?.name || 'Mesin Tetas',
      entryDate: first.entryDate,
      countdown: getIncubatorCountdown(first.entryDate, todayISO),
      batches: [...groupBatches].sort((a, b) => a.breed.localeCompare(b.breed, 'id')),
      breedBreakdown: Array.from(breedMap.entries()).map(([breed, vals]) => ({
        breed,
        ...vals,
      })),
      totalEggs,
      infertileCount,
      crackedCount,
      hatchedTotal,
      remainingEggs,
      status: hasActive ? 'aktif' : 'selesai',
    });
  }

  return groups.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'aktif' ? -1 : 1;
    return a.entryDate.localeCompare(b.entryDate);
  });
}

export interface IndukanFeedingRecommendation {
  recommendedSessionsPerDay: 1 | 2;
  isStockTight: boolean;
  nh623DaysAtTwoSessions: number;
  dedakDaysAtTwoSessions: number;
  reason: string;
}

export function getIndukanFeedingRecommendation(
  feedStocks: FeedStock[]
): IndukanFeedingRecommendation {
  const nh623Kg = feedStocks.find((s) => s.feedType === 'New Hope 623')?.stockKg ?? 0;
  const dedakKg = feedStocks.find((s) => s.feedType === 'Dedak Padi')?.stockKg ?? 0;
  // 2x/day for all Indukan = 2.58 kg NH623 + 2.40 kg Dedak per day
  const nh623DaysAtTwo = Math.floor(nh623Kg / 2.58);
  const dedakDaysAtTwo = Math.floor(dedakKg / 2.4);
  const isStockTight = nh623Kg < 36 || dedakKg < 34 || Math.min(nh623DaysAtTwo, dedakDaysAtTwo) < 14;

  return {
    recommendedSessionsPerDay: isStockTight ? 1 : 2,
    isStockTight,
    nh623DaysAtTwoSessions: nh623DaysAtTwo,
    dedakDaysAtTwoSessions: dedakDaysAtTwo,
    reason: isStockTight
      ? 'Stok NH 623 / Dedak menipis (< 14 hari pemakaian 2x) — disarankan 1x sehari untuk menghemat pakan.'
      : 'Stok NH 623 & Dedak memadai — dapat diberikan 2x sehari (Pagi & Sore).',
  };
}

export interface FeedStockForecast {
  feedType: FeedType;
  stockKg: number;
  unitPricePerKg: number;
  dailyUsageKg: number;
  forecastSource: 'riwayat' | 'estimasi_populasi' | 'belum_ada';
  daysRemaining: number | null;
  status: 'Habis' | 'Perlu Restok' | 'Aman';
}

export function estimateDailyFeedByCoops(
  coops: Coop[],
  flocks: FlockBatch[],
  todayISO: string = getTodayISO(),
  indukanSessionsPerDay: 1 | 2 = 2
): Record<FeedType, number> {
  const result: Record<FeedType, number> = {
    'New Hope 811': 0,
    'New Hope 623': 0,
    'Dedak Padi': 0,
    'Jagung Giling': 0,
  };

  const activeCoopsWithBirds = coops.filter((coop) =>
    flocks.some((f) => f.coopId === coop.id && f.quantity > 0)
  );

  let hasActiveIndukan = false;

  for (const coop of activeCoopsWithBirds) {
    if (coop.type === 'INDUKAN') {
      hasActiveIndukan = true;
      continue;
    }

    const coopFlocks = flocks.filter((f) => f.coopId === coop.id && f.quantity > 0);
    const maxAge = coopFlocks.reduce(
      (max, f) => Math.max(max, calculateAgeDays(f.hatchDate, todayISO)),
      0
    );

    if (coop.type === 'DOC' || maxAge <= 21) {
      result['New Hope 811'] += 0.3; // 150g * 2
    } else if (maxAge <= 45) {
      result['New Hope 811'] += 0.44; // 220g * 2
    } else {
      result['New Hope 623'] += 1.29; // 645g * 2
      result['Dedak Padi'] += 1.2; // 600g * 2
    }
  }

  // Seluruh koloni indukan berbagi 1 paket pemberian: (645g * 2 NH623) + (600g * 2 Dedak) per sesi
  if (hasActiveIndukan) {
    result['New Hope 623'] += Number((1.29 * indukanSessionsPerDay).toFixed(2));
    result['Dedak Padi'] += Number((1.2 * indukanSessionsPerDay).toFixed(2));
  }

  // Fallback if birds exist without coop type match
  if (activeCoopsWithBirds.length === 0 && flocks.some((f) => f.quantity > 0)) {
    for (const f of flocks) {
      if (f.quantity <= 0) continue;
      const age = calculateAgeDays(f.hatchDate, todayISO);
      if (age <= 21) {
        result['New Hope 811'] += 0.3;
      } else if (age <= 45) {
        result['New Hope 811'] += 0.44;
      } else {
        result['New Hope 623'] += 1.29;
        result['Dedak Padi'] += 1.2;
      }
    }
  }

  return result;
}

export function calculateFeedForecasts(
  feedStocks: FeedStock[],
  feedingLogs: FeedingLog[],
  coops: Coop[],
  flocks: FlockBatch[],
  todayISO: string = getTodayISO()
): FeedStockForecast[] {
  const feedTypes: FeedType[] = ['New Hope 811', 'New Hope 623', 'Dedak Padi', 'Jagung Giling'];
  const cutoffDate = addDaysISO(todayISO, -30);
  const recentLogs = feedingLogs.filter((l) => l.date >= cutoffDate && l.date <= todayISO);
  const indukanRec = getIndukanFeedingRecommendation(feedStocks);
  const coopEstimate = estimateDailyFeedByCoops(
    coops,
    flocks,
    todayISO,
    indukanRec.recommendedSessionsPerDay
  );

  return feedTypes.map((feedType) => {
    const stockDoc = feedStocks.find((s) => s.feedType === feedType);
    const stockKg = stockDoc ? Number(stockDoc.stockKg.toFixed(2)) : 0;
    const unitPricePerKg = stockDoc
      ? stockDoc.unitPricePerKg
      : FEED_DEFAULTS[feedType].unitPricePerKg;

    const logsForType = recentLogs.filter((l) => l.feedType === feedType);
    let dailyUsageKg = 0;
    let forecastSource: FeedStockForecast['forecastSource'] = 'belum_ada';

    if (logsForType.length > 0) {
      const uniqueDays = new Set(logsForType.map((l) => l.date)).size;
      const totalGrams = logsForType.reduce((sum, l) => sum + l.gramsUsed, 0);
      dailyUsageKg = Number((totalGrams / 1000 / Math.max(1, uniqueDays)).toFixed(3));
      forecastSource = 'riwayat';
    } else if (coopEstimate[feedType] > 0) {
      dailyUsageKg = Number(coopEstimate[feedType].toFixed(3));
      forecastSource = 'estimasi_populasi';
    }

    let daysRemaining: number | null = null;
    if (dailyUsageKg > 0) {
      daysRemaining = Math.floor(stockKg / dailyUsageKg);
    }

    let status: FeedStockForecast['status'] = 'Aman';
    if (stockKg <= 0) {
      status = 'Habis';
    } else if ((daysRemaining !== null && daysRemaining <= 7) || stockKg < 5) {
      status = 'Perlu Restok';
    }

    return {
      feedType,
      stockKg,
      unitPricePerKg,
      dailyUsageKg,
      forecastSource,
      daysRemaining,
      status,
    };
  });
}

export interface FinanceSummary {
  modalPribadi: number;
  pemasukanPenjualan: number;
  totalPemasukan: number;
  totalPengeluaran: number;
  saldoModal: number;
}

export function calculateFinanceSummary(transactions: FinanceTransaction[]): FinanceSummary {
  let modalPribadi = 0;
  let pemasukanPenjualan = 0;
  let totalPengeluaran = 0;

  for (const tx of transactions) {
    if (tx.kind === 'pemasukan') {
      if (tx.category === 'Hasil Penjualan') {
        pemasukanPenjualan += tx.amount;
      } else {
        modalPribadi += tx.amount;
      }
    } else {
      totalPengeluaran += tx.amount;
    }
  }

  const totalPemasukan = modalPribadi + pemasukanPenjualan;
  const saldoModal = totalPemasukan - totalPengeluaran;

  return {
    modalPribadi,
    pemasukanPenjualan,
    totalPemasukan,
    totalPengeluaran,
    saldoModal,
  };
}

export interface MonthlyReportBundle {
  month: number; // 1-12
  year: number;
  monthPrefix: string; // YYYY-MM
  finances: FinanceTransaction[];
  sales: SaleRecord[];
  feedingLogs: FeedingLog[];
  financeSummary: FinanceSummary;
  totalSalesRevenue: number;
  feedUsageByType: {
    feedType: FeedType;
    totalKg: number;
    totalCost: number;
    sessionsCount: number;
  }[];
  totalFeedKg: number;
  totalFeedCost: number;
}

export function buildMonthlyReportBundle(
  month: number,
  year: number,
  finances: FinanceTransaction[],
  sales: SaleRecord[],
  feedingLogs: FeedingLog[]
): MonthlyReportBundle {
  const monthPrefix = `${year}-${String(month).padStart(2, '0')}`;
  const mFinances = finances.filter((f) => f.date.startsWith(monthPrefix));
  const mSales = sales.filter((s) => s.date.startsWith(monthPrefix));
  const mFeeds = feedingLogs.filter((l) => l.date.startsWith(monthPrefix));

  const feedTypes: FeedType[] = ['New Hope 811', 'New Hope 623', 'Dedak Padi', 'Jagung Giling'];
  const feedUsageByType = feedTypes.map((feedType) => {
    const items = mFeeds.filter((l) => l.feedType === feedType);
    const totalGrams = items.reduce((sum, l) => sum + l.gramsUsed, 0);
    const totalCost = items.reduce((sum, l) => sum + l.cost, 0);
    return {
      feedType,
      totalKg: Number((totalGrams / 1000).toFixed(2)),
      totalCost: Math.round(totalCost),
      sessionsCount: items.length,
    };
  });

  const totalFeedKg = Number(
    feedUsageByType.reduce((sum, item) => sum + item.totalKg, 0).toFixed(2)
  );
  const totalFeedCost = feedUsageByType.reduce((sum, item) => sum + item.totalCost, 0);
  const totalSalesRevenue = mSales.reduce((sum, s) => sum + s.totalAmount, 0);

  return {
    month,
    year,
    monthPrefix,
    finances: mFinances,
    sales: mSales,
    feedingLogs: mFeeds,
    financeSummary: calculateFinanceSummary(mFinances),
    totalSalesRevenue,
    feedUsageByType,
    totalFeedKg,
    totalFeedCost,
  };
}

export function formatRupiahNumber(amount: number): string {
  return new Intl.NumberFormat('id-ID').format(Math.round(amount));
}

export function formatRupiah(amount: number): string {
  return `Rp ${formatRupiahNumber(amount)}`;
}

export const INDONESIAN_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export function sanitizeReportFilename(
  farmName: string,
  month: number,
  year: number
): string {
  const cleanFarm = farmName.trim().replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'Peternakan';
  const monthName = INDONESIAN_MONTHS[Math.max(0, Math.min(11, month - 1))];
  return `Laporan_${cleanFarm}_${monthName}_${year}.pdf`;
}

export function extractReadableError(err: unknown, fallback: string): string {
  if (!(err instanceof Error)) return fallback;
  try {
    const parsed = JSON.parse(err.message) as { error?: string; path?: string };
    if (parsed && typeof parsed.error === 'string') {
      if (parsed.error.toLowerCase().includes('permission')) {
        return `Akses database ditolak (${parsed.path ?? 'dokumen'}). Pastikan akun terverifikasi & data valid.`;
      }
      return parsed.error;
    }
  } catch {
    // Plain error message
  }
  return err.message || fallback;
}

export function calculateFeedingLogsFlockDeltas(
  logs: Pick<FeedingLog, 'coopId' | 'ageGroup' | 'cost' | 'notes'>[],
  coops: Coop[],
  flocks: FlockBatch[]
): Map<string, number> {
  const flockCostDelta = new Map<string, number>();
  if (logs.length === 0) return flockCostDelta;

  const indukanCoopIds = new Set(coops.filter((c) => c.type === 'INDUKAN').map((c) => c.id));
  let wholeIndukanCost = 0;
  const costByCoop = new Map<string, number>();

  for (const l of logs) {
    if (
      l.ageGroup === 'Indukan' &&
      l.notes.toLowerCase().includes('seluruh koloni indukan') &&
      indukanCoopIds.size > 0
    ) {
      wholeIndukanCost += l.cost;
    } else {
      costByCoop.set(l.coopId, (costByCoop.get(l.coopId) ?? 0) + l.cost);
    }
  }

  if (wholeIndukanCost > 0) {
    const indukanFlocks = flocks.filter(
      (f) => indukanCoopIds.has(f.coopId) && f.quantity > 0
    );
    const totalIndukanBirds = indukanFlocks.reduce((sum, f) => sum + f.quantity, 0);
    if (totalIndukanBirds > 0) {
      for (const f of indukanFlocks) {
        const share = Math.round((f.quantity / totalIndukanBirds) * wholeIndukanCost);
        if (share > 0) {
          flockCostDelta.set(f.id, (flockCostDelta.get(f.id) ?? 0) + share);
        }
      }
    }
  }

  for (const [targetCoopId, coopCost] of costByCoop.entries()) {
    if (coopCost <= 0) continue;
    const coopFlocks = flocks.filter((f) => f.coopId === targetCoopId && f.quantity > 0);
    const totalBirdsInCoop = coopFlocks.reduce((sum, f) => sum + f.quantity, 0);
    if (totalBirdsInCoop <= 0) continue;
    for (const f of coopFlocks) {
      const share = Math.round((f.quantity / totalBirdsInCoop) * coopCost);
      if (share > 0) {
        flockCostDelta.set(f.id, (flockCostDelta.get(f.id) ?? 0) + share);
      }
    }
  }

  return flockCostDelta;
}

export function reconcileFeedingLogFlockDeltas(
  removedLogs: Pick<FeedingLog, 'coopId' | 'ageGroup' | 'cost' | 'notes'>[],
  addedLogs: Pick<FeedingLog, 'coopId' | 'ageGroup' | 'cost' | 'notes'>[],
  coops: Coop[],
  flocks: FlockBatch[]
): Map<string, number> {
  const removeMap = calculateFeedingLogsFlockDeltas(removedLogs, coops, flocks);
  const addMap = calculateFeedingLogsFlockDeltas(addedLogs, coops, flocks);
  const allIds = new Set<string>([...removeMap.keys(), ...addMap.keys()]);
  const net = new Map<string, number>();

  for (const flockId of allIds) {
    const delta = (addMap.get(flockId) ?? 0) - (removeMap.get(flockId) ?? 0);
    if (delta !== 0) {
      net.set(flockId, delta);
    }
  }
  return net;
}

export function reconcileFeedStockDeltasKg(
  removedLogs: Pick<FeedingLog, 'feedType' | 'gramsUsed'>[],
  addedLogs: Pick<FeedingLog, 'feedType' | 'gramsUsed'>[]
): Map<FeedType, number> {
  const deltaKg = new Map<FeedType, number>();
  for (const l of removedLogs) {
    deltaKg.set(l.feedType, (deltaKg.get(l.feedType) ?? 0) + l.gramsUsed / 1000);
  }
  for (const l of addedLogs) {
    deltaKg.set(l.feedType, (deltaKg.get(l.feedType) ?? 0) - l.gramsUsed / 1000);
  }
  for (const [feedType, delta] of deltaKg.entries()) {
    const rounded = Number(delta.toFixed(4));
    if (rounded === 0) {
      deltaKg.delete(feedType);
    } else {
      deltaKg.set(feedType, rounded);
    }
  }
  return deltaKg;
}

