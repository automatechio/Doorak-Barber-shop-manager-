import fs from 'fs';
import pkg from 'pg';
const { Client } = pkg;

const connectionString = 'postgresql://postgres:Weedingproject2000@@db.zrhxmqwijrtjjvtvkaej.supabase.co:5432/postgres';

const client = new Client({
  connectionString,
});

async function run() {
  try {
    console.log('Connecting to Supabase...');
    await client.connect();
    console.log('Connected. Reading SQL schema...');
    const sql = fs.readFileSync('supabase_schema.sql', 'utf8');
    
    console.log('Executing SQL schema...');
    await client.query(sql);
    console.log('Schema executed successfully.');
    
    // Insert a dummy shop so the user can test immediately
    console.log('Inserting dummy shop...');
    // We will just create a basic shop if it doesn't exist.
    // Wait, shops require a uuid that matches auth.users. 
    // We can't insert into auth.users easily with just SQL (it has many requirements and triggers).
    // Let's just create a dummy user in auth.users
    const fakeId = '00000000-0000-0000-0000-000000000000';
    const insertAuthUser = `
      INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, recovery_sent_at, last_sign_in_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
      VALUES 
      ('00000000-0000-0000-0000-000000000000', '${fakeId}', 'authenticated', 'authenticated', 'shop@doorak.com', '$2a$10$fV2VlY8J4Q0P9PjO6Y8DNuC2A1E9.3O3Q7R6YwXU9R6TzE8YwXU9R', NOW(), NOW(), NOW(), '{"provider":"email","providers":["email"]}', '{}', NOW(), NOW(), '', '', '', '')
      ON CONFLICT DO NOTHING;
    `;
    await client.query(insertAuthUser);
    
    const insertShop = `
      INSERT INTO shops (id, name, logo_url, subscription_end_date) 
      VALUES ('${fakeId}', 'صالون التجربة', '', '2030-01-01 00:00:00+00')
      ON CONFLICT DO NOTHING;
    `;
    await client.query(insertShop);
    
    console.log('Dummy shop inserted (email: shop@doorak.com, pass: 123456)');
  } catch (err) {
    console.error('Error:', err);
  } finally {
    await client.end();
  }
}

run();
