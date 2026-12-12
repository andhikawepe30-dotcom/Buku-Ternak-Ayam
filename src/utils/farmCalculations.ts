import {
  COOP_TYPE_META,
  Coop,
  CoopType,
  EggBreedType,
  EggLog,
  FEED_DEFAULTS,
  FeedAgeGroup,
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

export function getCoopDefaultCapacity(type: CoopType): number {
  return COOP_TYPE_META[type].defaultCapacity;
}

export function getCoopMaxCapacity(type: CoopType): number | null {
  return COOP_TYPE_META[type].maxCapacity;
}

export function getEffectiveCoopCapacity(
  coop: Pick<Coop, 'type' | 'capacity'>
): number {
  const maxCap = getCoopMaxCapacity(coop.type);
  const safeCap = Math.max(1, Math.round(coop.capacity));
  return maxCap !== null ? Math.min(safeCap, maxCap) : safeCap;
}

export function getCoopLiveOccupancy(
  coopId: string,
  flocks: Pick<FlockBatch, 'coopId' | 'quantity'>[]
): number {
  return flocks
    .filter((f) => f.coopId === coopId && f.quantity > 0)
    .reduce((sum, f) => sum + f.quantity, 0);
}

export function validateCoopCapacityValue(
  type: CoopType,
  capacity: number,
  currentOccupancy: number = 0
): number {
  const rounded = Math.round(Number.isFinite(capacity) ? capacity : 0);
  if (rounded < 1 || rounded > 100000) {
    throw new Error('Kapasitas kandang harus antara 1 dan 100.000 ekor.');
  }
  const maxCap = getCoopMaxCapacity(type);
  if (maxCap !== null && rounded > maxCap) {
    throw new Error(
      `Kapasitas ${COOP_TYPE_META[type].label} maksimal ${maxCap} ekor.`
    );
  }
  if (currentOccupancy > 0 && rounded < currentOccupancy) {
    throw new Error(
      `Kapasitas kandang (${rounded} ekor) tidak boleh kurang dari isi kandang saat ini (${currentOccupancy} ekor).`
    );
  }
  return rounded;
}

export function validateCoopPlacement(
  coop: Pick<Coop, 'name' | 'type' | 'capacity'>,
  currentOccupancy: number,
  addingQty: number
): void {
  if (addingQty <= 0) return;
  const effectiveCap = getEffectiveCoopCapacity(coop);
  if (currentOccupancy + addingQty > effectiveCap) {
    const remaining = Math.max(0, effectiveCap - currentOccupancy);
    throw new Error(
      `Kapasitas ${coop.name} maksimal ${effectiveCap} ekor (terisi ${currentOccupancy} ekor, sisa ruang ${remaining} ekor). Tidak bisa menambah ${addingQty} ekor.`
    );
  }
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
  const priceCornPerG = getFeedPricePerKg('Jagung Giling', options?.feedStocks) / 1000;

  // Takaran harian standar per koloni:
  // 0-21 hr : NH 811 150g x 2 = 300g/hari
  // 22-45 hr: NH 811 220g x 2 = 440g/hari (baseline 1 cepuk sedang x 2)
  // 46-90 hr: NH 623 645g x 2 (1290g) + Dedak 600g x 2 (1200g) + Jagung Giling 300g x 2 (600g) / hari
  // >90 hr  : Seluruh koloni indukan 1x atau 2x x (NH 623 645g x 2 + Dedak 600g x 2)
  const daysPhase1 = Math.min(ageDays, 21);
  const daysPhase2 = Math.max(0, Math.min(ageDays, 45) - 21);
  const daysPhase3 = Math.max(0, Math.min(ageDays, 90) - 45);
  const daysPhase4 = Math.max(0, ageDays - 90);
  const indukanSessions = options?.indukanSessionsPerDay ?? 2;

  const costPhase1Colony = daysPhase1 * (300 * price811PerG);
  const costPhase2Colony = daysPhase2 * (440 * price811PerG);
  const costPhase3Colony =
    daysPhase3 * (1290 * price623PerG + 1200 * priceDedakPerG + 600 * priceCornPerG);
  const sessionIndukanCost = 1290 * price623PerG + 1200 * priceDedakPerG;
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
  progressDays: number;
  progressPercent: number;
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
  const progressDays = Math.max(0, Math.min(21, incubationDay));
  const progressPercent = Math.max(
    0,
    Math.min(100, Math.round((progressDays / 21) * 100))
  );

  if (daysRemaining < 0) {
    return {
      estimatedHatchDate,
      daysRemaining,
      incubationDay,
      progressDays,
      progressPercent,
      statusLevel: 'lewat_jadwal',
      label: `Lewat H+${Math.abs(daysRemaining)} · Pantau tetas & pindah ke Kandang DOC`,
    };
  }
  if (daysRemaining === 0) {
    return {
      estimatedHatchDate,
      daysRemaining,
      incubationDay,
      progressDays,
      progressPercent,
      statusLevel: 'menetas_hari_ini',
      label: 'Hari Ini Menetas (H-0) · Siapkan Kandang DOC sekarang!',
    };
  }
  if (daysRemaining <= 5) {
    return {
      estimatedHatchDate,
      daysRemaining,
      incubationDay,
      progressDays,
      progressPercent,
      statusLevel: 'segera_siapkan_doc',
      label: `${daysRemaining} hari lagi · Segera siapkan Kandang DOC & pemanas`,
    };
  }
  if (daysRemaining <= 10) {
    return {
      estimatedHatchDate,
      daysRemaining,
      incubationDay,
      progressDays,
      progressPercent,
      statusLevel: 'siapkan_doc',
      label: `${daysRemaining} hari lagi · Mulai siapkan Kandang DOC`,
    };
  }
  return {
    estimatedHatchDate,
    daysRemaining,
    incubationDay,
    progressDays,
    progressPercent,
    statusLevel: 'inkubasi_awal',
    label: `${daysRemaining} hari lagi (Hari ke-${incubationDay} inkubasi)`,
  };
}

const FAILED_HATCH_NOTE_REGEX = /\[Gagal menetas:\s*(\d+)\s*btr\]/i;

export function extractFailedHatchCount(
  batch: Pick<IncubatorBatch, 'infertileCount' | 'notes'>
): number {
  const match = batch.notes.match(FAILED_HATCH_NOTE_REGEX);
  if (!match) return 0;
  const parsed = Number(match[1]);
  if (!Number.isFinite(parsed) || parsed <= 0) return 0;
  return Math.min(batch.infertileCount, Math.round(parsed));
}

export function stripFailedHatchTag(notes: string): string {
  return notes
    .replace(FAILED_HATCH_NOTE_REGEX, '')
    .replace(/^\s*·\s*/, '')
    .trim();
}

export function formatCompletedBatchNotes(
  existingNotes: string,
  failedCount: number,
  customNote: string = ''
): string {
  const safeFailed = Math.max(0, Math.round(failedCount));
  const tag = `[Gagal menetas: ${safeFailed} btr]`;
  const cleanCustom = customNote.trim();
  const cleanExisting = stripFailedHatchTag(existingNotes);

  const parts = [tag];
  if (cleanCustom) parts.push(cleanCustom);
  if (cleanExisting && cleanExisting !== cleanCustom) parts.push(cleanExisting);

  return parts.join(' · ').slice(0, 300);
}

export interface IncubatorBatchConditionBreakdown {
  remaining: number;
  failedHatch: number;
  candlingInfertile: number;
  cracked: number;
  hatched: number;
  decidedEggs: number;
}

export function getIncubatorBatchConditionBreakdown(
  batch: IncubatorBatch
): IncubatorBatchConditionBreakdown {
  const remaining = getIncubatorBatchRemaining(batch);
  const failedHatch = extractFailedHatchCount(batch);
  const candlingInfertile = Math.max(0, batch.infertileCount - failedHatch);
  const decidedEggs =
    batch.status === 'selesai'
      ? batch.totalEggs
      : Math.min(
          batch.totalEggs,
          batch.hatchedTotal + batch.infertileCount + batch.crackedCount
        );
  return {
    remaining,
    failedHatch,
    candlingInfertile,
    cracked: batch.crackedCount,
    hatched: batch.hatchedTotal,
    decidedEggs,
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
  candlingInfertileCount: number;
  failedHatchCount: number;
  crackedCount: number;
  hatchedTotal: number;
  remainingEggs: number;
  evaluatedEggs: number;
  fertilityRatePercent: number | null;
  hatchRatePercent: number | null;
  completionNotes: string[];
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
    const candlingInfertileCount = groupBatches.reduce(
      (s, b) => s + getIncubatorBatchConditionBreakdown(b).candlingInfertile,
      0
    );
    const failedHatchCount = groupBatches.reduce(
      (s, b) => s + getIncubatorBatchConditionBreakdown(b).failedHatch,
      0
    );
    const crackedCount = groupBatches.reduce((s, b) => s + b.crackedCount, 0);
    const hatchedTotal = groupBatches.reduce((s, b) => s + b.hatchedTotal, 0);
    const remainingEggs = groupBatches.reduce((s, b) => s + getIncubatorBatchRemaining(b), 0);
    const evaluatedEggs = groupBatches.reduce(
      (s, b) => s + getIncubatorBatchConditionBreakdown(b).decidedEggs,
      0
    );
    const hasActive = groupBatches.some(
      (b) => b.status === 'aktif' && getIncubatorBatchRemaining(b) > 0
    );
    const fertilityRatePercent =
      evaluatedEggs > 0
        ? Math.max(
            0,
            Math.min(100, Math.round(((evaluatedEggs - infertileCount) / evaluatedEggs) * 100))
          )
        : null;
    const hatchRatePercent =
      evaluatedEggs > 0
        ? Math.max(0, Math.min(100, Math.round((hatchedTotal / evaluatedEggs) * 100)))
        : null;

    const completionNotes = Array.from(
      new Set(
        groupBatches
          .filter((b) => b.status === 'selesai')
          .map((b) => stripFailedHatchTag(b.notes))
          .filter((n) => n.length > 0)
      )
    );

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
      candlingInfertileCount,
      failedHatchCount,
      crackedCount,
      hatchedTotal,
      remainingEggs,
      evaluatedEggs,
      fertilityRatePercent,
      hatchRatePercent,
      completionNotes,
      status: hasActive ? 'aktif' : 'selesai',
    });
  }

  return groups.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'aktif' ? -1 : 1;
    return a.entryDate.localeCompare(b.entryDate);
  });
}

export interface IndukanFertilityNoteEntry {
  batchId: string;
  entryDate: string;
  breed: EggBreedType;
  totalEggs: number;
  hatchedTotal: number;
  failedHatchCount: number;
  candlingInfertileCount: number;
  crackedCount: number;
  fertilityRatePercent: number;
  note: string;
}

export type IndukanProductionStatus =
  | 'maksimal'
  | 'belum_maksimal'
  | 'rendah'
  | 'mulai_bertelur'
  | 'calon_indukan';

export type IndukanFertilityStatus = 'tinggi' | 'cukup' | 'rendah' | 'belum_data';

export type IndukanDecisionCode =
  | 'pertahankan'
  | 'optimalkan_pakan'
  | 'evaluasi_pejantan'
  | 'pertimbangkan_ganti'
  | 'tambah_pejantan'
  | 'pantau_awal'
  | 'rawat_calon';

export interface IndukanPerformanceRow {
  coop: Coop;
  totalBirds: number;
  maleCount: number;
  femaleCount: number;
  mixedCount: number;
  productiveFemaleCount: number; // >= 180 hari (6 bln+)
  startingFemaleCount: number;   // 150-179 hari (~5 bln)
  youngFemaleCount: number;      // < 150 hari (< 5 bln)
  activeLayingFemaleCount: number;
  minFemaleAgeDays: number | null;
  maxFemaleAgeDays: number | null;
  maleToFemaleRatioLabel: string;
  isRatioOverMale: boolean;
  compositionSummary: string;
  // Egg production
  totalEggsRecorded: number;
  eggsFromLogs: number;
  eggsFromUnloggedBatches: number;
  observationDays: number;
  eggsPerDay: number;
  targetDailyEggsOptimal: number; // 45% HDP benchmark
  hdpPercent: number | null;
  productionStatus: IndukanProductionStatus;
  productionLabel: string;
  // Fertility & hatchability
  totalIncubatedEggs: number;
  evaluatedEggs: number;
  hatchedCount: number;
  candlingInfertileCount: number;
  failedHatchCount: number;
  crackedCount: number;
  activeIncubatingCount: number;
  completedBatchesCount: number;
  activeBatchesCount: number;
  fertilityRatePercent: number | null;
  hatchRatePercent: number | null;
  fertilityStatus: IndukanFertilityStatus;
  fertilityLabel: string;
  fertilityNotes: IndukanFertilityNoteEntry[];
  // Decision support
  decisionCode: IndukanDecisionCode;
  decisionLabel: string;
  decisionDetail: string;
}

export function analyzeIndukanPerformance(
  coops: Coop[],
  flocks: FlockBatch[],
  eggLogs: EggLog[],
  incubatorBatches: IncubatorBatch[],
  todayISO: string = getTodayISO()
): IndukanPerformanceRow[] {
  const indukanCoops = [...coops]
    .filter((c) => c.type === 'INDUKAN')
    .sort((a, b) => a.name.localeCompare(b.name, 'id', { numeric: true, sensitivity: 'base' }));

  return indukanCoops.map((coop) => {
    const coopFlocks = flocks.filter((f) => f.coopId === coop.id && f.quantity > 0);
    const totalBirds = coopFlocks.reduce((s, f) => s + f.quantity, 0);
    const maleCount = coopFlocks
      .filter((f) => f.sex === 'Jantan')
      .reduce((s, f) => s + f.quantity, 0);
    const femaleFlocks = coopFlocks.filter((f) => f.sex === 'Betina');
    const femaleCount = femaleFlocks.reduce((s, f) => s + f.quantity, 0);
    const mixedCount = coopFlocks
      .filter((f) => f.sex === 'Campuran')
      .reduce((s, f) => s + f.quantity, 0);

    const layingCohort = femaleFlocks.length > 0 ? femaleFlocks : coopFlocks.filter((f) => f.sex === 'Campuran');
    let productiveFemaleCount = 0;
    let startingFemaleCount = 0;
    let youngFemaleCount = 0;
    let minFemaleAgeDays: number | null = null;
    let maxFemaleAgeDays: number | null = null;

    for (const f of layingCohort) {
      const age = calculateAgeDays(f.hatchDate, todayISO);
      minFemaleAgeDays = minFemaleAgeDays === null ? age : Math.min(minFemaleAgeDays, age);
      maxFemaleAgeDays = maxFemaleAgeDays === null ? age : Math.max(maxFemaleAgeDays, age);
      if (age >= 180) {
        productiveFemaleCount += f.quantity;
      } else if (age >= 150) {
        startingFemaleCount += f.quantity;
      } else {
        youngFemaleCount += f.quantity;
      }
    }

    const activeLayingFemaleCount =
      productiveFemaleCount > 0 ? productiveFemaleCount : startingFemaleCount;

    const maleToFemaleRatioLabel =
      maleCount === 0 && femaleCount === 0
        ? 'Belum ada induk'
        : maleCount === 0
        ? 'Belum ada pejantan'
        : femaleCount === 0
        ? `${maleCount} Jantan (tanpa betina)`
        : `1 : ${Number((femaleCount / maleCount).toFixed(1))}`;
    const isRatioOverMale = maleCount > 0 && femaleCount > 0 && femaleCount / maleCount < 3;

    const compositionSummary =
      coopFlocks.length > 0
        ? coopFlocks
            .map(
              (f) =>
                `${f.quantity} ${f.sex} ${f.breed} (${formatChickenAge(
                  calculateAgeDays(f.hatchDate, todayISO)
                )})`
            )
            .join(' · ')
        : 'Belum ada ayam di kandang ini';

    // Egg production (deduplicated between eggLogs and incubatorBatches)
    const coopEggLogs = eggLogs.filter((e) => e.coopId === coop.id);
    const eggLogIdSet = new Set(coopEggLogs.map((e) => e.id));
    const coopBatches = incubatorBatches.filter((b) => b.sourceCoopId === coop.id);
    const unloggedBatches = coopBatches.filter((b) => !b.eggLogId || !eggLogIdSet.has(b.eggLogId));

    const eggsFromLogs = coopEggLogs.reduce((s, e) => s + e.totalCollected, 0);
    const eggsFromUnloggedBatches = unloggedBatches.reduce(
      (s, b) => s + b.totalEggs + b.transitLossCount,
      0
    );
    const totalEggsRecorded = eggsFromLogs + eggsFromUnloggedBatches;

    const productionDates = [
      ...coopEggLogs.map((e) => e.harvestDate),
      ...unloggedBatches.map((b) => b.entryDate),
    ]
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= todayISO)
      .sort();

    const observationDays =
      productionDates.length > 0
        ? Math.max(1, calculateAgeDays(productionDates[0], todayISO) + 1)
        : 0;

    const eggsPerDay =
      observationDays > 0 ? Number((totalEggsRecorded / observationDays).toFixed(2)) : 0;

    const targetDailyEggsOptimal = Number((activeLayingFemaleCount * 0.45).toFixed(1));
    const hdpPercent =
      activeLayingFemaleCount > 0
        ? observationDays > 0
          ? Math.min(
              100,
              Math.round((totalEggsRecorded / (activeLayingFemaleCount * observationDays)) * 100)
            )
          : 0
        : null;

    let productionStatus: IndukanProductionStatus = 'calon_indukan';
    let productionLabel = 'Calon Indukan (< 5 bln)';

    if (productiveFemaleCount === 0 && startingFemaleCount === 0) {
      productionStatus = 'calon_indukan';
      productionLabel = 'Calon Indukan (< 5 bln)';
    } else if (productiveFemaleCount === 0 && startingFemaleCount > 0 && totalEggsRecorded === 0) {
      productionStatus = 'mulai_bertelur';
      productionLabel = 'Usia Awal Bertelur (5–6 bln)';
    } else if ((hdpPercent ?? 0) >= 45) {
      productionStatus = 'maksimal';
      productionLabel = 'Sudah Maksimal';
    } else if ((hdpPercent ?? 0) >= 25) {
      productionStatus = 'belum_maksimal';
      productionLabel = 'Belum Maksimal';
    } else {
      productionStatus = 'rendah';
      productionLabel = 'Produksi Rendah';
    }

    // Fertility & Hatchability across all batches from this Indukan coop
    const totalIncubatedEggs = coopBatches.reduce((s, b) => s + b.totalEggs, 0);
    let evaluatedEggs = 0;
    let hatchedCount = 0;
    let candlingInfertileCount = 0;
    let failedHatchCount = 0;
    let crackedCount = 0;
    let activeIncubatingCount = 0;
    let completedBatchesCount = 0;
    let activeBatchesCount = 0;
    const fertilityNotes: IndukanFertilityNoteEntry[] = [];

    for (const b of coopBatches) {
      const br = getIncubatorBatchConditionBreakdown(b);
      evaluatedEggs += br.decidedEggs;
      hatchedCount += br.hatched;
      candlingInfertileCount += br.candlingInfertile;
      failedHatchCount += br.failedHatch;
      crackedCount += br.cracked;
      if (b.status === 'aktif' && br.remaining > 0) {
        activeIncubatingCount += br.remaining;
        activeBatchesCount += 1;
      } else {
        completedBatchesCount += 1;
      }

      if (b.status === 'selesai') {
        const batchFertility =
          b.totalEggs > 0
            ? Math.max(0, Math.min(100, Math.round(((b.totalEggs - b.infertileCount) / b.totalEggs) * 100)))
            : 0;
        fertilityNotes.push({
          batchId: b.id,
          entryDate: b.entryDate,
          breed: b.breed,
          totalEggs: b.totalEggs,
          hatchedTotal: b.hatchedTotal,
          failedHatchCount: br.failedHatch,
          candlingInfertileCount: br.candlingInfertile,
          crackedCount: b.crackedCount,
          fertilityRatePercent: batchFertility,
          note: b.notes,
        });
      }
    }

    fertilityNotes.sort((a, b) => b.entryDate.localeCompare(a.entryDate));

    const totalNonFertile = candlingInfertileCount + failedHatchCount;
    const fertilityRatePercent =
      evaluatedEggs > 0
        ? Math.max(0, Math.min(100, Math.round(((evaluatedEggs - totalNonFertile) / evaluatedEggs) * 100)))
        : null;
    const hatchRatePercent =
      evaluatedEggs > 0
        ? Math.max(0, Math.min(100, Math.round((hatchedCount / evaluatedEggs) * 100)))
        : null;

    let fertilityStatus: IndukanFertilityStatus = 'belum_data';
    let fertilityLabel = 'Menunggu Hasil Tetas';
    if (evaluatedEggs > 0 && fertilityRatePercent !== null) {
      if (fertilityRatePercent >= 75) {
        fertilityStatus = 'tinggi';
        fertilityLabel = 'Fertilitas Tinggi';
      } else if (fertilityRatePercent >= 50) {
        fertilityStatus = 'cukup';
        fertilityLabel = 'Fertilitas Cukup';
      } else {
        fertilityStatus = 'rendah';
        fertilityLabel = 'Fertilitas Rendah';
      }
    }

    // Decision recommendation
    let decisionCode: IndukanDecisionCode = 'pertahankan';
    let decisionLabel = 'Pertahankan Indukan';
    let decisionDetail = '';

    if (productionStatus === 'calon_indukan') {
      decisionCode = 'rawat_calon';
      decisionLabel = 'Pertahankan & Rawat Calon Indukan';
      decisionDetail = `Betina masih berusia ${
        maxFemaleAgeDays !== null ? formatChickenAge(maxFemaleAgeDays) : 'muda'
      } (< 5 bln), belum masuk fase bertelur. Fokuskan pakan pertumbuhan agar siap produksi di usia 6 bulan.`;
    } else if (productionStatus === 'mulai_bertelur') {
      decisionCode = 'pantau_awal';
      decisionLabel = isRatioOverMale
        ? 'Pantau Awal · Kurangi Kelebihan Pejantan'
        : 'Pantau Awal Masa Bertelur';
      decisionDetail = isRatioOverMale
        ? `Betina memasuki usia 5 bulan (awal belajar bertelur), namun rasio jantan terlalu padat (${maleToFemaleRatioLabel}). Idealnya 1 jantan : 4–6 betina agar betina tidak stres.`
        : 'Betina memasuki usia 5 bulan (mulai belajar bertelur). Pantau hasil panen telur 2–4 minggu ke depan.';
    } else if (maleCount === 0 && activeLayingFemaleCount > 0) {
      decisionCode = 'tambah_pejantan';
      decisionLabel = 'Perlu Tambah Pejantan Aktif';
      decisionDetail =
        'Belum ada pejantan di kandang ini sehingga telur tidak akan fertil untuk ditetaskan. Tambahkan 1 pejantan sehat (rasio ideal 1 : 4–6 betina).';
    } else if (fertilityStatus === 'rendah' && evaluatedEggs >= 5) {
      if (productionStatus === 'maksimal') {
        decisionCode = 'evaluasi_pejantan';
        decisionLabel = 'Pertahankan Betina · Evaluasi Pejantan';
        decisionDetail = `Produksi telur betina sudah maksimal (${hdpPercent}% HDP), tetapi fertilitas baru ${fertilityRatePercent}% (${failedHatchCount} gagal menetas, ${candlingInfertileCount} infertil dari ${evaluatedEggs} telur dievaluasi). Periksa kesuburan/ganti pejantan dan cek kestabilan suhu mesin tetas.`;
      } else {
        decisionCode = 'pertimbangkan_ganti';
        decisionLabel = 'Pertimbangkan Ganti Indukan / Pejantan';
        decisionDetail = `Produksi telur (${hdpPercent}% HDP, belum maksimal) dan fertilitas (${fertilityRatePercent}% dari ${evaluatedEggs} telur dievaluasi) sama-sama di bawah standar. Pertimbangkan afkir betina tidak produktif atau tukar pejantan.`;
      }
    } else if (productionStatus === 'rendah') {
      decisionCode = 'pertimbangkan_ganti';
      decisionLabel = 'Pertimbangkan Ganti Indukan';
      decisionDetail =
        totalEggsRecorded === 0
          ? `Betina sudah berusia produktif (${activeLayingFemaleCount} ekor), namun belum ada produksi telur tercatat. Cek kesehatan, pencahayaan, dan pakan bertelur atau pertimbangkan peremajaan indukan.`
          : `Produksi telur sangat rendah (${hdpPercent}% HDP, ${eggsPerDay} btr/hari vs target optimal ${targetDailyEggsOptimal} btr/hari). Evaluasi afkir betina tua dan perbaikan nutrisi pakan.`;
    } else if (productionStatus === 'belum_maksimal') {
      decisionCode = 'optimalkan_pakan';
      decisionLabel = 'Pertahankan · Optimalkan Pakan & Manajemen';
      decisionDetail = `Produksi saat ini ${hdpPercent}% HDP (${eggsPerDay} btr/hari dari ${activeLayingFemaleCount} betina; target maksimal ≥ 45% atau ${targetDailyEggsOptimal} btr/hari). Pertahankan indukan sambil optimalkan pakan 2x/hari & cek betina muda yang baru mulai bertelur.${
        activeBatchesCount > 0
          ? ` Masih ada ${activeIncubatingCount} telur dalam inkubasi untuk evaluasi fertilitas lanjutan.`
          : ''
      }`;
    } else {
      decisionCode = 'pertahankan';
      if (fertilityStatus === 'tinggi') {
        decisionLabel = 'Pertahankan (Indukan Unggul)';
        decisionDetail = `Produksi telur sudah maksimal (${hdpPercent}% HDP, ${eggsPerDay} btr/hari) dengan fertilitas tinggi (${fertilityRatePercent}%). Sangat layak dipertahankan sebagai koloni bibit utama.`;
      } else if (fertilityStatus === 'cukup') {
        decisionLabel = 'Pertahankan · Pantau Penetasan';
        decisionDetail = `Produksi telur sudah maksimal (${hdpPercent}% HDP) dan fertilitas cukup (${fertilityRatePercent}%). Pertahankan indukan dan terus catat periode tetas selesai untuk menjaga daya tetas.`;
      } else {
        decisionLabel = 'Pertahankan · Tunggu Hasil Periode Tetas';
        decisionDetail = `Produksi telur sudah maksimal (${hdpPercent}% HDP, ${eggsPerDay} btr/hari). Saat ini ${activeIncubatingCount} telur masih dalam proses mesin tetas; klik "Selesai" saat periode berakhir untuk menilai fertilitas akhir.`;
      }
    }

    return {
      coop,
      totalBirds,
      maleCount,
      femaleCount,
      mixedCount,
      productiveFemaleCount,
      startingFemaleCount,
      youngFemaleCount,
      activeLayingFemaleCount,
      minFemaleAgeDays,
      maxFemaleAgeDays,
      maleToFemaleRatioLabel,
      isRatioOverMale,
      compositionSummary,
      totalEggsRecorded,
      eggsFromLogs,
      eggsFromUnloggedBatches,
      observationDays,
      eggsPerDay,
      targetDailyEggsOptimal,
      hdpPercent,
      productionStatus,
      productionLabel,
      totalIncubatedEggs,
      evaluatedEggs,
      hatchedCount,
      candlingInfertileCount,
      failedHatchCount,
      crackedCount,
      activeIncubatingCount,
      completedBatchesCount,
      activeBatchesCount,
      fertilityRatePercent,
      hatchRatePercent,
      fertilityStatus,
      fertilityLabel,
      fertilityNotes,
      decisionCode,
      decisionLabel,
      decisionDetail,
    };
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

export interface AgeFeedIntakeStandard {
  gramsPerDay: number;
  bracketLabel: string;
  feedPlan: 'nh811' | 'finisher_mix';
}

export function getDailyFeedGramsPerBirdByAge(ageDays: number): AgeFeedIntakeStandard {
  const safeAge = Math.max(1, Math.round(Number.isFinite(ageDays) ? ageDays : 1));
  if (safeAge <= 7) {
    return { gramsPerDay: 10, bracketLabel: '1–7 hr', feedPlan: 'nh811' };
  }
  if (safeAge <= 14) {
    return { gramsPerDay: 18, bracketLabel: '8–14 hr', feedPlan: 'nh811' };
  }
  if (safeAge <= 21) {
    return { gramsPerDay: 26, bracketLabel: '15–21 hr', feedPlan: 'nh811' };
  }
  if (safeAge <= 28) {
    return { gramsPerDay: 35, bracketLabel: '22–28 hr', feedPlan: 'nh811' };
  }
  if (safeAge <= 35) {
    return { gramsPerDay: 45, bracketLabel: '29–35 hr', feedPlan: 'nh811' };
  }
  if (safeAge <= 45) {
    return { gramsPerDay: 55, bracketLabel: '36–45 hr', feedPlan: 'nh811' };
  }
  if (safeAge <= 60) {
    return { gramsPerDay: 68, bracketLabel: '46–60 hr', feedPlan: 'finisher_mix' };
  }
  if (safeAge <= 90) {
    return { gramsPerDay: 82, bracketLabel: '61–90 hr', feedPlan: 'finisher_mix' };
  }
  return { gramsPerDay: 95, bracketLabel: '> 90 hr', feedPlan: 'finisher_mix' };
}

export interface GrowerAgeCohortFeedDetail {
  ageDays: number;
  bracketLabel: string;
  quantity: number;
  gramsPerBirdPerDay: number;
  dailyGrams: number;
  sessionGrams: number;
  feedPlan: 'nh811' | 'finisher_mix';
  breedsSummary: string;
}

export interface GrowerCoopFeedAnalysis {
  coop: Coop;
  totalBirds: number;
  minAgeDays: number;
  maxAgeDays: number;
  avgAgeDays: number;
  recommendedAgeGroup: Exclude<FeedAgeGroup, 'Indukan'>;
  ageCohorts: GrowerAgeCohortFeedDetail[];
  dailyStandardGrams: number;
  sessionStandardGrams: number;
  sessionFeedBreakdown: { feedType: FeedType; grams: number }[];
  formulaSummary: string;
  loggedDateGrams: number;
  loggedMorningGrams: number;
  loggedAfternoonGrams: number;
  complianceStatus: 'kosong' | 'belum_dicatat' | 'sesuai' | 'kurang' | 'berlebih';
  complianceLabel: string;
}

const GROWER_COOP_ORDER: Record<CoopType, number> = {
  DOC: 1,
  PEMBESARAN: 2,
  UMBARAN: 3,
  PANEN: 4,
  INDUKAN: 5,
};

export function analyzeGrowerCoopFeedStandard(
  coop: Coop,
  flocks: FlockBatch[],
  feedingLogs: FeedingLog[],
  todayISO: string = getTodayISO(),
  targetDateISO: string = todayISO
): GrowerCoopFeedAnalysis {
  const coopFlocks = flocks.filter((f) => f.coopId === coop.id && f.quantity > 0);
  const totalBirds = coopFlocks.reduce((s, f) => s + f.quantity, 0);

  // Group live flocks by exact ageDays so mixed-age coops (like Kandang DOC 01) show each cohort cleanly
  const ageMap = new Map<
    number,
    { ageDays: number; quantity: number; breeds: Map<string, number> }
  >();

  let minAgeDays = 0;
  let maxAgeDays = 0;
  let weightedAgeSum = 0;

  if (coopFlocks.length > 0) {
    minAgeDays = Infinity;
    maxAgeDays = 0;
    for (const f of coopFlocks) {
      const age = Math.max(1, calculateAgeDays(f.hatchDate, todayISO));
      minAgeDays = Math.min(minAgeDays, age);
      maxAgeDays = Math.max(maxAgeDays, age);
      weightedAgeSum += age * f.quantity;

      const cur = ageMap.get(age) ?? {
        ageDays: age,
        quantity: 0,
        breeds: new Map<string, number>(),
      };
      cur.quantity += f.quantity;
      cur.breeds.set(f.breed, (cur.breeds.get(f.breed) ?? 0) + f.quantity);
      ageMap.set(age, cur);
    }
  }

  const avgAgeDays = totalBirds > 0 ? Math.round(weightedAgeSum / totalBirds) : 0;

  const ageCohorts: GrowerAgeCohortFeedDetail[] = Array.from(ageMap.values())
    .sort((a, b) => b.ageDays - a.ageDays)
    .map((c) => {
      const std = getDailyFeedGramsPerBirdByAge(c.ageDays);
      const dailyGrams = Math.round(c.quantity * std.gramsPerDay);
      const sessionGrams = Math.round(dailyGrams / 2);
      const breedsSummary = Array.from(c.breeds.entries())
        .map(([breed, qty]) => `${qty} ${breed}`)
        .join(', ');
      return {
        ageDays: c.ageDays,
        bracketLabel: std.bracketLabel,
        quantity: c.quantity,
        gramsPerBirdPerDay: std.gramsPerDay,
        dailyGrams,
        sessionGrams,
        feedPlan: std.feedPlan,
        breedsSummary,
      };
    });

  const dailyStandardGrams = ageCohorts.reduce((s, c) => s + c.dailyGrams, 0);
  const sessionStandardGrams = Math.round(dailyStandardGrams / 2);

  // Split recommended session grams into feed types based on age cohorts
  const feedTotals = new Map<FeedType, number>();
  for (const cohort of ageCohorts) {
    const halfDaily = cohort.dailyGrams / 2;
    if (cohort.feedPlan === 'nh811') {
      feedTotals.set('New Hope 811', (feedTotals.get('New Hope 811') ?? 0) + halfDaily);
    } else {
      // Proportional to 46-90d mix: 645 NH623 : 600 Dedak : 300 Jagung (total 1545)
      const nh623 = (halfDaily * 645) / 1545;
      const dedak = (halfDaily * 600) / 1545;
      const jagung = halfDaily - nh623 - dedak;
      feedTotals.set('New Hope 623', (feedTotals.get('New Hope 623') ?? 0) + nh623);
      feedTotals.set('Dedak Padi', (feedTotals.get('Dedak Padi') ?? 0) + dedak);
      feedTotals.set('Jagung Giling', (feedTotals.get('Jagung Giling') ?? 0) + jagung);
    }
  }

  const sessionFeedBreakdown: { feedType: FeedType; grams: number }[] = (
    ['New Hope 811', 'New Hope 623', 'Dedak Padi', 'Jagung Giling'] as FeedType[]
  )
    .map((ft) => ({
      feedType: ft,
      grams: Math.round(feedTotals.get(ft) ?? 0),
    }))
    .filter((item) => item.grams > 0);

  // Ensure sum of rounded feed breakdown matches sessionStandardGrams when total > 0
  if (sessionFeedBreakdown.length > 0 && sessionStandardGrams > 0) {
    const sumBreakdown = sessionFeedBreakdown.reduce((s, b) => s + b.grams, 0);
    const diff = sessionStandardGrams - sumBreakdown;
    if (diff !== 0) {
      sessionFeedBreakdown[0].grams = Math.max(1, sessionFeedBreakdown[0].grams + diff);
    }
  }

  let recommendedAgeGroup: Exclude<FeedAgeGroup, 'Indukan'> = '0-21';
  if (totalBirds > 0) {
    if (maxAgeDays <= 21) recommendedAgeGroup = '0-21';
    else if (maxAgeDays <= 45) recommendedAgeGroup = '21-45';
    else recommendedAgeGroup = '46-90';
  } else {
    recommendedAgeGroup =
      coop.type === 'DOC' ? '0-21' : coop.type === 'PEMBESARAN' ? '21-45' : '46-90';
  }

  const formulaSummary =
    totalBirds > 0
      ? `${ageCohorts
          .map((c) => `${c.quantity} ekor (${c.ageDays} hr × ${c.gramsPerBirdPerDay} g)`)
          .join(' + ')} = ${dailyStandardGrams} g/hari → ${sessionStandardGrams} g/sesi`
      : 'Kandang kosong (0 ekor) — belum membutuhkan pakan.';

  const logsOnDate = feedingLogs.filter(
    (l) => l.coopId === coop.id && l.date === targetDateISO
  );
  const loggedMorningGrams = logsOnDate
    .filter((l) => l.session === 'Pagi')
    .reduce((s, l) => s + l.gramsUsed, 0);
  const loggedAfternoonGrams = logsOnDate
    .filter((l) => l.session === 'Sore')
    .reduce((s, l) => s + l.gramsUsed, 0);
  const loggedDateGrams = Math.round(loggedMorningGrams + loggedAfternoonGrams);

  let complianceStatus: GrowerCoopFeedAnalysis['complianceStatus'] = 'belum_dicatat';
  let complianceLabel = 'Belum dicatat hari ini';

  if (totalBirds === 0) {
    complianceStatus = 'kosong';
    complianceLabel = 'Kandang Kosong';
  } else if (loggedDateGrams === 0) {
    complianceStatus = 'belum_dicatat';
    complianceLabel = 'Belum dicatat';
  } else {
    const ratio = dailyStandardGrams > 0 ? loggedDateGrams / dailyStandardGrams : 1;
    if (ratio < 0.85) {
      complianceStatus = 'kurang';
      complianceLabel = `Tercatat ${loggedDateGrams} g (< standar ${dailyStandardGrams} g/hr)`;
    } else if (ratio <= 1.15) {
      complianceStatus = 'sesuai';
      complianceLabel = `Sesuai Standar (${loggedDateGrams} / ${dailyStandardGrams} g/hr)`;
    } else {
      complianceStatus = 'berlebih';
      complianceLabel = `Di Atas Standar (${loggedDateGrams} / ${dailyStandardGrams} g/hr)`;
    }
  }

  return {
    coop,
    totalBirds,
    minAgeDays: totalBirds > 0 ? minAgeDays : 0,
    maxAgeDays,
    avgAgeDays,
    recommendedAgeGroup,
    ageCohorts,
    dailyStandardGrams,
    sessionStandardGrams,
    sessionFeedBreakdown,
    formulaSummary,
    loggedDateGrams,
    loggedMorningGrams: Math.round(loggedMorningGrams),
    loggedAfternoonGrams: Math.round(loggedAfternoonGrams),
    complianceStatus,
    complianceLabel,
  };
}

export function analyzeAllGrowerCoopsFeedStandards(
  coops: Coop[],
  flocks: FlockBatch[],
  feedingLogs: FeedingLog[],
  todayISO: string = getTodayISO(),
  targetDateISO: string = todayISO
): GrowerCoopFeedAnalysis[] {
  return [...coops]
    .filter((c) => c.type !== 'INDUKAN')
    .sort((a, b) => {
      const orderDiff = GROWER_COOP_ORDER[a.type] - GROWER_COOP_ORDER[b.type];
      if (orderDiff !== 0) return orderDiff;
      return a.name.localeCompare(b.name, 'id', { numeric: true, sensitivity: 'base' });
    })
    .map((coop) =>
      analyzeGrowerCoopFeedStandard(coop, flocks, feedingLogs, todayISO, targetDateISO)
    );
}

export interface GrowerFeedStandardSummary {
  activeCoopsCount: number;
  totalGrowerBirds: number;
  totalDailyGrams: number;
  totalSessionGrams: number;
  loggedTodayCoopsCount: number;
  sessionNeedsByFeed: { feedType: FeedType; grams: number }[];
  dailyNeedsByFeed: { feedType: FeedType; grams: number }[];
}

export function summarizeGrowerFeedStandards(
  analyses: GrowerCoopFeedAnalysis[]
): GrowerFeedStandardSummary {
  const active = analyses.filter((a) => a.totalBirds > 0);
  const feedSessionMap = new Map<FeedType, number>();

  for (const a of active) {
    for (const part of a.sessionFeedBreakdown) {
      feedSessionMap.set(part.feedType, (feedSessionMap.get(part.feedType) ?? 0) + part.grams);
    }
  }

  const orderedTypes: FeedType[] = [
    'New Hope 811',
    'New Hope 623',
    'Dedak Padi',
    'Jagung Giling',
  ];

  const sessionNeedsByFeed = orderedTypes
    .map((ft) => ({ feedType: ft, grams: Math.round(feedSessionMap.get(ft) ?? 0) }))
    .filter((i) => i.grams > 0);

  const dailyNeedsByFeed = sessionNeedsByFeed.map((i) => ({
    feedType: i.feedType,
    grams: i.grams * 2,
  }));

  return {
    activeCoopsCount: active.length,
    totalGrowerBirds: active.reduce((s, a) => s + a.totalBirds, 0),
    totalDailyGrams: active.reduce((s, a) => s + a.dailyStandardGrams, 0),
    totalSessionGrams: active.reduce((s, a) => s + a.sessionStandardGrams, 0),
    loggedTodayCoopsCount: active.filter((a) => a.loggedDateGrams > 0).length,
    sessionNeedsByFeed,
    dailyNeedsByFeed,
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
      result['Jagung Giling'] += 0.6; // 300g * 2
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
        result['Jagung Giling'] += 0.6;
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

