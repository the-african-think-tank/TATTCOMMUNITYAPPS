
-- Align untouched default plan copy with the current membership benefits.
-- The feature-array predicates leave plans customized by administrators unchanged.
UPDATE "membership_plans"
SET
    "features" = ARRAY[
        'Access to chapter events',
        'Basic community forums',
        'Newsletter updates',
        'Premium Resource Library',
        '25% off TATT Events'
    ]::character varying[]
WHERE "tier" = 'FREE'
  AND "features" = ARRAY[
      'Access to chapter events',
      'Basic community forums',
      'Newsletter updates'
  ]::character varying[];

UPDATE "membership_plans"
SET
    "features" = ARRAY[
        'All Sankofa features',
        'Member directory & networking',
        'Job board access',
        'Discounts from TATT business partners',
        'Coursera Career Academy license ($399 value for $99)',
        'Digital ID card, TATT T-shirt & discounted event access',
        'Invitation to the annual Members Appreciation Event',
        'Free Vendor Tables',
        'Premium Resource Library',
        '25% off TATT Events'
    ]::character varying[],
    "accessControls" = jsonb_set(
        COALESCE("accessControls", '[]'::jsonb),
        '{3,enabled}',
        'true'::jsonb
    )
WHERE "tier" = 'UBUNTU'
  AND "features" = ARRAY[
      'All Free features',
      'Exclusive workshops',
      'Mentorship program beta access',
      'Member directory access'
  ]::character varying[];

UPDATE "membership_plans"
SET
    "features" = ARRAY[
        'All Ubuntu features',
        'Exclusive 1-on-1 mentorship opportunities',
        'Free TATT Thrive workshops & master classes',
        'Full access to the training & recordings library',
        'Members-only networking events',
        'Private investment & founder access sessions',
        'Priority speaking & panel opportunities',
        'Career mobility support: resume coaching, upskilling & placement with Fortune 500 partners',
        'Closer access to TATT mentors & leaders',
        'Free Vendor Tables',
        'Pitch Event Access',
        'Talent Access',
        'Premium Resource Library',
        '25% off TATT Events'
    ]::character varying[],
    "accessControls" = jsonb_set(
        COALESCE("accessControls", '[]'::jsonb),
        '{3,enabled}',
        'true'::jsonb
    )
WHERE "tier" = 'IMANI'
  AND "features" = ARRAY[
      'All Ubuntu features',
      '1-on-1 Mentorship',
      'Job board priority access',
      'Annual retreat invite'
  ]::character varying[];

UPDATE "membership_plans"
SET "features" = ARRAY[
    'All Imani features',
    'Spotlight in the annual business feature',
    'Logo placement & brand promotion',
    'Free vendor table at every Mixer',
    'Free job & staffing posts on the TATT job board',
    'Small business coaching & capital-readiness support via BizGuider',
    'Free Vendor Tables',
    'Pitch Event Access',
    'Talent Access',
    'TATT Job Board',
    'Premium Resource Library',
    '25% off TATT Events'
]::character varying[]
WHERE "tier" = 'KIONGOZI'
  AND "features" = ARRAY[
      'All Imani features',
      'VIP event seating',
      'Shape organizational policy',
      'Exclusive mastermind groups'
  ]::character varying[];

UPDATE "membership_tiers"
SET "perks" = ARRAY[
    'Access to chapter events',
    'Basic community forums',
    'Newsletter updates',
    'Premium Resource Library',
    '25% off TATT Events'
]::character varying[]
WHERE "tier" = 'FREE'
  AND "perks" = ARRAY[
      'View public posts',
      'Basic profile search',
      'Participate in chapter events'
  ]::character varying[];

UPDATE "membership_tiers"
SET "perks" = ARRAY[
    'Member directory & networking',
    'Job board access',
    'Discounts from TATT business partners',
    'Coursera Career Academy license ($399 value for $99)',
    'Digital ID card, TATT T-shirt & discounted event access',
    'Free Vendor Tables'
]::character varying[]
WHERE "tier" = 'UBUNTU'
  AND "perks" = ARRAY[
      'Unlimited connection requests',
      'Access to Ubuntu-only resources',
      'Chapter mentorship'
  ]::character varying[];

UPDATE "membership_tiers"
SET "perks" = ARRAY[
    'Exclusive 1-on-1 mentorship opportunities',
    'Free TATT Thrive workshops & master classes',
    'Full access to the training & recordings library',
    'Members-only networking events',
    'Private investment & founder access sessions',
    'Priority speaking & panel opportunities',
    'Career mobility support',
    'Pitch Event Access',
    'Talent Access'
]::character varying[]
WHERE "tier" = 'IMANI'
  AND "perks" = ARRAY[
      'Apply for leadership roles',
      'Monthly strategy webinars',
      'Priority event access'
  ]::character varying[];

UPDATE "membership_tiers"
SET "perks" = ARRAY[
    'Spotlight in the annual business feature',
    'Logo placement & brand promotion',
    'Free vendor table at every Mixer',
    'Free job & staffing posts on the TATT job board',
    'Small business coaching & capital-readiness support via BizGuider'
]::character varying[]
WHERE "tier" = 'KIONGOZI'
  AND "perks" = ARRAY[
      'Business profile listing',
      'Access to investor portal',
      'Strategic advisory board access'
  ]::character varying[];

UPDATE "membership_plans"
SET "eventDiscountPercent" = 25
WHERE "tier" IN ('FREE', 'UBUNTU', 'IMANI', 'KIONGOZI')
  AND "eventDiscountPercent" IS DISTINCT FROM 25;
\