export type CurrencyCode = 'RUB' | 'USD';

export interface SiteSettings {
  developerName: string;
  roleLabel: string;
  headline: string;
  subheadline: string;
  availabilityText: string;
  available: boolean;
  githubUrl: string;
  telegramUrl: string;
  email: string;
  baseDayRateRub: number;
  usdRate: number;
}

export interface PortfolioCase {
  id: number;
  slug: string;
  title: string;
  category: string;
  periodLabel: string;
  businessProblem: string;
  engineeringSolution: string;
  measurableOutcome: string;
  metricPrimaryValue: string;
  metricPrimaryLabel: string;
  metricSecondaryValue: string;
  metricSecondaryLabel: string;
  stack: string[];
  presetProjectType: string;
  presetModules: string[];
  sortOrder: number;
  published?: boolean;
}

export interface ProjectTypeSpec {
  id: string;
  title: string;
  subtitle: string;
  baseDays: number;
  multiplier: number;
}

export interface ModuleSpec {
  id: string;
  title: string;
  description: string;
  deliverable: string;
  days: number;
}

export interface UrgencySpec {
  id: string;
  title: string;
  note: string;
  priceMultiplier: number;
  daysMultiplier: number;
}

export interface BootstrapResponse {
  settings: SiteSettings;
  cases: PortfolioCase[];
  catalog: {
    projectTypes: ProjectTypeSpec[];
    modules: ModuleSpec[];
    urgencies: UrgencySpec[];
  };
  cacheTelemetry: {
    settingsSource: 'redis' | 'postgres';
    settingsMs: number;
    casesSource: 'redis' | 'postgres';
    casesMs: number;
  };
}

export interface HealthResponse {
  ok: boolean;
  postgresVersion: string;
  redisVersion: string;
  redisStatus: string;
  benchmarkRows: number;
  healthCheckMs: number;
}

export interface BenchmarkSegmentRow {
  segment: string;
  totalTx: number;
  uniqueCustomers: number;
  settledVolumeRub: number;
  avgTicketRub: number;
  p95ProcessingMs: number;
  conversionRatePct: number;
  avgDailyRub: number;
}

export interface BenchmarkResponse {
  source: 'redis' | 'postgres';
  durationMs: number;
  dbDurationMs: number | null;
  pttlMs: number;
  ttlSeconds: number;
  payloadBytes: number;
  redisKey: string;
  sqlPreview: string;
  result: {
    region: string;
    scannedRows: number;
    totalSettledRub: number;
    segments: BenchmarkSegmentRow[];
    generatedAt: string;
  };
}

export interface RateLimitInfo {
  allowed?: boolean;
  limit: number;
  remaining: number;
  retryAfterMs?: number;
  windowSeconds?: number;
  pttlMs?: number;
  redisKey: string;
}

export interface BurstBenchmarkResponse {
  concurrency: number;
  region: string;
  postgres: {
    totalWallMs: number;
    avgLatencyMs: number;
    maxLatencyMs: number;
  };
  redis: {
    totalWallMs: number;
    avgLatencyMs: number;
    maxLatencyMs: number;
  };
  speedupFactor: number;
  rateLimit: RateLimitInfo;
}

export interface SavedEstimate {
  id: number;
  slug: string;
  projectType: string;
  selectedModules: string[];
  urgency: string;
  currency: CurrencyCode;
  estimatedMinRub: number;
  estimatedMaxRub: number;
  estimatedDays: number;
  clientName: string;
  clientContact: string;
  projectSummary: string;
  status: 'new' | 'discussing' | 'accepted' | 'archived';
  adminNotes?: string;
  createdAt: string;
}

export interface RedisKeyEntry {
  key: string;
  type: string;
  pttlMs: number;
  sizeBytes: number;
  preview: string;
}

export interface RedisTelemetry {
  version: string;
  uptimeSeconds: number;
  usedMemoryHuman: string;
  keyspaceHits: number;
  keyspaceMisses: number;
  hitRatioPercent: number;
  keys: RedisKeyEntry[];
}

export interface AdminOverviewResponse {
  estimates: SavedEstimate[];
  cases: PortfolioCase[];
  settings: SiteSettings;
  redis: RedisTelemetry;
}
