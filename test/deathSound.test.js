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

const Assert = require('node:assert');
const Fs = require('node:fs');
const Test = require('node:test');

/* The voice library is replaced before discordVoice.js loads it, nothing joins a channel. */
const Voice = require('@discordjs/voice');
const joined = [];
let existing = null;
const connection = { state: { status: 'ready' }, subscribe: () => undefined, destroy: () => undefined };
require.cache[require.resolve('@discordjs/voice')].exports = {
    VoiceConnectionStatus: Voice.VoiceConnectionStatus,
    AudioPlayerStatus: Voice.AudioPlayerStatus,
    getVoiceConnection: () => existing,
    joinVoiceChannel: (options) => { joined.push(options.channelId); return connection; },
    createAudioPlayer: () => ({ play: () => undefined }),
    createAudioResource: () => ({}),
    entersState: async () => undefined,
};

const Discord = require('discord.js');
const Client = require('../src/structures/clientRegistry.js');
const DiscordVoice = require('../src/discordTools/discordVoice.js');

function channel(id, humans, allowed = true) {
    return {
        id: id, guild: { voiceAdapterCreator: null }, isVoiceBased: () => true, joinable: allowed, speakable: allowed,
        members: new Discord.Collection(Array.from({ length: humans }, (_, i) => [i, { user: { bot: false } }]))
    };
}

async function die(t, { roll = 0, channels = [channel('small', 1), channel('big', 2)], file = true, voice = null }) {
    const logs = [];
    joined.length = 0;
    existing = voice;
    t.mock.method(Math, 'random', () => roll);
    t.mock.method(Fs, 'existsSync', () => file);
    Client.client = {
        getInstance: () => ({ generalSettings: { deathSoundEnabled: true, deathSoundSteamIds: [] } }),
        guilds: { cache: new Map([['guild', {
            channels: { cache: new Discord.Collection(channels.map((entry) => [entry.id, entry])) }
        }]]) },
        intlGet: (guildId, key) => key,
        log: (title, text) => logs.push(text),
    };
    await DiscordVoice.playDeathSound('guild', '76561198000000001');
    return logs.join('\n');
}

Test.describe('DiscordVoice.playDeathSound', () => {
    Test.it('joins the busiest channel when the 20 % chance hits', async (t) => {
        Assert.strictEqual(await die(t, { roll: 0.199 }), '');
        Assert.deepStrictEqual(joined, ['big']);
    });

    Test.it('stays away when the chance does not hit', async (t) => {
        Assert.match(await die(t, { roll: 0.2 }), /20 % chance/);
        Assert.deepStrictEqual(joined, []);
    });

    Test.it('skips a channel without permission', async (t) => {
        await die(t, { channels: [channel('small', 1), channel('locked', 5, false)] });
        Assert.deepStrictEqual(joined, ['small']);
    });

    Test.it('joins again after its connection was cut', async (t) => {
        await die(t, { voice: { state: { status: Voice.VoiceConnectionStatus.Disconnected } } });
        Assert.deepStrictEqual(joined, ['big']);
    });

    Test.it('says why nothing is played', async (t) => {
        Assert.match(await die(t, { file: false }), /no sound file/);
        Assert.match(await die(t, { channels: [channel('empty', 0)] }), /nobody is in a voice channel/);
    });
});
