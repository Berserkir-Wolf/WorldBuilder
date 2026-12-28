const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { mkdtempSync, rmSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { PrismaClient } = require('@prisma/client');

const appDirectory = path.resolve(__dirname, '..');
const prismaCli = require.resolve('prisma/build/index.js');

function run(command, args, env) {
    const result = spawnSync(command, args, { cwd: appDirectory, env, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr || result.stdout);
}

test('sample data seeds once on fresh databases and never restores deleted records', async () => {
    const directory = mkdtempSync(path.join(os.tmpdir(), 'worldbuilder-seed-'));
    const databaseUrl = `file:${path.join(directory, 'test.db').replace(/\\/g, '/')}`;
    const env = { ...process.env, DATABASE_PROVIDER: 'sqlite', DATABASE_URL: databaseUrl };
    const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });

    try {
        run(process.execPath, [prismaCli, 'db', 'push', '--schema', 'prisma/schema.sqlite.prisma'], env);
        run(process.execPath, ['prisma/seed.js'], env);

        assert.equal(await prisma.location.count(), 3);
        assert.equal(await prisma.character.count(), 3);
        assert.equal((await prisma.applicationSetting.findUnique({ where: { settingName: 'demodataseeded' } })).settingValue, 'true');

        await prisma.character.update({ where: { id: 1 }, data: { name: 'Custom character name' } });
        await prisma.character.delete({ where: { id: 2 } });
        await prisma.location.update({ where: { id: 1 }, data: { name: 'Custom location name' } });
        await prisma.location.delete({ where: { id: 2 } });
        run(process.execPath, ['prisma/seed.js'], env);

        assert.equal((await prisma.character.findUnique({ where: { id: 1 } })).name, 'Custom character name');
        assert.equal(await prisma.character.findUnique({ where: { id: 2 } }), null);
        assert.equal((await prisma.location.findUnique({ where: { id: 1 } })).name, 'Custom location name');
        assert.equal(await prisma.location.findUnique({ where: { id: 2 } }), null);
        assert.equal(await prisma.character.count(), 2);
        assert.equal(await prisma.location.count(), 2);

        await prisma.character.deleteMany();
        await prisma.location.deleteMany();
        run(process.execPath, ['prisma/seed.js'], env);
        assert.equal(await prisma.character.count(), 0);
        assert.equal(await prisma.location.count(), 0);
    } finally {
        await prisma.$disconnect();
        rmSync(directory, { recursive: true, force: true });
    }
});

test('existing entity data on an unmarked database is preserved without seeding fixtures', async () => {
    const directory = mkdtempSync(path.join(os.tmpdir(), 'worldbuilder-seed-existing-'));
    const databaseUrl = `file:${path.join(directory, 'test.db').replace(/\\/g, '/')}`;
    const env = { ...process.env, DATABASE_PROVIDER: 'sqlite', DATABASE_URL: databaseUrl };
    const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });

    try {
        run(process.execPath, [prismaCli, 'db', 'push', '--schema', 'prisma/schema.sqlite.prisma'], env);
        await prisma.location.create({ data: { id: 12, name: 'Existing location' } });
        run(process.execPath, ['prisma/seed.js'], env);

        assert.deepEqual(await prisma.location.findMany(), [{ id: 12, name: 'Existing location', description: null, parentLocation: null }]);
        assert.equal(await prisma.character.count(), 0);
        assert.equal((await prisma.applicationSetting.findUnique({ where: { settingName: 'demodataseeded' } })).settingValue, 'true');
    } finally {
        await prisma.$disconnect();
        rmSync(directory, { recursive: true, force: true });
    }
});
