import assert from 'node:assert/strict';
import test from 'node:test';

import { createMarketConnection, isMarketNotification, marketSocketUrl }
    from '../src/services/marketConnection.js';

function harness() {
    const tasks = new Map();
    const sockets = [];
    const states = [];
    let nextId = 0;
    let updates = 0;
    const stop = createMarketConnection({
        openSocket() {
            const socket = { closed: false, close() { this.closed = true; } };
            sockets.push(socket);
            return socket;
        },
        onUpdate: () => updates++,
        onStatus: status => states.push(status),
        schedule(callback, delay) {
            const id = nextId++;
            tasks.set(id, { callback, delay });
            return id;
        },
        cancel: id => tasks.delete(id),
    });
    function run(delay) {
        const entry = [...tasks].find(([, task]) => task.delay === delay);
        assert.ok(entry, `Missing timer: ${delay}`);
        tasks.delete(entry[0]);
        entry[1].callback();
    }
    return { tasks, sockets, states, run, stop, updates: () => updates };
}

test('market endpoint uses direct loopback in development and WSS in production', () => {
    assert.equal(marketSocketUrl({
        development: true, location: { protocol: 'http:', host: 'localhost:5173' },
    }), 'ws://127.0.0.1:8080/api/v1/market/stream');
    assert.equal(marketSocketUrl({
        development: false, location: { protocol: 'https:', host: 'trade.example' },
    }), 'wss://trade.example/api/v1/market/stream');
    assert.throws(() => marketSocketUrl({
        configuredUrl: 'ws://trade.example/api/v1/market/stream',
        location: { protocol: 'https:' },
    }));
});

test('accepts only small known notification messages', () => {
    assert.equal(isMarketNotification('{"type":"READY"}'), true);
    assert.equal(isMarketNotification('{"type":"MARKET_UPDATED"}'), true);
    assert.equal(isMarketNotification('{"type":"BUY"}'), false);
    assert.equal(isMarketNotification('bad json'), false);
    assert.equal(isMarketNotification('x'.repeat(129)), false);
});

test('valid notifications trigger refresh; errors reconnect and cleanup cancels timers', () => {
    const h = harness();
    const first = h.sockets[0];
    first.onmessage({ data: '{"type":"READY"}' });
    first.onmessage({ data: '{"type":"MARKET_UPDATED"}' });
    assert.equal(h.states.at(-1), 'connected');
    assert.equal(h.updates(), 2);
    first.onerror();
    assert.equal(h.states.at(-1), 'polling');
    h.run(1000);
    assert.equal(h.sockets.length, 2);
    first.onmessage({ data: '{"type":"MARKET_UPDATED"}' });
    assert.equal(h.updates(), 2);
    h.stop();
    assert.equal(h.tasks.size, 0);
    assert.equal(h.sockets[1].closed, true);
});

test('unresponsive handshakes time out and back off without duplicate timers', () => {
    const h = harness();
    h.run(10000);
    assert.equal(h.sockets[0].closed, true);
    h.run(1000);
    h.run(10000);
    assert.equal(h.states.at(-1), 'polling');
    h.run(2000);
    assert.equal(h.sockets.length, 3);
    h.stop();
    assert.equal(h.tasks.size, 0);
});
