import { updateMissingMemberCoordinates } from "$lib/server/db/members/coordinates";
import { getMembersWithPendingWelcome } from "$lib/server/db/members/member";
import { getActiveMembersWithoutStation } from "$lib/server/db/members/memberChecks";
import { sendWelcomeEmails } from "$lib/server/mail/notifications/memberNotifications";
import { importMemberDataFromNextcloud } from "$lib/server/nextcloud/members/memberdata";
import { podlistStatus } from "$lib/server/podlist";


/** @type {import('./$types').PageServerLoad} */
export async function load({ fetch, params, parent, locals }) {

    const { file, messages, conflicts, checks } = await importMemberDataFromNextcloud();

    await updateMissingMemberCoordinates();

    // Zaehlpunktliste von Netz OOe (Podlist), aus dem Postfach importiert
    const podlist = await podlistStatus();

    const pendingActiveNotifications = await getMembersWithPendingWelcome();

    await sendWelcomeEmails(pendingActiveNotifications);

    // Nur neu angelegte Datensätze werden gelistet; Updates/Skips laufen
    // weiter und werden nur gezählt, damit ein Lauf ohne neue Datensätze
    // von einem fehlgeschlagenen Lauf unterscheidbar bleibt.
    /** @param {string} action */
    const countByAction = (action) =>
        messages.filter((m) => m.startsWith(`[${action}]`)).length;

    const inserted = messages
        .filter((m) => m.startsWith("[INSERTED]"))
        .map((m) => m.replace(/^\[INSERTED\]\s*/, ""));

    return {
        file,
        counts: {
            inserted: countByAction("INSERTED"),
            updated: countByAction("UPDATED"),
            skipped: countByAction("SKIPPED")
        },
        messages: inserted,
        // doppelt vergebene Mitgliedsnummern, nicht importiert (memberdata.js)
        conflicts,
        // Tarif, Aktivierungsdatum, Besitzwechsel (masterdataChecks.js)
        checks,
        // Mitglieder mit aktivem Zaehlpunkt ohne Trafostation (memberChecks.js)
        stationless: await getActiveMembersWithoutStation(),
        podlist
    }

}
