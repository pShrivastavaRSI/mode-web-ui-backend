-- GET /carrier-recommendations: carriers that ran this lane (same origin and destination city) for the customer in
-- the last 365 days, most loads first. pay_ratio = median carrier all-in total / customer all-in total on those loads.
-- BTMS empties: 0 ids and amounts are skipped.
WITH loads AS (
  SELECT id, created, cust_rate, cust_total
  FROM ${silver}.btms_factloadsh
  WHERE custm_id = :customer_id AND coalesce(DelFlag, 0) = 0
    AND upper(trim(ship_city)) = :src_city AND upper(trim(ship_state)) = :src_state
    AND upper(trim(cons_city)) = :dest_city AND upper(trim(cons_state)) = :dest_state
    AND created >= current_timestamp() - INTERVAL 365 DAYS
),
legs AS (
  SELECT c.carr_id, upper(trim(c.carr_name)) AS carrier, c.booked_with, c.booked_with_email, c.booked_with_phone,
         c.carr_rate, c.carr_total, l.cust_rate, l.cust_total, l.created
  FROM ${silver}.btms_factlscarr c JOIN loads l ON c.loadsh_id = l.id
  WHERE coalesce(c.DelFlag, 0) = 0 AND coalesce(c.carr_id, 0) <> 0 AND trim(coalesce(c.carr_name, '')) <> ''
)
SELECT carrier,
       count(*)                                                          AS loads,
       max(created)                                                      AS last_load_at,
       max_by(nullif(trim(booked_with), ''), created)                    AS contact,
       max_by(nullif(trim(booked_with_email), ''), created)              AS contact_email,
       max_by(nullif(trim(booked_with_phone), ''), created)              AS contact_phone,
       percentile_approx(CASE WHEN carr_total > 0 AND cust_total > 0 THEN carr_total / cust_total END, 0.5) AS pay_ratio
FROM legs
GROUP BY carrier
ORDER BY loads DESC, last_load_at DESC
LIMIT :max_carriers
