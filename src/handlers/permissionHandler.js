/*
    Copyright (C) 2022 Alexander Emanuelsson (alexemanuelol)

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

const Discord = require('discord.js');

const Config = require('../../config');

const DiscordTools = require('../discordTools/discordTools.js');

module.exports = {
    /* All channel permission changes go through here so they can be turned off in config */
    setOverwrites: async function (channel, perms) {
        if (!Config.discord.manageChannelPermissions) return;
        await channel.permissionOverwrites.set(perms);
    },

    getPermissionsReset: function (client, guild, permissionWrite = false) {
        const instance = client.getInstance(guild.id);

        const perms = [];
        const everyoneAllow = [];
        const everyoneDeny = [];
        const roleAllow = [];
        const roleDeny = [];

        if (instance.role !== null) {
            if (permissionWrite) {
                roleAllow.push(Discord.PermissionFlagsBits.SendMessages);
            }
            else {
                roleDeny.push(Discord.PermissionFlagsBits.SendMessages);
            }

            everyoneDeny.push(Discord.PermissionFlagsBits.ViewChannel);
            everyoneDeny.push(Discord.PermissionFlagsBits.SendMessages);
            roleAllow.push(Discord.PermissionFlagsBits.ViewChannel);

            perms.push({ id: guild.roles.everyone.id, deny: everyoneDeny });
            perms.push({ id: instance.role, allow: roleAllow, deny: roleDeny });
        }
        else {
            if (permissionWrite) {
                everyoneAllow.push(Discord.PermissionFlagsBits.SendMessages);
            }
            else {
                everyoneDeny.push(Discord.PermissionFlagsBits.SendMessages);
            }

            everyoneAllow.push(Discord.PermissionFlagsBits.ViewChannel);

            perms.push({ id: guild.roles.everyone.id, allow: everyoneAllow, deny: everyoneDeny });
        }

        for (const discordId of instance.blacklist['discordIds']) {
            perms.push({
                id: discordId,
                deny: [Discord.PermissionFlagsBits.ViewChannel, Discord.PermissionFlagsBits.SendMessages]
            });
        }

        perms.push(module.exports.getBotPermissions(guild));

        return perms;
    },

    /* Without Administrator the bot would lock itself out when @everyone is denied ViewChannel */
    getBotPermissions: function (guild) {
        return {
            id: guild.members.me.id,
            allow: [
                Discord.PermissionFlagsBits.ViewChannel,
                Discord.PermissionFlagsBits.SendMessages,
                Discord.PermissionFlagsBits.EmbedLinks,
                Discord.PermissionFlagsBits.AttachFiles,
                Discord.PermissionFlagsBits.ReadMessageHistory,
                Discord.PermissionFlagsBits.ManageMessages
            ]
        };
    },

    /* Add only the bot's own overwrite to an existing channel, leaves all other (manual) overwrites untouched */
    ensureBotPermissions: async function (channel, guild) {
        if (!Config.discord.manageChannelPermissions) return;
        const bot = module.exports.getBotPermissions(guild);
        /* Already allowed (e.g. via the category), don't add an overwrite that would unsync the channel */
        if (channel.permissionsFor(guild.members.me).has(bot.allow)) return;
        try {
            await channel.permissionOverwrites.edit(bot.id, Object.fromEntries(
                new Discord.PermissionsBitField(bot.allow).toArray().map(p => [p, true])));
        }
        catch (e) {
            /* Ignore, bot lacks Manage Roles */
        }
    },

    getPermissionsRemoved: function (client, guild) {
        const instance = client.getInstance(guild.id);

        const perms = [];

        if (instance.role !== null) {
            perms.push({
                id: instance.role,
                deny: [Discord.PermissionFlagsBits.ViewChannel, Discord.PermissionFlagsBits.SendMessages]
            });
        }

        perms.push({
            id: guild.roles.everyone.id,
            deny: [Discord.PermissionFlagsBits.ViewChannel, Discord.PermissionFlagsBits.SendMessages]
        });

        perms.push(module.exports.getBotPermissions(guild));

        return perms;
    },

    resetPermissionsAllChannels: async function (client, guild) {
        const instance = client.getInstance(guild.id);

        if (instance.channelId.category === null) return;

        const category = await DiscordTools.getCategoryById(guild.id, instance.channelId.category);
        if (category) {
            const perms = module.exports.getPermissionsReset(client, guild);
            try {
                await module.exports.setOverwrites(category, perms);
            }
            catch (e) {
                /* Ignore */
            }
        }

        for (const [name, id] of Object.entries(instance.channelId)) {
            const writePerm = (name !== 'commands' && name !== 'teamchat') ? false : true;

            const channel = DiscordTools.getTextChannelById(guild.id, id);
            if (channel) {
                const perms = module.exports.getPermissionsReset(client, guild, writePerm);
                try {
                    await module.exports.setOverwrites(channel, perms);
                }
                catch (e) {
                    /* Ignore */
                }
            }
        }
    },
}