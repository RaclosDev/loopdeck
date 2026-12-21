-- Velocidad de carga agregada por día: cuántas medidas cayeron en cada cubo. Sin usuario, IP ni nada personal.
-- El cubo es el valor redondeado hacia abajo a dos cifras (1834 ms -> 1800); en CLS, que no son milisegundos, el
-- valor va multiplicado por 1000 (0,104 -> 100). Se purga a los 180 días.
CREATE TABLE web_vitals_daily (
    day DATE NOT NULL,
    metric VARCHAR(10) NOT NULL,
    route VARCHAR(80) NOT NULL,
    device VARCHAR(10) NOT NULL,
    bucket INTEGER NOT NULL,
    samples BIGINT NOT NULL,
    PRIMARY KEY (day, metric, route, device, bucket)
);

-- Percentil 75 de los últimos 28 días por métrica, pantalla y dispositivo, el mismo criterio que usa Google:
--   SELECT * FROM web_vitals_p75 WHERE metric = 'LCP' ORDER BY device, p75 DESC;
CREATE VIEW web_vitals_p75 AS
WITH totals AS (
    SELECT metric, route, device, bucket, SUM(samples) AS samples
    FROM web_vitals_daily
    WHERE day > CURRENT_DATE - 28
    GROUP BY metric, route, device, bucket
), ranked AS (
    SELECT metric, route, device, bucket,
           SUM(samples) OVER (PARTITION BY metric, route, device ORDER BY bucket) AS accumulated,
           SUM(samples) OVER (PARTITION BY metric, route, device) AS total
    FROM totals
)
SELECT metric, route, device,
       MIN(bucket) FILTER (WHERE accumulated >= 0.75 * total) / CASE metric WHEN 'CLS' THEN 1000.0 ELSE 1.0 END AS p75,
       MAX(total) AS samples
FROM ranked
GROUP BY metric, route, device;

-- Gasto diario de IA en unidades (ver AiBudget): el total y el de cada cuenta. En la base de datos y no en
-- memoria para que un reinicio no lo ponga a cero. Se purga a los 30 días.
CREATE TABLE ai_usage_daily (
    day DATE PRIMARY KEY,
    units INTEGER NOT NULL
);
CREATE TABLE ai_user_usage_daily (
    user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    day DATE NOT NULL,
    units INTEGER NOT NULL,
    PRIMARY KEY (user_id, day)
);
