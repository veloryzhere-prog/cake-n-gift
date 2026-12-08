/*
# Expand developer_links with Veloryz Studios credit fields

1. Modified Tables
   - developer_links: add columns for company name, experience, location,
     CEO name/title, team member names/roles, contact email/phone,
     development/design credit text, delivery credit, CTA text.

2. Security
   - Existing RLS policies (public read, admin write) already cover new columns.

3. Important Notes
   - Default values seeded with Veloryz Studios information.
   - All fields are admin-editable so future changes need no code changes.
   - The Daily Shop remains the primary brand; Veloryz appears only in /credits.
*/

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'developer_links' AND column_name = 'company_name') THEN
    ALTER TABLE developer_links ADD COLUMN company_name text DEFAULT 'Veloryz Studios';
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'developer_links' AND column_name = 'company_tagline') THEN
    ALTER TABLE developer_links ADD COLUMN company_tagline text DEFAULT 'Development, Design & Technology';
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'developer_links' AND column_name = 'experience_text') THEN
    ALTER TABLE developer_links ADD COLUMN experience_text text DEFAULT '2+ Years of Service & Digital Development';
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'developer_links' AND column_name = 'company_location') THEN
    ALTER TABLE developer_links ADD COLUMN company_location text DEFAULT 'Bucharest, Romania';
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'developer_links' AND column_name = 'ceo_name') THEN
    ALTER TABLE developer_links ADD COLUMN ceo_name text DEFAULT 'ARYAN RAJ SINGH';
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'developer_links' AND column_name = 'ceo_title') THEN
    ALTER TABLE developer_links ADD COLUMN ceo_title text DEFAULT 'Founder & CEO, Veloryz Studios';
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'developer_links' AND column_name = 'dev_team_name') THEN
    ALTER TABLE developer_links ADD COLUMN dev_team_name text DEFAULT 'Veloryz Studio Team';
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'developer_links' AND column_name = 'dev_description') THEN
    ALTER TABLE developer_links ADD COLUMN dev_description text DEFAULT 'Engineered and developed by the Veloryz Studio team with a focus on reliable functionality, scalable architecture, performance and maintainability.';
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'developer_links' AND column_name = 'design_team_name') THEN
    ALTER TABLE developer_links ADD COLUMN design_team_name text DEFAULT 'Veloryz Experts';
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'developer_links' AND column_name = 'design_description') THEN
    ALTER TABLE developer_links ADD COLUMN design_description text DEFAULT 'Designed with a focus on premium user experience, clean visual hierarchy, responsive interfaces and customer-friendly shopping experiences.';
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'developer_links' AND column_name = 'expert1_name') THEN
    ALTER TABLE developer_links ADD COLUMN expert1_name text DEFAULT 'SHIVAM';
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'developer_links' AND column_name = 'expert1_role') THEN
    ALTER TABLE developer_links ADD COLUMN expert1_role text DEFAULT 'Veloryz Expert / Development & Technology';
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'developer_links' AND column_name = 'expert2_name') THEN
    ALTER TABLE developer_links ADD COLUMN expert2_name text DEFAULT 'AYUSH';
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'developer_links' AND column_name = 'expert2_role') THEN
    ALTER TABLE developer_links ADD COLUMN expert2_role text DEFAULT 'Veloryz Expert / Development & Technology';
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'developer_links' AND column_name = 'contact_email') THEN
    ALTER TABLE developer_links ADD COLUMN contact_email text DEFAULT 'veloryz.here@gmail.com';
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'developer_links' AND column_name = 'contact_phone') THEN
    ALTER TABLE developer_links ADD COLUMN contact_phone text DEFAULT '99-55-32-67-40';
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'developer_links' AND column_name = 'delivery_credit') THEN
    ALTER TABLE developer_links ADD COLUMN delivery_credit text DEFAULT 'Delivered and integrated by Veloryz Studios';
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'developer_links' AND column_name = 'cta_text') THEN
    ALTER TABLE developer_links ADD COLUMN cta_text text DEFAULT 'Need a website or digital solution like this?';
  END IF;
END $$;

-- Update the existing seed row with Veloryz defaults
UPDATE developer_links SET
  developer_name = 'Veloryz Studios',
  designer_name = 'Veloryz Experts',
  updated_at = now()
WHERE id = 1;
