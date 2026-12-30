-- GET /create-load-sample: the newest priced load of the customer, as a create-load input.
-- BTMS empties: 1901-01-01 dates, 0 amounts. edi_tender_accepted_at is always empty for Haleon, so the time the
-- load was created in BTMS stands in for the tender time.
WITH l AS (
  SELECT id, custm_id, created, ship_city, ship_state, cons_city, cons_state, load_weight, cust_rate,
         stop_count, load_method
  FROM ${silver}.btms_factloadsh
  WHERE custm_id = :customer_id AND coalesce(DelFlag, 0) = 0 AND cust_rate > 0
  ORDER BY created DESC, id DESC
  LIMIT 1
),
legs AS (
  SELECT id, loadsh_id, equip FROM ${silver}.btms_factlscarr
  WHERE loadsh_id IN (SELECT id FROM l) AND coalesce(DelFlag, 0) = 0
),
stops AS (
  SELECT s.type, s.stop_order, s.name, s.zip,
         CASE WHEN s.date > '1901-01-01'
              THEN try_to_timestamp(concat(cast(s.date AS STRING), ' ', coalesce(nullif(trim(s.time), ''), '00:00')),
                                    'yyyy-MM-dd HH:mm') END AS appt_ts
  FROM ${silver}.btms_factlsstops s JOIN legs g ON s.lscarr_id = g.id
  WHERE coalesce(s.DelFlag, 0) = 0
),
pu AS (SELECT * FROM stops WHERE type = 'PICK' ORDER BY stop_order LIMIT 1),
de AS (SELECT * FROM stops WHERE type = 'DROP' ORDER BY stop_order DESC LIMIT 1)
SELECT l.id AS load_id, l.custm_id AS customer_id, l.created, l.ship_city, l.ship_state, l.cons_city, l.cons_state,
       l.load_weight, l.cust_rate, l.stop_count, l.load_method,
       (SELECT max_by(equip, id) FROM legs) AS equip,
       pu.name AS pu_name, pu.zip AS pu_zip, pu.appt_ts AS pickup_at,
       de.name AS de_name, de.zip AS de_zip
FROM l LEFT JOIN pu ON TRUE LEFT JOIN de ON TRUE
