import type { AppDataState, AuthProvider, AuthSession, CargoRepository } from '../types/domain';
import { createSeedState, GOOGLE_DEMO_AVATAR_PATH } from './seed';

const DATA_KEY = 'dropswift_cargo_state_v1';
const SESSION_KEY = 'dropswift_cargo_session_v1';

/**
 * LocalStorage implementation of CargoRepository.
 * Swap with a SupabaseCargoRepository / PostgreSQL API adapter later
 * without changing UI components or context logic.
 */
export class LocalStorageCargoRepository implements CargoRepository {
  async loadState(): Promise<AppDataState> {
    try {
      const raw = localStorage.getItem(DATA_KEY);
      if (!raw) {
        const seed = createSeedState();
        await this.saveState(seed);
        return seed;
      }
      const parsed = JSON.parse(raw) as Partial<AppDataState>;
      const seed = createSeedState();
      return {
        facilities: Array.isArray(parsed.facilities) && parsed.facilities.length > 0 ? parsed.facilities : seed.facilities,
        trips: Array.isArray(parsed.trips) && parsed.trips.length > 0 ? parsed.trips : seed.trips,
        bookings: Array.isArray(parsed.bookings) ? parsed.bookings : seed.bookings,
        users: Array.isArray(parsed.users) && parsed.users.length > 0 ? parsed.users : seed.users,
        settings: parsed.settings
          ? {
              showMmkEquivalent: Boolean(parsed.settings.showMmkEquivalent),
              displayCurrency: parsed.settings.displayCurrency || 'NATIVE',
              language: parsed.settings.language === 'my' ? 'my' : 'en',
              theme: parsed.settings.theme === 'dark' ? 'dark' : 'light',
              customFxToMmk: {
                ...seed.settings.customFxToMmk,
                ...(parsed.settings.customFxToMmk || {}),
              },
            }
          : seed.settings,
      };
    } catch {
      const seed = createSeedState();
      return seed;
    }
  }

  async saveState(state: AppDataState): Promise<void> {
    try {
      localStorage.setItem(DATA_KEY, JSON.stringify(state));
    } catch {
      // ignore storage quota errors in restricted environments
    }
  }

  async resetState(): Promise<AppDataState> {
    const seed = createSeedState();
    await this.saveState(seed);
    return seed;
  }
}

/**
 * Mock Google & session auth provider behind an interface ready for real OAuth/Supabase Auth.
 */
export class LocalAuthProvider implements AuthProvider {
  async getSession(): Promise<AuthSession | null> {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      return JSON.parse(raw) as AuthSession;
    } catch {
      return null;
    }
  }

  async saveSession(session: AuthSession | null): Promise<void> {
    try {
      if (!session) {
        localStorage.removeItem(SESSION_KEY);
      } else {
        localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      }
    } catch {
      // ignore storage errors
    }
  }

  getGoogleDemoProfile() {
    return {
      name: 'Nandar Linn',
      email: 'nandar.linn@gmail.com',
      picture: GOOGLE_DEMO_AVATAR_PATH,
    };
  }
}
