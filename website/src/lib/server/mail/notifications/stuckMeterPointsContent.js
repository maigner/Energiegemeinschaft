// Inhalt der Wochenmeldung "Offene Zaehlpunkte" an den Vorstand: aus den
// Zeilen von getStuckMeasurementPoints (db/members/memberChecks.js) werden
// Betreff, Mailtext und die Signal-Kurzfassung. Reines Modul ohne
// SvelteKit-Importe, damit es mit node:test pruefbar ist; den Versand macht
// stuckMeterPoints.js.

// Ab so vielen Tagen nach dem Beitritt gilt ein nicht aktiver Zaehlpunkt als
// haengend (vorher laeuft die Anmeldung normal: Datenfreigabe im
// eService-Portal, Erinnerung an das Mitglied nach 7 Tagen).
export const STUCK_AFTER_DAYS = 14;

// Die Meldung kommt woechentlich: Faelle, die in den letzten 7 Tagen ueber
// die Schwelle gerutscht sind, stehen als NEU ganz oben in ihrem Abschnitt.
export const NEW_WITHIN_DAYS = 7;

// Aeltere Faelle werden nur noch gezaehlt. Sonst listet die Mail auf Dauer
// jede Woche dieselben Altlasten (der Import entfernt Zaehlpunkte nie, auch
// wenn sie in EEG-Faktura geloescht wurden), und niemand liest sie mehr.
export const DETAIL_MAX_AGE_DAYS = 365;

const IMPORT_PAGE_URL = 'https://ischlstrom.org/board/members/import';
const INVALID_PAGE_URL = 'https://ischlstrom.org/board/members/invalid';

const TYPE_LABEL = { CONSUMPTION: 'Verbrauch', GENERATION: 'Erzeugung' };

/** @param {string | null} isoDate JJJJ-MM-TT */
const formatDate = (isoDate) => {
    if (!isoDate) return 'unbekannt';
    const [y, m, d] = isoDate.split('-');
    return `${d}.${m}.${y}`;
};

/**
 * @typedef {{ memberNumber: number, name: string | null, email: string | null,
 *             memberSince: string | null, ageDays: number | null,
 *             pointIdentifier: string, pointType: string | null, pointStatus: string,
 *             reminderSent: string | null, hasActivePoint: boolean }} StuckPointRow
 */

/** @param {StuckPointRow[]} rows */
const groupByMember = (rows) => {
    const members = new Map();
    for (const row of rows) {
        let member = members.get(row.memberNumber);
        if (!member) {
            member = {
                memberNumber: row.memberNumber,
                name: row.name,
                email: row.email,
                memberSince: row.memberSince,
                ageDays: row.ageDays,
                hasActivePoint: row.hasActivePoint,
                points: [],
            };
            members.set(row.memberNumber, member);
        }
        member.points.push(row);
    }
    return [...members.values()];
};

/** @param {{ ageDays: number | null }} member */
const isNew = (member) => member.ageDays !== null && member.ageDays <= STUCK_AFTER_DAYS + NEW_WITHIN_DAYS;
/** @param {{ ageDays: number | null }} member */
const isOld = (member) => member.ageDays === null || member.ageDays > DETAIL_MAX_AGE_DAYS;

/** @param {ReturnType<typeof groupByMember>[number]} member */
const memberLines = (member) => {
    const contact = member.email?.trim() ? ` <${member.email.trim()}>` : '';
    const lines = [
        `${isNew(member) ? 'NEU  ' : '     '}Nr. ${member.memberNumber} ${(member.name ?? '').trim()}${contact}, Beitritt ${formatDate(member.memberSince)}`,
    ];
    for (const point of member.points) {
        const type = TYPE_LABEL[/** @type {keyof typeof TYPE_LABEL} */ (point.pointType)] ?? point.pointType ?? 'Typ unbekannt';
        const reminder = point.reminderSent ? `, Erinnerung am ${formatDate(point.reminderSent)}` : '';
        lines.push(`       ${point.pointStatus} ${type} ${point.pointIdentifier}${reminder}`);
    }
    return lines;
};

/**
 * Neue zuerst, sonst juengster Beitritt zuerst (so kommen die Zeilen aus der DB).
 * @param {ReturnType<typeof groupByMember>} members
 */
const newFirst = (members) => [...members.filter(isNew), ...members.filter((m) => !isNew(m))];

/**
 * @param {StuckPointRow[]} rows
 * @param {{ stationless?: number }} [options]  stationless: Mitglieder mit aktivem
 *        Zaehlpunkt ohne Trafostation, als Nachsatz in der Mail
 * @returns {{ subject: string, text: string, signal: string,
 *             counts: { notParticipating: number, furtherPoint: number, fresh: number, olderPoints: number } } | null}
 *          null, wenn es keinen Fall aus den letzten zwoelf Monaten gibt
 */
export function buildStuckMeterPointDigest(rows, { stationless = 0 } = {}) {
    const members = groupByMember(rows);
    const recent = members.filter((m) => !isOld(m));
    if (recent.length === 0) return null;

    const older = members.filter(isOld);
    const notParticipating = newFirst(recent.filter((m) => !m.hasActivePoint));
    const furtherPoint = newFirst(recent.filter((m) => m.hasActivePoint));
    const fresh = recent.filter(isNew).length;
    const olderPoints = older.reduce((sum, m) => sum + m.points.length, 0);

    /** @param {number} n @param {string} one @param {string} many */
    const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

    const lines = [
        `Zählpunkte, die mehr als ${STUCK_AFTER_DAYS} Tage nach dem Beitritt nicht aktiv sind`,
        '(Status laut EEG-Faktura). NEU = seit der letzten Wochenmeldung dazugekommen.',
        '',
    ];

    if (notParticipating.length > 0) {
        lines.push(`Mitglied nimmt noch nicht teil, kein aktiver Zählpunkt (${notParticipating.length}):`, '');
        for (const member of notParticipating) lines.push(...memberLines(member));
        lines.push('');
    }
    if (furtherPoint.length > 0) {
        lines.push(`Weiterer Zählpunkt offen, Mitglied nimmt mit einem anderen teil (${furtherPoint.length}):`, '');
        for (const member of furtherPoint) lines.push(...memberLines(member));
        lines.push('');
    }
    if (older.length > 0) {
        lines.push(
            `Ältere Fälle (Beitritt vor mehr als zwölf Monaten oder ohne Beitrittsdatum): ${plural(olderPoints, 'Zählpunkt', 'Zählpunkte')}`
            + ` bei ${plural(older.length, 'Mitglied', 'Mitgliedern')}, hier nicht einzeln gelistet.`,
            '',
        );
    }

    lines.push(
        'Bedeutung der Status:',
        '  INIT     in EEG-Faktura angelegt, Anmeldung beim Netzbetreiber nicht gestartet',
        '  PENDING  Anmeldung läuft, die Datenfreigabe des Mitglieds im eService-Portal fehlt',
        '  INVALID  Anmeldung fehlgeschlagen, Zählpunktnummer und Inhaber prüfen',
        `           Anschreiben an das Mitglied: ${INVALID_PAGE_URL}`,
    );

    if (stationless > 0) {
        lines.push(
            '',
            `Außerdem: ${plural(stationless, 'Mitglied', 'Mitglieder')} mit aktivem Zählpunkt ohne Trafostation,`,
            `Liste auf ${IMPORT_PAGE_URL}`,
        );
    }

    const summary = [
        notParticipating.length > 0 ? `${plural(notParticipating.length, 'Mitglied', 'Mitglieder')} ohne aktiven Zählpunkt` : null,
        furtherPoint.length > 0 ? `${plural(furtherPoint.length, 'Mitglied', 'Mitglieder')} mit weiterem offenen Zählpunkt` : null,
    ].filter(Boolean).join(', ');
    const freshNote = fresh > 0 ? `, ${fresh} neu` : '';

    return {
        subject: `Offene Zählpunkte: ${summary}${freshNote}`,
        text: lines.join('\n'),
        // ohne Namen und Adressen, die Einzelheiten stehen in der Mail
        signal: `Offene Zählpunkte (Wochenmeldung): ${summary}${freshNote ? `${freshNote} seit letzter Woche` : ''}. Einzelheiten in der Mail an info@ischlstrom.org.`,
        counts: { notParticipating: notParticipating.length, furtherPoint: furtherPoint.length, fresh, olderPoints },
    };
}
