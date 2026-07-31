-- ========================================================
-- Doorak SaaS Barber Queue App - Supabase Schema
-- ========================================================

-- Cleanup old tables (except shops) to apply new columns
DROP TABLE IF EXISTS customers CASCADE;
DROP TABLE IF EXISTS services CASCADE;
DROP TABLE IF EXISTS transactions CASCADE;
DROP TABLE IF EXISTS profiles CASCADE;

-- 1. Create Shops Table (Links to Supabase Auth)
CREATE TABLE IF NOT EXISTS shops (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    logo_url TEXT,
    subscription_end_date TIMESTAMP WITH TIME ZONE NOT NULL,
    settings JSONB DEFAULT '{}',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Enable RLS on shops
ALTER TABLE shops ENABLE ROW LEVEL SECURITY;

-- Drop policy if exists to avoid errors on multiple runs
DROP POLICY IF EXISTS "Shops can view their own data" ON shops;
-- Shop owners can read their own shop data
CREATE POLICY "Shops can view their own data" ON shops
    FOR SELECT USING (auth.uid() = id);

-- 2. Create Customers Table
CREATE TABLE IF NOT EXISTS customers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    session_id TEXT,
    number INTEGER,
    name TEXT,
    phone TEXT,
    profile_id UUID,
    badge_html TEXT,
    services JSONB,
    expected_price REAL,
    barber_id TEXT,
    preferred_barber_id TEXT,
    status TEXT DEFAULT 'waiting',
    wait_start BIGINT,
    wait_end BIGINT,
    service_start BIGINT,
    service_end BIGINT,
    started_at BIGINT,
    finished_at BIGINT,
    created_at BIGINT,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    deleted_at TIMESTAMP WITH TIME ZONE
);

ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Shops can manage their customers" ON customers;
CREATE POLICY "Shops can manage their customers" ON customers
    FOR ALL USING (auth.uid() = shop_id);

-- 3. Create Services Table
CREATE TABLE IF NOT EXISTS services (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    price REAL NOT NULL,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    deleted_at TIMESTAMP WITH TIME ZONE
);

ALTER TABLE services ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Shops can manage their services" ON services;
CREATE POLICY "Shops can manage their services" ON services
    FOR ALL USING (auth.uid() = shop_id);

-- 4. Create Transactions Table
CREATE TABLE IF NOT EXISTS transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    session_id TEXT,
    customer_id UUID,
    barber_id TEXT,
    total REAL,
    paid REAL,
    tip REAL,
    rating INTEGER,
    feedback_type TEXT,
    services JSONB,
    wait_ms BIGINT,
    service_ms BIGINT,
    created_at BIGINT,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    deleted_at TIMESTAMP WITH TIME ZONE
);

ALTER TABLE transactions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Shops can manage their transactions" ON transactions;
CREATE POLICY "Shops can manage their transactions" ON transactions
    FOR ALL USING (auth.uid() = shop_id);

-- 5. Create Profiles Table
CREATE TABLE IF NOT EXISTS profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    name TEXT,
    phone TEXT,
    visits INTEGER DEFAULT 0,
    total_spent REAL DEFAULT 0,
    total_tips REAL DEFAULT 0,
    first_visit BIGINT,
    last_visit BIGINT,
    service_counts JSONB DEFAULT '{}',
    rating_sum INTEGER DEFAULT 0,
    rating_count INTEGER DEFAULT 0,
    created_at BIGINT,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    deleted_at TIMESTAMP WITH TIME ZONE
);

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Shops can manage their profiles" ON profiles;
CREATE POLICY "Shops can manage their profiles" ON profiles
    FOR ALL USING (auth.uid() = shop_id);

-- ========================================================
-- Triggers for updated_at
-- ========================================================
CREATE OR REPLACE FUNCTION update_modified_column()
RETURNS TRIGGER 
SET search_path = ''
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

DROP TRIGGER IF EXISTS update_customers_modtime ON customers;
CREATE TRIGGER update_customers_modtime BEFORE UPDATE ON customers FOR EACH ROW EXECUTE FUNCTION update_modified_column();

DROP TRIGGER IF EXISTS update_services_modtime ON services;
CREATE TRIGGER update_services_modtime BEFORE UPDATE ON services FOR EACH ROW EXECUTE FUNCTION update_modified_column();

DROP TRIGGER IF EXISTS update_transactions_modtime ON transactions;
CREATE TRIGGER update_transactions_modtime BEFORE UPDATE ON transactions FOR EACH ROW EXECUTE FUNCTION update_modified_column();

DROP TRIGGER IF EXISTS update_profiles_modtime ON profiles;
CREATE TRIGGER update_profiles_modtime BEFORE UPDATE ON profiles FOR EACH ROW EXECUTE FUNCTION update_modified_column();

DROP TRIGGER IF EXISTS update_shops_modtime ON shops;
CREATE TRIGGER update_shops_modtime BEFORE UPDATE ON shops FOR EACH ROW EXECUTE FUNCTION update_modified_column();

-- ========================================================
-- End of Schema
-- ========================================================

-- Force PostgREST to reload the schema cache so the API recognizes the new columns immediately
NOTIFY pgrst, 'reload schema';
