import { middlewareDbConnection } from "$lib/server/db/db";


export const getBoardMemberByEmail = async (email: string) => {
    if (!email) return null;
    const sql = await middlewareDbConnection();
    const result = await sql.query(`SELECT * FROM members_member
    where lower(btrim(email)) = lower(btrim($1)) and board_member = true`, [email]);
    sql.release();
    return (result?.rows.length > 0 ? result?.rows[0] : null);
};

export const getCommunityMembersByEmail = async (email: string) => {
    if (!email) return null;
    const sql = await middlewareDbConnection();
    const result = await sql.query(`SELECT * FROM members_member
    where lower(btrim(email)) = lower(btrim($1))`, [email]);
    sql.release();
    return (result?.rows.length > 0 ? result?.rows : null);
};

//getUserByEmail
export const getUsersByEmail = async (email: string) => {
    if (!email) return null;
    const sql = await middlewareDbConnection();
    const result = await sql.query(`SELECT * FROM members_member
    where lower(btrim(email)) = lower(btrim($1))`, [email]);
    sql.release();
    return (result?.rows.length > 0 ? result?.rows : null);
};



export const completedMembershipApprovalTasks = async (boardMemberId: string, new_member_emails: string[]) => {

    const sql = await middlewareDbConnection();
    const result = await sql.query(`
        select * 
        from members_boardapproval mba
        inner join members_member member
        on mba.member_id = member.id
        where
        member.id = $2
        and new_member_email = any ($1)`, [new_member_emails, boardMemberId]);
    sql.release();
    const rows = result?.rows;

    const opentasks = rows.map((it: any) => it.new_member_email);
    //console.log(opentasks)
    return opentasks
};


export const getAllMembershipApprovalTasks = async () => {

    const sql = await middlewareDbConnection();
    const result = await sql.query(`
        select * 
        from members_memberapprovaltask
        `);
    sql.release();
    const rows = result?.rows;

    const status = rows.map((row: { name: any; address: any; email: any; }) => {
        return {
            name: "membershipApproval",
            data: {
                newMember: {
                    name: row.name,
                    address: row.address,
                    email: row.email
                }
            }
        }
    }
    );
    //console.log(status);
    return status

};



export const answerToMembershipApproval = async (
    boardMemberId: number, newMemberName: string, answer: string, newMemberEmail: string) => {

    const client = await middlewareDbConnection();

    try {
        await client.query('BEGIN');
        const selectQuery = `
        SELECT member_id, new_member_email 
        FROM members_boardapproval 
        WHERE member_id = $1
        and new_member_email like $2
        `;

        const selectValues = [boardMemberId, newMemberEmail];
        const { rows } = await client.query(selectQuery, selectValues);

        if (!rows[0]) {

            await client.query(`
            insert into 
            members_boardapproval (date_time, member_id, new_member_approved, answer, new_member_email)
            values (NOW(), $1, $2, $3, $4)
            `, [boardMemberId, newMemberName, answer, newMemberEmail]);
        }

        await client.query('COMMIT');
        //console.log('Transaction committed successfully');
    } catch (e) {
        await client.query('ROLLBACK');
        console.error('Error executing transaction:', e);
    } finally {
        client.release();
    }
};



export const getTaskStatus = async (newMemberEmails: string[]) => {

    const sql = await middlewareDbConnection();
    const result = await sql.query(`
        select count(*), mba.answer, mba.new_member_email, mba.new_member_approved 
        from members_boardapproval mba
        where new_member_email = any ($1)
        group by mba.answer, mba.new_member_email, mba.new_member_approved
        `, [newMemberEmails]);
    sql.release();
    const rows = result?.rows;

    //console.log(rows);

    let taskStatus: Record<string, any> = {};

    const status = rows.map((row: { new_member_approved: string; answer: string; count: string; }) => {
        if (!(row.new_member_approved in taskStatus)) {
            taskStatus[row.new_member_approved] = {
                Ja: 0,
                Nein: 0
            };
        }
        taskStatus[row.new_member_approved][row.answer] = parseInt(row.count)
    }
    );

    //console.log(taskStatus);

    // filter for tasks where JA < 7 (num board members)
    taskStatus = Object.fromEntries(
        Object.entries(taskStatus).filter(([key, value]) => value.Ja < 7)
    );

    //console.log(taskStatus);

    return taskStatus
};


export const getMemberLocations = async () => {

    const sql = await middlewareDbConnection();
    // Trafostation (members_transformerstation) mitliefern, damit die Karte
    // Mitglieder am selben Ortsnetz gemeinsam hervorheben kann.
    const result = await sql.query(`
        select m.id, m.email, m.name, m.latitude, m.longitude,
               t.id as station_id,
               t.identifier as station_identifier,
               t.name as station_name
        from members_member m
        left join members_transformerstation t on t.id = m.transformer_station_id
        order by m.id
        `);
    sql.release();
    const rows = result?.rows;
    return rows;

};


export const getNumberOfMembersStats = async () => {

    const sql = await middlewareDbConnection();
    const result = await sql.query(`
        WITH date_series AS (
        SELECT generate_series(
                    date_trunc('day', '2024-01-01'::date),
                    date_trunc('day', CURRENT_DATE),
                    '1 day'::interval
            ) AS month
        )
        SELECT
            month, count(m.identifier) as num_members
        FROM
            date_series, members_member m
        WHERE m.member_since <= month
        group by month
        order by month
        ;
        `);
    sql.release();
    const rows = result?.rows;
    return rows;

};



export const getMeasurementPoints = async () => {

    const sql = await middlewareDbConnection();
    const result = await sql.query(`
        select 
            mp.id as mp_id, mp.identifier as mp_identifier, 
            * from members_measurementpoint mp, members_member m
        where mp.member_id = m.id
        ;
        `);
    sql.release();
    const rows = result?.rows;
    return rows;

};


export const getAverageMetrics = async (memberId: number, startDate: any, endDate: any) => {
    const sql = await middlewareDbConnection();
    // Tageszeit-Buckets explizit in Lokalzeit; unvollständig gelieferte Tage
    // (Zeilen da, Werte 0 -- siehe daily_metering_quality) würden den
    // Durchschnitt nach unten verfälschen und bleiben draußen.
    const result = await sql.query(`
            select
                member.name,
                member.identifier as member_identifier,
                p.type as point_type,
                metercode.description as metric_name,
                (m.timestamp at time zone 'Europe/Vienna')::time as time,
                avg(m.value) * 4 as avg_value,
                'kW' as unit
            from metering_measurement m
            inner join members_measurementpoint p on p.id = m.measurement_point_id
            inner join public.members_member member on member.id = p.member_id
            inner join public.metering_metercode metercode on metercode.id = m.meter_code_id
            left join (
                select day, bool_or(is_complete) as is_complete
                from daily_metering_quality
                group by day
            ) quality on quality.day = (m.timestamp at time zone 'Europe/Vienna')::date

            where member.identifier = $1
            and p.status like 'ACTIVE'
            and metercode.description not like 'Anteil gemeinschaftliche Erzeugung'
            and m.timestamp BETWEEN $2 AND $3
            and coalesce(quality.is_complete, true)
            group by member.name, member.identifier, p.type, metercode.description, (m.timestamp at time zone 'Europe/Vienna')::time
            order by time
            ;
        `, [memberId, startDate, endDate]);

    sql.release();
    const rows = result?.rows;
    return rows;
};


// Summen in kWh je Metrik über den Zeitraum (gleiche Qualitätsfilterung wie
// getAverageMetrics, damit Kacheln und Kurve dieselbe Datenbasis zeigen).
export const getMetricTotals = async (memberId: number, startDate: any, endDate: any) => {
    const sql = await middlewareDbConnection();
    const result = await sql.query(`
            select
                metercode.description as metric_name,
                sum(m.value) as total_kwh
            from metering_measurement m
            inner join members_measurementpoint p on p.id = m.measurement_point_id
            inner join public.members_member member on member.id = p.member_id
            inner join public.metering_metercode metercode on metercode.id = m.meter_code_id
            left join (
                select day, bool_or(is_complete) as is_complete
                from daily_metering_quality
                group by day
            ) quality on quality.day = (m.timestamp at time zone 'Europe/Vienna')::date

            where member.identifier = $1
            and p.status like 'ACTIVE'
            and metercode.description not like 'Anteil gemeinschaftliche Erzeugung'
            and m.timestamp BETWEEN $2 AND $3
            and coalesce(quality.is_complete, true)
            group by metercode.description
            ;
        `, [memberId, startDate, endDate]);

    sql.release();
    return result?.rows;
};


export const getMemberMeasurementPoints = async (memberIdentifier: number) => {
    const sql = await middlewareDbConnection();
    const result = await sql.query(`
        select p.identifier, p.type, p.status
        from members_measurementpoint p
        inner join members_member m on m.id = p.member_id
        where m.identifier = $1
        order by p.type, p.identifier
        ;
        `, [memberIdentifier]);
    sql.release();
    return result?.rows;
};


export const getMetricTimestampRange = async (memberId: number) => {
    const sql = await middlewareDbConnection();
    const result = await sql.query(`
        select member.identifier, min(m.timestamp) as first_timestamp, max(m.timestamp) as last_timestamp,
            extract(YEAR FROM min(m.timestamp)) as first_year,
            extract(YEAR FROM max(m.timestamp)) as last_year,
            extract(MONTH FROM min(m.timestamp)) as first_month,
            extract(MONTH FROM max(m.timestamp)) as last_month
        from metering_measurement m
        inner join public.members_measurementpoint mp on mp.id = m.measurement_point_id
        inner join public.members_member member on member.id = mp.member_id
        where member.identifier = $1
        group by member.identifier;
        `, [memberId]);

    sql.release();
    const rows = result?.rows;

    if (rows.length == 1) {
        return rows[0];
    } else {
        return null;
    }

};


export const getMembers = async () => {
    const sql = await middlewareDbConnection();

    // Zählpunkt-Status je Mitglied:
    // ACTIVE = in der EEG aktiv; PENDING/APPROVED/INIT/INVALID = Aktivierung
    // noch ausständig; INACTIVE/REJECTED = beendet (zählt nur zu total)
    const result = await sql.query(`
        SELECT
            m.id,
            m.identifier,
            m.email,
            m.name,
            m.first_name AS "firstName",
            m.last_name AS "lastName",
            m.street,
            m.hnr,
            m.zip,
            m.city,
            m.latitude,
            m.longitude,
            TO_CHAR(m.member_since, 'YYYY-MM-DD') AS "memberSince",
            COALESCE(mp.total, 0)::int  AS "pointsTotal",
            COALESCE(mp.active, 0)::int AS "pointsActive",
            COALESCE(mp.open, 0)::int   AS "pointsOpen"
        FROM members_member m
        LEFT JOIN (
            SELECT
                member_id,
                count(*) AS total,
                count(*) FILTER (WHERE status = 'ACTIVE') AS active,
                count(*) FILTER (WHERE status IN ('PENDING', 'APPROVED', 'INIT', 'INVALID')) AS open
            FROM members_measurementpoint
            GROUP BY member_id
        ) mp ON mp.member_id = m.id
        order by m.member_since desc;
    `);

    sql.release();

    return result?.rows;
};


export const getMember = async (identifier: number) => {
    const sql = await middlewareDbConnection();

    const result = await sql.query(`
        SELECT
            id,
            identifier,
            email,
            name,
            first_name AS "firstName",
            last_name AS "lastName",
            street,
            hnr,
            zip,
            city,
            latitude,
            longitude,
            TO_CHAR(member_since, 'YYYY-MM-DD') AS "memberSince"
        FROM members_member
        WHERE identifier = $1
        LIMIT 1;
    `, [identifier]);

    sql.release();

    return result?.rows?.[0] ?? null;
};

export const getMembersWithPendingWelcome = async () => {
    const sql = await middlewareDbConnection();
    const result = await sql.query(`
    SELECT
      m.id,
      m.identifier,
      m.email,
      m.name,
      m.first_name AS "firstName",
      m.last_name  AS "lastName",
      m.street,
      m.hnr,
      m.zip,
      m.city,
      m.latitude,
      m.longitude,
      TO_CHAR(m.member_since, 'YYYY-MM-DD') AS "memberSince",
      mp.id          AS "pointId",
      mp.identifier  AS "pointIdentifier",
      mp.type        AS "pointType",
      mp.status      AS "pointStatus"
    FROM members_member m
    JOIN members_measurementpoint mp
      ON mp.member_id = m.id
    WHERE mp.welcome_message_sent_at IS NULL
      AND mp.status = 'ACTIVE'
    ORDER BY m.member_since DESC;
  `);
    sql.release();
    return result?.rows;
};

export const setWelcomeMessageSent = async (id) => {
    const sql = await middlewareDbConnection();
    const result = await sql.query(`
    UPDATE members_measurementpoint
    SET welcome_message_sent_at = NOW()
    WHERE id = $1
    RETURNING id, identifier, welcome_message_sent_at
  `, [id]);
    sql.release();
    return result?.rows[0];
};


export const getMembersWithInvalidMeasurementPoints = async () => {
    const sql = await middlewareDbConnection();
    const result = await sql.query(`
    SELECT
      m.id,
      m.identifier,
      m.email,
      m.name,
      m.first_name AS "firstName",
      m.last_name  AS "lastName",
      m.street,
      m.hnr,
      m.zip,
      m.city,
      m.latitude,
      m.longitude,
      TO_CHAR(m.member_since, 'YYYY-MM-DD') AS "memberSince",
      mp.id          AS "pointId",
      mp.identifier  AS "pointIdentifier",
      mp.type        AS "pointType",
      mp.status      AS "pointStatus"
    FROM members_member m
    JOIN members_measurementpoint mp
      ON mp.member_id = m.id
    WHERE mp.status = 'INVALID'
    ORDER BY m.member_since DESC;
    `);
    sql.release();
    return result?.rows;
};


export const getMembersWithPendingMeasurementPointsForFirstReminder = async () => {
    const sql = await middlewareDbConnection();
    const result = await sql.query(`
    SELECT
      m.id,
      m.identifier,
      m.email,
      m.name,
      m.first_name AS "firstName",
      m.last_name  AS "lastName",
      m.street,
      m.hnr,
      m.zip,
      m.city,
      m.latitude,
      m.longitude,
      m.member_since,
      TO_CHAR(m.member_since, 'YYYY-MM-DD') AS "memberSince",
      mp.id          AS "pointId",
      mp.identifier  AS "pointIdentifier",
      mp.type        AS "pointType",
      mp.status      AS "pointStatus",
      mp.activation_reminder_sent_at AS "activationReminderSentAt"
    FROM members_member m
    JOIN members_measurementpoint mp
      ON mp.member_id = m.id
    WHERE mp.status = 'PENDING'
    -- vom Vorstand als nicht mehr relevant markiert: keine Erinnerung
    AND mp.notifications_muted_at IS NULL
    and mp.activation_reminder_sent_at IS NULL
    AND m.member_since < CURRENT_DATE - INTERVAL '7 days'
    ORDER BY m.member_since DESC;
    `);
    sql.release();
    return result?.rows;
};

export const setActivationReminderSent = async (id) => {
    const sql = await middlewareDbConnection();
    const result = await sql.query(`
        UPDATE members_measurementpoint
        SET activation_reminder_sent_at = NOW()
        WHERE id = $1
        RETURNING id, identifier, activation_reminder_sent_at
    `, [id]);
    sql.release();
    return result?.rows[0];
};

export const getMemberCount = async () => {
    const sql = await middlewareDbConnection();
    const result = await sql.query(`
        SELECT count(*)::int AS count
        FROM members_member m
        WHERE EXISTS (
            SELECT 1 FROM members_measurementpoint p
            WHERE p.member_id = m.id AND p.status = 'ACTIVE'
        )
    `);
    sql.release();
    return result?.rows[0]?.count ?? null;
};

export const getMembersWithPendingMeasurementPointsForSecondReminder = async () => {
    const sql = await middlewareDbConnection();
    const result = await sql.query(`
        SELECT
          m.id,
          m.identifier,
          m.email,
          m.name,
          m.first_name AS "firstName",
          m.last_name  AS "lastName",
          m.street,
          m.hnr,
          m.zip,
          m.city,
          m.latitude,
          m.longitude,
          m.member_since,
          TO_CHAR(m.member_since, 'YYYY-MM-DD') AS "memberSince",
          mp.id          AS "pointId",
          mp.identifier  AS "pointIdentifier",
          mp.type        AS "pointType",
          mp.status      AS "pointStatus",
          mp.activation_reminder_sent_at AS "activationReminderSentAt"
        FROM members_member m
        JOIN members_measurementpoint mp
          ON mp.member_id = m.id
        WHERE mp.status = 'PENDING'
        AND mp.notifications_muted_at IS NULL
        AND mp.activation_reminder_sent_at < NOW() - INTERVAL '7 days'
        ORDER BY mp.activation_reminder_sent_at DESC;
    `);
    sql.release();
    return result?.rows;
};