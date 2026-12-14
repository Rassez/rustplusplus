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
const Test = require('node:test');

const InGameChatHandler = require('../src/handlers/inGameChatHandler.js');

/* The handler only reads settings and the chat channel, so a plain object is enough. */
function fakeRustplus(overrides = {}) {
    const rustplus = {
        guildId: 'guildId',
        generalSettings: {
            commandDelay: '60',
            trademark: 'NOT SHOWING',
            muteInGameBotMessages: false,
        },
        inGameChatQueue: [],
        inGameChatTimeout: null,
        logs: [],
        team: { allOffline: false },
        updateBotMessages: () => undefined,
        log: (title, text, level = 'info') => rustplus.logs.push({ title, text, level }),
    };

    return Object.assign(rustplus, overrides);
}

function fakeClient() {
    return { intlGet: (guildId, key) => key };
}

Test.describe('In-Game chat', () => {
    Test.it('drops the message while no team member is online', async () => {
        const rustplus = fakeRustplus({ team: { allOffline: true } });

        await InGameChatHandler.inGameChatHandler(rustplus, fakeClient(), 'hello');

        Assert.deepStrictEqual(rustplus.inGameChatQueue, []);
    });

    Test.it('queues the message and sends it to the team chat', async () => {
        const calls = [];
        const rustplus = fakeRustplus();
        rustplus.sendTeamMessageAsync = async (message) => { calls.push(message); return {}; };

        await InGameChatHandler.inGameChatHandler(rustplus, fakeClient(), 'hello');
        clearTimeout(rustplus.inGameChatTimeout);
        rustplus.inGameChatTimeout = null;

        Assert.deepStrictEqual(rustplus.inGameChatQueue, [{ text: 'hello' }]);

        await InGameChatHandler.sendQueuedInGameMessage(rustplus, fakeClient(), rustplus.inGameChatQueue[0]);

        Assert.deepStrictEqual(calls, ['hello']);
    });
});
