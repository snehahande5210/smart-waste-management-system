import type { LogLevel } from '../config/env.js';

const LEVEL_PRIORITY: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 100,
};

export type LogMeta = Record<string, unknown>;

export interface Logger {
  readonly level: LogLevel;
  debug(message: string, meta?: LogMeta): void;
  info(message: string, meta?: LogMeta): void;
  warn(message: string, meta?: LogMeta): void;
  error(message: string, meta?: LogMeta): void;
  child(bindings: LogMeta): Logger;
}

export interface LoggerOptions {
  level: LogLevel;
  pretty?: boolean;
  sink?: (line: string, level: Exclude<LogLevel, 'silent'>) => void;
  bindings?: LogMeta;
}

function serializeValue(value: unknown): unknown {
  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      ...(value.stack ? { stack: value.stack } : {}),
    };
  }
  return value;
}

function normalizeMeta(meta: LogMeta | undefined): LogMeta | undefined {
  if (!meta) {
    return undefined;
  }

  const normalized: LogMeta = {};
  for (const [key, value] of Object.entries(meta)) {
    if (value !== undefined) {
      normalized[key] = serializeValue(value);
    }
  }
  return Object.keys(normalized).length > 0 ? normalized : undefined;
}

function defaultSink(line: string, level: Exclude<LogLevel, 'silent'>): void {
  if (level === 'error') {
    process.stderr.write(`${line}\n`);
    return;
  }
  process.stdout.write(`${line}\n`);
}

export function createLogger(options: LoggerOptions): Logger {
  const { level, pretty = false, sink = defaultSink, bindings } = options;
  const threshold = LEVEL_PRIORITY[level];

  const write = (entryLevel: Exclude<LogLevel, 'silent'>, message: string, meta?: LogMeta): void => {
    if (LEVEL_PRIORITY[entryLevel] < threshold) {
      return;
    }

    const mergedMeta = normalizeMeta({ ...bindings, ...meta });
    const timestamp = new Date().toISOString();

    if (pretty) {
      const metaText = mergedMeta ? ` ${JSON.stringify(mergedMeta)}` : '';
      sink(`${timestamp} [${entryLevel.toUpperCase()}] ${message}${metaText}`, entryLevel);
      return;
    }

    const record = {
      timestamp,
      level: entryLevel,
      message,
      ...mergedMeta,
    };
    sink(JSON.stringify(record), entryLevel);
  };

  return {
    level,
    debug: (message, meta) => write('debug', message, meta),
    info: (message, meta) => write('info', message, meta),
    warn: (message, meta) => write('warn', message, meta),
    error: (message, meta) => write('error', message, meta),
    child: (childBindings) =>
      createLogger({
        level,
        pretty,
        sink,
        bindings: { ...bindings, ...childBindings },
      }),
  };
}
