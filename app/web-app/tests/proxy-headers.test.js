const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { acceptForwardedHeader } = require('../proxy-headers');

async function request(trusted, headers) {
    const app = express();
    app.set('trust proxy', trusted);
    app.use(acceptForwardedHeader);
    app.get('/', (req, res) => res.json({ ip: req.ip, protocol: req.protocol, hostname: req.hostname }));
    const server = await new Promise((resolve) => {
        const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    });
    try {
        const response = await fetch(`http://127.0.0.1:${server.address().port}/`, { headers });
        return { status: response.status, body: await response.json() };
    } finally {
        await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
}

test('ignores forwarding headers from an untrusted peer', async () => {
    const result = await request([], { Forwarded: 'for=192.0.2.1;proto=https;host=example.com', 'X-Forwarded-Proto': 'https' });
    assert.equal(result.body.ip, '127.0.0.1');
    assert.equal(result.body.protocol, 'http');
    assert.equal(result.body.hostname, '127.0.0.1');
});

test('accepts trusted X-Forwarded headers', async () => {
    const result = await request(['127.0.0.1'], { 'X-Forwarded-For': '192.0.2.10', 'X-Forwarded-Proto': 'https', 'X-Forwarded-Host': 'example.com' });
    assert.deepEqual(result.body, { ip: '192.0.2.10', protocol: 'https', hostname: 'example.com' });
});

test('accepts RFC Forwarded and respects the proxy chain', async () => {
    const result = await request(['127.0.0.1', '192.0.2.20'], { Forwarded: 'for="[2001:db8::1]:123";proto=https;host="example.com:443", for=192.0.2.20;proto=http;host=internal' });
    assert.deepEqual(result.body, { ip: '2001:db8::1', protocol: 'https', hostname: 'example.com' });
    const limited = await request(['127.0.0.1'], { Forwarded: 'for=192.0.2.1;proto=https;host=spoofed, for=192.0.2.20;proto=http;host=internal' });
    assert.deepEqual(limited.body, { ip: '192.0.2.20', protocol: 'http', hostname: 'internal' });
});

test('does not mix Forwarded and X-Forwarded formats', async () => {
    const result = await request(['127.0.0.1'], { Forwarded: 'for=192.0.2.1;proto=https;host=spoofed', 'X-Forwarded-For': '192.0.2.2' });
    assert.equal(result.body.ip, '192.0.2.2');
    assert.equal(result.body.protocol, 'http');
});

test('rejects malformed trusted Forwarded headers', async () => {
    const result = await request(['127.0.0.1'], { Forwarded: 'for="unterminated' });
    assert.equal(result.status, 400);
    assert.equal(result.body.error, 'Invalid Forwarded header.');
});
