import { Telegraf, Markup, Context } from 'telegraf';
import config from './config';
import UserManager from './userManager';
import DatabaseManager from './database';
import * as dotenv from 'dotenv';

dotenv.config();

class AnonymousChatBot {
  private bot: Telegraf<Context>;
  private userManager: UserManager;
  private database: DatabaseManager;

  constructor() {
    this.bot = new Telegraf(process.env.BOT_TOKEN || config.bot.token);
    this.database = new DatabaseManager();
    this.userManager = new UserManager(this.database);
    this.setupHandlers();
  }

  private getMessages(lang: 'ru' | 'uz' = 'ru') {
    return config.messages[lang];
  }

  private getGenders(lang: 'ru' | 'uz' = 'ru') {
    return config.genders[lang];
  }

  private setupHandlers(): void {
    // Start command
    this.bot.start((ctx: Context) => this.handleStart(ctx));
    
    // Chat commands
    this.bot.command('stop', (ctx: Context) => this.handleStopCommand(ctx));
    this.bot.command('next', (ctx: Context) => this.handleNextCommand(ctx));
    this.bot.command('help', (ctx: Context) => this.handleHelp(ctx));
    
    // Admin commands
    this.bot.command('clear', (ctx: Context) => this.handleClear(ctx));
    this.bot.command('stats', (ctx: Context) => this.handleStats(ctx));
    
    // Text messages
    this.bot.on('text', (ctx: Context) => this.handleText(ctx));
    
    // Callback queries (inline buttons)
    this.bot.on('callback_query', (ctx: Context) => this.handleCallback(ctx));
  }

  private async handleStart(ctx: Context): Promise<void> {
    const userId = ctx.from?.id;
    if (!userId) return;

    let user = this.userManager.getUser(userId);
    if (!user) {
      const userInfo = {
        username: ctx.from?.username,
        firstName: ctx.from?.first_name,
        lastName: ctx.from?.last_name
      };
      user = this.userManager.createUser(userId, userInfo);
    }

    if (user.isRegistered) {
      await this.showSearchMenu(ctx);
    } else {
      await this.startRegistration(ctx);
    }
  }

  private async startRegistration(ctx: Context): Promise<void> {
    const userId = ctx.from?.id;
    if (!userId) return;

    // Убираем клавиатуру при начале регистрации
    await ctx.reply(config.messages.ru.start, Markup.removeKeyboard());
    await ctx.reply(
      config.messages.ru.language_selection,
      Markup.inlineKeyboard([
        [
          Markup.button.callback(config.languages.ru, 'lang_ru'),
          Markup.button.callback(config.languages.uz, 'lang_uz')
        ]
      ])
    );
    
    this.userManager.setRegistrationState(userId, 'waiting_language');
  }

  private async handleCallback(ctx: Context): Promise<void> {
    if (!('data' in ctx.callbackQuery!)) return;
    
    const userId = ctx.from?.id;
    const data = ctx.callbackQuery.data;
    
    if (!userId) return;

    await ctx.answerCbQuery();

    // Handle language selection
    if (data === 'lang_ru' || data === 'lang_uz') {
      const language = data === 'lang_ru' ? 'ru' : 'uz';
      this.userManager.updateUser(userId, { language });
      this.userManager.setRegistrationState(userId, 'waiting_gender');
      
      const messages = this.getMessages(language);
      const genders = this.getGenders(language);
      
      await ctx.editMessageText(
        messages.registration.gender_request,
        Markup.inlineKeyboard([
          [
            Markup.button.callback(genders.male, 'gender_male'),
            Markup.button.callback(genders.female, 'gender_female')
          ]
        ])
      );
      return;
    }

    // Handle gender selection
    if (data === 'gender_male' || data === 'gender_female') {
      const user = this.userManager.getUser(userId);
      const messages = this.getMessages(user?.language);
      
      const gender = data === 'gender_male' ? 'male' : 'female';
      this.userManager.updateUser(userId, { gender });
      this.userManager.setRegistrationState(userId, 'waiting_age');
      
      await ctx.editMessageText(messages.registration.age_request);
      return;
    }

    // Handle search preferences
    if (data === 'search_random' || data === 'search_male' || data === 'search_female') {
      const preference = data.replace('search_', '') as 'random' | 'male' | 'female';
      await this.startSearch(ctx, preference);
      return;
    }

    // Handle chat actions
    if (data === 'stop_chat') {
      await this.stopChat(ctx);
      return;
    }

    if (data === 'new_search') {
      await this.showSearchMenu(ctx);
      return;
    }
  }

  private async handleText(ctx: Context): Promise<void> {
    const userId = ctx.from?.id;
    const text = ctx.text;
    
    if (!userId || !text) return;

    const user = this.userManager.getUser(userId);
    if (!user) {
      await ctx.reply(config.messages.ru.errors.not_registered);
      return;
    }

    const registrationState = this.userManager.getRegistrationState(userId);

    // Handle age input during registration
    if (registrationState === 'waiting_age') {
      const messages = this.getMessages(user.language);
      const age = parseInt(text);
      if (isNaN(age) || age < config.settings.min_age || age > config.settings.max_age) {
        await ctx.reply(messages.registration.age_invalid);
        return;
      }

      // Завершаем регистрацию и сохраняем в базу данных
      await this.userManager.completeRegistration(userId, age);
      this.userManager.clearRegistrationState(userId);

      // Отправляем сообщение о завершении регистрации отдельно
      await ctx.reply(messages.registration.registration_complete);
      
      // Показываем меню поиска отдельным сообщением с кнопками
      await this.showSearchMenu(ctx);
      return;
    }

    // Handle search menu buttons
    if (user.isRegistered && !user.chatPartner && !user.isSearching) {
      const messages = this.getMessages(user.language);
      
      if (text === messages.search.random) {
        await this.startSearch(ctx, 'random');
        return;
      }
      if (text === messages.search.male_only) {
        await this.startSearch(ctx, 'male');
        return;
      }
      if (text === messages.search.female_only) {
        await this.startSearch(ctx, 'female');
        return;
      }
      if (text === messages.commands.clear_data_button && config.settings.test_mode) {
        await this.userManager.clearAllData();
        await ctx.reply(messages.admin.data_cleared);
        setTimeout(() => {
          this.showSearchMenu(ctx);
        }, 2000);
        return;
      }
    }

    // Handle chat control buttons
    if (user.chatPartner) {
      const messages = this.getMessages(user.language);
      if (text === messages.chat.stop_chat) {
        await this.stopChat(ctx);
        return;
      }
    }

    // Handle chat messages
    if (user.chatPartner) {
      await this.forwardMessage(ctx, user.chatPartner);
      return;
    }

    // If user is not in chat and not registering
    if (user.isRegistered) {
      await this.showSearchMenu(ctx);
    } else {
      // Убираем кнопки для незарегистрированных пользователей
      await this.startRegistration(ctx);
    }
  }

  private async showSearchMenu(ctx: Context): Promise<void> {
    const userId = ctx.from?.id;
    if (!userId) return;

    const user = this.userManager.getUser(userId);
    const messages = this.getMessages(user?.language);
    
    const buttons = [
      [messages.search.random],
      [messages.search.male_only, messages.search.female_only]
    ];

    // Добавляем кнопку очистки данных в тестовом режиме
    if (config.settings.test_mode) {
      buttons.push([messages.commands.clear_data_button]);
    }

    const keyboard = Markup.keyboard(buttons).resize();
    await ctx.reply(messages.search.menu_title, keyboard);
  }

  private async startSearch(ctx: Context, preference: 'random' | 'male' | 'female'): Promise<void> {
    const userId = ctx.from?.id;
    if (!userId) return;

    const user = this.userManager.getUser(userId);
    const messages = this.getMessages(user?.language);
    
    if (!user || !user.isRegistered) {
      await ctx.reply(messages.errors.not_registered);
      return;
    }

    if (user.isSearching) {
      await ctx.reply(messages.search.already_searching);
      return;
    }

    this.userManager.updateUser(userId, { 
      isSearching: true, 
      searchPreference: preference 
    });

    await ctx.reply(messages.search.searching);

    // Try to find a match
    const match = this.userManager.findMatch(user);
    
    if (match) {
      this.userManager.startChat(userId, match.id);
      
      const matchUser = this.userManager.getUser(match.id);
      const matchMessages = this.getMessages(matchUser?.language);
      
      const chatKeyboard = Markup.keyboard([
        [messages.chat.stop_chat]
      ]).resize();

      const matchChatKeyboard = Markup.keyboard([
        [matchMessages.chat.stop_chat]
      ]).resize();

      await ctx.reply(messages.search.found + '\n\n' + messages.commands.instructions, chatKeyboard);
      await this.bot.telegram.sendMessage(
        match.id, 
        matchMessages.search.found + '\n\n' + matchMessages.commands.instructions, 
        matchChatKeyboard
      );
    } else {
      // Set timeout for search
      setTimeout(async () => {
        const currentUser = this.userManager.getUser(userId);
        if (currentUser && currentUser.isSearching && !currentUser.chatPartner) {
          this.userManager.updateUser(userId, { isSearching: false });
          
          const timeoutMessages = this.getMessages(currentUser.language);
          await ctx.reply(timeoutMessages.search.not_found);
          await this.showSearchMenu(ctx);
        }
      }, config.settings.search_timeout);
    }
  }

  private async forwardMessage(ctx: Context, partnerId: number): Promise<void> {
    try {
      if (ctx.message && 'text' in ctx.message) {
        await this.bot.telegram.sendMessage(partnerId, ctx.message.text);
      }
    } catch (error) {
      console.error('Error forwarding message:', error);
    }
  }

  private async stopChat(ctx: Context): Promise<void> {
    const userId = ctx.from?.id;
    if (!userId) return;

    const partnerId = this.userManager.endChat(userId);
    
    await ctx.reply(config.messages.ru.chat.you_left);
    await this.showSearchMenu(ctx);
    
    if (partnerId) {
      await this.bot.telegram.sendMessage(
        partnerId, 
        config.messages.ru.chat.partner_left
      );
      // Показываем меню поиска и второму пользователю
      await this.bot.telegram.sendMessage(
        partnerId,
        config.messages.ru.search.menu_title,
        Markup.keyboard([
          [config.messages.ru.search.random],
          [config.messages.ru.search.male_only, config.messages.ru.search.female_only]
        ]).resize()
      );
    }
  }

  // Команды чата
  private async handleStopCommand(ctx: Context): Promise<void> {
    const userId = ctx.from?.id;
    if (!userId) return;

    const user = this.userManager.getUser(userId);
    const messages = this.getMessages(user?.language);
    
    if (!user || !user.chatPartner) {
      await ctx.reply(messages.commands.stop_not_in_chat);
      return;
    }

    await this.stopChat(ctx);
  }

  private async handleNextCommand(ctx: Context): Promise<void> {
    const userId = ctx.from?.id;
    if (!userId) return;

    const user = this.userManager.getUser(userId);
    const messages = this.getMessages(user?.language);
    
    if (!user || !user.isRegistered) {
      await ctx.reply(messages.errors.not_registered);
      return;
    }

    // Если пользователь в чате, сначала завершаем его
    if (user.chatPartner) {
      await this.stopChat(ctx);
      // Небольшая пауза перед показом меню
      setTimeout(() => {
        this.showSearchMenu(ctx);
      }, 1000);
    } else {
      // Если не в чате, просто показываем меню поиска
      await this.showSearchMenu(ctx);
    }
  }

  private async handleHelp(ctx: Context): Promise<void> {
    const userId = ctx.from?.id;
    if (!userId) return;

    const user = this.userManager.getUser(userId);
    const messages = this.getMessages(user?.language);
    
    await ctx.reply(messages.commands.help);
  }

  // Админские команды
  private async handleClear(ctx: Context): Promise<void> {
    const userId = ctx.from?.id;
    if (!userId) return;

    const user = this.userManager.getUser(userId);
    const messages = this.getMessages(user?.language);

    // Проверяем, является ли пользователь админом
    if (!config.settings.admin_ids.includes(userId) && !config.settings.test_mode) {
      await ctx.reply(messages.commands.no_permissions);
      return;
    }

    await this.userManager.clearAllData();
    await ctx.reply(messages.admin.data_cleared);
  }

  private async handleStats(ctx: Context): Promise<void> {
    const userId = ctx.from?.id;
    if (!userId) return;

    const user = this.userManager.getUser(userId);
    const messages = this.getMessages(user?.language);

    // Проверяем, является ли пользователь админом
    if (!config.settings.admin_ids.includes(userId) && !config.settings.test_mode) {
      await ctx.reply(messages.commands.no_permissions);
      return;
    }

    // Получаем статистику из памяти (текущая сессия)
    const memoryStats = this.userManager.getStats();
    
    // Получаем статистику из базы данных (все время)
    const dbStats = await this.userManager.getDatabaseStats();
    
    const message = `📊 **Статистика бота**
    
🗃️ **База данных (все время):**
👥 Всего пользователей: ${dbStats.total_users}
👨 Мужчин: ${dbStats.male_users}
👩 Женщин: ${dbStats.female_users}  
📈 Средний возраст: ${dbStats.avg_age} лет
🆕 За последние 24ч: ${dbStats.recent_registrations}

💾 **Текущая сессия:**
👥 Онлайн: ${memoryStats.total}
💬 Активных чатов: ${memoryStats.active_chats}
🔍 В поиске: ${memoryStats.searching}`;

    await ctx.reply(message, { parse_mode: 'Markdown' });
  }

  async start(): Promise<void> {
    console.log('🤖 Bot is starting...');
    console.log(`📊 Test mode: ${config.settings.test_mode ? 'ON' : 'OFF'}`);
    
    // Инициализируем базу данных
    try {
      await this.database.initializeDatabase();
      const isConnected = await this.database.testConnection();
      if (!isConnected) {
        console.log('⚠️ Database connection failed, but bot will continue without analytics');
      }
    } catch (error) {
      console.error('⚠️ Database initialization failed, continuing without analytics:', error);
    }
    
    this.bot.launch();
    
    // Graceful stop
    process.once('SIGINT', async () => {
      console.log('🛑 Shutting down...');
      await this.database.close();
      this.bot.stop('SIGINT');
    });
    process.once('SIGTERM', async () => {
      console.log('🛑 Shutting down...');
      await this.database.close();
      this.bot.stop('SIGTERM');
    });
  }
}

export default AnonymousChatBot;