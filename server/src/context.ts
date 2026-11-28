import type { AppConfig } from './config.js';
import type { Database } from './db/database.js';
import { UsersRepository, AuthSessionsRepository } from './db/repositories/users.js';
import { ReadingsRepository } from './db/repositories/readings.js';
import { AiRepository } from './db/repositories/ai.js';
import { DrawsRepository } from './db/repositories/draws.js';
import { AuthService } from './auth/auth-service.js';
import { AiService } from './ai/service.js';
import { createProvider } from './ai/index.js';
import { AdminService } from './admin/service.js';

export class AppContext {
  readonly users: UsersRepository;
  readonly authSessions: AuthSessionsRepository;
  readonly readings: ReadingsRepository;
  readonly ai: AiRepository;
  readonly draws: DrawsRepository;
  readonly auth: AuthService;
  readonly aiService: AiService;
  readonly admin: AdminService;

  constructor(
    readonly db: Database,
    readonly config: AppConfig,
  ) {
    this.users = new UsersRepository(db);
    this.authSessions = new AuthSessionsRepository(db);
    this.readings = new ReadingsRepository(db);
    this.ai = new AiRepository(db);
    this.draws = new DrawsRepository(db);
    this.auth = new AuthService(db, config);
    this.aiService = new AiService(this.ai, this.readings, createProvider(config.aiProvider));
    this.admin = new AdminService(db, config, this.auth);
  }
}
