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

/* The settings messages of removed features are deleted from an existing settings channel on start, no others. */

const Assert = require('node:assert');
const Test = require('node:test');
const Discord = require('discord.js');

const Client = require('../src/structures/clientRegistry.js');
const DiscordMessages = require('../src/discordTools/discordMessages.js');
const DiscordTools = require('../src/discordTools/discordTools.js');
const SetupSettingsMenu = require('../src/discordTools/SetupSettingsMenu.js');

Test.it('SetupSettingsMenu removes the messages of retired settings only', async (t) => {
    const deleted = [];
    const message = (id, customIds, attachments = []) => ({
        id: id, embeds: [], edit: async () => undefined,
        components: customIds.length === 0 ? [] : [{ components: customIds.map((customId) => ({ customId: customId })) }],
        attachments: new Discord.Collection(attachments.map((name) => [name, { name: name }])),
        delete: async () => { deleted.push(id); },
    });
    const messages = new Discord.Collection([
        message('event', ['DiscordNotification{"setting":"cargoShipDetectedSetting"}', 'InGameNotification{}']),
        message('eventHeader', [], ['notification_settings_logo_en.png']),
        message('eventSection', ['DisplayInformationEventInformation']),
        message('camera', ['CameraWatch']),
        message('prefix', ['Prefix']),
        message('generalHeader', [], ['general_settings_logo_en.png']),
    ].map((entry) => [entry.id, entry]));

    const instance = { firstTime: false, channelId: { settings: 's' }, generalSettings: { language: 'en' } };
    const client = {
        getInstance: () => instance, setInstance: () => undefined, rustplusInstances: {},
        intlGet: (guildId, key) => key, log: () => undefined, messageSend: async () => undefined,
    };
    const previous = Client.client;
    Client.client = client;
    t.after(() => { Client.client = previous; });
    t.mock.method(DiscordTools, 'getTextChannelById', () => ({ messages: { fetch: async () => messages } }));
    t.mock.method(DiscordMessages, 'deleteInformationMessage', async () => undefined);

    await SetupSettingsMenu(client, { id: 'guild' });

    Assert.deepStrictEqual(deleted.sort(), ['camera', 'event', 'eventHeader', 'eventSection']);
});
