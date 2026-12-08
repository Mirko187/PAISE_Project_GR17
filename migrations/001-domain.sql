CREATE TABLE households (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 100),
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE TABLE memberships (
  user_id text PRIMARY KEY REFERENCES "user"(id),
  household_id uuid NOT NULL REFERENCES households(id),
  role text NOT NULL CHECK (role IN ('ADMIN', 'MEMBER')),
  joined_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX memberships_household_idx ON memberships(household_id, joined_at, user_id);

CREATE TABLE invitations (
  token_hash text PRIMARY KEY,
  household_id uuid NOT NULL REFERENCES households(id),
  email text NOT NULL,
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz
);
CREATE INDEX invitations_household_idx ON invitations(household_id);

CREATE TABLE tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES households(id),
  created_by text NOT NULL REFERENCES "user"(id),
  assignee_id text REFERENCES "user"(id),
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 150),
  description text NOT NULL DEFAULT '',
  due_date date,
  effort_minutes integer NOT NULL CHECK (effort_minutes > 0),
  exertion integer NOT NULL CHECK (exertion BETWEEN 1 AND 5),
  urgent boolean NOT NULL DEFAULT false,
  important boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'DONE')),
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  deleted_at timestamptz,
  CHECK ((status = 'DONE') = (completed_at IS NOT NULL))
);
CREATE INDEX tasks_household_idx ON tasks(household_id, status, assignee_id) WHERE deleted_at IS NULL;
