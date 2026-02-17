import { Pool, Client } from 'pg';
import * as dotenv from 'dotenv';

dotenv.config();

export interface UserData {
  telegram_id: number;
  username?: string;
  first_name?: string;
  last_name?: string;
  profile_link: string;
  age: number;
  gender: 'male' | 'female';
  registration_date: Date;
}

class DatabaseManager {
  private pool: Pool;

  constructor() {
    this.pool = new Pool({
      host: process.env.DB_HOST || 'localhost',
      port: parseInt(process.env.DB_PORT || '5432'),
      database: process.env.DB_NAME || 'telegram_bot_analytics',
      user: process.env.DB_USER || 'telegram_bot',
      password: process.env.DB_PASSWORD || 'your_password_here',
    });
  }

  // Создание базы данных и таблицы
  async initializeDatabase(): Promise<void> {
    try {
      console.log('🔧 Initializing database...');
      
      // Сначала проверяем подключение
      const isConnected = await this.testConnection();
      if (!isConnected) {
        throw new Error('Cannot connect to database');
      }
      
      // Создаем таблицу если она не существует
      await this.createTables();
      
      console.log('✅ Database initialized successfully!');
    } catch (error) {
      console.error('❌ Database initialization failed:', error);
      throw error;
    }
  }

  private async createTables(): Promise<void> {
    try {
      const createUsersTable = `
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
      `;

      await this.pool.query(createUsersTable);
      
      const createIndexes = [
        `CREATE INDEX IF NOT EXISTS idx_telegram_users_telegram_id ON telegram_users (telegram_id);`,
        `CREATE INDEX IF NOT EXISTS idx_telegram_users_gender ON telegram_users (gender);`,
        `CREATE INDEX IF NOT EXISTS idx_telegram_users_age ON telegram_users (age);`,
        `CREATE INDEX IF NOT EXISTS idx_telegram_users_registration_date ON telegram_users (registration_date);`
      ];

      for (const indexQuery of createIndexes) {
        try {
          await this.pool.query(indexQuery);
        } catch (indexError: any) {
          // Игнорируем ошибки создания индексов, если они уже существуют
          if (indexError.code !== '42P07') { // duplicate_table
            console.warn('⚠️ Index creation warning:', indexError.message);
          }
        }
      }
      
      console.log('📊 Table telegram_users created/verified successfully');
    } catch (error: any) {
      if (error.code === '42501') { // insufficient_privilege
        throw new Error(`Database permission error. Please run these commands:
        
psql -h ${process.env.DB_HOST} -p ${process.env.DB_PORT} -U $(whoami) postgres

Then in psql:
CREATE DATABASE telegram_bot_analytics;
\\c telegram_bot_analytics
GRANT ALL ON SCHEMA public TO ${process.env.DB_USER};

Or update your .env with a user that has database creation privileges.`);
      }
      throw error;
    }
  }

  // Сохранение пользователя в базу данных
  async saveUser(userData: UserData): Promise<void> {
    const query = `
      INSERT INTO telegram_users (
        telegram_id, username, first_name, last_name, 
        profile_link, age, gender, registration_date
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      ON CONFLICT (telegram_id) 
      DO UPDATE SET 
        username = EXCLUDED.username,
        first_name = EXCLUDED.first_name,
        last_name = EXCLUDED.last_name,
        profile_link = EXCLUDED.profile_link,
        age = EXCLUDED.age,
        gender = EXCLUDED.gender,
        updated_at = CURRENT_TIMESTAMP;
    `;

    try {
      await this.pool.query(query, [
        userData.telegram_id,
        userData.username,
        userData.first_name,
        userData.last_name,
        userData.profile_link,
        userData.age,
        userData.gender,
        userData.registration_date
      ]);
      
      console.log(`💾 User ${userData.telegram_id} saved to database`);
    } catch (error) {
      console.error('❌ Error saving user to database:', error);
      throw error;
    }
  }

  // Получение статистики
  async getAnalytics(): Promise<{
    total_users: number;
    male_users: number;
    female_users: number;
    avg_age: number;
    recent_registrations: number;
  }> {
    const query = `
      SELECT 
        COUNT(*) as total_users,
        COUNT(CASE WHEN gender = 'male' THEN 1 END) as male_users,
        COUNT(CASE WHEN gender = 'female' THEN 1 END) as female_users,
        ROUND(AVG(age), 1) as avg_age,
        COUNT(CASE WHEN registration_date >= NOW() - INTERVAL '24 hours' THEN 1 END) as recent_registrations
      FROM telegram_users;
    `;

    try {
      const result = await this.pool.query(query);
      return result.rows[0];
    } catch (error) {
      console.error('❌ Error getting analytics:', error);
      throw error;
    }
  }

  // Получение пользователей по полу
  async getUsersByGender(gender: 'male' | 'female'): Promise<UserData[]> {
    const query = `
      SELECT * FROM telegram_users 
      WHERE gender = $1 
      ORDER BY registration_date DESC;
    `;

    try {
      const result = await this.pool.query(query, [gender]);
      return result.rows;
    } catch (error) {
      console.error('❌ Error getting users by gender:', error);
      throw error;
    }
  }

  // Получение пользователей по возрасту
  async getUsersByAgeRange(minAge: number, maxAge: number): Promise<UserData[]> {
    const query = `
      SELECT * FROM telegram_users 
      WHERE age BETWEEN $1 AND $2 
      ORDER BY registration_date DESC;
    `;

    try {
      const result = await this.pool.query(query, [minAge, maxAge]);
      return result.rows;
    } catch (error) {
      console.error('❌ Error getting users by age range:', error);
      throw error;
    }
  }

  // Очистка данных (для тестирования)
  async clearAllUsers(): Promise<void> {
    const query = 'DELETE FROM telegram_users;';
    
    try {
      await this.pool.query(query);
      console.log('🗑️ All user data cleared from database');
    } catch (error) {
      console.error('❌ Error clearing users:', error);
      throw error;
    }
  }

  // Закрытие соединения
  async close(): Promise<void> {
    await this.pool.end();
    console.log('🔌 Database connection closed');
  }

  // Проверка соединения
  async testConnection(): Promise<boolean> {
    try {
      const result = await this.pool.query('SELECT NOW()');
      console.log('✅ Database connection successful:', result.rows[0].now);
      return true;
    } catch (error) {
      console.error('❌ Database connection failed:', error);
      return false;
    }
  }
}

export default DatabaseManager;