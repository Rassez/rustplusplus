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

const Constants = require('../util/constants.js');
const DiscordEmbeds = require('../discordTools/discordEmbeds.js');
const DiscordMessages = require('../discordTools/discordMessages.js');
const InstanceUtils = require('../util/instanceUtils.js');
const RustPlusAuth = require('../util/rustplusAuth.js');
const RustPlusHistory = require('../util/rustplusHistory.js');
const TokenRecovery = require('../util/tokenRecovery.js');
const RustPlusLogin = require('../util/rustplusLogin.js');
const RustPlusSync = require('../util/rustplusSync.js');
const RustPlusTransport = require('../util/rustplusTransport.js');

function getErrorMessage(e) {
    const message = (e && e.message) ? e.message : `${e}`;
    return message.replace(/`/g, '\'').slice(0, 200);
}

async function reply(client, interaction, color, description) {
    return await client.interactionEditReply(interaction, {
        embeds: [DiscordEmbeds.getEmbed({
            color: color === 0 ? Constants.COLOR_ACTIVE : Constants.COLOR_INACTIVE,
            description: description
        })]
    });
}

/* The running server of the guild has to reconnect to pick up the new token. */
function restartActiveServer(client, guildId) {
    const rustplus = client.rustplusInstances[guildId];
    if (!rustplus) return false;

    const instance = client.getInstance(guildId);
    const server = instance.serverList[rustplus.serverId];
    if (!server) return false;

    /* A reconnect that is already scheduled would race with the new instance. */
    if (client.rustplusReconnectTimers[guildId]) {
        clearTimeout(client.rustplusReconnectTimers[guildId]);
        client.rustplusReconnectTimers[guildId] = null;
    }

    rustplus.deleteThisRustplusInstance();
    client.createRustplusInstance(guildId, server.serverIp, server.appPort, server.steamId,
        server.playerToken);

    return true;
}

/*
    The login is the only way an account gets into the guild credentials: it stores which Discord user owns which steam
    account. The pairing id lives in the server entry, the account token in credentials/rustplusAuth/<steamId>.json, so
    the FCM fields of older versions are dropped with the entry.
*/
/*
    The Discord user that registered the steam account in this guild, or null. A second member who also has the
    account's token must not take it over: the owner (or an admin) removes it first.
*/
function getOtherOwner(guildId, steamId, discordUserId) {
    const credentials = InstanceUtils.readCredentialsFile(guildId);
    const entry = credentials[`${steamId}`];
    const owner = entry && entry.discord_user_id ? `${entry.discord_user_id}` : null;
    return (owner !== null && owner !== `${discordUserId}`) ? owner : null;
}

function registerCredentials(guildId, steamId, discordUserId, host) {
    const credentials = InstanceUtils.readCredentialsFile(guildId);

    credentials[`${steamId}`] = {
        discord_user_id: discordUserId,
        login: 'rustplus',
        updated_at: new Date().toISOString(),
    };

    /* The first login of a guild also chooses the hoster, a stale hoster is replaced. */
    const hoster = credentials.hoster;
    if (host || !hoster || !Object.prototype.hasOwnProperty.call(credentials, `${hoster}`)) {
        credentials.hoster = `${steamId}`;
    }

    InstanceUtils.writeCredentialsFile(guildId, credentials);
}

/*
    Step 2 of the login: the account token is stored, the Discord user becomes its owner, the servers and paired
    devices of the account are adopted, their messages are posted and the active server reconnects.
*/
async function finish(client, interaction, { steamId, token, servers, host }) {
    const guildId = interaction.guildId;

    try {
        /* Checked before anything is stored: a refused login must not replace the owner's token file either. */
        if (getOtherOwner(guildId, steamId, interaction.member.user.id) !== null) {
            return await reply(client, interaction, 1, client.intlGet(guildId, 'credentialsOwnedByOtherUser', {
                steamId: `${steamId}`
            }));
        }

        /* Only the Rust+ token is kept: a Steam refresh token of an older QR or password login is dropped. */
        RustPlusLogin.storeAuth(steamId, token, servers, null, { keepRefreshToken: false });

        /* A fresh login ends the backoff of a token that kept being rejected. */
        TokenRecovery.markHealthy(steamId);

        /* The push registration follows the new token (and a new account starts its push listener). */
        TokenRecovery.notifyTokenChanged(steamId);

        /* The login registers the Discord user as the owner of the steam account, /credentials show lists it. */
        registerCredentials(guildId, steamId, interaction.member.user.id, host);

        /* Servers and paired devices of the account. */
        const instance = client.getInstance(guildId);

        /*
            A server that was removed in Discord stays removed, also after a login: the deletion is the decision of the
            user, only a new pairing in the Rust+ app (a newer pairing notification) brings it back.
        */

        const applied = RustPlusSync.applySyncServers(instance, steamId, servers,
            (key) => client.intlGet(guildId, key));

        if (applied.skipped.length !== 0) {
            client.log(client.intlGet(null, 'infoCap'),
                `${applied.skipped.length} server(s) were not adopted again, they were removed in Discord. ` +
                'Pair them again in the Rust+ app to get them back.');
        }

        /* Devices that were paired in-game but not added in the app are only in the notification history. */
        let paired = { devices: 0 };
        try {
            const history = await RustPlusHistory.fetchHistory(token);
            const entries = RustPlusHistory.parsePairingEntries(history);

            paired = RustPlusHistory.applyPairingEntries(instance, steamId, entries,
                (key) => client.intlGet(guildId, key));
        }
        catch (e) {
            client.log(client.intlGet(null, 'warningCap'),
                `Could not read the pairing history: ${e && e.message ? e.message : e}`, 'warn');
        }

        client.setInstance(guildId, instance);

        client.log(client.intlGet(null, 'infoCap'),
            `Rust+ login: ${applied.servers} server(s), ${applied.created} newly created, ` +
            `${applied.devices + paired.devices} device(s) adopted.`);

        /* Post the server messages, otherwise the new servers are invisible in Discord. */
        const serverIds = Object.keys(instance.serverList);
        for (const serverId of serverIds) {
            await DiscordMessages.sendServerMessage(guildId, serverId, null);
        }

        /*
            The devices get their Discord messages when the server connects. With a single server it is activated
            right here, with several the user picks one in the information channel.
        */
        let activated = null;

        if (instance.activeServer === null && serverIds.length === 1) {
            const serverId = serverIds[0];
            const server = instance.serverList[serverId];

            instance.activeServer = serverId;
            client.setInstance(guildId, instance);

            client.createRustplusInstance(guildId, server.serverIp, server.appPort, server.steamId,
                server.playerToken);

            activated = serverId;
        }
        else {
            restartActiveServer(client, guildId);
        }

        const expires = RustPlusTransport.getAuthTokenExpiry(token);

        /* The token cannot renew itself, the expiry handler reminds the user by DM. */
        const hint = `\n\n${client.intlGet(guildId, 'credentialsLoginTokenHint')}`;

        return await reply(client, interaction, 0, client.intlGet(guildId, 'credentialsLoginSuccess', {
            steamId: `${steamId}`,
            servers: `${applied.servers}`,
            expires: expires === null ? '?' : `<t:${expires}:f>`
        }) + (activated === null ? '' : `\n\n${client.intlGet(guildId, 'credentialsLoginConnected', {
            server: `${instance.serverList[activated].title}`
        })}`) + hint);
    }
    catch (e) {
        return await reply(client, interaction, 1, client.intlGet(guildId, 'credentialsLoginFailed', {
            error: getErrorMessage(e)
        }));
    }
}

/*
    Step 1 of the login: the account token comes from the credential extension (/credentials add), so neither the
    password nor a Steam Guard code goes through Discord. The token carries the steam id and its expiry.
*/
async function token(client, interaction, rawToken, host = false) {
    const guildId = interaction.guildId;
    /* Copied out of a callback URL the base64 padding and signs can still be URL encoded. */
    const accountToken = `${rawToken === undefined || rawToken === null ? '' : rawToken}`
        .trim().replace(/^`+/, '').replace(/`+$/, '')
        .replace(/%(2B|2F|3D)/gi, (encoded) => decodeURIComponent(encoded));

    const steamId = RustPlusAuth.getTokenSteamId(accountToken);
    if (steamId === null) {
        return await reply(client, interaction, 1, client.intlGet(guildId, 'credentialsLoginTokenInvalid'));
    }

    const expires = RustPlusTransport.getAuthTokenExpiry(accountToken);
    if (expires !== null && expires <= Math.floor(Date.now() / 1000)) {
        return await reply(client, interaction, 1, client.intlGet(guildId, 'credentialsLoginTokenExpired'));
    }

    let data = null;
    try {
        client.log(client.intlGet(null, 'infoCap'), `Rust+ login: reading the account of ${steamId}.`);
        data = await RustPlusLogin.fetchSyncData(accountToken);
    }
    catch (e) {
        return await reply(client, interaction, 1, client.intlGet(guildId, 'credentialsLoginTokenRejected', {
            error: getErrorMessage(e)
        }));
    }

    return await finish(client, interaction, {
        steamId: steamId,
        token: accountToken,
        servers: data.servers,
        host: host
    });
}

module.exports = {
    token: token,
    finish: finish,
    getOtherOwner: getOtherOwner,
};
