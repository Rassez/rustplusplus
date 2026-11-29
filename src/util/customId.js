/*
    Discord limits customId to 100 chars. Relay server ids ('relay-<uuid>', 42 chars) push
    ids like 'StorageMonitorToolCupboardEveryone{...}' over it, so the uuid is stored as
    22 chars of base64url in the customId and restored before the handlers read it.
*/

const RELAY_UUID = /relay-([0-9a-f]{8})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{12})/g;
const COMPACT = /r~([A-Za-z0-9_-]{22})/g;

function compact(customId) {
    return customId.replace(RELAY_UUID, (...m) =>
        'r~' + Buffer.from(m.slice(1, 6).join(''), 'hex').toString('base64url'));
}

function expand(customId) {
    return customId.replace(COMPACT, (_, b64) => {
        const h = Buffer.from(b64, 'base64url').toString('hex');
        return `relay-${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
    });
}

module.exports = { compact, expand };
