-- Создание базы данных и пользователя для Telegram бота
-- Запустите этот скрипт как суперпользователь PostgreSQL

-- Создание пользователя
CREATE USER telegram_bot WITH PASSWORD 'your_password_here';

-- Создание базы данных
CREATE DATABASE telegram_bot_analytics OWNER telegram_bot;

-- Предоставление прав
GRANT ALL PRIVILEGES ON DATABASE telegram_bot_analytics TO telegram_bot;

-- Подключитесь к базе данных telegram_bot_analytics для создания таблицы
\c telegram_bot_analytics;

-- Создание таблицы пользователей (выполнится автоматически при запуске бота)
CREATE TABLE IF NOT EXISTS telegram_users (
    id SERIAL PRIMARY KEY,
    telegram_id BIGINT UNIQUE NOT NULL,
    username VARCHAR(255),
    first_name VARCHAR(255),
    last_name VARCHAR(255),
    profile_link VARCHAR(255) NOT NULL,
    age INTEGER NOT NULL,
    gender VARCHAR(10) NOT NULL CHECK (gender IN ('male', 'female')),
    registration_date TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Создание индексов для быстрого поиска
CREATE INDEX IF NOT EXISTS idx_telegram_users_telegram_id ON telegram_users (telegram_id);
CREATE INDEX IF NOT EXISTS idx_telegram_users_gender ON telegram_users (gender);
CREATE INDEX IF NOT EXISTS idx_telegram_users_age ON telegram_users (age);
CREATE INDEX IF NOT EXISTS idx_telegram_users_registration_date ON telegram_users (registration_date);

-- Предоставление прав пользователю на таблицу
GRANT ALL PRIVILEGES ON TABLE telegram_users TO telegram_bot;
GRANT USAGE, SELECT ON SEQUENCE telegram_users_id_seq TO telegram_bot;