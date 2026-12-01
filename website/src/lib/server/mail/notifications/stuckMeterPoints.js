// Wochenmeldung "Offene Zaehlpunkte" an den Vorstand.
//
// Ein Beitritt ist erst abgeschlossen, wenn der Zaehlpunkt ACTIVE ist. Bleibt
// er auf INIT, PENDING oder INVALID stehen, merkt das bisher niemand: die
// Erinnerung an das Mitglied (reminders/memberReminders.js) geht einmal und
// nur bei PENDING hinaus, fuer INIT und INVALID gab es gar keine Nachricht
// (Pruefung der Beitritte am 2026-12-01: vier neue Mitglieder ohne einen
// einzigen aktiven Zaehlpunkt, das aelteste seit gut neun Wochen).
//
// Der Cron sendStuckMeterPointDigest (montags 08:00) schickt deshalb eine
// Sammelmail an info@ischlstrom.org mit allen Zaehlpunkten, die mehr als
// STUCK_AFTER_DAYS Tage nach dem Beitritt nicht aktiv sind, und dieselbe
// Meldung als Kurzfassung ohne Namen per Signal (SIGNAL_* in .env, ohne
// Konfiguration bleibt es bei der Mail). Gibt es keinen Fall, geht nichts
// hinaus. Sie ersetzt die fruehere Einzelmail je PENDING-Zaehlpunkt
// ("Auf Erinnerung nicht reagiert").

import { env } from '$env/dynamic/private';
import { getStuckMeasurementPoints, getActiveMembersWithoutStation } from '$lib/server/db/members/memberChecks';
import { relayPlain } from '$lib/server/mail/smtp';
import { signalConfigFromEnv, sendSignal } from '$lib/server/signal';
import { STUCK_AFTER_DAYS, buildStuckMeterPointDigest } from './stuckMeterPointsContent.js';

export async function sendStuckMeterPointDigest() {
    try {
        const rows = await getStuckMeasurementPoints(STUCK_AFTER_DAYS);
        const stationless = (await getActiveMembersWithoutStation()).length;
        const digest = buildStuckMeterPointDigest(rows, { stationless });
        if (!digest) {
            console.log('sendStuckMeterPointDigest: keine offenen Zählpunkte');
            return;
        }

        // Mail und Signal unabhaengig voneinander: faellt ein Kanal aus,
        // kommt die Meldung ueber den anderen an
        try {
            await relayPlain(digest.subject, digest.text);
        } catch (error) {
            console.error('sendStuckMeterPointDigest: Mail fehlgeschlagen:', error instanceof Error ? error.message : error);
        }
        try {
            await sendSignal(signalConfigFromEnv(env), digest.signal);
        } catch (error) {
            console.error('sendStuckMeterPointDigest: Signal fehlgeschlagen:', error instanceof Error ? error.message : error);
        }

        // nur Zahlen loggen, keine Namen oder Adressen
        const { notParticipating, furtherPoint, fresh, olderPoints } = digest.counts;
        console.log(`sendStuckMeterPointDigest: ${notParticipating} Mitglieder ohne aktiven Zählpunkt, ${furtherPoint} mit weiterem offenen, ${fresh} neu, ${olderPoints} ältere Zählpunkte`);
    } catch (error) {
        console.error('sendStuckMeterPointDigest failed:', error instanceof Error ? error.message : error);
    }
}
