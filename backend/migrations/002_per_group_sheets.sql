-- Migration: Update Google Sheets integration to support per-group configuration

-- Add group_id to google_sheets_integrations (nullable for backward compatibility)
ALTER TABLE google_sheets_integrations 
ADD COLUMN IF NOT EXISTS group_id UUID REFERENCES groups(id) ON DELETE CASCADE;

-- Remove unique constraint on user_id to allow multiple integrations per userimage.png
ALTER TABLE google_sheets_integrations 
DROP CONSTRAINT IF EXISTS google_sheets_integrations_user_id_key;

-- Add unique constraint on (user_id, group_id) to allow one sheet per group per user
-- NULL group_id means global integration (backward compatibility)
CREATE UNIQUE INDEX IF NOT EXISTS google_sheets_integrations_user_group_unique 
ON google_sheets_integrations(user_id, COALESCE(group_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- Update leads table to track which group's sheet it was synced to
ALTER TABLE leads 
ADD COLUMN IF NOT EXISTS synced_to_group_sheet_id UUID REFERENCES google_sheets_integrations(id) ON DELETE SET NULL;




