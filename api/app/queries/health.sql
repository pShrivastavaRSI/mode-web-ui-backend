-- GET /health: how the customer's loads created in the last :days days ran. One row per figure group:
--   kind = 'total' (one row), 'route' (one row per origin state -> destination state), 'stop' (PICK and DROP).
-- Revenue, carrier cost and margin use only loads with both amounts filled (BTMS 0 = empty).
-- On time = actual arrival (datein + timein) no later than the appointment, or the end of its window (date2/time2).
WITH l AS (
  SELECT id, upper(trim(ship_state)) AS o, upper(trim(cons_state)) AS d, upper(trim(load_rate_type)) AS rt,
         cust_total, carr_total, (cust_total > 0 AND carr_total > 0) AS both_amounts
  FROM ${silver}.btms_factloadsh
  WHERE custm_id = :customer_id AND coalesce(DelFlag, 0) = 0
    AND created >= current_timestamp() - make_interval(0, 0, 0, :days)
),
stops AS (
  SELECT s.type,
         try_to_timestamp(concat(cast(s.date AS STRING), ' ', coalesce(nullif(trim(s.time), ''), '00:00')), 'yyyy-MM-dd HH:mm') AS appt,
         CASE WHEN s.date2 > '1901-01-01'
              THEN try_to_timestamp(concat(cast(s.date2 AS STRING), ' ', coalesce(nullif(trim(s.time2), ''), '23:59')), 'yyyy-MM-dd HH:mm') END AS appt_end,
         CASE WHEN s.datein > '1901-01-01'
              THEN try_to_timestamp(concat(cast(s.datein AS STRING), ' ', coalesce(nullif(substr(trim(s.timein), 1, 5), ''), '00:00')), 'yyyy-MM-dd HH:mm') END AS arrived
  FROM ${silver}.btms_factlsstops s
  JOIN ${silver}.btms_factlscarr c ON s.lscarr_id = c.id
  JOIN l ON c.loadsh_id = l.id
  WHERE coalesce(s.DelFlag, 0) = 0 AND coalesce(c.DelFlag, 0) = 0 AND s.date > '1901-01-01'
)
SELECT 'total' AS kind, CAST(NULL AS STRING) AS label, count(*) AS loads,
       sum(CASE WHEN rt = 'CONTRACT' THEN 1 ELSE 0 END) AS contract_loads,
       sum(CASE WHEN both_amounts THEN 1 ELSE 0 END) AS priced_loads,
       sum(CASE WHEN both_amounts THEN cust_total END) AS revenue,
       sum(CASE WHEN both_amounts THEN carr_total END) AS carrier_cost,
       CAST(NULL AS DOUBLE) AS avg_carrier_cost, CAST(NULL AS BIGINT) AS measured, CAST(NULL AS BIGINT) AS on_time
FROM l
UNION ALL
SELECT * FROM (
  SELECT 'route', concat(o, ' → ', d), count(*),
         sum(CASE WHEN rt = 'CONTRACT' THEN 1 ELSE 0 END),
         sum(CASE WHEN both_amounts THEN 1 ELSE 0 END),
         sum(CASE WHEN both_amounts THEN cust_total END),
         sum(CASE WHEN both_amounts THEN carr_total END),
         avg(CASE WHEN both_amounts THEN carr_total END), NULL, NULL
  FROM l GROUP BY o, d
  ORDER BY count(*) DESC
  LIMIT :max_routes
)
UNION ALL
SELECT 'stop', type, NULL, NULL, NULL, NULL, NULL, NULL,
       count(arrived), sum(CASE WHEN arrived <= coalesce(appt_end, appt) THEN 1 ELSE 0 END)
FROM stops WHERE type IN ('PICK', 'DROP') GROUP BY type
