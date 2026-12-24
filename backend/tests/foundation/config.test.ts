import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import { BACKEND_ROOT, ConfigValidationError, loadConfig } from '../../src/config/env.js';

describe('loadConfig', () => {
  it('returns sensible defaults for development environment', () => {
    const config = loadConfig({});

    assert.equal(config.nodeEnv, 'development');
    assert.equal(config.isProduction, false);
    assert.equal(config.isTest, false);
    assert.equal(config.host, '0.0.0.0');
    assert.equal(config.port, 4000);
    assert.equal(config.apiPrefix, '/api/v1');
    assert.equal(config.logLevel, 'info');
    assert.equal(config.databasePath, path.resolve(BACKEND_ROOT, 'data/smart_waste.db'));
    assert.deepEqual(config.corsOrigins, []);
    assert.equal(config.shutdownTimeoutMs, 10_000);
    assert.equal(Object.isFrozen(config), true);
  });

  it('defaults test environment to silent logging and in-memory database', () => {
    const config = loadConfig({ NODE_ENV: 'test' });

    assert.equal(config.isTest, true);
    assert.equal(config.logLevel, 'silent');
    assert.equal(config.databasePath, ':memory:');
  });

  it('parses valid explicit overrides', () => {
    const config = loadConfig({
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: '8080',
      API_PREFIX: '/api/v2/',
      LOG_LEVEL: 'warn',
      DATABASE_PATH: '/var/data/app.db',
      CORS_ORIGINS: 'http://localhost:3000, https://example.com',
      SHUTDOWN_TIMEOUT_MS: '5000',
    });

    assert.equal(config.isProduction, true);
    assert.equal(config.host, '127.0.0.1');
    assert.equal(config.port, 8080);
    assert.equal(config.apiPrefix, '/api/v2');
    assert.equal(config.logLevel, 'warn');
    assert.equal(config.databasePath, '/var/data/app.db');
    assert.deepEqual(config.corsOrigins, ['http://localhost:3000', 'https://example.com']);
    assert.equal(config.shutdownTimeoutMs, 5000);
  });

  it('throws ConfigValidationError when DATABASE_PATH is missing in production', () => {
    assert.throws(
      () => loadConfig({ NODE_ENV: 'production' }),
      (error: unknown) => {
        assert.ok(error instanceof ConfigValidationError);
        assert.ok(error.issues.some((issue) => issue.includes('DATABASE_PATH')));
        return true;
      },
    );
  });

  it('collects multiple validation issues for invalid runtime values', () => {
    assert.throws(
      () =>
        loadConfig({
          NODE_ENV: 'staging',
          PORT: '99999',
          API_PREFIX: 'api/v1',
          LOG_LEVEL: 'verbose',
          SHUTDOWN_TIMEOUT_MS: 'abc',
        }),
      (error: unknown) => {
        assert.ok(error instanceof ConfigValidationError);
        assert.equal(error.issues.length, 5);
        return true;
      },
    );
  });
});
