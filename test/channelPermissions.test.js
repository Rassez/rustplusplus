/* Channel permissions are set when a channel is created, existing channels are only changed with the setting on. */

const Assert = require('node:assert');
const Test = require('node:test');

const Config = require('../config');
const DiscordTools = require('../src/discordTools/discordTools.js');
const SetupGuildCategory = require('../src/discordTools/SetupGuildCategory.js');
const SetupGuildChannels = require('../src/discordTools/SetupGuildChannels.js');
const PermissionHandler = require('../src/handlers/permissionHandler.js');

function patch(t, object, key, value) {
    const original = object[key];
    object[key] = value;
    t.after(() => { object[key] = original; });
}

async function setupTwice(t, manage) {
    const created = [];
    const changed = [];
    const channels = new Map();
    const add = (name, parentId, perms) => {
        const channel = {
            id: `${channels.size + 1}`, name, parentId,
            permissionOverwrites: { set: async () => { changed.push(name); } }
        };
        channels.set(channel.id, channel);
        created.push({ name, perms });
        return channel;
    };
    patch(t, Config.discord, 'manageChannelPermissions', manage);
    patch(t, DiscordTools, 'addCategory', async (guildId, name, perms) => add(name, null, perms));
    patch(t, DiscordTools, 'addTextChannel', async (guildId, name, parentId, perms) => add(name, parentId, perms));
    patch(t, DiscordTools, 'getCategoryById', (guildId, id) => channels.get(id));
    patch(t, DiscordTools, 'getTextChannelById', (guildId, id) => channels.get(id));

    const ids = ['category', 'information', 'servers', 'settings', 'commands', 'events', 'teamchat', 'clanchat',
        'switches', 'switchGroups', 'alarms', 'storageMonitors', 'activity', 'trackers', 'cameras', 'log'];
    const instance = {
        role: null, firstTime: false, blacklist: { discordIds: [] },
        channelId: Object.fromEntries(ids.map((id) => [id, null]))
    };
    const client = {
        user: { id: 'bot' }, getInstance: () => instance, setInstance: () => { },
        intlGet: (guildId, key) => key, log: () => { }
    };
    const guild = { id: 'guild', roles: { everyone: { id: 'everyone' } }, channels: { cache: new Map() } };

    for (let i = 0; i < 2; i++) {
        await SetupGuildChannels(client, guild, await SetupGuildCategory(client, guild));
        await PermissionHandler.resetPermissionsAllChannels(client, guild);
    }
    return { created, changed, count: ids.length };
}

Test('existing channels are never changed by default, new ones are created with permissions', async (t) => {
    const { created, changed, count } = await setupTwice(t, false);

    Assert.deepStrictEqual(changed, []);
    Assert.strictEqual(created.length, count);
    Assert.ok(created.every((channel) => channel.perms.length > 0));

    const log = created.find((channel) => channel.name === 'channelNameServerlog');
    Assert.strictEqual(log.perms.find((perm) => perm.id === 'everyone').deny.length, 3);
});

Test('existing channels are changed with RPP_MANAGE_CHANNEL_PERMISSIONS', async (t) => {
    const { changed, count } = await setupTwice(t, true);

    Assert.strictEqual(new Set(changed).size, count);
});
