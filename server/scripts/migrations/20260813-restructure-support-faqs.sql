-- Create support_faq_categories table
CREATE TABLE IF NOT EXISTS support_faq_categories (
    id UUID PRIMARY KEY,
    category VARCHAR(255) UNIQUE NOT NULL,
    "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL,
    "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL
);

-- Add categoryId column to support_faqs referencing support_faq_categories
ALTER TABLE support_faqs ADD COLUMN IF NOT EXISTS "categoryId" UUID REFERENCES support_faq_categories(id) ON DELETE SET NULL ON UPDATE CASCADE;

-- Migrate existing categories from support_faqs into support_faq_categories
-- sequelize.sync({ alter: true }) may already have removed the legacy column.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'support_faqs'
          AND column_name = 'category'
    ) THEN
        INSERT INTO support_faq_categories (id, category, "createdAt", "updatedAt")
        SELECT DISTINCT
            gen_random_uuid(),
            UPPER(TRIM(sf.category)),
            NOW(),
            NOW()
        FROM support_faqs AS sf
        WHERE sf.category IS NOT NULL AND sf.category != ''
        ON CONFLICT (category) DO NOTHING;

        UPDATE support_faqs AS sf
        SET "categoryId" = sfc.id
        FROM support_faq_categories AS sfc
        WHERE UPPER(TRIM(sf.category)) = sfc.category;

        ALTER TABLE support_faqs DROP COLUMN IF EXISTS category;
    END IF;
END $$;
