import { config as loadDotenv } from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const NODE_ENVS = ['development', 'test', 'production'] as const;
export type NodeEnv = (typeof NODE_ENVS)[number];

export const LOG_LEVELS = ['debug', 'info', 'warn', 'error', 'silent'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

export interface AppConfig {
  readonly nodeEnv: NodeEnv;
  readonly isProduction: boolean;
  readonly isTest: boolean;
  readonly host: string;
  readonly port: number;
  readonly apiPrefix: string;
  readonly logLevel: LogLevel;
  readonly databasePath: string;
  readonly corsOrigins: readonly string[];
  readonly shutdownTimeoutMs: number;
  readonly adminAccessKey: string;
  readonly bootstrapAdminEmail: string;
  readonly bootstrapAdminPassword: string;
  readonly authSessionTtlHours: number;
  readonly geminiApiKey: string;
  readonly aiModel: string;
}

export class ConfigValidationError extends Error {
  public readonly issues: readonly string[];

  constructor(issues: readonly string[]) {
    super(`Invalid application configuration:\n- ${issues.join('\n- ')}`);
    this.name = 'ConfigValidationError';
    this.issues = issues;
  }
}

const DEFAULT_DATABASE_PATH = './data/smart_waste.db';
const DEFAULT_API_PREFIX = '/api/v1';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const BACKEND_ROOT = path.resolve(__dirname, '..', '..');

export function loadEnvFile(envPath: string = path.join(BACKEND_ROOT, '.env')): void {
  loadDotenv({ path: envPath, quiet: true });
}

function parsePositiveInt(
  raw: string | undefined,
  fallback: number,
  key: string,
  min: number,
  max: number,
  issues: string[],
): number {
  if (raw === undefined || raw.trim() === '') {
    return fallback;
  }

  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    issues.push(`${key} must be an integer between ${min} and ${max} (received "${raw}")`);
    return fallback;
  }

  const parsed = Number.parseInt(trimmed, 10);
  if (parsed < min || parsed > max) {
    issues.push(`${key} must be between ${min} and ${max} (received ${parsed})`);
    return fallback;
  }

  return parsed;
}

function parseEnum<T extends string>(
  raw: string | undefined,
  allowed: readonly T[],
  fallback: T,
  key: string,
  issues: string[],
): T {
  if (raw === undefined || raw.trim() === '') {
    return fallback;
  }

  const value = raw.trim().toLowerCase() as T;
  if (!allowed.includes(value)) {
    issues.push(`${key} must be one of [${allowed.join(', ')}] (received "${raw}")`);
    return fallback;
  }

  return value;
}

function parseApiPrefix(raw: string | undefined, issues: string[]): string {
  if (raw === undefined || raw.trim() === '') {
    return DEFAULT_API_PREFIX;
  }

  const normalized = raw.trim().replace(/\/+$/, '');
  if (!normalized.startsWith('/')) {
    issues.push(`API_PREFIX must start with "/" (received "${raw}")`);
    return DEFAULT_API_PREFIX;
  }

  if (/\s/.test(normalized)) {
    issues.push(`API_PREFIX must not contain whitespace (received "${raw}")`);
    return DEFAULT_API_PREFIX;
  }

  return normalized === '' ? '/' : normalized;
}

function parseDatabasePath(raw: string | undefined, nodeEnv: NodeEnv, issues: string[]): string {
  if (raw === undefined || raw.trim() === '') {
    if (nodeEnv === 'production') {
      issues.push('DATABASE_PATH is required when NODE_ENV=production');
      return '';
    }
    return nodeEnv === 'test' ? ':memory:' : path.resolve(BACKEND_ROOT, DEFAULT_DATABASE_PATH);
  }

  const trimmed = raw.trim();
  if (trimmed === ':memory:') {
    return ':memory:';
  }

  return path.isAbsolute(trimmed) ? trimmed : path.resolve(BACKEND_ROOT, trimmed);
}

function parseCorsOrigins(raw: string | undefined): readonly string[] {
  if (raw === undefined || raw.trim() === '') {
    return [];
  }

  return raw
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter((origin) => origin.length > 0);
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const issues: string[] = [];

  const nodeEnv = parseEnum(env.NODE_ENV, NODE_ENVS, 'development', 'NODE_ENV', issues);
  const host = env.HOST?.trim() || '0.0.0.0';
  const port = parsePositiveInt(env.PORT, 4000, 'PORT', 1, 65535, issues);
  const apiPrefix = parseApiPrefix(env.API_PREFIX, issues);
  const defaultLogLevel: LogLevel = nodeEnv === 'test' ? 'silent' : 'info';
  const logLevel = parseEnum(env.LOG_LEVEL, LOG_LEVELS, defaultLogLevel, 'LOG_LEVEL', issues);
  const databasePath = parseDatabasePath(env.DATABASE_PATH, nodeEnv, issues);
  const corsOrigins = parseCorsOrigins(env.CORS_ORIGINS);
  const shutdownTimeoutMs = parsePositiveInt(
    env.SHUTDOWN_TIMEOUT_MS,
    10_000,
    'SHUTDOWN_TIMEOUT_MS',
    100,
    120_000,
    issues,
  );
  const adminAccessKey =
    env.ADMIN_ACCESS_KEY?.trim() || (nodeEnv === 'production' ? '' : 'ward4-admin');
  const bootstrapAdminEmail = (
    env.BOOTSTRAP_ADMIN_EMAIL?.trim() || (nodeEnv === 'production' ? '' : 'admin@ward4.local')
  ).toLowerCase();
  const bootstrapAdminPassword =
    env.BOOTSTRAP_ADMIN_PASSWORD || (nodeEnv === 'production' ? '' : 'Admin@Ward4!2026');
  const authSessionTtlHours = parsePositiveInt(
    env.AUTH_SESSION_TTL_HOURS,
    24,
    'AUTH_SESSION_TTL_HOURS',
    1,
    720,
    issues,
  );
  const geminiApiKey = (env.GEMINI_API_KEY ?? '').trim();
  const aiModel = (env.AI_MODEL ?? '').trim() || 'gemini-2.0-flash';

  if (issues.length > 0) {
    throw new ConfigValidationError(issues);
  }

  return Object.freeze({
    nodeEnv,
    isProduction: nodeEnv === 'production',
    isTest: nodeEnv === 'test',
    host,
    port,
    apiPrefix,
    logLevel,
    databasePath,
    corsOrigins: Object.freeze([...corsOrigins]),
    shutdownTimeoutMs,
    adminAccessKey,
    bootstrapAdminEmail,
    bootstrapAdminPassword,
    authSessionTtlHours,
    geminiApiKey,
    aiModel,
  });
}
