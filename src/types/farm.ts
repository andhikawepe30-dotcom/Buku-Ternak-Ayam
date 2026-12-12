export type CoopType = 'DOC' | 'PEMBESARAN' | 'UMBARAN' | 'PANEN' | 'INDUKAN';

export type BreedType = 'Sengkuni 1' | 'Gatotkaca' | 'Kuntara' | 'Golden Permud';

export type EggBreedType = BreedType | 'Campuran';

export type SexType = 'Jantan' | 'Betina' | 'Campuran';

export type FlockSource = 'tetas_sendiri' | 'beli_peternak' | 'pindah_kandang' | 'impor_excel';

export type MovementType = 'tambah' | 'pindah' | 'mati' | 'jual';

export type FeedType = 'New Hope 811' | 'New Hope 623' | 'Dedak Padi' | 'Jagung Giling';

export type FeedSession = 'Pagi' | 'Sore';

export type FeedAgeGroup = '0-21' | '21-45' | '46-90' | 'Indukan';

export type FinanceKind = 'pemasukan' | 'pengeluaran';

export type SaleCategory =
  | 'Telur'
  | 'DOC'
  | 'Ayam Muda (Pullet)'
  | 'Ayam Panen'
  | 'Ayam Afkir'
  | 'Lainnya';

export interface FarmProfile {
  ownerId: string;
  email: string;
  farmName: string;
}

export interface Coop {
  id: string;
  ownerId: string;
  name: string;
  type: CoopType;
  capacity: number;
  notes: string;
}

export interface FlockBatch {
  id: string;
  ownerId: string;
  coopId: string;
  breed: BreedType;
  sex: SexType;
  hatchDate: string; // YYYY-MM-DD
  quantity: number;
  initialQuantity: number;
  source: FlockSource;
  acquisitionCostPerBird: number;
  allocatedFeedCost: number;
  allocatedOpsCost: number;
  notes: string;
}

export interface FlockMovement {
  id: string;
  ownerId: string;
  date: string;
  type: MovementType;
  flockId: string;
  fromCoopId: string;
  toCoopId: string;
  quantity: number;
  unitPrice: number;
  reason: string;
}

export interface EggLog {
  id: string;
  ownerId: string;
  harvestDate: string; // YYYY-MM-DD
  coopId: string;
  breed: EggBreedType;
  totalCollected: number;
  damagedBroken: number;
  eatenByRat: number;
  badQuality: number;
  transferredToIncubator: number;
  soldQuantity: number;
  notes: string;
}

export interface IncubatorUnit {
  id: string;
  ownerId: string;
  name: string;
  capacity: number; // default 100
  notes: string;
}

export interface IncubatorBatch {
  id: string;
  ownerId: string;
  incubatorId: string;
  eggLogId: string;
  sourceCoopId: string;
  breed: EggBreedType;
  entryDate: string; // YYYY-MM-DD
  totalEggs: number;
  infertileCount: number;
  crackedCount: number;
  hatchedTotal: number;
  transitLossCount: number;
  status: 'aktif' | 'selesai';
  notes: string;
}

export interface FeedingLog {
  id: string;
  ownerId: string;
  date: string;
  session: FeedSession;
  coopId: string;
  ageGroup: FeedAgeGroup;
  feedType: FeedType;
  gramsUsed: number;
  cost: number;
  containerNote: string;
  notes: string;
}

export interface FeedStock {
  id: string;
  ownerId: string;
  feedType: FeedType;
  stockKg: number;
  unitPricePerKg: number;
  bagWeightKg: number;
  bagPrice: number;
}

export interface FinanceTransaction {
  id: string;
  ownerId: string;
  date: string;
  kind: FinanceKind;
  category: string;
  subCategory: string;
  description: string;
  amount: number;
}

export interface SaleRecord {
  id: string;
  ownerId: string;
  date: string;
  category: SaleCategory;
  ageBracket: string;
  quantity: number;
  weightKg: number;
  unitPrice: number;
  totalAmount: number;
  buyer: string;
  addedToModal: boolean;
  notes: string;
}

export interface PriceReference {
  id: string;
  label: string;
  minAgeDays: number;
  maxAgeDays: number;
  minPrice: number;
  maxPrice: number;
  unit: 'ekor' | 'kg';
}

export const COOP_TYPE_META: Record<
  CoopType,
  {
    label: string;
    ageRange: string;
    description: string;
    defaultCapacity: number;
    maxCapacity: number | null;
  }
> = {
  DOC: {
    label: 'Kandang DOC',
    ageRange: '1–21 hari',
    description: 'Anak ayam baru menetas dengan pemanas (brooder)',
    defaultCapacity: 30,
    maxCapacity: 30,
  },
  PEMBESARAN: {
    label: 'Kandang Pembesaran',
    ageRange: '22–32 hari',
    description: 'Masa peralihan lepas pemanas',
    defaultCapacity: 50,
    maxCapacity: 50,
  },
  UMBARAN: {
    label: 'Kandang Umbaran',
    ageRange: '33–60 hari',
    description: 'Pertumbuhan aktif di area gerak luas',
    defaultCapacity: 50,
    maxCapacity: 50,
  },
  PANEN: {
    label: 'Kandang Panen',
    ageRange: '61–100 hari',
    description: 'Finishing menuju bobot siap panen usia 100 hari',
    defaultCapacity: 50,
    maxCapacity: null,
  },
  INDUKAN: {
    label: 'Kandang Indukan',
    ageRange: 'Indukan & Calon',
    description: 'Koloni indukan aktif penghasil telur & calon indukan',
    defaultCapacity: 20,
    maxCapacity: null,
  },
};

export const BREEDS: {
  name: BreedType;
  image: string;
  character: string;
}[] = [
  {
    name: 'Sengkuni 1',
    image: '/src/assets/images/breed_sengkuni_real_1796993304513.jpg',
    character: 'Bulu putih bersih, ceker kuning kokoh, pertumbuhan pedaging cepat',
  },
  {
    name: 'Gatotkaca',
    image: '/src/assets/images/breed_gatotkaca_real_1796993305093.jpg',
    character: 'Dada bidang berotot, bulu hitam tembaga, ideal panen 100 hari',
  },
  {
    name: 'Kuntara',
    image: '/src/assets/images/breed_kuntara_real_1796993305556.jpg',
    character: 'Jengger merah cerah, bulu oranye-merah adaptif, produktivitas telur tinggi',
  },
  {
    name: 'Golden Permud',
    image: '/src/assets/images/breed_golden_permud_real_1796993306046.jpg',
    character: 'Bulu emas tembaga bercorak kampung, daya hidup tinggi & cepat besar',
  },
];

export const FEED_DEFAULTS: Record<
  FeedType,
  {
    key: string;
    label: string;
    proteinNote: string;
    bagWeightKg: number;
    bagPrice: number;
    unitPricePerKg: number;
    priceRangeNote: string;
  }
> = {
  'New Hope 811': {
    key: 'new_hope_811',
    label: 'New Hope 811',
    proteinNote: 'Pakan DOC protein kasar 20%',
    bagWeightKg: 50,
    bagPrice: 485000,
    unitPricePerKg: 9700,
    priceRangeNote: 'Rp 485.000 / sak 50 kg',
  },
  'New Hope 623': {
    key: 'new_hope_623',
    label: 'New Hope 623',
    proteinNote: 'Pakan ayam dewasa protein kasar 17%',
    bagWeightKg: 50,
    bagPrice: 414000,
    unitPricePerKg: 8280,
    priceRangeNote: 'Rp 414.000 / sak 50 kg',
  },
  'Dedak Padi': {
    key: 'dedak_padi',
    label: 'Dedak Padi',
    proteinNote: 'Pakan campuran energi & serat',
    bagWeightKg: 1,
    bagPrice: 4500,
    unitPricePerKg: 4500,
    priceRangeNote: 'Fluktuatif Rp 3.000 – Rp 7.000 / kg',
  },
  'Jagung Giling': {
    key: 'jagung_giling',
    label: 'Jagung Giling',
    proteinNote: 'Pakan sumber energi tinggi',
    bagWeightKg: 1,
    bagPrice: 10000,
    unitPricePerKg: 10000,
    priceRangeNote: 'Kisaran Rp 8.000 – Rp 12.000 / kg',
  },
};

export interface FeedingStandardRule {
  ageGroup: FeedAgeGroup;
  title: string;
  frequencyLabel: string;
  recommendedCoopType: CoopType;
  items: {
    feedType: FeedType;
    gramsPerSession: number;
    containerLabel: string;
    note: string;
  }[];
}

export const FEEDING_STANDARDS: FeedingStandardRule[] = [
  {
    ageGroup: '0-21',
    title: 'Anakan Usia 0–21 Hari',
    frequencyLabel: '2x sehari (Pagi & Sore) per koloni',
    recommendedCoopType: 'DOC',
    items: [
      {
        feedType: 'New Hope 811',
        gramsPerSession: 150,
        containerLabel: '1 cepuk kecil (150 g)',
        note: 'Per koloni setiap kali pemberian',
      },
    ],
  },
  {
    ageGroup: '21-45',
    title: 'Anakan Usia 21–45 Hari',
    frequencyLabel: '2x sehari (Pagi & Sore) per koloni',
    recommendedCoopType: 'PEMBESARAN',
    items: [
      {
        feedType: 'New Hope 811',
        gramsPerSession: 220,
        containerLabel: '1–2 cepuk sedang (220 g / cepuk)',
        note: 'Bisa 1 cepuk (220 g) atau 2 cepuk (440 g) sesuai kepadatan koloni',
      },
    ],
  },
  {
    ageGroup: '46-90',
    title: 'Anakan Usia 46–90 Hari',
    frequencyLabel: '2x sehari (Pagi & Sore)',
    recommendedCoopType: 'UMBARAN',
    items: [
      {
        feedType: 'New Hope 623',
        gramsPerSession: 645,
        containerLabel: '1 ember kecil (645 g)',
        note: 'Campur merata dengan dedak & jagung giling',
      },
      {
        feedType: 'Dedak Padi',
        gramsPerSession: 600,
        containerLabel: '1 ember sedang (600 g)',
        note: 'Pemberian bersama New Hope 623',
      },
      {
        feedType: 'Jagung Giling',
        gramsPerSession: 300,
        containerLabel: 'Takaran jagung giling (300 g)',
        note: 'Sumber energi tambahan usia 46–90 hari',
      },
    ],
  },
  {
    ageGroup: 'Indukan',
    title: 'Seluruh Koloni Indukan',
    frequencyLabel: '1x sehari (stok menipis) / 2x sehari (stok memadai)',
    recommendedCoopType: 'INDUKAN',
    items: [
      {
        feedType: 'New Hope 623',
        gramsPerSession: 1290,
        containerLabel: '2 ember kecil (645 g × 2)',
        note: 'Total seluruh koloni indukan per pemberian',
      },
      {
        feedType: 'Dedak Padi',
        gramsPerSession: 1200,
        containerLabel: '2 ember sedang (600 g × 2)',
        note: 'Total seluruh koloni indukan per pemberian',
      },
    ],
  },
];

export const DEFAULT_PRICE_REFERENCES: PriceReference[] = [
  { id: 'age_1_7', label: 'Usia 1–7 hari (DOC)', minAgeDays: 1, maxAgeDays: 7, minPrice: 8000, maxPrice: 9000, unit: 'ekor' },
  { id: 'age_8_30', label: 'Usia 8–30 hari', minAgeDays: 8, maxAgeDays: 30, minPrice: 10000, maxPrice: 15000, unit: 'ekor' },
  { id: 'age_31_60', label: 'Usia 31–60 hari', minAgeDays: 31, maxAgeDays: 60, minPrice: 16000, maxPrice: 20000, unit: 'ekor' },
  { id: 'age_61_80', label: 'Usia 61–80 hari', minAgeDays: 61, maxAgeDays: 80, minPrice: 21000, maxPrice: 30000, unit: 'ekor' },
  { id: 'age_81_100', label: 'Usia 81–100 hari (Siap Panen)', minAgeDays: 81, maxAgeDays: 100, minPrice: 31000, maxPrice: 50000, unit: 'ekor' },
  { id: 'age_afkir', label: 'Ayam Afkir (per kg berat)', minAgeDays: 101, maxAgeDays: 9999, minPrice: 30000, maxPrice: 40000, unit: 'kg' },
];

export const EXPENSE_CATEGORIES = [
  'Pakan',
  'Bahan Pembuatan Kandang',
  'Token Listrik',
  'Lampu Pemanas',
  'Lampu Mesin Tetas',
  'Jahe',
  'Kunyit',
  'Gula Merah',
  'Yakult',
  'Air Galon',
  'Pembelian Ayam / DOC',
  'Lainnya',
] as const;

export const INCOME_CATEGORIES = [
  'Modal Pribadi',
  'Hasil Penjualan',
] as const;
