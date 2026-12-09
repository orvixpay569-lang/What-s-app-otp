-- ============================================================================
-- Smart OTP API Gateway - Unified Production Database Schema
-- Compatible with PostgreSQL / Neon / Supabase / Vercel Postgres
-- ============================================================================

CREATE TABLE IF NOT EXISTS users (
    uid VARCHAR(128) PRIMARY KEY,
    first_name VARCHAR(80) NOT NULL,
    last_name VARCHAR(80) DEFAULT '',
    email VARCHAR(180) UNIQUE NOT NULL,
    password_hash VARCHAR(255),
    telegram_username VARCHAR(64) DEFAULT '',
    telegram_verified BOOLEAN DEFAULT FALSE,
    api_key VARCHAR(128) UNIQUE NOT NULL,
    webhook_secret VARCHAR(128) NOT NULL,
    webhook_url VARCHAR(500) DEFAULT '',
    profile_slug VARCHAR(80) UNIQUE NOT NULL,
    active_theme VARCHAR(32) DEFAULT 'dark',
    default_campaign_name VARCHAR(120) DEFAULT 'Account Login OTP',
    default_expiry VARCHAR(16) DEFAULT '10m',
    default_digits INT DEFAULT 6,
    sender_display_name VARCHAR(80) DEFAULT 'Smart OTP API',
    custom_subject_template VARCHAR(140) DEFAULT '{otp} is your {campaign} verification code',
    status VARCHAR(32) DEFAULT 'active',
    api_status VARCHAR(32) DEFAULT 'active',
    email_verified BOOLEAN DEFAULT FALSE,
    role VARCHAR(32) DEFAULT 'user',
    auth_provider VARCHAR(32) DEFAULT 'password',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS gmail_senders (
    id VARCHAR(128) PRIMARY KEY,
    owner_id VARCHAR(128) NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
    title VARCHAR(100) NOT NULL,
    email VARCHAR(180) NOT NULL,
    method VARCHAR(32) NOT NULL, -- 'oauth' or 'app_password'
    encrypted_app_password TEXT,
    encrypted_oauth_token TEXT,
    oauth_connected_at TIMESTAMP WITH TIME ZONE,
    is_active BOOLEAN DEFAULT TRUE,
    rotation_order INT DEFAULT 1,
    otps_sent INT DEFAULT 0,
    otps_verified INT DEFAULT 0,
    last_used_at_ms BIGINT DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS otp_logs (
    id VARCHAR(128) PRIMARY KEY,
    owner_id VARCHAR(128) NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
    sender_id VARCHAR(128) NOT NULL REFERENCES gmail_senders(id) ON DELETE CASCADE,
    sender_email VARCHAR(180) NOT NULL,
    campaign_name VARCHAR(120) NOT NULL,
    recipient_email VARCHAR(180) NOT NULL,
    code_hash VARCHAR(255) NOT NULL,
    masked_code VARCHAR(32) NOT NULL,
    digits INT DEFAULT 6,
    expiry_label VARCHAR(16) DEFAULT '10m',
    expires_at_ms BIGINT NOT NULL,
    theme VARCHAR(32) DEFAULT 'dark',
    status VARCHAR(32) DEFAULT 'sent', -- sent, verified, expired, failed
    delivery_note TEXT,
    dispatch_ms INT DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS webhooks (
    id VARCHAR(128) PRIMARY KEY,
    owner_id VARCHAR(128) NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
    owner_email VARCHAR(180) NOT NULL,
    website_url VARCHAR(500) NOT NULL,
    last_status VARCHAR(32) DEFAULT 'configured',
    last_response_code INT DEFAULT 0,
    last_triggered_at_ms BIGINT DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS notifications (
    id VARCHAR(128) PRIMARY KEY,
    target_uid VARCHAR(128) NOT NULL, -- 'all' or specific user uid
    title VARCHAR(140) NOT NULL,
    message TEXT NOT NULL,
    created_by VARCHAR(180) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS site_settings (
    id VARCHAR(64) PRIMARY KEY DEFAULT 'global_settings',
    website_name VARCHAR(80) DEFAULT 'Smart OTP API',
    logo_url VARCHAR(500) DEFAULT '',
    default_expiry VARCHAR(16) DEFAULT '10m',
    default_digits INT DEFAULT 6,
    telegram_bot_token_set BOOLEAN DEFAULT FALSE,
    encrypted_telegram_bot_token TEXT,
    signup_otp_sender_email VARCHAR(180) DEFAULT '',
    signup_otp_app_password_set BOOLEAN DEFAULT FALSE,
    encrypted_signup_otp_app_password TEXT,
    signup_otp_enabled BOOLEAN DEFAULT FALSE,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS admin_credentials (
    email VARCHAR(180) PRIMARY KEY,
    password_hash VARCHAR(255)
);

CREATE TABLE IF NOT EXISTS encrypted_backups (
    id VARCHAR(128) PRIMARY KEY, -- 'user_<uid>' or 'admin_settings'
    owner_uid VARCHAR(128),
    blob TEXT NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_api_key ON users(api_key);
CREATE INDEX IF NOT EXISTS idx_gmail_senders_owner ON gmail_senders(owner_id);
CREATE INDEX IF NOT EXISTS idx_otp_logs_owner ON otp_logs(owner_id);
CREATE INDEX IF NOT EXISTS idx_otp_logs_recipient ON otp_logs(recipient_email);
CREATE INDEX IF NOT EXISTS idx_backups_owner ON encrypted_backups(owner_uid);
