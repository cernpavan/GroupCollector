-- Add email column to leads table
ALTER TABLE leads ADD COLUMN IF NOT EXISTS email VARCHAR(255);

-- Create index for email lookups
CREATE INDEX IF NOT EXISTS idx_leads_email ON leads(email);
