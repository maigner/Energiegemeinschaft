// Pruefungen am Mitgliederbestand, die nicht aus dem Masterdata-Sheet,
// sondern aus der DB kommen: haengende Zaehlpunkte (Wochenmeldung an den
// Vorstand, mail/notifications/stuckMeterPoints.js), Mitglieder ohne
// Trafostation (Hinweis auf /board/members/import) und Mitglieder mit
// abgelehntem Zaehlpunkt (Anschreiben von /board/members/invalid).

import { middlewareDbConnection } from "$lib/server/db/db";

/**
 * Zaehlpunkte, die nicht aktiv geworden sind (INIT, PENDING, INVALID),
 * obwohl der Beitritt laenger als afterDays Tage zurueckliegt. Seit wann ein
 * Zaehlpunkt seinen Status hat, steht nirgends; das Beitrittsdatum ist die
 * Naeherung, die auch die Erinnerung an das Mitglied verwendet. Ein spaeter
 * ergaenzter Zaehlpunkt eines alten Mitglieds wird deshalb sofort gemeldet.
 * Als nicht mehr relevant markierte Zaehlpunkte (notifications_muted_at)
 * fehlen.
 *
 * @param {number} afterDays
 */
export const getStuckMeasurementPoints = async (afterDays) => {
    const sql = await middlewareDbConnection();
    try {
        const result = await sql.query(`
            SELECT
                m.identifier AS "memberNumber",
                m.name,
                m.email,
                TO_CHAR(m.member_since, 'YYYY-MM-DD') AS "memberSince",
                (CURRENT_DATE - m.member_since)::int AS "ageDays",
                mp.identifier AS "pointIdentifier",
                mp.type AS "pointType",
                mp.status AS "pointStatus",
                TO_CHAR(mp.activation_reminder_sent_at AT TIME ZONE 'Europe/Vienna', 'YYYY-MM-DD') AS "reminderSent",
                EXISTS (
                    SELECT 1 FROM members_measurementpoint a
                    WHERE a.member_id = m.id AND a.status = 'ACTIVE'
                ) AS "hasActivePoint"
            FROM members_member m
            JOIN members_measurementpoint mp ON mp.member_id = m.id
            WHERE mp.status IN ('INIT', 'PENDING', 'INVALID')
            AND mp.notifications_muted_at IS NULL
            AND (m.member_since IS NULL OR m.member_since < CURRENT_DATE - $1::int)
            ORDER BY m.member_since DESC NULLS LAST, m.identifier, mp.type, mp.identifier
        `, [afterDays]);
        return result.rows;
    } finally {
        sql.release();
    }
};

/**
 * Mitglieder mit aktivem Zaehlpunkt, denen keine Trafostation zugeordnet
 * ist (members_member.transformer_station_id). Die Zuordnung pflegt der
 * Vorstand von Hand im Django-Admin; ohne sie fehlt das Mitglied in der
 * Bilanz je Trafostation auf /board/map.
 */
export const getActiveMembersWithoutStation = async () => {
    const sql = await middlewareDbConnection();
    try {
        const result = await sql.query(`
            SELECT
                m.identifier AS "memberNumber",
                m.name,
                m.street,
                m.hnr,
                m.zip,
                m.city
            FROM members_member m
            WHERE m.transformer_station_id IS NULL
            AND EXISTS (
                SELECT 1 FROM members_measurementpoint a
                WHERE a.member_id = m.id AND a.status = 'ACTIVE'
            )
            ORDER BY m.identifier
        `);
        return result.rows;
    } finally {
        sql.release();
    }
};

/**
 * Mitglieder mit mindestens einem abgelehnten Zaehlpunkt (Status INVALID),
 * je Mitglied eine Zeile mit allen abgelehnten Zaehlpunkten. Zuerst die
 * Mitglieder, die noch gar nicht teilnehmen, darin der juengste Beitritt
 * zuerst. noticeSentAt: wann das Anschreiben fuer den Zaehlpunkt hinausging
 * (members_measurementpoint.invalid_notice_sent_at, Migration 0044).
 * Als nicht mehr relevant markierte Zaehlpunkte fehlen, sie stehen damit
 * auch nicht im Anschreiben.
 *
 * @param {number | null} [memberNumber]  nur dieses Mitglied (Versand-Aktion)
 * @returns {Promise<{ memberNumber: number, name: string | null, email: string | null,
 *                     memberSince: string | null, hasActivePoint: boolean,
 *                     points: { id: number, identifier: string, type: string | null, noticeSentAt: string | null }[] }[]>}
 */
export const getMembersWithInvalidPoints = async (memberNumber = null) => {
    const sql = await middlewareDbConnection();
    try {
        const result = await sql.query(`
            SELECT
                m.identifier AS "memberNumber",
                m.name,
                m.email,
                TO_CHAR(m.member_since, 'YYYY-MM-DD') AS "memberSince",
                EXISTS (
                    SELECT 1 FROM members_measurementpoint a
                    WHERE a.member_id = m.id AND a.status = 'ACTIVE'
                ) AS "hasActivePoint",
                json_agg(json_build_object(
                    'id', mp.id,
                    'identifier', mp.identifier,
                    'type', mp.type,
                    'noticeSentAt', mp.invalid_notice_sent_at
                ) ORDER BY mp.type, mp.identifier) AS points
            FROM members_member m
            JOIN members_measurementpoint mp ON mp.member_id = m.id
            WHERE mp.status = 'INVALID'
            AND mp.notifications_muted_at IS NULL
            AND ($1::int IS NULL OR m.identifier = $1::int)
            GROUP BY m.id
            ORDER BY "hasActivePoint", m.member_since DESC NULLS LAST, m.identifier
        `, [memberNumber]);
        return result.rows;
    } finally {
        sql.release();
    }
};

/**
 * Anschreiben "Zaehlpunkt abgelehnt" als verschickt vermerken.
 * @param {number[]} pointIds  members_measurementpoint.id
 */
export const markInvalidNoticeSent = async (pointIds) => {
    const sql = await middlewareDbConnection();
    try {
        await sql.query(`
            UPDATE members_measurementpoint
            SET invalid_notice_sent_at = NOW()
            WHERE id = ANY($1::bigint[]) AND status = 'INVALID'
        `, [pointIds]);
    } finally {
        sql.release();
    }
};

/**
 * Nicht aktive Zaehlpunkte, die der Vorstand als nicht mehr relevant
 * markiert hat (notifications_muted_at, Migration 0045): keine
 * Wochenmeldung, keine Erinnerung, kein Anschreiben. Wird ein solcher
 * Zaehlpunkt doch noch aktiv, zaehlt die Markierung nicht mehr.
 */
export const getMutedPoints = async () => {
    const sql = await middlewareDbConnection();
    try {
        const result = await sql.query(`
            SELECT
                mp.id,
                mp.identifier,
                mp.type,
                mp.status,
                mp.notifications_muted_at AS "mutedAt",
                m.identifier AS "memberNumber",
                m.name
            FROM members_measurementpoint mp
            JOIN members_member m ON m.id = mp.member_id
            WHERE mp.notifications_muted_at IS NOT NULL
            AND mp.status <> 'ACTIVE'
            ORDER BY mp.notifications_muted_at DESC, mp.identifier
        `);
        return result.rows;
    } finally {
        sql.release();
    }
};

/**
 * Zaehlpunkt als nicht mehr relevant markieren oder wieder aufnehmen.
 * @param {number} pointId  members_measurementpoint.id
 * @param {boolean} muted
 * @returns {Promise<boolean>} false, wenn es den Zaehlpunkt nicht gibt
 */
export const setPointMuted = async (pointId, muted) => {
    const sql = await middlewareDbConnection();
    try {
        const result = await sql.query(`
            UPDATE members_measurementpoint
            SET notifications_muted_at = CASE WHEN $2::boolean THEN NOW() ELSE NULL END
            WHERE id = $1::bigint
        `, [pointId, muted]);
        return (result.rowCount ?? 0) > 0;
    } finally {
        sql.release();
    }
};
