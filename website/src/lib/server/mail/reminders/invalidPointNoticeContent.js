// Anschreiben an ein Mitglied, dessen Zaehlpunkt der Netzbetreiber bei der
// Anmeldung abgelehnt hat (Status INVALID in EEG-Faktura). Die Erinnerung in
// memberReminders.js passt dafuer nicht: sie spricht nur von der fehlenden
// Datenfreigabe, hier stimmt aber meist die Zaehlpunktnummer oder der
// Vertragsinhaber nicht. Den konkreten Ablehnungsgrund kennt unsere DB
// nicht, deshalb nennt der Text die beiden haeufigsten Ursachen und bittet
// um Nummer und Vertragsinhaber.
//
// Zwei Fassungen: das Mitglied nimmt noch gar nicht teil (kein aktiver
// Zaehlpunkt), oder es nimmt teil und nur ein weiterer Zaehlpunkt fehlt.
//
// Reines Modul ohne SvelteKit-Importe (node:test); den Versand loest der
// Vorstand je Mitglied auf /board/members/invalid aus.

const TYPE_LABEL = { CONSUMPTION: 'Verbrauch', GENERATION: 'Erzeugung' };

const ESERVICE_URL = 'https://eservice.netzooe.at';

/** @param {unknown} value */
const escapeHtml = (value) => String(value ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** @param {string} isoDate JJJJ-MM-TT */
const formatDate = (isoDate) => {
    const [y, m, d] = isoDate.split('-');
    return `${d}.${m}.${y}`;
};

/** @param {string | null} type */
const typeLabel = (type) => TYPE_LABEL[/** @type {keyof typeof TYPE_LABEL} */ (type)] ?? 'Zählpunkt';

/**
 * @typedef {{ name: string | null, memberSince: string | null, hasActivePoint: boolean,
 *             points: { identifier: string, type: string | null }[] }} InvalidPointMember
 */

/**
 * @param {InvalidPointMember} member  points: die abgelehnten Zaehlpunkte (mindestens einer)
 * @returns {{ subject: string, html: string, text: string }}
 */
export function buildInvalidPointNotice(member) {
    const several = member.points.length > 1;
    const name = (member.name ?? '').trim();
    const greeting = name ? `Hallo ${name},` : 'Hallo,';

    /** @type {string} */
    let subject;
    /** @type {string[]} */
    let intro;
    /** @type {string} */
    let optOut;
    if (member.hasActivePoint) {
        const onlyGeneration = member.points.every((p) => p.type === 'GENERATION');
        subject = several
            ? 'ISCHLSTROM: Zählpunkte konnten nicht angemeldet werden'
            : 'ISCHLSTROM: Ein Zählpunkt konnte nicht angemeldet werden';
        intro = [
            'Sie nehmen bereits an der Erneuerbaren Energiegemeinschaft ISCHLSTROM teil.',
            several
                ? 'Weitere Zählpunkte konnten wir aber bisher nicht beim Netzbetreiber anmelden.'
                : 'Einen weiteren Zählpunkt konnten wir aber bisher nicht beim Netzbetreiber anmelden.',
            onlyGeneration
                ? 'Der Strom Ihrer PV-Anlage geht deshalb noch nicht an die Gemeinschaft.'
                : `Über ${several ? 'diese Zählpunkte' : 'diesen Zählpunkt'} tauschen Sie deshalb noch keinen Strom mit den anderen Mitgliedern.`,
        ];
        optOut = `Falls Sie ${several ? 'diese Zählpunkte' : 'diesen Zählpunkt'} nicht anmelden möchten, geben Sie uns bitte kurz Bescheid.`;
    } else {
        subject = 'Ihre Anmeldung bei ISCHLSTROM ist noch nicht abgeschlossen';
        intro = [
            `Sie haben sich ${member.memberSince ? `am ${formatDate(member.memberSince)} ` : ''}bei der Erneuerbaren Energiegemeinschaft ISCHLSTROM angemeldet.`,
            `Leider konnten wir ${several ? 'Ihre Zählpunkte' : 'Ihren Zählpunkt'} bisher nicht beim Netzbetreiber anmelden.`,
            'Sie tauschen deshalb noch keinen Strom mit den anderen Mitgliedern.',
        ];
        optOut = 'Falls Sie nicht mehr teilnehmen möchten, geben Sie uns bitte kurz Bescheid.';
    }

    const points = member.points.map((p) => `${typeLabel(p.type)}: ${p.identifier}`);

    const rejected = 'Die Netz OÖ hat die Anmeldung zurückgewiesen. Meistens liegt das an einem dieser beiden Punkte:';
    const causes = [
        'Die Zählpunktnummer stimmt nicht. Sie hat 33 Zeichen, beginnt mit AT003000 und steht auf Ihrer Stromrechnung oder im eService-Portal der Netz OÖ. Für die Einspeisung einer PV-Anlage gibt es eine eigene Nummer.',
        'Der Vertrag bei der Netz OÖ läuft auf einen anderen Namen als die Anmeldung bei uns, zum Beispiel auf den Partner oder die Vorbesitzerin.',
    ];
    const request = 'Bitte antworten Sie auf diese E-Mail und schicken Sie uns:';
    const requested = [
        'die Zählpunktnummer, so wie sie auf der Rechnung steht',
        'den Namen, auf den der Vertrag bei der Netz OÖ läuft',
    ];
    const next = [
        'Ein Foto der betreffenden Rechnungsseite genügt auch.',
        `Wir melden ${several ? 'die Zählpunkte' : 'den Zählpunkt'} dann neu an.`,
        `Danach erscheint im eService-Portal der Netz OÖ (${ESERVICE_URL}) unter „Datenfreigabe“ ein Eintrag von ISCHLSTROM, den Sie noch bestätigen müssen.`,
    ];
    const questions = 'Bei Fragen erreichen Sie uns jederzeit unter info@ischlstrom.org.';

    const text = [
        greeting,
        '',
        intro.join(' '),
        '',
        'Betroffen:',
        ...points.map((p) => `  ${p}`),
        '',
        rejected,
        '',
        ...causes.map((c, i) => `${i + 1}. ${c}`),
        '',
        request,
        '',
        ...requested.map((r) => `- ${r}`),
        '',
        next.join(' '),
        '',
        optOut,
        '',
        questions,
        '',
        'Beste Grüße,',
        'der Vorstand der',
        'EEG ISCHL STROM',
        'https://ischlstrom.org',
    ].join('\n');

    const html = [
        `<p>${escapeHtml(greeting)}</p>`,
        `<p>${escapeHtml(intro.join(' '))}</p>`,
        `<p>Betroffen:<br />${points.map(escapeHtml).join('<br />')}</p>`,
        `<p>${escapeHtml(rejected)}</p>`,
        `<ol>${causes.map((c) => `<li>${escapeHtml(c)}</li>`).join('')}</ol>`,
        `<p>${escapeHtml(request)}</p>`,
        `<ul>${requested.map((r) => `<li>${escapeHtml(r)}</li>`).join('')}</ul>`,
        `<p>${escapeHtml(next.join(' ')).replace(ESERVICE_URL, `<a href="${ESERVICE_URL}">${ESERVICE_URL}</a>`)}</p>`,
        `<p>${escapeHtml(optOut)}</p>`,
        `<p>${escapeHtml(questions)}</p>`,
        '<p>Beste Grüße,<br />der Vorstand der<br />EEG ISCHL STROM</p>',
        '<p><a href="https://ischlstrom.org">https://ischlstrom.org</a></p>',
    ].join('\n');

    return { subject, html, text };
}
