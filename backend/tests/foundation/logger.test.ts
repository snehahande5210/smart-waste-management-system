import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createLogger } from '../../src/common/logger.js';

describe('createLogger', () => {
  it('filters log entries below configured threshold', () => {
    const lines: string[] = [];
    const logger = createLogger({
      level: 'warn',
      sink: (line) => lines.push(line),
    });

    logger.debug('debug message');
    logger.info('info message');
    logger.warn('warn message', { scope: 'test' });
    logger.error('error message', { err: new Error('boom') });

    assert.equal(lines.length, 2);
    const warnRecord = JSON.parse(lines[0] ?? '{}') as Record<string, unknown>;
    const errorRecord = JSON.parse(lines[1] ?? '{}') as Record<string, unknown>;

    assert.equal(warnRecord.level, 'warn');
    assert.equal(warnRecord.message, 'warn message');
    assert.equal(warnRecord.scope, 'test');

    assert.equal(errorRecord.level, 'error');
    assert.equal((errorRecord.err as Record<string, unknown>)?.message, 'boom');
  });

  it('includes child bindings in emitted log lines', () => {
    const lines: string[] = [];
    const logger = createLogger({
      level: 'info',
      sink: (line) => lines.push(line),
    }).child({ component: 'foundation' });

    logger.info('ready', { port: 4000 });

    assert.equal(lines.length, 1);
    const record = JSON.parse(lines[0] ?? '{}') as Record<string, unknown>;
    assert.equal(record.component, 'foundation');
    assert.equal(record.port, 4000);
  });
});
