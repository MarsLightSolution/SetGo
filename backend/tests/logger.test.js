const { Writable } = require('stream');
const express = require('express');
const request = require('supertest');
const winston = require('winston');

const logger = require('../utils/logger');
const { requestContext, setUserId } = require('../utils/requestContext');
const requestLogger = require('../utils/requestLogger');

// Capture what the file transports would write.
function capture() {
  const lines = [];
  const stream = new Writable({
    write(chunk, _encoding, done) {
      lines.push(JSON.parse(chunk.toString()));
      done();
    },
  });
  const transport = new winston.transports.Stream({ stream, format: logger.jsonFormat, level: 'debug' });
  logger.add(transport);
  return { lines, stop: () => logger.remove(transport) };
}

describe('logger', () => {
  let sink;
  beforeEach(() => { sink = capture(); });
  afterEach(() => sink.stop());

  test('writes JSON with message, level, timestamp and metadata', () => {
    logger.info('Order placed', { orderId: 'o1', amount: 60 });
    const [line] = sink.lines;
    expect(line).toMatchObject({ level: 'info', message: 'Order placed', orderId: 'o1', amount: 60, service: 'setgo-backend' });
    expect(new Date(line.timestamp).toString()).not.toBe('Invalid Date');
  });

  test('masks secrets at any depth, case and separator insensitive', () => {
    logger.info('Login', {
      email: 'a@b.az',
      password: 'hunter2',
      body: { Refresh_Token: 'r', nested: { accessToken: 'a', 'set-cookie': 'c', keep: 'yes' } },
      headers: { authorization: 'Bearer x' },
      P_SIGN: 'abc',
    });
    const [line] = sink.lines;
    expect(line.email).toBe('a@b.az');
    expect(line.password).toBe('[redacted]');
    expect(line.body.Refresh_Token).toBe('[redacted]');
    expect(line.body.nested).toEqual({ accessToken: '[redacted]', 'set-cookie': '[redacted]', keep: 'yes' });
    expect(line.headers.authorization).toBe('[redacted]');
    expect(line.P_SIGN).toBe('[redacted]');
  });

  test('keeps error name, message and stack', () => {
    logger.error('Save failed', { error: new Error('boom') });
    const [line] = sink.lines;
    expect(line.error.message).toBe('boom');
    expect(line.error.stack).toContain('Error: boom');
  });

  test('flattens logger.error({ message, ... }) objects', () => {
    logger.error({ message: 'legacy style', url: '/x' });
    expect(sink.lines[0]).toMatchObject({ message: 'legacy style', url: '/x' });
  });

  test('masks secret query parameters in URLs', () => {
    expect(logger.redactUrl('/verify?token=abc&lang=az')).toBe('/verify?token=[redacted]&lang=az');
    expect(logger.redactUrl('/products?page=2')).toBe('/products?page=2');
  });

  test('survives circular objects', () => {
    const a = { name: 'a' };
    a.self = a;
    logger.info('circular', { a });
    expect(sink.lines[0].a.self).toBe('[circular]');
  });
});

describe('request id and access log', () => {
  let sink;
  beforeEach(() => { sink = capture(); });
  afterEach(() => sink.stop());

  function app() {
    const server = express();
    server.use(requestContext);
    server.use(requestLogger);
    server.get('/work', (req, res) => {
      req.user = { _id: 'user-1' };
      setUserId('user-1');
      setTimeout(() => {
        logger.info('doing work');
        res.json({ ok: true });
      }, 5);
    });
    server.get('/boom', (_req, res) => res.status(500).json({}));
    return server;
  }

  test('every line of a request carries its id, and the response returns it', async () => {
    const res = await request(app()).get('/work?token=secret');
    const requestId = res.headers['x-request-id'];
    expect(requestId).toMatch(/^[0-9a-f-]{36}$/);

    const work = sink.lines.find((l) => l.message === 'doing work');
    expect(work).toMatchObject({ requestId, userId: 'user-1' });

    const access = sink.lines.find((l) => l.level === 'http');
    expect(access).toMatchObject({ requestId, method: 'GET', status: 200, userId: 'user-1', url: '/work?token=[redacted]' });
    expect(typeof access.durationMs).toBe('number');
  });

  test('reuses a safe incoming X-Request-Id and ignores an unsafe one', async () => {
    const ok = await request(app()).get('/work').set('X-Request-Id', 'nginx-1234abcd');
    expect(ok.headers['x-request-id']).toBe('nginx-1234abcd');

    const bad = await request(app()).get('/work').set('X-Request-Id', 'x" {"injected":1}');
    expect(bad.headers['x-request-id']).not.toContain('injected');
  });

  test('5xx answers are also logged as errors', async () => {
    await request(app()).get('/boom');
    expect(sink.lines.find((l) => l.level === 'error' && l.message === 'Request failed')).toMatchObject({ status: 500 });
  });
});
