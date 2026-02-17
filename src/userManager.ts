    import { User } from './config';
import DatabaseManager, { UserData } from './database';

class UserManager {
  private users: Map<number, User> = new Map();
  private registrationState: Map<number, 'waiting_language' | 'waiting_gender' | 'waiting_age'> = new Map();
  private database: DatabaseManager;

  constructor(database: DatabaseManager) {
    this.database = database;
  }

  getUser(userId: number): User | undefined {
    return this.users.get(userId);
  }

  createUser(userId: number, userInfo?: { username?: string; firstName?: string; lastName?: string }): User {
    const user: User = {
      id: userId,
      username: userInfo?.username,
      firstName: userInfo?.firstName,
      lastName: userInfo?.lastName,
      language: 'ru', // по умолчанию русский
      gender: 'male',
      age: 0,
      isRegistered: false,
      isSearching: false,
      registrationDate: new Date()
    };
    this.users.set(userId, user);
    return user;
  }

  updateUser(userId: number, updates: Partial<User>): void {
    const user = this.users.get(userId);
    if (user) {
      Object.assign(user, updates);
    }
  }

  // Завершение регистрации и сохранение в базу данных
  async completeRegistration(userId: number, age: number): Promise<void> {
    const user = this.getUser(userId);
    if (!user) return;

    // Обновляем данные пользователя
    this.updateUser(userId, { 
      age, 
      isRegistered: true 
    });

    // Сохраняем в базу данных
    await this.saveUserToDatabase(user);
  }

  private async saveUserToDatabase(user: User): Promise<void> {
    if (!user.isRegistered) return;

    const userData: UserData = {
      telegram_id: user.id,
      username: user.username,
      first_name: user.firstName,
      last_name: user.lastName,
      profile_link: user.username ? `https://t.me/${user.username}` : `tg://user?id=${user.id}`,
      age: user.age,
      gender: user.gender,
      registration_date: user.registrationDate || new Date()
    };

    try {
      await this.database.saveUser(userData);
    } catch (error) {
      console.error('Error saving user to database:', error);
    }
  }

  setRegistrationState(userId: number, state: 'waiting_language' | 'waiting_gender' | 'waiting_age'): void {
    this.registrationState.set(userId, state);
  }

  getRegistrationState(userId: number): 'waiting_language' | 'waiting_gender' | 'waiting_age' | undefined {
    return this.registrationState.get(userId);
  }

  clearRegistrationState(userId: number): void {
    this.registrationState.delete(userId);
  }

  getSearchingUsers(): User[] {
    return Array.from(this.users.values()).filter(user => user.isSearching);
  }

  findMatch(searcher: User): User | undefined {
    const candidates = this.getSearchingUsers().filter(user =>
      user.id !== searcher.id &&
      !user.chatPartner &&
      this.isCompatible(searcher, user)
    );

    if (candidates.length === 0) return undefined;

    const randomIndex = Math.floor(Math.random() * candidates.length);
    return candidates[randomIndex];
  }

  private isCompatible(user1: User, user2: User): boolean {
    const user1Pref = user1.searchPreference ?? 'random';
    const user2Pref = user2.searchPreference ?? 'random';

    return this.preferenceMatches(user1Pref, user2.gender) &&
      this.preferenceMatches(user2Pref, user1.gender);
  }

  private preferenceMatches(preference: 'random' | 'male' | 'female', partnerGender: 'male' | 'female'): boolean {
    if (preference === 'random') return true;
    return preference === partnerGender;
  }

  startChat(user1Id: number, user2Id: number): void {
    this.updateUser(user1Id, { 
      chatPartner: user2Id, 
      isSearching: false 
    });
    this.updateUser(user2Id, { 
      chatPartner: user1Id, 
      isSearching: false 
    });
  }

  endChat(userId: number): number | undefined {
    const user = this.getUser(userId);
    if (user && user.chatPartner) {
      const partnerId = user.chatPartner;
      
      this.updateUser(userId, { 
        chatPartner: undefined, 
        isSearching: false 
      });
      this.updateUser(partnerId, { 
        chatPartner: undefined, 
        isSearching: false 
      });
      
      return partnerId;
    }
    return undefined;
  }

  // Методы для аналитики и админки
  getAllUsers(): User[] {
    return Array.from(this.users.values());
  }

  getRegisteredUsers(): User[] {
    return this.getAllUsers().filter(user => user.isRegistered);
  }

  getActiveChats(): number {
    return this.getAllUsers().filter(user => user.chatPartner).length / 2;
  }

  getUsersInSearch(): number {
    return this.getAllUsers().filter(user => user.isSearching).length;
  }

  getStats(): { total: number; active_chats: number; searching: number } {
    return {
      total: this.getRegisteredUsers().length,
      active_chats: this.getActiveChats(),
      searching: this.getUsersInSearch()
    };
  }

  // Получение расширенной аналитики из базы данных
  async getDatabaseStats(): Promise<{
    total_users: number;
    male_users: number;
    female_users: number;
    avg_age: number;
    recent_registrations: number;
  }> {
    try {
      return await this.database.getAnalytics();
    } catch (error) {
      console.error('Error getting database stats:', error);
      return {
        total_users: 0,
        male_users: 0,
        female_users: 0,
        avg_age: 0,
        recent_registrations: 0
      };
    }
  }

  // Метод для очистки данных (тестовый режим)
  async clearAllData(): Promise<void> {
    this.users.clear();
    this.registrationState.clear();
    
    try {
      await this.database.clearAllUsers();
    } catch (error) {
      console.error('Error clearing database:', error);
    }
  }

  // Экспорт данных для аналитики
  exportUserData(): Array<{id: number; username?: string; firstName?: string; lastName?: string; gender: string; age: number; registrationDate?: Date}> {
    return this.getRegisteredUsers().map(user => ({
      id: user.id,
      username: user.username,
      firstName: user.firstName,
      lastName: user.lastName,
      gender: user.gender,
      age: user.age,
      registrationDate: user.registrationDate
    }));
  }
}

export default UserManager;
