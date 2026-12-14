/*
    Copyright (C) 2022 Alexander Emanuelsson (alexemanuelol)
    Copyright (C) 2023 FaiThiX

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
const Fs = require('fs');
const Path = require('path');
const {
    getVoiceConnection, createAudioPlayer, createAudioResource, joinVoiceChannel, entersState,
    VoiceConnectionStatus, AudioPlayerStatus
} = require('@discordjs/voice');
const Client = require('../structures/clientRegistry.js');


/* runtime/ is a volume in Docker, so an uploaded sound survives a new image. */
const SOUNDS_DIR = Path.join(__dirname, '..', '..', 'runtime', 'sounds');
const MAX_SOUND_BYTES = 5 * 1024 * 1024;
const DEATH_SOUND_CHANCE = 0.2;

function getDeathSoundPath(guildId) {
    return Path.join(SOUNDS_DIR, `${guildId}_death`);
}

module.exports = {
    /* Downloads the sound once (Discord attachment links expire). An empty url removes it. Returns an error or null. */
    saveDeathSound: async function (guildId, url) {
        const file = getDeathSoundPath(guildId);
        if (url === '') {
            Fs.rmSync(file, { force: true });
            return null;
        }
        if (!/^https?:\/\//i.test(url)) return 'The sound must be an http(s) URL to an audio file (e.g. mp3).';

        try {
            const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
            const type = (response.headers.get('content-type') || '').split(';')[0].trim();
            if (!response.ok || !(type.startsWith('audio/') || type === 'application/octet-stream')) {
                return 'The URL does not point to an audio file.';
            }
            const buffer = Buffer.from(await response.arrayBuffer());
            if (buffer.length > MAX_SOUND_BYTES) return 'The sound is larger than 5 MB.';

            Fs.mkdirSync(SOUNDS_DIR, { recursive: true });
            Fs.writeFileSync(file, buffer);
        }
        catch (e) {
            return `Could not download the sound: ${e && e.message ? e.message : e}`;
        }
        return null;
    },

    /*
        Plays the death sound with a chance of 20 % when a team member on the list (an empty list: anyone of the team)
        dies. While it is enabled, a death without a sound logs why. Without a voice connection the bot joins the
        busiest voice channel it may speak in and leaves after playing; in voice already it plays there.
    */
    playDeathSound: async function (guildId, steamId) {
        const instance = Client.client.getInstance(guildId);
        const settings = instance ? instance.generalSettings : null;
        if (!settings || !settings.deathSoundEnabled) return;
        const steamIds = Array.isArray(settings.deathSoundSteamIds) ? settings.deathSoundSteamIds : [];
        const skip = (reason) => Client.client.log(Client.client.intlGet(null, 'infoCap'),
            `Death sound not played: ${reason}`);

        if (steamIds.length > 0 && !steamIds.includes(`${steamId}`)) return skip(`${steamId} is not on the list.`);

        const file = getDeathSoundPath(guildId);
        if (!Fs.existsSync(file)) return skip('no sound file is stored, upload one with EDIT in the settings channel.');

        let connection = getVoiceConnection(guildId);
        /* A connection that was cut (the bot was kicked from the channel) stays registered, it has to join again. */
        const autoJoined = !connection || connection.state.status === VoiceConnectionStatus.Disconnected;
        let channel = null;
        if (autoJoined) {
            const guild = Client.client.guilds.cache.get(guildId);
            if (!guild) return;

            const humans = (channel) => channel.members.filter((member) => !member.user.bot).size;
            channel = guild.channels.cache
                .filter((channel) => channel.isVoiceBased() && humans(channel) > 0 &&
                    channel.joinable && channel.speakable)
                .sort((a, b) => humans(b) - humans(a))
                .first();
            if (!channel) return skip('nobody is in a voice channel where the bot may connect and speak.');
        }

        if (Math.random() >= DEATH_SOUND_CHANCE) return skip(`the ${DEATH_SOUND_CHANCE * 100} % chance did not hit.`);

        if (autoJoined) {
            connection = joinVoiceChannel({
                channelId: channel.id,
                guildId: guildId,
                adapterCreator: channel.guild.voiceAdapterCreator
            });
        }

        try {
            await entersState(connection, VoiceConnectionStatus.Ready, 15000);
            const player = createAudioPlayer();
            connection.subscribe(player);
            player.play(createAudioResource(file));
            await entersState(player, AudioPlayerStatus.Playing, 10000);
            await entersState(player, AudioPlayerStatus.Idle, 60000);
        }
        catch (e) {
            Client.client.log(Client.client.intlGet(null, 'warningCap'),
                `Could not play the death sound: ${e && e.message ? e.message : e}`, 'warn');
        }
        finally {
            if (autoJoined && connection.state.status !== VoiceConnectionStatus.Destroyed) connection.destroy();
        }
    },
}
