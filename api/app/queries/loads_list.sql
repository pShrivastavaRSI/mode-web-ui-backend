-- GET /loads: one row per load for the dashboard's load list.
-- app/loads.py fills the dollar-brace placeholders: the silver and serving schema names, an optional status filter
-- join, and the page size and offset (validated integers). Keep placeholder names out of comments.
-- Named parameters: customer_id (INT), created_from and created_to (STRING, yyyy-MM-dd), status (only with a filter).
-- BTMS uses 1901-01-01 for an empty date and 0 for an empty id or amount: both are treated as empty here.
-- The page of loads is picked first, so the large history tables are only read for the loads on this page.

WITH l AS (
  SELECT id, custm_id, created, ship_city, ship_state, ship_zip, cons_city, cons_state, cons_zip,
         miles, load_rate_type, cust_rate, cust_total
  FROM ${silver}.btms_factloadsh
  WHERE custm_id = :customer_id
    AND created >= to_timestamp(:created_from)
    AND created <  to_timestamp(:created_to)
    AND coalesce(DelFlag, 0) = 0
),
page AS (
  SELECT l.id, count(*) OVER () AS total_count
  FROM l
  ${status_filter}
  ORDER BY l.created DESC, l.id DESC
  LIMIT ${limit} OFFSET ${offset}
),
legs AS (
  SELECT id, loadsh_id, equip, trailer_length
  FROM ${silver}.btms_factlscarr
  WHERE loadsh_id IN (SELECT id FROM page) AND coalesce(DelFlag, 0) = 0
),
stops AS (
  SELECT g.loadsh_id, s.type, s.stop_order,
         CASE WHEN s.date > '1901-01-01'
              THEN try_to_timestamp(concat(cast(s.date AS STRING), ' ', coalesce(nullif(trim(s.time), ''), '00:00')),
                                    'yyyy-MM-dd HH:mm') END AS appt_ts
  FROM ${silver}.btms_factlsstops s
  JOIN legs g ON s.lscarr_id = g.id
  WHERE coalesce(s.DelFlag, 0) = 0
),
pu AS (
  SELECT loadsh_id, appt_ts FROM stops WHERE type = 'PICK'
  QUALIFY row_number() OVER (PARTITION BY loadsh_id ORDER BY stop_order) = 1
),
de AS (
  SELECT loadsh_id, appt_ts FROM stops WHERE type = 'DROP'
  QUALIFY row_number() OVER (PARTITION BY loadsh_id ORDER BY stop_order DESC) = 1
),
eq AS (
  SELECT loadsh_id, max_by(equip, id) AS equip, max_by(trailer_length, id) AS trailer_length
  FROM legs GROUP BY loadsh_id
),
-- Current status = latest status event (matches btms_factloadsh.status) plus its time. A final POSTED set by
-- dax_gateway after INVOICED means posted to accounting (finished), not posted to a load board.
st AS (
  SELECT row_id, max_by(new_val, to_timestamp(mod_time)) AS status, max(to_timestamp(mod_time)) AS status_at
  FROM ${silver}.btms_factedithistoryloadsh_status
  WHERE row_id IN (SELECT id FROM page) AND table_field = 'status'
  GROUP BY row_id
),
hist AS (
  SELECT row_id, table_field, old_val, new_val, to_timestamp(mod_time) AS mod_ts
  FROM ${silver}.btms_factedithistoryloadsh
  WHERE row_id IN (SELECT id FROM page) AND table_field IN ('load_rate_type', 'carrier1 cust_rate')
),
conv AS (
  SELECT row_id, max(mod_ts) AS conv_at
  FROM hist
  WHERE table_field = 'load_rate_type' AND upper(trim(old_val)) = 'CONTRACT' AND upper(trim(new_val)) = 'SPOT'
  GROUP BY row_id
),
prev AS (
  SELECT h.row_id, max_by(try_cast(h.new_val AS DECIMAL(12, 2)), h.mod_ts) AS prev_rate
  FROM hist h
  JOIN conv c ON c.row_id = h.row_id
  WHERE h.table_field = 'carrier1 cust_rate' AND h.mod_ts <= c.conv_at
  GROUP BY h.row_id
),
-- Haleon contract rate card (the one table allowed outside silver): main lanes only, same zips and equipment,
-- in force when the load was created. VR (van or reefer) matches either group.
rc AS (
  SELECT l.id AS load_id, min(r.rate_card_linehaul) AS contract_rate
  FROM page p
  JOIN l ON l.id = p.id
  LEFT JOIN eq ON eq.loadsh_id = l.id
  JOIN ${serving}.pricing_rate_card r
    ON left(r.src_zip, 5) = left(l.ship_zip, 5) AND left(r.dest_zip, 5) = left(l.cons_zip, 5)
   AND r.customer_id = l.custm_id AND NOT r.is_backup
   AND l.created BETWEEN r.effective_from_utc AND r.effective_to_utc
   AND CASE upper(trim(eq.equip))
         WHEN 'DV' THEN r.equipment_group = 'DRY VAN'
         WHEN 'V'  THEN r.equipment_group = 'DRY VAN'
         WHEN 'R'  THEN r.equipment_group = 'REEFER'
         WHEN 'VR' THEN r.equipment_group IN ('DRY VAN', 'REEFER')
         ELSE TRUE
       END
  GROUP BY l.id
)
SELECT
  l.id                          AS load_id,
  l.custm_id                    AS customer_id,
  cm.name                       AS customer_name,
  l.created                     AS created_at,
  l.ship_city, l.ship_state, l.cons_city, l.cons_state,
  l.miles,
  l.load_rate_type,
  l.cust_rate,
  l.cust_total,
  pu.appt_ts                    AS pickup_at,
  de.appt_ts                    AS delivery_at,
  eq.equip,
  eq.trailer_length,
  st.status                     AS btms_status,
  st.status_at                  AS btms_status_at,
  conv.conv_at IS NOT NULL      AS converted_to_spot,
  prev.prev_rate                AS previous_rate,
  rc.contract_rate,
  p.total_count
FROM page p
JOIN l ON l.id = p.id
LEFT JOIN ${silver}.btms_dimcustmaster cm ON cm.id = l.custm_id
LEFT JOIN pu   ON pu.loadsh_id = l.id
LEFT JOIN de   ON de.loadsh_id = l.id
LEFT JOIN eq   ON eq.loadsh_id = l.id
LEFT JOIN st   ON st.row_id = l.id
LEFT JOIN conv ON conv.row_id = l.id
LEFT JOIN prev ON prev.row_id = l.id
LEFT JOIN rc   ON rc.load_id = l.id
ORDER BY l.created DESC, l.id DESC
