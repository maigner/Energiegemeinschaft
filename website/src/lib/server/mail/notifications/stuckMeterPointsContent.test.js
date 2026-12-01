import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildStuckMeterPointDigest } from './stuckMeterPointsContent.js';

const row = (overrides = {}) => ({
    memberNumber: 500,
    name: 'Erika Muster',
    email: 'erika@example.org',
    memberSince: '2026-10-05',
    ageDays: 57,
    pointIdentifier: 'AT0030000000000000000000000123456',
    pointType: 'CONSUMPTION',
    pointStatus: 'INVALID',
    reminderSent: null,
    hasActivePoint: false,
    ...overrides,
});

test('keine Zeilen: keine Meldung', () => {
    assert.equal(buildStuckMeterPointDigest([]), null);
});

test('nur Faelle aelter als zwoelf Monate: keine Meldung', () => {
    assert.equal(buildStuckMeterPointDigest([row({ ageDays: 400 }), row({ memberNumber: 2, ageDays: null, memberSince: null })]), null);
});

test('Mitglied ohne aktiven Zaehlpunkt und Mitglied mit weiterem Zaehlpunkt landen in eigenen Abschnitten', () => {
    const digest = buildStuckMeterPointDigest([
        row(),
        row({ pointIdentifier: 'AT0030000000000000000000000999999', pointType: 'GENERATION' }),
        row({ memberNumber: 501, name: 'Max Beispiel', hasActivePoint: true, pointStatus: 'PENDING', reminderSent: '2026-09-24' }),
    ]);
    assert.ok(digest);
    assert.deepEqual(digest.counts, { notParticipating: 1, furtherPoint: 1, fresh: 0, olderPoints: 0 });
    assert.equal(digest.subject, 'Offene Zählpunkte: 1 Mitglied ohne aktiven Zählpunkt, 1 Mitglied mit weiterem offenen Zählpunkt');

    const text = digest.text;
    const first = text.indexOf('kein aktiver Zählpunkt (1)');
    const second = text.indexOf('nimmt mit einem anderen teil (1)');
    assert.ok(first > 0 && second > first);
    // beide Zaehlpunkte des Mitglieds unter einer Kopfzeile
    assert.equal(text.split('Nr. 500 Erika Muster').length - 1, 1);
    assert.match(text, /INVALID Verbrauch AT0030000000000000000000000123456/);
    assert.match(text, /INVALID Erzeugung AT0030000000000000000000000999999/);
    assert.match(text, /PENDING Verbrauch .*, Erinnerung am 24\.09\.2026/);
    assert.match(text, /Beitritt 05\.10\.2026/);
});

test('NEU: Schwelle in der letzten Woche ueberschritten, steht im Abschnitt oben', () => {
    const digest = buildStuckMeterPointDigest([
        row({ memberNumber: 510, ageDays: 40 }),
        row({ memberNumber: 511, ageDays: 15 }),
        row({ memberNumber: 512, ageDays: 21 }),
        row({ memberNumber: 513, ageDays: 22 }),
    ]);
    assert.ok(digest);
    assert.equal(digest.counts.fresh, 2);
    assert.match(digest.subject, /, 2 neu$/);
    assert.match(digest.signal, /2 neu seit letzter Woche/);
    const text = digest.text;
    assert.match(text, /NEU {2}Nr\. 511/);
    assert.match(text, /NEU {2}Nr\. 512/);
    assert.doesNotMatch(text, /NEU {2}Nr\. 513/);
    assert.ok(text.indexOf('Nr. 511') < text.indexOf('Nr. 510'));
});

test('aeltere Faelle werden nur gezaehlt', () => {
    const digest = buildStuckMeterPointDigest([
        row(),
        row({ memberNumber: 20, name: 'Alt Fall', ageDays: 700 }),
        row({ memberNumber: 20, name: 'Alt Fall', ageDays: 700, pointIdentifier: 'AT0030000000000000000000000777777' }),
    ]);
    assert.ok(digest);
    assert.equal(digest.counts.olderPoints, 2);
    assert.match(digest.text, /Ältere Fälle .*: 2 Zählpunkte bei 1 Mitglied, hier nicht einzeln gelistet\./);
    assert.doesNotMatch(digest.text, /Alt Fall/);
});

test('Signal-Fassung ohne Namen und Adressen', () => {
    const digest = buildStuckMeterPointDigest([row()]);
    assert.ok(digest);
    assert.doesNotMatch(digest.signal, /Erika|example\.org|AT003/);
});

test('Trafostation als Nachsatz, nur wenn welche fehlen', () => {
    assert.match(buildStuckMeterPointDigest([row()], { stationless: 3 })?.text ?? '', /3 Mitglieder mit aktivem Zählpunkt ohne Trafostation/);
    assert.doesNotMatch(buildStuckMeterPointDigest([row()])?.text ?? '', /Trafostation/);
});
