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

const Client = require('../structures/clientRegistry.js');
const TextInput = require('./discordTextInputs.js');
const StorageAlerts = require('../util/storageAlerts.js');
const SwitchGroupSchedule = require('../util/switchGroupSchedule.js');
const Timer = require('../util/timer.js');
const SwitchGroupState = require('../util/switchGroupState.js');

module.exports = {
    getModal: function (options = {}) {
        const modal = new Discord.ModalBuilder();

        if (options.hasOwnProperty('customId')) modal.setCustomId(options.customId);
        if (options.hasOwnProperty('title')) modal.setTitle(options.title.slice(0, 45));

        return modal;
    },

    getTrademarkCustomModal(guildId) {
        const instance = Client.client.getInstance(guildId);
        const trademark = instance.generalSettings.trademark;

        const modal = module.exports.getModal({
            customId: 'TrademarkCustom',
            title: Client.client.intlGet(guildId, 'customTrademark')
        });

        modal.addComponents(
            new Discord.ActionRowBuilder().addComponents(TextInput.getTextInput({
                customId: 'TrademarkText',
                label: Client.client.intlGet(guildId, 'name'),
                ...(trademark === 'NOT SHOWING' ? {} : { value: trademark }),
                style: Discord.TextInputStyle.Short,
                required: true,
                minLength: 1,
                maxLength: 32
            }))
        );

        return modal;
    },

    getDeathSoundEditModal(guildId) {
        const settings = Client.client.getInstance(guildId).generalSettings;
        const steamIdList = Array.isArray(settings.deathSoundSteamIds) ? settings.deathSoundSteamIds : [];

        const modal = module.exports.getModal({
            customId: 'DeathSoundEdit',
            title: Client.client.intlGet(guildId, 'editing')
        });

        const url = new Discord.TextInputBuilder()
            .setCustomId('DeathSoundUrl')
            .setStyle(Discord.TextInputStyle.Short)
            .setRequired(false)
            .setMaxLength(1000);
        if (settings.deathSoundUrl) url.setValue(settings.deathSoundUrl);

        const steamIds = new Discord.TextInputBuilder()
            .setCustomId('DeathSoundSteamIds')
            .setStyle(Discord.TextInputStyle.Paragraph)
            .setRequired(false)
            .setMaxLength(1000);
        if (steamIdList.length > 0) steamIds.setValue(steamIdList.join('\n'));

        modal.addLabelComponents(
            new Discord.LabelBuilder()
                .setLabel(Client.client.intlGet(guildId, 'deathSoundFile'))
                .setDescription(Client.client.intlGet(guildId, 'deathSoundFileDesc'))
                .setFileUploadComponent(new Discord.FileUploadBuilder()
                    .setCustomId('DeathSoundFile')
                    .setRequired(false)
                    .setMaxValues(1)),
            new Discord.LabelBuilder()
                .setLabel(Client.client.intlGet(guildId, 'deathSoundUrl'))
                .setDescription(Client.client.intlGet(guildId, 'deathSoundUrlDesc'))
                .setTextInputComponent(url),
            new Discord.LabelBuilder()
                .setLabel(Client.client.intlGet(guildId, 'deathSoundWhitelistInput'))
                .setTextInputComponent(steamIds)
        );

        return modal;
    },

    getBotLogoEditModal(guildId) {
        const instance = Client.client.getInstance(guildId);

        const modal = module.exports.getModal({
            customId: 'BotLogoEdit',
            title: Client.client.intlGet(guildId, 'editing')
        });

        modal.addComponents(
            new Discord.ActionRowBuilder().addComponents(TextInput.getTextInput({
                customId: 'BotLogo',
                label: Client.client.intlGet(guildId, 'botLogoUrl'),
                ...(instance.generalSettings.botLogo ? { value: instance.generalSettings.botLogo } : {}),
                style: Discord.TextInputStyle.Short,
                required: false,
                minLength: 0,
                maxLength: 1000
            }))
        );

        return modal;
    },

    getServerEditModal(guildId, serverId) {
        const instance = Client.client.getInstance(guildId);
        const server = instance.serverList[serverId];
        const identifier = JSON.stringify({ "serverId": serverId });

        const modal = module.exports.getModal({
            customId: `ServerEdit${identifier}`,
            title: Client.client.intlGet(guildId, 'editing')
        });

        modal.addComponents(
            new Discord.ActionRowBuilder().addComponents(TextInput.getTextInput({
                customId: 'ServerBattlemetricsId',
                label: Client.client.intlGet(guildId, 'battlemetricsId'),
                value: server.battlemetricsId === null ? '' : server.battlemetricsId,
                style: Discord.TextInputStyle.Short,
                required: false,
                minLength: 0
            }))
        );

        return modal;
    },

    getSmartSwitchEditModal(guildId, serverId, entityId) {
        const instance = Client.client.getInstance(guildId);
        const entity = instance.serverList[serverId].switches[entityId];
        const identifier = JSON.stringify({ "serverId": serverId, "entityId": entityId });

        const modal = module.exports.getModal({
            customId: `SmartSwitchEdit${identifier}`,
            title: Client.client.intlGet(guildId, 'editingOf', {
                entity: entity.name.length > 18 ? `${entity.name.slice(0, 18)}..` : entity.name
            })
        });

        modal.addComponents(
            new Discord.ActionRowBuilder().addComponents(TextInput.getTextInput({
                customId: 'SmartSwitchName',
                label: Client.client.intlGet(guildId, 'name'),
                value: entity.name,
                style: Discord.TextInputStyle.Short
            })),
            new Discord.ActionRowBuilder().addComponents(TextInput.getTextInput({
                customId: 'SmartSwitchCommand',
                label: Client.client.intlGet(guildId, 'customCommand'),
                value: entity.command,
                style: Discord.TextInputStyle.Short
            }))
        );

        if (entity.autoDayNightOnOff === 5 || entity.autoDayNightOnOff === 6) {
            modal.addComponents(
                new Discord.ActionRowBuilder().addComponents(TextInput.getTextInput({
                    customId: 'SmartSwitchProximity',
                    label: Client.client.intlGet(guildId, 'smartSwitchEditProximityLabel'),
                    value: `${entity.proximity}`,
                    style: Discord.TextInputStyle.Short
                }))
            );
        }

        return modal;
    },

    getGroupEditModal(guildId, serverId, groupId) {
        const instance = Client.client.getInstance(guildId);
        const group = instance.serverList[serverId].switchGroups[groupId];
        const identifier = JSON.stringify({ "serverId": serverId, "groupId": groupId });

        const modal = module.exports.getModal({
            customId: `GroupEdit${identifier}`,
            title: Client.client.intlGet(guildId, 'editingOf', {
                entity: group.name.length > 18 ? `${group.name.slice(0, 18)}..` : group.name
            })
        });

        modal.addComponents(
            new Discord.ActionRowBuilder().addComponents(TextInput.getTextInput({
                customId: 'GroupName',
                label: Client.client.intlGet(guildId, 'name'),
                value: group.name,
                style: Discord.TextInputStyle.Short
            })),
            new Discord.ActionRowBuilder().addComponents(TextInput.getTextInput({
                customId: 'GroupCommand',
                label: Client.client.intlGet(guildId, 'customCommand'),
                value: group.command,
                style: Discord.TextInputStyle.Short
            })),
            new Discord.ActionRowBuilder().addComponents(TextInput.getTextInput({
                customId: 'GroupAlarmOffAfter',
                label: Client.client.intlGet(guildId, 'groupAlarmOffAfterLabel'),
                value: group.alarmOffAfterSeconds ? Timer.secondsToFullScale(group.alarmOffAfterSeconds) : '',
                placeholder: '5m',
                required: false,
                style: Discord.TextInputStyle.Short
            })),
            new Discord.ActionRowBuilder().addComponents(TextInput.getTextInput({
                customId: 'GroupSchedule',
                label: Client.client.intlGet(guildId, 'groupScheduleLabel'),
                value: SwitchGroupSchedule.format(group.schedule),
                placeholder: 'Europe/Berlin: 22:00-06:00 off, 18:00-22:00 on',
                required: false,
                style: Discord.TextInputStyle.Paragraph
            }))
        );

        return modal;
    },

    getGroupTimerModal(guildId, serverId, groupId) {
        const instance = Client.client.getInstance(guildId);
        const group = instance.serverList[serverId].switchGroups[groupId];
        const identifier = JSON.stringify({ "serverId": serverId, "groupId": groupId });

        const modal = module.exports.getModal({
            customId: `GroupTimer${identifier}`,
            title: Client.client.intlGet(guildId, 'groupTimerTitle', {
                group: group.name.length > 25 ? `${group.name.slice(0, 25)}..` : group.name
            })
        });

        /* On or off is a choice (it was a text field the user had to type "an"/"aus" into). */
        const turnOn = SwitchGroupState.getGroupState(instance.serverList[serverId], group).on === 0;
        modal.addLabelComponents(
            new Discord.LabelBuilder()
                .setLabel(Client.client.intlGet(guildId, 'groupTimerStateChoice'))
                .setStringSelectMenuComponent(new Discord.StringSelectMenuBuilder()
                    .setCustomId('GroupTimerState')
                    .addOptions(
                        { label: Client.client.intlGet(guildId, 'turnOnCap'), value: 'on', default: turnOn },
                        { label: Client.client.intlGet(guildId, 'turnOffCap'), value: 'off', default: !turnOn })),
            new Discord.LabelBuilder()
                .setLabel(Client.client.intlGet(guildId, 'groupTimerDuration'))
                .setTextInputComponent(new Discord.TextInputBuilder()
                    .setCustomId('GroupTimerDuration')
                    .setStyle(Discord.TextInputStyle.Short)
                    .setValue('10m'))
        );

        return modal;
    },

    getSmartAlarmEditModal(guildId, serverId, entityId) {
        const instance = Client.client.getInstance(guildId);
        const entity = instance.serverList[serverId].alarms[entityId];
        const identifier = JSON.stringify({ "serverId": serverId, "entityId": entityId });

        const modal = module.exports.getModal({
            customId: `SmartAlarmEdit${identifier}`,
            title: Client.client.intlGet(guildId, 'editingOf', {
                entity: entity.name.length > 18 ? `${entity.name.slice(0, 18)}..` : entity.name
            })
        });

        modal.addComponents(
            new Discord.ActionRowBuilder().addComponents(TextInput.getTextInput({
                customId: 'SmartAlarmName',
                label: Client.client.intlGet(guildId, 'name'),
                value: entity.name,
                style: Discord.TextInputStyle.Short
            })),
            new Discord.ActionRowBuilder().addComponents(TextInput.getTextInput({
                customId: 'SmartAlarmMessage',
                label: Client.client.intlGet(guildId, 'message'),
                value: entity.message,
                style: Discord.TextInputStyle.Short
            })),
            new Discord.ActionRowBuilder().addComponents(TextInput.getTextInput({
                customId: 'SmartAlarmCommand',
                label: Client.client.intlGet(guildId, 'customCommand'),
                value: entity.command,
                style: Discord.TextInputStyle.Short
            }))
        );

        return modal;
    },

    getStorageMonitorEditModal(guildId, serverId, entityId) {
        const instance = Client.client.getInstance(guildId);
        const entity = instance.serverList[serverId].storageMonitors[entityId];
        const identifier = JSON.stringify({ "serverId": serverId, "entityId": entityId });

        const modal = module.exports.getModal({
            customId: `StorageMonitorEdit${identifier}`,
            title: Client.client.intlGet(guildId, 'editingOf', {
                entity: entity.name.length > 18 ? `${entity.name.slice(0, 18)}..` : entity.name
            })
        });

        modal.addComponents(
            new Discord.ActionRowBuilder().addComponents(TextInput.getTextInput({
                customId: 'StorageMonitorName',
                label: Client.client.intlGet(guildId, 'name'),
                value: entity.name,
                style: Discord.TextInputStyle.Short
            })),
            new Discord.ActionRowBuilder().addComponents(TextInput.getTextInput({
                customId: 'StorageMonitorAlerts',
                label: Client.client.intlGet(guildId, 'storageMonitorAlertsLabel'),
                value: StorageAlerts.format(Client.client.items, entity.alerts),
                placeholder: 'Rifle Ammo < 100, Low Grade Fuel < 50, Sulfur > 10k',
                required: false,
                style: Discord.TextInputStyle.Paragraph
            }))
        );

        return modal;
    },
}
