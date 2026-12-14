/*
    Copyright (C) 2026

    This program is free software: you can redistribute it and/or modify
    it under the terms of the GNU General Public License as published by
    the Free Software Foundation, either version 3 of the License, or
    (at your option) any later version.

    This program is distributed in the hope that it will be useful,
    but WITHOUT ANY WARRANTY; without even the implied warranty of
    MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
    GNU General Public License for more details.

    You should have received a copy of the GNU General Public License
    along with this program.  If not, see <https://www.gnu.org/licenses/>.

    https://github.com/alexemanuelol/rustplusplus

*/

/*
    /credentials add: the command the credential extension copies carries the account token. The tests replace the
    Rust+ requests and the Discord side, so only the flow of the handler is checked.
*/

const Assert = require('node:assert');
const Test = require('node:test');

const Client = require('../src/structures/clientRegistry.js');
const Credentials = require('../src/commands/credentials.js');
const CredentialsLoginHandler = require('../src/handlers/credentialsLoginHandler.js');
const DiscordMessages = require('../src/discordTools/discordMessages.js');
const InstanceUtils = require('../src/util/instanceUtils.js');
const RustPlusHistory = require('../src/util/rustplusHistory.js');
const RustPlusLogin = require('../src/util/rustplusLogin.js');
const RustPlusSync = require('../src/util/rustplusSync.js');

const GUILD_ID = '1474484924093432003';
const USER_ID = '1474484924093432999';
const STEAM_ID = '76561198190865617';

/* A Rust+ account token: the payload carries the steam id and the expiry, the rest is not read by the bot. */
function makeToken(steamId, expSeconds) {
    const payload = Buffer.from(JSON.stringify({
        steamId: steamId, version: 1, iss: 1794336686, exp: expSeconds
    }), 'utf8').toString('base64');

    return `${payload}.signature`;
}

function fakeClient(t) {
    const replies = [];
    const instance = { activeServer: null, serverList: {} };

    const client = {
        intlGet: (guildId, key, variables = {}) => {
            const values = Object.keys(variables).map((name) => `${name}=${variables[name]}`);
            return values.length === 0 ? key : `${key}(${values.join(',')})`;
        },
        log: () => undefined,
        interactionEditReply: async (interaction, content) => {
            replies.push(content);
            return content;
        },
        getInstance: () => instance,
        setInstance: () => undefined,
        createRustplusInstance: () => undefined,
        rustplusInstances: {},
        rustplusReconnectTimers: {}
    };

    Client.client = client;
    t.after(() => {
        Client.client = null;
    });

    return { client, replies, instance };
}

function fakeInteraction() {
    return {
        guildId: GUILD_ID,
        user: { id: USER_ID },
        member: { user: { id: USER_ID } },
    };
}

/* Replaces the parts of the handler that talk to Steam, the Rust+ API and Discord. */
function stubDependencies(t, options = {}) {
    const calls = { storeAuth: [], fetchSyncData: [], sendServerMessage: [] };

    const original = {
        fetchSyncData: RustPlusLogin.fetchSyncData,
        storeAuth: RustPlusLogin.storeAuth,
        applySyncServers: RustPlusSync.applySyncServers,
        fetchHistory: RustPlusHistory.fetchHistory,
        applyPairingEntries: RustPlusHistory.applyPairingEntries,
        sendServerMessage: DiscordMessages.sendServerMessage,
    };

    RustPlusLogin.fetchSyncData = async (token) => {
        calls.fetchSyncData.push(token);
        if (options.fetchSyncDataError) throw new Error(options.fetchSyncDataError);
        return { servers: options.servers || [] };
    };
    RustPlusLogin.storeAuth = (steamId, token, servers, refreshToken, storeOptions = {}) => {
        calls.storeAuth.push({ steamId, token, servers, refreshToken, keepRefreshToken: storeOptions.keepRefreshToken });

    };

    RustPlusSync.applySyncServers = () => ({ servers: 1, created: 0, devices: 0, skipped: [] });
    RustPlusHistory.fetchHistory = async () => [];
    RustPlusHistory.applyPairingEntries = () => ({ devices: 0 });

    /* The login registers the Discord user in the credentials file of the guild. */
    original.readCredentialsFile = InstanceUtils.readCredentialsFile;
    original.writeCredentialsFile = InstanceUtils.writeCredentialsFile;
    InstanceUtils.readCredentialsFile = () => ({ hoster: null });
    InstanceUtils.writeCredentialsFile = () => undefined;
    DiscordMessages.sendServerMessage = async (guildId, serverId) => {
        calls.sendServerMessage.push(serverId);
    };

    t.after(() => {
        RustPlusLogin.fetchSyncData = original.fetchSyncData;
        RustPlusLogin.storeAuth = original.storeAuth;
        RustPlusSync.applySyncServers = original.applySyncServers;
        RustPlusHistory.fetchHistory = original.fetchHistory;
        RustPlusHistory.applyPairingEntries = original.applyPairingEntries;
        InstanceUtils.readCredentialsFile = original.readCredentialsFile;
        InstanceUtils.writeCredentialsFile = original.writeCredentialsFile;
        DiscordMessages.sendServerMessage = original.sendServerMessage;
    });

    return calls;
}

Test.describe('CredentialsLoginHandler.token', () => {
    Test.it('rejects a value that is not an account token', async (t) => {
        const { client, replies } = fakeClient(t);
        const calls = stubDependencies(t);

        await CredentialsLoginHandler.token(client, fakeInteraction(), 'not-a-token');

        Assert.strictEqual(replies.length, 1);
        Assert.ok(String(replies[0].embeds[0].toJSON().description).startsWith('credentialsLoginTokenInvalid'));
        Assert.deepStrictEqual(calls.storeAuth, []);
    });

    Test.it('rejects an expired token', async (t) => {
        const { client, replies } = fakeClient(t);
        const calls = stubDependencies(t);
        const expired = makeToken(STEAM_ID, Math.floor(Date.now() / 1000) - 60);

        await CredentialsLoginHandler.token(client, fakeInteraction(), expired);

        Assert.ok(String(replies[0].embeds[0].toJSON().description).startsWith('credentialsLoginTokenExpired'));
        Assert.deepStrictEqual(calls.storeAuth, []);
    });

    Test.it('rejects a token that Steam does not accept', async (t) => {
        const { client, replies } = fakeClient(t);
        stubDependencies(t, { fetchSyncDataError: 'HTTP 401' });

        await CredentialsLoginHandler.token(client, fakeInteraction(),
            makeToken(STEAM_ID, Math.floor(Date.now() / 1000) + 86400));

        Assert.ok(String(replies[0].embeds[0].toJSON().description).startsWith('credentialsLoginTokenRejected'));
    });

    Test.it('stores the token of a valid login', async (t) => {
        const { client, replies } = fakeClient(t);
        const token = makeToken(STEAM_ID, Math.floor(Date.now() / 1000) + 86400);
        const calls = stubDependencies(t, { servers: [{ id: 'abc', name: 'Test Server' }] });

        await CredentialsLoginHandler.token(client, fakeInteraction(), `  \`${token}\`  `);

        Assert.strictEqual(calls.storeAuth.length, 1);
        Assert.strictEqual(calls.storeAuth[0].steamId, STEAM_ID);
        Assert.strictEqual(calls.storeAuth[0].token, token);
        Assert.strictEqual(calls.storeAuth[0].refreshToken, null);
        Assert.deepStrictEqual(calls.fetchSyncData, [token]);

        const description = String(replies[0].embeds[0].toJSON().description);
        Assert.ok(description.startsWith('credentialsLoginSuccess'));
        Assert.ok(description.includes('credentialsLoginTokenHint'), 'a login without refresh token has to warn');
    });

    Test.it('drops the Steam refresh token of an older login', async (t) => {
        const { client, replies } = fakeClient(t);
        const token = makeToken(STEAM_ID, Math.floor(Date.now() / 1000) + 86400);
        const calls = stubDependencies(t);

        await CredentialsLoginHandler.token(client, fakeInteraction(), token);

        Assert.strictEqual(calls.storeAuth[0].keepRefreshToken, false);
        Assert.ok(String(replies[0].embeds[0].toJSON().description).includes('credentialsLoginTokenHint'));
    });
});

Test.describe('/credentials add', () => {
    const copied = (token, host = null) => ({
        ...fakeInteraction(),
        deferReply: async () => undefined,
        options: {
            getSubcommand: () => 'add',
            getBoolean: () => host,
            getString: (name) => (name === 'rustplus_auth_token' ? token : 'unused')
        }
    });

    /* The credentials file of the guild, with another account as the hoster. */
    function stubCredentials() {
        const file = { hoster: '1', 1: { discord_user_id: 'someone' } };
        InstanceUtils.readCredentialsFile = () => file;
        return file;
    }

    Test.it('takes every option of the command the extension copies', () => {
        const command = Credentials.getSlashCommandDefinition({ intlGet: (guildId, key) => key }, GUILD_ID).toJSON();

        Assert.deepStrictEqual(command.options.map((e) => e.name), ['add', 'remove', 'show', 'set_hoster']);
        Assert.deepStrictEqual(command.options[0].options.map((e) => e.name), ['gcm_android_id',
            'gcm_security_token', 'steam_id', 'issued_date', 'expire_date', 'host', 'rustplus_auth_token']);
    });

    Test.it('stores the token of the pasted command, also URL encoded', async (t) => {
        const { client } = fakeClient(t);
        Object.assign(client, { logInteraction: () => undefined, validatePermissions: async () => true });
        const calls = stubDependencies(t);
        const file = stubCredentials();
        const token = `${makeToken(STEAM_ID, Math.floor(Date.now() / 1000) + 86400)}+/=`;

        await Credentials.execute(client, copied(encodeURIComponent(token)));

        Assert.strictEqual(calls.storeAuth[0].token, token);
        Assert.strictEqual(file[STEAM_ID].discord_user_id, USER_ID);
        Assert.strictEqual(file.hoster, '1');
    });

    Test.it('explains a command without a token', async (t) => {
        const { client, replies } = fakeClient(t);
        Object.assign(client, { logInteraction: () => undefined, validatePermissions: async () => true });
        const calls = stubDependencies(t);

        await Credentials.execute(client, copied(null));

        Assert.ok(String(replies[0].embeds[0].toJSON().description).startsWith('credentialsLoginTokenInvalid'));
        Assert.deepStrictEqual(calls.storeAuth, []);
    });

    Test.it('changes the hoster only for an admin', async (t) => {
        const { client } = fakeClient(t);
        let admin = false;
        Object.assign(client, {
            logInteraction: () => undefined, validatePermissions: async () => true,
            requireAdminPrivileges: async () => admin
        });
        const calls = stubDependencies(t);
        const file = stubCredentials();
        const token = makeToken(STEAM_ID, Math.floor(Date.now() / 1000) + 86400);

        await Credentials.execute(client, copied(token, true));
        Assert.deepStrictEqual(calls.storeAuth, []);
        Assert.strictEqual(file.hoster, '1');

        admin = true;
        await Credentials.execute(client, copied(token, true));
        Assert.strictEqual(file.hoster, STEAM_ID);
    });
});
