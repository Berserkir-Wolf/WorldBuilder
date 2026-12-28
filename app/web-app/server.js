const express = require('express');

if (!process.env.DATABASE_URL && (process.env.DATABASE_PROVIDER || 'sqlite') === 'sqlite') {
    process.env.DATABASE_URL = 'file:/app/data/worldbuilder.db';
}

const { PrismaClient } = require('@prisma/client');
const session = require('express-session');
const swaggerUi = require('swagger-ui-express');
const fs = require('fs');
const path = require('path');
const net = require('net');
const { createOpenApiDocument } = require('./openapi');
const { hashPassword, verifyPassword, publicUser } = require('./auth');
const { acceptForwardedHeader } = require('./proxy-headers');
const PrismaSessionStore = require('./session-store');
const applicationVersion = require('./package.json').version;

const app = express();
const port = process.env.PORT || 3000;
const envBaseUrl = process.env.BASE_URL;
const baseUrlLockedByEnvironment = envBaseUrl !== undefined && String(envBaseUrl).trim() !== '';
const envTrustedProxies = process.env.TRUSTED_PROXIES;
const trustedProxiesLockedByEnvironment = envTrustedProxies !== undefined && envTrustedProxies.trim() !== '';
const prisma = new PrismaClient();

function getBasePath(baseUrl) {
    const value = baseUrl.trim();

    if (!value || value === '/') {
        return '';
    }

    if (/^[a-z][a-z\d+.-]*:\/\//i.test(value)) {
        return new URL(value).pathname.replace(/\/$/, '');
    }

    const path = value.startsWith('/') ? value : `/${value}`;
    return path.replace(/\/$/, '');
}

const publicDirectory = path.join(__dirname, 'client', 'public');
const dataDirectory = process.env.DATA_DIRECTORY
    || (process.env.UPLOAD_FOLDER ? path.dirname(process.env.UPLOAD_FOLDER) : null)
    || (process.env.DATABASE_URL?.startsWith('file:') ? path.dirname(process.env.DATABASE_URL.replace(/^file:/, '')) : null)
    || '/app/data';
const logsDirectory = path.join(dataDirectory, 'logs');
const errorLogPath = path.join(logsDirectory, 'errors.log');
const activityLogPath = path.join(logsDirectory, 'activity.log');
const logRotationIntervalMs = 24 * 60 * 60 * 1000;
const lastRotationByFile = {
    [errorLogPath]: Date.now(),
    [activityLogPath]: Date.now()
};
const apiRouter = express.Router();
const authRouter = express.Router();
const adminRouter = express.Router();
const proxyValidationApp = express();
let basePath = '';

function normalizeBaseUrlValue(value) {
    const normalizedPath = getBasePath(String(value || '/'));
    return normalizedPath || '/';
}

async function resolveBasePath() {
    if (baseUrlLockedByEnvironment) {
        return getBasePath(normalizeBaseUrlValue(envBaseUrl));
    }

    const baseUrlSetting = await prisma.applicationSetting.findUnique({ where: { settingName: 'baseurl' } });
    return getBasePath(baseUrlSetting?.settingValue || '/');
}

function parseTrustedProxies(value) {
    if (typeof value !== 'string' || value.length > 255) {
        throw new Error('Trusted proxies must be a comma-separated list of IP addresses or CIDR ranges (maximum 255 characters).');
    }
    if (!value.trim()) return [];
    const proxies = value.split(',').map((entry) => {
        const address = entry.trim();
        const parts = address.split('/');
        const version = net.isIP(parts[0]);
        const maxBits = version === 4 ? 32 : 128;
        if (!version || parts.length > 2 || (parts.length === 2 && (!/^\d+$/.test(parts[1]) || Number(parts[1]) < 1 || Number(parts[1]) > maxBits))) {
            throw new Error(`Invalid trusted proxy address or CIDR range: ${address || '(empty)'}`);
        }
        return address;
    });
    try {
        proxyValidationApp.set('trust proxy', proxies);
    } catch (error) {
        throw new Error(`Invalid trusted proxy configuration: ${error.message}`);
    }
    return proxies;
}

async function resolveTrustedProxies() {
    const setting = await prisma.applicationSetting.findUnique({ where: { settingName: 'trustedproxies' } });
    return parseTrustedProxies(trustedProxiesLockedByEnvironment ? envTrustedProxies : (setting?.settingValue || ''));
}

function formatDateStamp(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}${month}${day}`;
}

function rotateLogIfNeeded(logPath, now = Date.now()) {
    const lastRotationAt = lastRotationByFile[logPath] || 0;
    if (now - lastRotationAt < logRotationIntervalMs) {
        return;
    }

    lastRotationByFile[logPath] = now;

    try {
        if (!fs.existsSync(logPath)) {
            return;
        }

        const stats = fs.statSync(logPath);
        const dateStamp = formatDateStamp(stats.mtime);
        const parsed = path.parse(logPath);
        let rotatedPath = path.join(logsDirectory, `${parsed.name}-${dateStamp}${parsed.ext}`);
        let suffix = 1;

        while (fs.existsSync(rotatedPath)) {
            rotatedPath = path.join(logsDirectory, `${parsed.name}-${dateStamp}-${suffix}${parsed.ext}`);
            suffix += 1;
        }

        fs.renameSync(logPath, rotatedPath);
    } catch (error) {
        console.error('Unable to rotate log file.', error);
    }
}

function logError(message, error) {
    rotateLogIfNeeded(errorLogPath);

    const timestamp = new Date().toISOString();
    const errorMessage = error instanceof Error
        ? `${error.stack || error.message}`
        : `${JSON.stringify(error)}`;
    const line = `[${timestamp}] ${message}${errorMessage ? `\n${errorMessage}` : ''}\n`;

    console.error(message, error);

    try {
        fs.mkdirSync(logsDirectory, { recursive: true });
        fs.appendFileSync(errorLogPath, line, 'utf8');
    } catch (fileError) {
        console.error('Unable to write to error log file.', fileError);
    }
}

function logActivity(message) {
    rotateLogIfNeeded(activityLogPath);

    const timestamp = new Date().toISOString();
    const line = `[${timestamp}] ${message}`;

    console.log(line);

    try {
        fs.mkdirSync(logsDirectory, { recursive: true });
        fs.appendFileSync(activityLogPath, `${line}\n`, 'utf8');
    } catch (fileError) {
        console.error('Unable to write to activity log file.', fileError);
    }
}

function getRequestIp(req) {
    return req.ip || req.socket?.remoteAddress || 'unknown';
}

function getUserLabel(user) {
    return user?.username || user?.email || `user#${user?.id ?? 'unknown'}`;
}

setInterval(() => {
    rotateLogIfNeeded(errorLogPath);
    rotateLogIfNeeded(activityLogPath);
}, logRotationIntervalMs).unref();

app.use(acceptForwardedHeader);
app.use(express.json());
app.use(session({
    name: 'worldbuilder.session',
    secret: process.env.SESSION_SECRET || 'development-only-change-me',
    store: new PrismaSessionStore(prisma),
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production' ? 'auto' : false,
        maxAge: 1000 * 60 * 60 * 24 * 7
    }
}));

app.use((req, res, next) => {
    if (process.env.NODE_ENV === 'production' && req.session) {
        req.session.cookie.secure = req.secure;
    }
    next();
});

app.use((req, res, next) => {
    res.on('finish', () => {
        if (res.statusCode >= 400) {
            logActivity(`http_error ${res.statusCode} ${req.method} ${req.originalUrl} from ${getRequestIp(req)}`);
        }
    });
    next();
});

if (process.env.NODE_ENV === 'production' && !process.env.SESSION_SECRET) {
    console.warn('SESSION_SECRET is not set; configure it before using authentication in production.');
}

async function requireAuth(req, res, next) {
    if (!req.session?.userId) {
        return res.status(401).json({ error: 'Authentication required.' });
    }
    req.user = await prisma.user.findUnique({ where: { id: req.session.userId } });
    if (!req.user) {
        return req.session.destroy(() => res.status(401).json({ error: 'Authentication required.' }));
    }
    if (req.user.mustResetPassword) {
        return res.status(403).json({ error: 'Password reset required.' });
    }
    return next();
}

function requireWrite(req, res, next) {
    return req.user?.canWrite
        ? next()
        : res.status(403).json({ error: 'Write access required.' });
}

function requireAdministrator(req, res, next) {
    return req.user?.isAdministrator
        ? next()
        : res.status(403).json({ error: 'Administrator access required.' });
}

function requireResourceWriteAccess(req, res, next) {
    if (req.params.resource === 'applicationsettings' || req.params.resource === 'users') {
        return requireAdministrator(req, res, next);
    }

    return requireWrite(req, res, next);
}

function requireResourceReadAccess(req, res, next) {
    if (req.params.resource === 'applicationsettings' || req.params.resource === 'users') {
        return requireAdministrator(req, res, next);
    }

    return next();
}

authRouter.post('/login', async (req, res) => {
    const identifier = String(req.body.identifier || '').trim();
    const password = String(req.body.password || '');

    if (!identifier || !password) {
        return res.status(400).json({ error: 'Identifier and password are required.' });
    }

    try {
        const user = await prisma.user.findFirst({
            where: {
                OR: [
                    { email: identifier },
                    { username: identifier }
                ]
            }
        });

        const verification = await verifyPassword(password, user?.password);

        if (!user || !verification.valid) {
            logActivity(`user ${identifier} failed to log in from ${getRequestIp(req)}`);
            return res.status(401).json({ error: 'Invalid credentials.' });
        }

        if (verification.needsUpgrade) {
            await prisma.user.update({
                where: { id: user.id },
                data: { password: await hashPassword(password) }
            });
        }

        req.session.userId = user.id;
        logActivity(`user ${getUserLabel(user)} logged in successfully from ${getRequestIp(req)}`);
        return res.json({ user: publicUser(user) });
    } catch (error) {
        logError('Authentication failed.', error);
        return res.status(500).json({ error: 'Authentication failed.' });
    }
});

authRouter.get('/appname', async (req, res) => {
    const setting = await prisma.applicationSetting.findUnique({ where: { settingName: 'appname' } });
    return res.json({ appName: setting?.settingValue || 'WorldBuilder' });
});

adminRouter.use(requireAuth, requireAdministrator);
adminRouter.get('/users', async (req, res) => {
    const users = await prisma.user.findMany({ orderBy: { id: 'asc' } });
    return res.json(users.map(publicUser));
});

adminRouter.post('/users', async (req, res) => {
    const { name, email, username, password } = req.body;
    if (!name || !email || !password) {
        return res.status(400).json({ error: 'Name, email, and password are required.' });
    }

    try {
        const user = await prisma.user.create({
            data: {
                name,
                email,
                username: username || null,
                password: await hashPassword(password),
                canWrite: Boolean(req.body.canWrite),
                isAdministrator: Boolean(req.body.isAdministrator),
                mustResetPassword: Boolean(req.body.mustResetPassword)
            }
        });
        logActivity(`user ${getUserLabel(user)} created by ${getUserLabel(req.user)}`);
        return res.status(201).json(publicUser(user));
    } catch (error) {
        logError('User creation failed.', error);
        return res.status(400).json({ error: error.message });
    }
});

adminRouter.put('/users/:id', async (req, res) => {
    const data = {};
    ['name', 'email', 'username', 'canWrite', 'isAdministrator', 'mustResetPassword'].forEach((field) => {
        if (Object.prototype.hasOwnProperty.call(req.body, field)) data[field] = req.body[field];
    });
    if (req.body.password) data.password = await hashPassword(req.body.password);

    try {
        const user = await prisma.user.update({ where: { id: getRecordId(req.params.id) }, data });
        logActivity(`user ${getUserLabel(user)} modified by ${getUserLabel(req.user)}`);
        return res.json(publicUser(user));
    } catch (error) {
        logError('User update failed.', error);
        return res.status(400).json({ error: error.message });
    }
});

adminRouter.delete('/users/:id', async (req, res) => {
    const id = getRecordId(req.params.id);
    if (id === req.user.id) return res.status(400).json({ error: 'You cannot delete your own account.' });
    await prisma.user.delete({ where: { id } });
    logActivity(`user user#${id} deleted by ${getUserLabel(req.user)}`);
    return res.status(204).send();
});

adminRouter.get('/settings/appname', async (req, res) => {
    const setting = await prisma.applicationSetting.findUnique({ where: { settingName: 'appname' } });
    return res.json({ appName: setting?.settingValue || 'WorldBuilder' });
});

adminRouter.put('/settings/appname', async (req, res) => {
    const appName = String(req.body.appName || '').trim();
    if (!appName) return res.status(400).json({ error: 'App name is required.' });
    const setting = await prisma.applicationSetting.upsert({
        where: { settingName: 'appname' },
        update: { settingValue: appName },
        create: { settingName: 'appname', settingValue: appName }
    });
    return res.json({ appName: setting.settingValue });
});

adminRouter.get('/settings/baseurl', async (req, res) => {
    const setting = await prisma.applicationSetting.findUnique({ where: { settingName: 'baseurl' } });
    const configuredBaseUrl = baseUrlLockedByEnvironment ? normalizeBaseUrlValue(envBaseUrl) : (setting?.settingValue || '/');
    return res.json({
        baseUrl: configuredBaseUrl,
        locked: baseUrlLockedByEnvironment,
        source: baseUrlLockedByEnvironment ? 'environment' : 'database'
    });
});

adminRouter.put('/settings/baseurl', async (req, res) => {
    if (baseUrlLockedByEnvironment) {
        return res.status(403).json({ error: 'Base URL is managed by BASE_URL environment variable.' });
    }

    if (typeof req.body.baseUrl !== 'string' || !req.body.baseUrl.trim() || req.body.baseUrl.length > 255) {
        return res.status(400).json({ error: 'Base URL must be a non-empty path or URL of at most 255 characters.' });
    }
    let baseUrl;
    try {
        baseUrl = normalizeBaseUrlValue(req.body.baseUrl);
    } catch (error) {
        return res.status(400).json({ error: 'Invalid base URL.' });
    }
    if (!baseUrl.startsWith('/') || baseUrl.startsWith('//') || /[?#\s]/.test(baseUrl)) {
        return res.status(400).json({ error: 'Base URL must contain a valid path without a query or fragment.' });
    }
    const setting = await prisma.applicationSetting.upsert({
        where: { settingName: 'baseurl' },
        update: { settingValue: baseUrl },
        create: { settingName: 'baseurl', settingValue: baseUrl }
    });

    logActivity(`application setting baseurl updated to ${setting.settingValue} by ${getUserLabel(req.user)}`);
    return res.json({
        baseUrl: setting.settingValue,
        locked: false,
        source: 'database',
        requiresRestart: true
    });
});

adminRouter.get('/settings/trusted-proxies', async (req, res) => {
    try {
        const proxies = await resolveTrustedProxies();
        return res.json({ trustedProxies: proxies.join(', '), locked: trustedProxiesLockedByEnvironment, source: trustedProxiesLockedByEnvironment ? 'environment' : 'database' });
    } catch (error) {
        logError('Unable to load trusted proxies.', error);
        return res.status(500).json({ error: 'Unable to load trusted proxies.' });
    }
});

adminRouter.put('/settings/trusted-proxies', async (req, res) => {
    if (trustedProxiesLockedByEnvironment) {
        return res.status(403).json({ error: 'Trusted proxies are managed by TRUSTED_PROXIES environment variable.' });
    }
    let proxies;
    try {
        proxies = parseTrustedProxies(req.body.trustedProxies);
    } catch (error) {
        return res.status(400).json({ error: error.message });
    }
    try {
        const value = proxies.join(',');
        await prisma.applicationSetting.upsert({
            where: { settingName: 'trustedproxies' },
            update: { settingValue: value },
            create: { settingName: 'trustedproxies', settingValue: value }
        });
        app.set('trust proxy', proxies);
        logActivity(`trusted proxies updated by ${getUserLabel(req.user)}`);
        return res.json({ trustedProxies: proxies.join(', '), locked: false, source: 'database' });
    } catch (error) {
        logError('Unable to save trusted proxies.', error);
        return res.status(500).json({ error: 'Unable to save trusted proxies.' });
    }
});

adminRouter.get('/settings/versions', async (req, res) => {
    const [appVersionSetting, dbVersionSetting] = await Promise.all([
        prisma.applicationSetting.findUnique({ where: { settingName: 'appversion' } }),
        prisma.applicationSetting.findUnique({ where: { settingName: 'dbversion' } })
    ]);

    return res.json({
        appVersion: appVersionSetting?.settingValue || applicationVersion,
        dbVersion: dbVersionSetting?.settingValue || null
    });
});

authRouter.get('/me', async (req, res) => {
    if (!req.session?.userId) {
        return res.status(401).json({ error: 'Authentication required.' });
    }

    const user = await prisma.user.findUnique({ where: { id: req.session.userId } });
    if (!user) {
        req.session.destroy(() => {});
        return res.status(401).json({ error: 'Authentication required.' });
    }

    return res.json({ user: publicUser(user) });
});

authRouter.post('/logout', (req, res) => {
    return req.session.destroy(() => res.status(204).send());
});

authRouter.post('/reset-password', async (req, res) => {
    if (!req.session?.userId) {
        return res.status(401).json({ error: 'Authentication required.' });
    }
    const currentPassword = String(req.body.currentPassword || '');
    const password = String(req.body.password || '');
    if (!currentPassword) {
        return res.status(400).json({ error: 'Current password is required.' });
    }
    if (password.length < 8) {
        return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    }
    const user = await prisma.user.findUnique({ where: { id: req.session.userId } });
    if (!user) {
        req.session.destroy(() => {});
        return res.status(401).json({ error: 'Authentication required.' });
    }
    const verification = await verifyPassword(currentPassword, user.password);
    if (!verification.valid) {
        return res.status(400).json({ error: 'Current password is incorrect.' });
    }
    await prisma.user.update({
        where: { id: req.session.userId },
        data: { password: await hashPassword(password), mustResetPassword: false }
    });
    logActivity(`user ${getUserLabel(user)} password changed from ${getRequestIp(req)}`);
    return res.status(204).send();
});

const characterTypes = ['Player Character', 'DM Character', 'NPC', 'Guild', 'Military', 'Business', 'Church/Religion', 'Deity', 'Demon', 'Sponsor', 'Misc'];

const resources = {
    users: {
        delegate: 'user',
        fields: {
            name: 'string',
            email: 'string',
            username: 'string',
            password: 'string'
        }
    },
    applicationsettings: {
        delegate: 'applicationSetting',
        fields: {
            settingName: 'string',
            settingValue: 'string'
        }
    },
    locations: {
        delegate: 'location',
        fields: {
            name: 'string',
            description: 'string',
            parentLocation: 'number'
        }
    },
    characters: {
        delegate: 'character',
        fields: {
            name: 'string',
            type: 'string',
            role: 'string',
            location: 'number',
            affiliation: 'number'
        }
    },
    characterdetails: {
        delegate: 'characterDetail',
        fields: {
            characterId: 'number',
            charisma: 'number',
            intelligence: 'number',
            wisdom: 'number',
            dexterity: 'number',
            constitution: 'number',
            strength: 'number',
            race: 'string',
            characterClass: 'string',
            level: 'number',
            alignment: 'string',
            sponsor: 'number'
        }
    },
    reputation: {
        delegate: 'reputation',
        fields: {
            characterId: 'number',
            targetId: 'number',
            adjustment: 'number',
            note: 'string'
        }
    },
    characternotes: {
        delegate: 'characterNote',
        fields: {
            characterId: 'number',
            note: 'string'
        }
    },
    locationnotes: {
        delegate: 'locationNote',
        fields: {
            locationId: 'number',
            note: 'string'
        }
    },
    sessionnotes: {
        delegate: 'sessionNote',
        fields: {
            notes: 'string'
        }
    }
};

function getResource(resourceName) {
    return resources[resourceName];
}

function getRecordId(value) {
    const id = Number(value);
    if (!Number.isInteger(id)) {
        throw new Error('Record id must be an integer.');
    }
    return id;
}

async function getPayload(resource, body) {
    const payload = Object.fromEntries(
        Object.entries(resource.fields)
            .filter(([field]) => Object.prototype.hasOwnProperty.call(body, field))
            .map(([field, type]) => {
                const value = body[field];
                if (value === '' || value === undefined) {
                    return [field, null];
                }
                if (type === 'number') {
                    const number = Number(value);
                    if (!Number.isFinite(number)) {
                        throw new Error(`${field} must be a number.`);
                    }
                    return [field, number];
                }
                return [field, value];
            })
    );

    if (resource.delegate === 'user' && Object.prototype.hasOwnProperty.call(payload, 'password') && payload.password) {
        payload.password = await hashPassword(payload.password);
    }

    if (resource.delegate === 'character' && Object.prototype.hasOwnProperty.call(payload, 'type') && payload.type !== null) {
        if (!characterTypes.includes(payload.type)) {
            throw new Error(`type must be one of: ${characterTypes.join(', ')}.`);
        }
    }

    return payload;
}

const sessionNoteInclude = {
    locations: { select: { locationId: true } },
    characters: { select: { characterId: true } }
};

function sessionNoteOptions(resource) {
    return resource.delegate === 'sessionNote' ? { include: sessionNoteInclude } : {};
}

function sessionNoteAssociations(body, isUpdate) {
    const result = {};
    for (const [field, relation, idField] of [
        ['locationIds', 'locations', 'locationId'],
        ['characterIds', 'characters', 'characterId']
    ]) {
        if (!Object.prototype.hasOwnProperty.call(body, field)) continue;
        if (!Array.isArray(body[field]) || body[field].some((id) => !Number.isInteger(id) || id < 1)) {
            throw new Error(`${field} must be an array of positive integer IDs.`);
        }
        const ids = [...new Set(body[field])];
        result[relation] = {
            ...(isUpdate ? { deleteMany: {} } : {}),
            create: ids.map((id) => ({ [idField]: id }))
        };
    }
    return result;
}

function serializeRecord(resource, record) {
    if (resource.delegate === 'user') return publicUser(record);
    if (resource.delegate === 'sessionNote') {
        const { locations, characters, ...note } = record;
        return {
            ...note,
            locationIds: locations.map((entry) => entry.locationId),
            characterIds: characters.map((entry) => entry.characterId)
        };
    }
    return record;
}

apiRouter.use(requireAuth);

const acceptedImageTypes = new Set(['image/jpeg', 'image/png']);
const maxImageBytes = 25 * 1024 * 1024;
const imageEntityFields = { locations: 'locationId', characters: 'characterId' };

function getImageEntityField(resourceName) {
    return imageEntityFields[resourceName];
}

function validateImageDimensions(data, contentType) {
    if (contentType === 'image/png') {
        const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
        if (data.length < 24 || !data.subarray(0, 8).equals(signature) || data.toString('ascii', 12, 16) !== 'IHDR') return null;
        return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
    }

    if (contentType !== 'image/jpeg' || data.length < 4 || data[0] !== 0xff || data[1] !== 0xd8) return null;

    const frameMarkers = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
    let position = 2;
    while (position < data.length) {
        if (data[position] !== 0xff) return null;
        while (position < data.length && data[position] === 0xff) position += 1;
        const marker = data[position];
        position += 1;
        if (marker === 0xd9 || marker === 0xda) break;
        if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
        if (position + 2 > data.length) return null;

        const segmentLength = data.readUInt16BE(position);
        if (segmentLength < 2 || position + segmentLength > data.length) return null;
        if (frameMarkers.has(marker)) {
            if (segmentLength < 7) return null;
            return { height: data.readUInt16BE(position + 3), width: data.readUInt16BE(position + 5) };
        }
        position += segmentLength;
    }
    return null;
}

function parseImageUpload(req, res, next) {
    express.raw({ type: () => true, limit: maxImageBytes })(req, res, (error) => {
        if (!error) return next();
        if (error.type === 'entity.too.large') {
            return res.status(413).json({ error: 'Image must be 25 MiB or smaller.' });
        }
        logError('Image upload parsing failed.', error);
        return res.status(400).json({ error: 'Invalid image upload.' });
    });
}

function requireAcceptedImageType(req, res, next) {
    const contentType = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (!acceptedImageTypes.has(contentType)) {
        return res.status(415).json({ error: 'Only JPEG and PNG images are supported.' });
    }
    req.imageContentType = contentType;
    return next();
}

apiRouter.head('/:resource/:id/image', async (req, res) => {
    const field = getImageEntityField(req.params.resource);
    if (!field) return res.status(404).end();

    try {
        const image = await prisma.entityImage.findUnique({
            where: { [field]: getRecordId(req.params.id) },
            select: { id: true }
        });
        return image ? res.status(200).end() : res.status(404).end();
    } catch (error) {
        logError('Entity image lookup failed.', error);
        return res.status(500).end();
    }
});

apiRouter.get('/:resource/:id/image', async (req, res) => {
    const field = getImageEntityField(req.params.resource);
    if (!field) return res.status(404).json({ error: 'Unknown image resource.' });

    try {
        const image = await prisma.entityImage.findUnique({
            where: { [field]: getRecordId(req.params.id) },
            select: { contentType: true, data: true }
        });
        if (!image) return res.status(404).json({ error: 'Image not found.' });
        return res
            .set('Content-Type', image.contentType)
            .set('X-Content-Type-Options', 'nosniff')
            .set('Cache-Control', 'private, max-age=3600')
            .send(Buffer.from(image.data));
    } catch (error) {
        logError('Entity image read failed.', error);
        return res.status(500).json({ error: 'Unable to load image.' });
    }
});

apiRouter.put('/:resource/:id/image', requireResourceWriteAccess, requireAcceptedImageType, parseImageUpload, async (req, res) => {
    const field = getImageEntityField(req.params.resource);
    if (!field) return res.status(404).json({ error: 'Unknown image resource.' });
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        return res.status(400).json({ error: 'An image file is required.' });
    }

    const dimensions = validateImageDimensions(req.body, req.imageContentType);
    if (!dimensions || dimensions.width < 1 || dimensions.height < 1) {
        return res.status(400).json({ error: 'The uploaded file is not a valid JPEG or PNG image.' });
    }
    if (dimensions.width > 8000 || dimensions.height > 8000) {
        return res.status(400).json({ error: 'Image dimensions must not exceed 8000 by 8000 pixels.' });
    }

    try {
        const id = getRecordId(req.params.id);
        await prisma.entityImage.upsert({
            where: { [field]: id },
            create: { [field]: id, contentType: req.imageContentType, data: req.body },
            update: { contentType: req.imageContentType, data: req.body }
        });
        logActivity(`entity_image ${req.params.resource}#${id} uploaded by ${getUserLabel(req.user)}`);
        return res.status(204).send();
    } catch (error) {
        logError('Entity image upload failed.', error);
        return res.status(400).json({ error: 'Unable to save image. Confirm the selected entity exists.' });
    }
});

apiRouter.get('/:resource', requireResourceReadAccess, async (req, res) => {
    const resource = getResource(req.params.resource);
    if (!resource) {
        return res.status(404).json({ error: 'Unknown resource.' });
    }

    try {
        const records = await prisma[resource.delegate].findMany({ orderBy: { id: 'asc' }, ...sessionNoteOptions(resource) });
        return res.json(records.map((record) => serializeRecord(resource, record)));
    } catch (error) {
        logError('Database read failed.', error);
        return res.status(500).json({ error: 'Database error.' });
    }
});

apiRouter.post('/:resource', requireResourceWriteAccess, async (req, res) => {
    const resource = getResource(req.params.resource);
    if (!resource) {
        return res.status(404).json({ error: 'Unknown resource.' });
    }

    try {
        const payload = await getPayload(resource, req.body);
        if (resource.delegate === 'sessionNote') Object.assign(payload, sessionNoteAssociations(req.body, false));
        const record = await prisma[resource.delegate].create({ data: payload, ...sessionNoteOptions(resource) });
        logActivity(`database_entry ${resource.delegate}#${record.id} created by ${getUserLabel(req.user)}`);
        return res.status(201).json(serializeRecord(resource, record));
    } catch (error) {
        logError('Database create failed.', error);
        return res.status(400).json({ error: error.message });
    }
});

apiRouter.put('/:resource/:id', requireResourceWriteAccess, async (req, res) => {
    const resource = getResource(req.params.resource);
    if (!resource) {
        return res.status(404).json({ error: 'Unknown resource.' });
    }

    try {
        const payload = await getPayload(resource, req.body);
        if (resource.delegate === 'sessionNote') Object.assign(payload, sessionNoteAssociations(req.body, true));
        const record = await prisma[resource.delegate].update({
            where: { id: getRecordId(req.params.id) },
            data: payload,
            ...sessionNoteOptions(resource)
        });
        logActivity(`database_entry ${resource.delegate}#${record.id} modified by ${getUserLabel(req.user)}`);
        return res.json(serializeRecord(resource, record));
    } catch (error) {
        logError('Database update failed.', error);
        return res.status(400).json({ error: error.message });
    }
});

apiRouter.delete('/:resource/:id', requireResourceWriteAccess, async (req, res) => {
    const resource = getResource(req.params.resource);
    if (!resource) {
        return res.status(404).json({ error: 'Unknown resource.' });
    }

    try {
        const id = getRecordId(req.params.id);
        await prisma[resource.delegate].delete({ where: { id } });
        logActivity(`database_entry ${resource.delegate}#${id} deleted by ${getUserLabel(req.user)}`);
        return res.status(204).send();
    } catch (error) {
        logError('Database delete failed.', error);
        return res.status(400).json({ error: error.message });
    }
});

function mountApplicationRoutes(currentBasePath) {
    const openApiDocument = createOpenApiDocument(currentBasePath);
    const appRootPath = currentBasePath || '/';

    if (currentBasePath) {
        if (currentBasePath.startsWith('//')) throw new Error('Base URL path must not begin with two slashes.');
        app.get('/', (req, res) => {
            const queryIndex = req.originalUrl.indexOf('?');
            const query = queryIndex === -1 ? '' : req.originalUrl.slice(queryIndex);
            res.redirect(302, `${currentBasePath}/${query}`);
        });
    }

    app.use(`${currentBasePath}/api/auth`, authRouter);
    app.use(`${currentBasePath}/api/admin`, adminRouter);
    app.use(`${currentBasePath}/api`, apiRouter);
    app.get(`${currentBasePath}/api-docs/openapi.json`, (req, res) => {
        res.json(openApiDocument);
    });
    app.use(
        `${currentBasePath}/api-docs`,
        swaggerUi.serve,
        swaggerUi.setup(openApiDocument, {
            explorer: true,
            customSiteTitle: 'WorldBuilder API documentation'
        })
    );
    app.get(appRootPath, (req, res) => res.sendFile(path.join(publicDirectory, 'index.html')));
    app.get(`${currentBasePath}/character`, (req, res) => res.sendFile(path.join(publicDirectory, 'index.html')));
    app.get(`${currentBasePath}/location`, (req, res) => res.sendFile(path.join(publicDirectory, 'index.html')));
    app.get(`${currentBasePath}/sessions`, (req, res) => res.sendFile(path.join(publicDirectory, 'index.html')));
    app.get(`${currentBasePath}/view`, (req, res) => res.sendFile(path.join(publicDirectory, 'index.html')));
    app.get(`${currentBasePath}/view/:table`, (req, res) => res.sendFile(path.join(publicDirectory, 'index.html')));
    app.get(`${currentBasePath}/login`, (req, res) => res.sendFile(path.join(publicDirectory, 'index.html')));
    app.get(`${currentBasePath}/reset-password`, (req, res) => res.sendFile(path.join(publicDirectory, 'index.html')));
    app.get(`${currentBasePath}/edit/characters`, (req, res) => res.sendFile(path.join(publicDirectory, 'index.html')));
    app.get(`${currentBasePath}/edit/locations`, (req, res) => res.sendFile(path.join(publicDirectory, 'index.html')));
    app.get(`${currentBasePath}/edit/sessions`, (req, res) => res.sendFile(path.join(publicDirectory, 'index.html')));
    app.get(`${currentBasePath}/admin`, (req, res) => res.sendFile(path.join(publicDirectory, 'index.html')));
    app.get(`${currentBasePath}/settings`, (req, res) => res.sendFile(path.join(publicDirectory, 'index.html')));
    app.use(appRootPath, express.static(publicDirectory));
}

async function start() {
    await prisma.$connect();

    app.set('trust proxy', await resolveTrustedProxies());
    basePath = await resolveBasePath();
    mountApplicationRoutes(basePath);

    const server = app.listen(port, () => {
        console.log(`Web application running on port ${port}${basePath || '/'}`);
    });

    const shutdown = async () => {
        server.close(async () => {
            await prisma.$disconnect();
            process.exit(0);
        });
    };

    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
}

process.on('uncaughtException', (error) => {
    logError('Uncaught exception.', error);
});

process.on('unhandledRejection', (reason) => {
    logError('Unhandled rejection.', reason);
});

start().catch(async (error) => {
    logError('Unable to start the application.', error);
    await prisma.$disconnect();
    process.exit(1);
});
