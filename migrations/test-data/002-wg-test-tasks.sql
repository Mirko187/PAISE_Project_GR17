-- Run explicitly with psql -v ON_ERROR_STOP=1 -v household_id=<UUID>.
BEGIN;

SELECT set_config('mvp_seed.household_id', :'household_id', true) AS seed_household \gset

DO $seed$
BEGIN
  PERFORM h.id
  FROM households h
  JOIN memberships m ON m.household_id = h.id AND m.role = 'ADMIN'
  WHERE h.id = current_setting('mvp_seed.household_id')::uuid
    AND h.deleted_at IS NULL
  FOR UPDATE OF h;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Choose an active household with an admin.';
  END IF;
END
$seed$;

WITH target AS (
  SELECT m.household_id, m.user_id
  FROM memberships m
  WHERE m.household_id = current_setting('mvp_seed.household_id')::uuid
    AND m.role = 'ADMIN'
  ORDER BY m.joined_at, m.user_id
  LIMIT 1
), examples AS (
  SELECT title, n::integer
  FROM unnest(ARRAY[
    'Bad putzen', 'Bett neu beziehen', 'Biomuell rausbringen', 'Briefkasten leeren',
    'Dusche entkalken', 'Einkauf planen', 'Eingang wischen', 'Fenster putzen',
    'Flur aufraeumen', 'Gefrierfach abtauen', 'Geschirr abwaschen', 'Getraenke besorgen',
    'Handtuecher wechseln', 'Heizkoerper abstauben', 'Kaffeemaschine reinigen', 'Kartons falten',
    'Keller sortieren', 'Kochfeld reinigen', 'Kueche wischen', 'Kuehlschrank auswischen',
    'Lampen abstauben', 'Leergut wegbringen', 'Mikrowelle reinigen', 'Muelltonne rausstellen',
    'Ofen reinigen', 'Papier entsorgen', 'Pflanzen giessen', 'Putztuecher waschen',
    'Regal abwischen', 'Restmuell rausbringen', 'Schreibtisch aufraeumen', 'Sofa absaugen',
    'Spiegel reinigen', 'Staubsaugen', 'Tisch abwischen', 'Toilette reinigen',
    'Vorratsschrank sortieren', 'Waesche aufhaengen', 'Waesche waschen', 'Wasserkocher entkalken'
  ]) WITH ORDINALITY AS example(title, n)
)
INSERT INTO tasks (
  household_id, created_by, assignee_id, title, description, due_date,
  effort_minutes, exertion, urgent, important, status, completed_at
)
SELECT
  target.household_id, target.user_id,
  CASE WHEN n % 3 = 0 THEN target.user_id END,
  title, 'Testdaten WG-40, Aufgabe ' || n,
  CASE WHEN n % 4 <> 0 THEN (now() AT TIME ZONE 'UTC')::date + (n % 13 - 5) END,
  (ARRAY[10, 20, 30, 45, 60, 75, 90, 120])[1 + (n - 1) % 8],
  1 + (n - 1) % 5, n % 3 = 1, n % 4 IN (1, 2),
  CASE WHEN n % 5 = 0 THEN 'DONE' ELSE 'OPEN' END,
  CASE WHEN n % 5 = 0 THEN now() END
FROM target CROSS JOIN examples
WHERE NOT EXISTS (
  SELECT 1 FROM tasks t
  WHERE t.household_id = target.household_id
    AND t.description = 'Testdaten WG-40, Aufgabe ' || n
);

COMMIT;
