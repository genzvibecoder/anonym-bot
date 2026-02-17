import * as config from '../config/bot-config.json';

export interface User {
  id: number;
  username?: string;
  firstName?: string;
  lastName?: string;
  language?: 'ru' | 'uz';
  gender: 'male' | 'female';
  age: number;
  isRegistered: boolean;
  chatPartner?: number;
  isSearching: boolean;
  searchPreference?: 'random' | 'male' | 'female';
  registrationDate?: Date;
}

interface LanguageMessages {
  start: string;
  language_selection: string;
  registration: {
    gender_request: string;
    age_request: string;
    age_invalid: string;
    registration_complete: string;
  };
  search: {
    menu_title: string;
    random: string;
    male_only: string;
    female_only: string;
    searching: string;
    found: string;
    not_found: string;
    already_searching: string;
  };
  chat: {
    partner_left: string;
    you_left: string;
    stop_chat: string;
    new_search: string;
  };
  admin: {
    data_cleared: string;
    stats: string;
  };
  commands: {
    stop_not_in_chat: string;
    help: string;
    instructions: string;
    no_permissions: string;
    clear_data_button: string;
  };
  errors: {
    not_registered: string;
    unknown_command: string;
  };
}

export interface BotConfig {
  bot: {
    token: string;
    polling: boolean;
  };
  messages: {
    ru: LanguageMessages;
    uz: LanguageMessages;
  };
  settings: {
    min_age: number;
    max_age: number;
    search_timeout: number;
    max_search_attempts: number;
    admin_ids: number[];
    test_mode: boolean;
  };
  genders: {
    ru: {
      male: string;
      female: string;
    };
    uz: {
      male: string;
      female: string;
    };
  };
  languages: {
    ru: string;
    uz: string;
  };
}

export default config as BotConfig;