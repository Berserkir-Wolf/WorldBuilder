const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const { mkdtempSync, rmSync } = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { PrismaClient } = require('@prisma/client');

const appDirectory = path.resolve(__dirname, '..');

async function availablePort() {
    const server = net.createServer();
    await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
    const port = server.address().port;
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    return port;
}

async function startApplication(databaseUrl, directory, baseUrl) {
    const port = await availablePort();
    const environment = { ...process.env, DATABASE_PROVIDER: 'sqlite', DATABASE_URL: databaseUrl, DATA_DIRECTORY: directory, PORT: String(port), SESSION_SECRET: 'test-secret', BASE_URL: baseUrl, TRUSTED_PROXIES: '' };
    const child = spawn(process.execPath, ['server.js'], { cwd: appDirectory, env: environment, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', (data) => { output += data; });
    child.stderr.on('data', (data) => { output += data; });
    const origin = `http://127.0.0.1:${port}`;
    for (let attempt = 0; attempt < 150; attempt += 1) {
        if (child.exitCode !== null) throw new Error(`Application exited: ${output}`);
        try {
            await fetch(`${origin}/`, { redirect: 'manual' });
            return { child, origin };
        } catch (error) {
            if (attempt === 149) {
                child.kill();
                throw new Error(`Application did not start: ${output}`, { cause: error });
            }
            await delay(100);
        }
    }
}

async function stopApplication(child) {
    if (child.exitCode !== null) return;
    const exited = new Promise((resolve) => child.once('exit', resolve));
    child.kill();
    await exited;
}

test('root redirects only when an environment or saved base URL has a prefix', async () => {
    const directory = mkdtempSync(path.join(os.tmpdir(), 'worldbuilder-base-url-'));
    const databaseUrl = `file:${path.join(directory, 'test.db').replace(/\\/g, '/')}`;
    try {
        const setup = spawnSync(process.execPath, [require.resolve('prisma/build/index.js'), 'db', 'push', '--skip-generate', '--schema', 'prisma/schema.sqlite.prisma'], {
            cwd: appDirectory,
            env: { ...process.env, DATABASE_URL: databaseUrl },
            encoding: 'utf8'
        });
        assert.equal(setup.status, 0, setup.stderr || setup.stdout);
        const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
        try {
            await prisma.applicationSetting.create({ data: { settingName: 'baseurl', settingValue: '/saved' } });
        } finally {
            await prisma.$disconnect();
        }

        for (const [configured, prefix] of [['/world', '/world'], ['', '/saved'], ['/', '']]) {
            const { child, origin } = await startApplication(databaseUrl, directory, configured);
            try {
                const root = await fetch(`${origin}/?from=test%20value`, { redirect: 'manual' });
                if (!prefix) {
                    assert.equal(root.status, 200);
                    assert.equal(root.headers.get('location'), null);
                    continue;
                }
                assert.equal(root.status, 302);
                assert.equal(root.headers.get('location'), `${prefix}/?from=test%20value`);
                const head = await fetch(`${origin}/`, { method: 'HEAD', redirect: 'manual' });
                assert.equal(head.status, 302);
                assert.equal(head.headers.get('location'), `${prefix}/`);
                const page = await fetch(`${origin}${prefix}/`, { redirect: 'manual' });
                assert.equal(page.status, 200);
                assert.match(page.headers.get('content-type'), /text\/html/);
                const html = await page.text();
                const asset = html.match(/(?:src|href)="(\.\/assets\/[^" ]+\.js)"/);
                assert.ok(asset, 'Expected a relative JavaScript asset in the built frontend');
                assert.equal((await fetch(new URL(asset[1], `${origin}${prefix}/`))).status, 200);
                assert.equal((await fetch(`${origin}/not-the-root`, { redirect: 'manual' })).status, 404);
            } finally {
                await stopApplication(child);
            }
        }
    } finally {
        rmSync(directory, { recursive: true, force: true });
    }
});
