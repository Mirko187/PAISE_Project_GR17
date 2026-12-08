ALTER TABLE tasks ADD COLUMN room text NOT NULL DEFAULT 'other'
  CHECK (room IN ('kitchen', 'bathroom', 'living', 'other'));
