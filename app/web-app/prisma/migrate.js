const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();
const currentDatabaseVersion = '1.7.0';

const migrations = [
  {
    version: '1.0.0',
    up: async () => {}
  },
  {
    version: '1.1.0',
    up: async (transaction) => {
      const provider = process.env.DATABASE_PROVIDER || 'sqlite';
      if (provider === 'mysql') {
        const columns = await transaction.$queryRawUnsafe("SELECT COLUMN_NAME FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'users'");
        const columnNames = columns.map((column) => column.COLUMN_NAME);
        if (!columnNames.includes('can_write')) await transaction.$executeRawUnsafe('ALTER TABLE users ADD COLUMN can_write BOOLEAN NOT NULL DEFAULT FALSE');
        if (!columnNames.includes('is_administrator')) await transaction.$executeRawUnsafe('ALTER TABLE users ADD COLUMN is_administrator BOOLEAN NOT NULL DEFAULT FALSE');
        if (!columnNames.includes('must_reset_password')) await transaction.$executeRawUnsafe('ALTER TABLE users ADD COLUMN must_reset_password BOOLEAN NOT NULL DEFAULT FALSE');
        const tables = await transaction.$queryRawUnsafe("SELECT TABLE_NAME FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'sessions'");
        if (tables.length === 0) {
          await transaction.$executeRawUnsafe('CREATE TABLE sessions (id VARCHAR(255) NOT NULL PRIMARY KEY, user_id INTEGER NOT NULL, expires_at DATETIME(3) NOT NULL, created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), updated_at DATETIME(3) NOT NULL, CONSTRAINT sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE)');
          await transaction.$executeRawUnsafe('CREATE INDEX sessions_user_id_idx ON sessions(user_id)');
        }
        return;
      }

      const columns = await transaction.$queryRawUnsafe('PRAGMA table_info(users)');
      const columnNames = columns.map((column) => column.name);
      if (!columnNames.includes('can_write')) await transaction.$executeRawUnsafe('ALTER TABLE users ADD COLUMN can_write BOOLEAN NOT NULL DEFAULT 0');
      if (!columnNames.includes('is_administrator')) await transaction.$executeRawUnsafe('ALTER TABLE users ADD COLUMN is_administrator BOOLEAN NOT NULL DEFAULT 0');
      if (!columnNames.includes('must_reset_password')) await transaction.$executeRawUnsafe('ALTER TABLE users ADD COLUMN must_reset_password BOOLEAN NOT NULL DEFAULT 0');
      const tables = await transaction.$queryRawUnsafe("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'sessions'");
      if (tables.length === 0) {
        await transaction.$executeRawUnsafe('CREATE TABLE sessions (id TEXT NOT NULL PRIMARY KEY, user_id INTEGER NOT NULL, expires_at DATETIME NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at DATETIME NOT NULL, CONSTRAINT sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE)');
        await transaction.$executeRawUnsafe('CREATE INDEX sessions_user_id_idx ON sessions(user_id)');
      }
    }
  },
  {
    version: '1.2.0',
    up: async (transaction) => {
      const provider = process.env.DATABASE_PROVIDER || 'sqlite';
      if (provider === 'mysql') {
        const columns = await transaction.$queryRawUnsafe("SELECT COLUMN_NAME FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'characters'");
        const columnNames = columns.map((column) => column.COLUMN_NAME);
        if (!columnNames.includes('affiliation')) {
          await transaction.$executeRawUnsafe('ALTER TABLE characters ADD COLUMN affiliation INTEGER NULL');
        }
        return;
      }

      const columns = await transaction.$queryRawUnsafe('PRAGMA table_info(characters)');
      const columnNames = columns.map((column) => column.name);
      if (!columnNames.includes('affiliation')) {
        await transaction.$executeRawUnsafe('ALTER TABLE characters ADD COLUMN affiliation INTEGER');
      }
    }
  },
  {
    version: '1.3.0',
    up: async (transaction) => {
      const provider = process.env.DATABASE_PROVIDER || 'sqlite';
      if (provider === 'mysql') {
        const tables = await transaction.$queryRawUnsafe("SELECT TABLE_NAME FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name IN ('characternotes', 'locationnotes')");
        const existingTables = new Set(tables.map((table) => table.TABLE_NAME));

        if (!existingTables.has('characternotes')) {
          await transaction.$executeRawUnsafe('CREATE TABLE characternotes (id INTEGER NOT NULL AUTO_INCREMENT PRIMARY KEY, character_id INTEGER NULL, note TEXT NULL)');
        }

        if (!existingTables.has('locationnotes')) {
          await transaction.$executeRawUnsafe('CREATE TABLE locationnotes (id INTEGER NOT NULL AUTO_INCREMENT PRIMARY KEY, location_id INTEGER NULL, note TEXT NULL)');
        }
        return;
      }

      const tables = await transaction.$queryRawUnsafe("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('characternotes', 'locationnotes')");
      const existingTables = new Set(tables.map((table) => table.name));

      if (!existingTables.has('characternotes')) {
        await transaction.$executeRawUnsafe('CREATE TABLE characternotes (id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT, character_id INTEGER, note TEXT)');
      }

      if (!existingTables.has('locationnotes')) {
        await transaction.$executeRawUnsafe('CREATE TABLE locationnotes (id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT, location_id INTEGER, note TEXT)');
      }
    }
  },
  {
    version: '1.4.0',
    up: async (transaction) => {
      const provider = process.env.DATABASE_PROVIDER || 'sqlite';
      if (provider === 'mysql') {
        const tables = await transaction.$queryRawUnsafe("SELECT TABLE_NAME FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'sessionnotes'");
        if (!tables.length) {
          await transaction.$executeRawUnsafe('CREATE TABLE sessionnotes (id INTEGER NOT NULL AUTO_INCREMENT PRIMARY KEY, created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), notes LONGTEXT NULL)');
        }
        return;
      }

      const tables = await transaction.$queryRawUnsafe("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'sessionnotes'");
      if (!tables.length) {
        await transaction.$executeRawUnsafe('CREATE TABLE sessionnotes (id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, notes TEXT)');
      }
    }
  },
  {
    version: '1.5.0',
    up: async (transaction) => {
      const provider = process.env.DATABASE_PROVIDER || 'sqlite';
      if (provider === 'mysql') {
        const columns = await transaction.$queryRawUnsafe("SELECT COLUMN_NAME FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'characterdetails'");
        const columnNames = columns.map((column) => column.COLUMN_NAME);
        if (!columnNames.includes('sponsor')) {
          await transaction.$executeRawUnsafe('ALTER TABLE characterdetails ADD COLUMN sponsor INTEGER NULL');
        }
        return;
      }

      const columns = await transaction.$queryRawUnsafe('PRAGMA table_info(characterdetails)');
      const columnNames = columns.map((column) => column.name);
      if (!columnNames.includes('sponsor')) {
        await transaction.$executeRawUnsafe('ALTER TABLE characterdetails ADD COLUMN sponsor INTEGER');
      }
    }
  },
  {
    version: '1.6.0',
    up: async (transaction) => {
      const provider = process.env.DATABASE_PROVIDER || 'sqlite';
      if (provider === 'mysql') {
        const tables = await transaction.$queryRawUnsafe("SELECT TABLE_NAME FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'entityimages'");
        if (!tables.length) {
          await transaction.$executeRawUnsafe('CREATE TABLE entityimages (id INTEGER NOT NULL AUTO_INCREMENT PRIMARY KEY, location_id INTEGER NULL UNIQUE, character_id INTEGER NULL UNIQUE, content_type VARCHAR(100) NOT NULL, data LONGBLOB NOT NULL, CONSTRAINT entityimages_location_id_fkey FOREIGN KEY (location_id) REFERENCES locations(id) ON DELETE CASCADE ON UPDATE CASCADE, CONSTRAINT entityimages_character_id_fkey FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE ON UPDATE CASCADE)');
        }
        return;
      }

      const tables = await transaction.$queryRawUnsafe("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'entityimages'");
      if (!tables.length) {
        await transaction.$executeRawUnsafe('CREATE TABLE entityimages (id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT, location_id INTEGER UNIQUE, character_id INTEGER UNIQUE, content_type TEXT NOT NULL, data BLOB NOT NULL, CONSTRAINT entityimages_location_id_fkey FOREIGN KEY (location_id) REFERENCES locations(id) ON DELETE CASCADE ON UPDATE CASCADE, CONSTRAINT entityimages_character_id_fkey FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE ON UPDATE CASCADE)');
      }
    }
  },
  {
    version: '1.7.0',
    up: async (transaction) => {
      const provider = process.env.DATABASE_PROVIDER || 'sqlite';
      const definitions = [
        ['sessionnote_locations', 'location_id', 'locations'],
        ['sessionnote_characters', 'character_id', 'characters']
      ];
      for (const [table, entityColumn, entityTable] of definitions) {
        const existing = provider === 'mysql'
          ? await transaction.$queryRawUnsafe('SELECT TABLE_NAME FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?', table)
          : await transaction.$queryRawUnsafe("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?", table);
        if (!existing.length) {
          await transaction.$executeRawUnsafe(`CREATE TABLE ${table} (session_note_id INTEGER NOT NULL, ${entityColumn} INTEGER NOT NULL, PRIMARY KEY (session_note_id, ${entityColumn}), FOREIGN KEY (session_note_id) REFERENCES sessionnotes(id) ON DELETE CASCADE ON UPDATE CASCADE, FOREIGN KEY (${entityColumn}) REFERENCES ${entityTable}(id) ON DELETE CASCADE ON UPDATE CASCADE)`);
        }
      }
    }
  }
];

function compareVersions(left, right) {
  const leftParts = left.split('.').map(Number);
  const rightParts = right.split('.').map(Number);

  for (let index = 0; index < Math.max(leftParts.length, rightParts.length); index += 1) {
    const leftPart = leftParts[index] || 0;
    const rightPart = rightParts[index] || 0;

    if (leftPart !== rightPart) {
      return leftPart - rightPart;
    }
  }

  return 0;
}

async function main() {
  const setting = await prisma.applicationSetting.findUnique({
    where: { settingName: 'dbversion' }
  });
  const storedVersion = setting?.settingValue || '0.0.0';

  if (compareVersions(storedVersion, currentDatabaseVersion) > 0) {
    throw new Error(`Database version ${storedVersion} is newer than application version ${currentDatabaseVersion}.`);
  }

  const pendingMigrations = migrations
    .filter((migration) => compareVersions(migration.version, storedVersion) > 0)
    .filter((migration) => compareVersions(migration.version, currentDatabaseVersion) <= 0)
    .sort((left, right) => compareVersions(left.version, right.version));

  for (const migration of pendingMigrations) {
    await prisma.$transaction(async (transaction) => {
      await migration.up(transaction);
      await transaction.applicationSetting.update({
        where: { settingName: 'dbversion' },
        data: { settingValue: migration.version }
      });
    });

    console.log(`Applied database migration ${migration.version}`);
  }
}

main()
  .catch((error) => {
    console.error('Database migration failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
