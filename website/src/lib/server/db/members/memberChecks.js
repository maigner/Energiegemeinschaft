// Pruefungen am Mitgliederbestand, die nicht aus dem Masterdata-Sheet,
// sondern aus der DB kommen: haengende Zaehlpunkte (Wochenmeldung an den
// Vorstand, mail/notifications/stuckMeterPoints.js) und Mitglieder ohne
// Trafostation (Hinweis auf /board/members/import).

import { middlewareDbConnection } from "$lib/server/db/db";

/**
 * Zaehlpunkte, die nicht aktiv geworden sind (INIT, PENDING, INVALID),
 * obwohl der Beitritt laenger als afterDays Tage zurueckliegt. Seit wann ein
 * Zaehlpunkt seinen Status hat, steht nirgends; das Beitrittsdatum ist die
 * Naeherung, die auch die Erinnerung an das Mitglied verwendet. Ein spaeter
 * ergaenzter Zaehlpunkt eines alten Mitglieds wird deshalb sofort gemeldet.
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
