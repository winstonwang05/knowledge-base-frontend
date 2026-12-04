import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { User } from '@/types';
import { authService } from '@/services';
import { tokenStorage } from '@/utils/token-storage';
import type { LoginResponse } from '@/utils/token-storage';

interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;

  // Actions
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  updateUser: (user: User) => void;
  checkAuth: () => Promise<void>;
  syncFromStorage: (forceRefresh?: boolean) => Promise<void>;
  clearAuth: () => void;
}

const normalizeLoginUser = (userInfo: any): User => ({
  id: userInfo?.id ?? userInfo?.userId,
  username: userInfo?.username || '',
  nickname: userInfo?.nickname,
  email: userInfo?.email || '',
  phone: userInfo?.phone,
  avatar: userInfo?.avatar,
  role: userInfo?.role || userInfo?.roles?.[0]?.replace(/^ROLE_/, '') || undefined,
  roles: userInfo?.roles || [],
  permissions: userInfo?.permissions || [],
  status: userInfo?.status ?? 1,
});

const toStoredUserInfo = (user: User) => ({
  userId: user.id,
  username: user.username,
  nickname: user.nickname,
  email: user.email,
  phone: user.phone,
  avatar: user.avatar,
  role: user.role,
  roles: user.roles,
  permissions: user.permissions,
  status: typeof user.status === 'number' ? user.status : 1,
});

const isSameUserSnapshot = (a: User | null, b: User | null): boolean => {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    String(a.id ?? '') === String(b.id ?? '') &&
    a.username === b.username &&
    (a.nickname ?? '') === (b.nickname ?? '') &&
    (a.email ?? '') === (b.email ?? '') &&
    (a.avatar ?? '') === (b.avatar ?? '') &&
    (a.role ?? '') === (b.role ?? '') &&
    (a.roles ?? []).join(',') === (b.roles ?? []).join(',') &&
    (a.permissions ?? []).join(',') === (b.permissions ?? []).join(',')
  );
};

// 去重并发的 checkAuth 请求，避免多标签切换/组件重复挂载导致竞争覆盖
let pendingCheckAuth: Promise<void> | null = null;
let pendingCheckToken: string | null = null;

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      token: null,
      isAuthenticated: false,
      isLoading: false,

      login: async (username: string, password: string) => {
        set({ isLoading: true });
        try {
          // 调用登录接口
          const loginResponse = await authService.login({ username, password }) as unknown as LoginResponse;

          console.log('🔐 登录响应:', loginResponse);

          // 保存Token到Cookie和LocalStorage
          tokenStorage.saveToken(loginResponse);

          // 更新状态
          set({
            user: normalizeLoginUser(loginResponse.userInfo),
            token: loginResponse.accessToken,
            isAuthenticated: true,
            isLoading: false,
          });

          console.log('✅ 登录成功，Token已保存');
        } catch (error) {
          set({ isLoading: false });
          throw error;
        }
      },

      logout: async () => {
        try {
          await authService.logout();
        } finally {
          get().clearAuth();
        }
      },

      updateUser: (user: User) => {
        set({ user });
        tokenStorage.saveUserInfo(toStoredUserInfo(user));
      },

      checkAuth: async () => {
        // 优先从Cookie获取Token
        const token = tokenStorage.getAccessToken() || get().token || localStorage.getItem('token');

        if (!token) {
          set({ isAuthenticated: false, user: null, token: null, isLoading: false });
          return;
        }

        if (pendingCheckAuth && pendingCheckToken === token) {
          return pendingCheckAuth;
        }

        const task = (async () => {
          const storedUserInfo = tokenStorage.getUserInfo();
          set({ isLoading: true, token });
          try {
            const currentUser = await authService.getCurrentUser();
            // 若请求期间其他标签页已切换或清除了Token，放弃写回过期响应
            const latestToken = tokenStorage.getAccessToken() || localStorage.getItem('token');
            if (!latestToken || latestToken !== token) {
              set({ isLoading: false });
              return;
            }

            const currentUserId = (currentUser as any)?.id ?? (currentUser as any)?.userId;
            const matchingStoredUser =
              storedUserInfo && String(storedUserInfo.userId) === String(currentUserId)
                ? storedUserInfo
                : null;
            const user = normalizeLoginUser({
              ...matchingStoredUser,
              ...currentUser,
              roles: currentUser?.roles ?? matchingStoredUser?.roles,
              permissions: currentUser?.permissions ?? matchingStoredUser?.permissions,
            });

            tokenStorage.saveUserInfo(toStoredUserInfo(user));

            set({
              user,
              token,
              isAuthenticated: true,
              isLoading: false,
            });
          } catch (error) {
            const latestToken = tokenStorage.getAccessToken() || localStorage.getItem('token');
            if (!latestToken || latestToken === token) {
              get().clearAuth();
            }
            set({ isLoading: false });
          }
        })().finally(() => {
          if (pendingCheckAuth === task) {
            pendingCheckAuth = null;
            pendingCheckToken = null;
          }
        });

        pendingCheckAuth = task;
        pendingCheckToken = token;
        return task;
      },

      syncFromStorage: async (forceRefresh = false) => {
        const latestToken = tokenStorage.getAccessToken() || localStorage.getItem('token');
        const storedUserInfo = tokenStorage.getUserInfo();
        const prevUser = get().user;
        const prevToken = get().token;

        if (!latestToken) {
          if (get().isAuthenticated || prevUser || prevToken) {
            set({ user: null, token: null, isAuthenticated: false, isLoading: false });
          }
          return;
        }

        const nextSnapshot = storedUserInfo ? normalizeLoginUser(storedUserInfo) : null;
        const tokenChanged = latestToken !== prevToken;
        const userChanged = Boolean(nextSnapshot) && String(nextSnapshot?.id ?? '') !== String(prevUser?.id ?? '');
        const snapshotChanged = Boolean(nextSnapshot) && !isSameUserSnapshot(prevUser, nextSnapshot);

        if (tokenChanged || userChanged || snapshotChanged || !get().isAuthenticated) {
          set({
            token: latestToken,
            user: nextSnapshot ?? (userChanged ? null : prevUser),
            isAuthenticated: true,
          });
        }

        if (userChanged || forceRefresh || !nextSnapshot) {
          await get().checkAuth();
        }
      },

      clearAuth: () => {
        // 清除Token
        tokenStorage.clearToken();

        set({
          user: null,
          token: null,
          isAuthenticated: false,
        });

        // 清除旧的localStorage中的token和zustand持久化数据
        localStorage.removeItem('token');
        localStorage.removeItem('auth-storage');
      },
    }),
    {
      name: 'auth-storage',
      partialize: (state) => ({
        user: state.user,
        token: state.token,
        isAuthenticated: state.isAuthenticated,
      }),
    }
  )
);
