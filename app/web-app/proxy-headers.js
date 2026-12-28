const net = require('net');
const parseForwarded = require('forwarded-parse');

function forwardedAddress(value) {
    if (!value) return 'unknown';
    const bracketed = /^\[([^\]]+)\](?::\d+)?$/.exec(value);
    if (bracketed && net.isIP(bracketed[1]) === 6) return bracketed[1];
    const ipv4 = /^(\d+\.\d+\.\d+\.\d+)(?::\d+)?$/.exec(value);
    if (ipv4 && net.isIP(ipv4[1]) === 4) return ipv4[1];
    return 'unknown';
}

function acceptForwardedHeader(req, res, next) {
    const header = req.headers.forwarded;
    const trust = req.app.get('trust proxy fn');
    if (!header || !trust(req.socket.remoteAddress, 0) || req.headers['x-forwarded-for'] || req.headers['x-forwarded-proto'] || req.headers['x-forwarded-host']) {
        return next();
    }

    let entries;
    try {
        entries = parseForwarded(header);
    } catch (error) {
        return res.status(400).json({ error: 'Invalid Forwarded header.' });
    }
    const addresses = entries.map((entry) => forwardedAddress(entry.for));
    let peer = req.socket.remoteAddress;
    let selected = entries.length - 1;
    for (let index = entries.length - 1, hop = 0; index >= 0 && trust(peer, hop); index -= 1, hop += 1) {
        selected = index;
        peer = addresses[index];
    }
    const entry = entries[selected];
    req.headers['x-forwarded-for'] = addresses.join(', ');
    if (entry.proto && /^https?$/i.test(entry.proto)) req.headers['x-forwarded-proto'] = entry.proto.toLowerCase();
    if (entry.host && !/[\s,]/.test(entry.host)) req.headers['x-forwarded-host'] = entry.host;
    return next();
}

module.exports = { acceptForwardedHeader };
