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
const Path = require('node:path');
const Test = require('node:test');


const languagesPath = Path.join(__dirname, '..', 'src', 'languages');

function readLanguage(name) {
    return JSON.parse(Fs.readFileSync(Path.join(languagesPath, name), 'utf8'));
}

function languageFiles() {
    return Fs.readdirSync(languagesPath).filter((file) => file.endsWith('.json'));
}

/*
    A missing translation is logged as an error by @formatjs/intl and Discord then shows the raw id, so every language has to contain every message.
*/
Test.describe('Language files', () => {
    Test.it('every language defines all messages of en.json', () => {
        const english = readLanguage('en.json');

        for (const file of languageFiles()) {
            const messages = readLanguage(file);
            const missing = Object.keys(english).filter((key) => !(key in messages));

            Assert.deepStrictEqual(missing, [], `${file} is missing translations`);
        }
    });
});
