import { fail } from "@sveltejs/kit";
import { getMembersWithInvalidPoints, getMutedPoints, markInvalidNoticeSent, setPointMuted } from "$lib/server/db/members/memberChecks";
import { buildInvalidPointNotice } from "$lib/server/mail/reminders/invalidPointNoticeContent.js";
import { relayMemberNotice } from "$lib/server/mail/smtp";

// Anschreiben an Mitglieder mit abgelehntem Zaehlpunkt (Status INVALID). Der
// Vorstand loest es je Mitglied aus, nie automatisch: ein Teil der
// INVALID-Zaehlpunkte sind Tippfehler oder Altlasten neben einem aktiven
// Zaehlpunkt, dort waere ein Anschreiben falsch. Versand nur per POST
// (Aktion), nicht beim Laden - siehe poke/+page.server.js.

/** @type {import('./$types').PageServerLoad} */
export async function load() {
    const members = await getMembersWithInvalidPoints();
    return {
        // als nicht mehr relevant markiert: keine Wochenmeldung, keine
        // Erinnerung, kein Anschreiben (setPointMuted)
        muted: await getMutedPoints(),
        members: members.map((member) => {
            const notice = buildInvalidPointNotice(member);
            const sentDates = member.points.map((p) => p.noticeSentAt).filter(Boolean).sort();
            return {
                memberNumber: member.memberNumber,
                name: (member.name ?? "").trim(),
                email: (member.email ?? "").trim(),
                memberSince: member.memberSince,
                hasActivePoint: member.hasActivePoint,
                points: member.points.map((p) => ({ id: p.id, identifier: p.identifier, type: p.type })),
                // juengster Versand; ein spaeter dazugekommener Zaehlpunkt ist noch offen
                noticeSentAt: sentDates.at(-1) ?? null,
                allNotified: sentDates.length === member.points.length,
                subject: notice.subject,
                preview: notice.text
            };
        })
    };
}

/**
 * Zaehlpunkt aus dem Formular als nicht mehr relevant markieren (true) oder
 * wieder aufnehmen (false).
 * @param {Request} request
 * @param {boolean} muted
 */
const mutePoint = async (request, muted) => {
    const form = await request.formData();
    const pointId = Number(form.get("pointId"));
    if (!Number.isInteger(pointId) || pointId <= 0) {
        return fail(400, { memberNumber: null, error: "Ungültiger Zählpunkt." });
    }
    if (!(await setPointMuted(pointId, muted))) {
        return fail(404, { memberNumber: null, error: "Diesen Zählpunkt gibt es nicht mehr." });
    }
    return { memberNumber: null, muted };
};

/** @type {import('./$types').Actions} */
export const actions = {
    mute: ({ request }) => mutePoint(request, true),
    unmute: ({ request }) => mutePoint(request, false),
    send: async ({ request }) => {
        const form = await request.formData();
        const memberNumber = Number(form.get("memberNumber"));
        if (!Number.isInteger(memberNumber) || memberNumber <= 0) {
            return fail(400, { memberNumber: null, error: "Ungültige Mitgliedsnummer." });
        }

        // frisch aus der DB, nicht aus dem Formular: der Status kann sich
        // seit dem Laden der Seite geaendert haben
        const [member] = await getMembersWithInvalidPoints(memberNumber);
        if (!member) {
            return fail(404, { memberNumber, error: "Dieses Mitglied hat keinen abgelehnten Zählpunkt mehr." });
        }
        const email = (member.email ?? "").trim();
        if (!email) {
            return fail(400, { memberNumber, error: "Für dieses Mitglied ist keine E-Mail-Adresse hinterlegt." });
        }

        const notice = buildInvalidPointNotice(member);
        try {
            await relayMemberNotice(email, notice.subject, notice.html, notice.text);
        } catch (error) {
            // keine Adresse loggen, nur die Mitgliedsnummer
            console.error(`invalid point notice for member ${memberNumber} failed:`, error instanceof Error ? error.message : error);
            return fail(502, { memberNumber, error: "Der Versand ist fehlgeschlagen, es wurde nichts vermerkt." });
        }
        await markInvalidNoticeSent(member.points.map((p) => p.id));
        return { memberNumber, sent: true };
    }
};
