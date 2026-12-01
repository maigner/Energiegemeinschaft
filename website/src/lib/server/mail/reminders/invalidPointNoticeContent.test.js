import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildInvalidPointNotice } from './invalidPointNoticeContent.js';

const member = (overrides = {}) => ({
    name: 'Erika Muster ',
    memberSince: '2026-09-26',
    hasActivePoint: false,
    points: [{ identifier: 'AT0030000000000000000000000123456', type: 'CONSUMPTION' }],
    ...overrides,
});

test('Mitglied ohne aktiven Zaehlpunkt: Anmeldung nicht abgeschlossen', () => {
    const notice = buildInvalidPointNotice(member());
    assert.equal(notice.subject, 'Ihre Anmeldung bei ISCHLSTROM ist noch nicht abgeschlossen');
    assert.match(notice.text, /^Hallo Erika Muster,\n/);
    assert.match(notice.text, /Sie haben sich am 26\.09\.2026 bei der/);
    assert.match(notice.text, /konnten wir Ihren Zählpunkt bisher nicht/);
    assert.match(notice.text, / {2}Verbrauch: AT0030000000000000000000000123456/);
    assert.match(notice.text, /Falls Sie nicht mehr teilnehmen möchten/);
    assert.match(notice.html, /Verbrauch: AT0030000000000000000000000123456/);
});

test('mehrere Zaehlpunkte: Mehrzahl, beide gelistet', () => {
    const notice = buildInvalidPointNotice(member({
        points: [
            { identifier: 'AT0030000000000000000000000123456', type: 'CONSUMPTION' },
            { identifier: 'AT0030000000000000000000030042043', type: 'GENERATION' },
        ],
    }));
    assert.match(notice.text, /konnten wir Ihre Zählpunkte bisher nicht/);
    assert.match(notice.text, /Erzeugung: AT0030000000000000000000030042043/);
    assert.match(notice.text, /Wir melden die Zählpunkte dann neu an/);
});

test('Mitglied nimmt schon teil, Einspeisung fehlt', () => {
    const notice = buildInvalidPointNotice(member({
        hasActivePoint: true,
        points: [{ identifier: 'AT0030000000000000000000030116475', type: 'GENERATION' }],
    }));
    assert.equal(notice.subject, 'ISCHLSTROM: Ein Zählpunkt konnte nicht angemeldet werden');
    assert.match(notice.text, /Sie nehmen bereits an der Erneuerbaren Energiegemeinschaft ISCHLSTROM teil/);
    assert.match(notice.text, /Der Strom Ihrer PV-Anlage geht deshalb noch nicht an die Gemeinschaft/);
    assert.match(notice.text, /Falls Sie diesen Zählpunkt nicht anmelden möchten/);
    assert.doesNotMatch(notice.text, /nicht mehr teilnehmen/);
});

test('Mitglied nimmt schon teil, weiterer Verbrauchszaehlpunkt fehlt', () => {
    const notice = buildInvalidPointNotice(member({ hasActivePoint: true }));
    assert.match(notice.text, /Über diesen Zählpunkt tauschen Sie deshalb noch keinen Strom/);
    assert.doesNotMatch(notice.text, /PV-Anlage geht/);
});

test('ohne Beitrittsdatum und ohne Namen', () => {
    const notice = buildInvalidPointNotice(member({ name: null, memberSince: null }));
    assert.match(notice.text, /^Hallo,\n/);
    assert.match(notice.text, /Sie haben sich bei der Erneuerbaren/);
});

test('HTML: DB-Werte maskiert, Portal verlinkt', () => {
    const notice = buildInvalidPointNotice(member({ name: 'A <b>&</b> B' }));
    assert.match(notice.html, /Hallo A &lt;b&gt;&amp;&lt;\/b&gt; B,/);
    assert.doesNotMatch(notice.html, /<b>/);
    assert.match(notice.html, /<a href="https:\/\/eservice\.netzooe\.at">/);
});
