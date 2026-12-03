import { defineStore } from 'pinia';
import type { RoleName, UserBrief } from '@stockpilot/api-contracts';
import { api, setAccessToken } from '@/api/client';
import { authService } from '@/services';

export const useAuthStore = defineStore('auth', {
  state: () => ({
    user: null as UserBrief | null,
    loading: false,
    initialized: false,
    error: null as string | null,
  }),
  getters: {
    isAuthenticated: (state) => Boolean(state.user),
    role: (state): RoleName | null => state.user?.role ?? null,
    isSuperAdmin: (state) => state.user?.role === 'SUPER_ADMIN',
    isPurchasing: (state) => state.user?.role === 'PURCHASING_MANAGER',
    isManager: (state) => state.user?.role === 'BRANCH_MANAGER',
    canWrite: (state) => !['VIEWER'].includes(state.user?.role ?? 'VIEWER'),
  },
  actions: {
    async initialize(force = false) {
      if (this.initialized && !force) return;
      this.initialized = true;
      this.loading = true;
      try {
        this.user = await authService.me();
      } catch {
        this.user = null;
      } finally {
        this.loading = false;
      }
    },
    async login(email: string, password: string) {
      this.loading = true;
      this.error = null;
      try {
        const result = await authService.login(email, password);
        setAccessToken(result.tokens.accessToken);
        this.user = result.user;
        this.initialized = true;
        return true;
      } catch (error) {
        this.error = error instanceof Error ? error.message : 'Login gagal';
        return false;
      } finally {
        this.loading = false;
      }
    },
    async logout() {
      try {
        await authService.logout();
      } catch {
        // local logout still clears the session
      }
      setAccessToken(null);
      this.user = null;
      this.initialized = false;
      await api.get('/health').catch(() => undefined);
    },
    hasRole(roles: RoleName[]): boolean {
      return Boolean(this.user && roles.includes(this.user.role));
    },
  },
});
