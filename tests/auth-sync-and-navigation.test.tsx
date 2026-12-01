import React from 'react';
import { App } from 'antd';
import { act, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockAuthService = vi.hoisted(() => ({
  login: vi.fn(),
  logout: vi.fn(),
  getCurrentUser: vi.fn(),
  updateProfile: vi.fn(),
  changePassword: vi.fn(),
}));

const mockUserService = vi.hoisted(() => ({
  getUserStats: vi.fn(),
}));

vi.mock('@/services', () => ({
  authService: mockAuthService,
}));

vi.mock('@/services/user.service', () => ({
  default: mockUserService,
  userService: mockUserService,
}));

import { resolveNotificationTarget } from '@/utils/notification-link';
import { tokenStorage } from '@/utils/token-storage';
import { useAuthStore } from '@/stores/auth.store';
import { ProfilePage } from '@/pages/ProfilePage';

describe('通知链接解析与权限控制', () => {
  it('评论/提及/点赞通知即使携带 documentId 也不应跳往审核页', () => {
    expect(
      resolveNotificationTarget({
        type: 'mention',
        link: '/documents/1000000000000000004',
        documentId: '1000000000000000004',
      })
    ).toEqual({
      url: '/documents/1000000000000000004',
      openInNewTab: false,
    });

    expect(
      resolveNotificationTarget({
        type: 'comment',
        documentId: '42',
      })
    ).toEqual({
      url: '/documents/42',
      openInNewTab: false,
    });
  });

  it('审核通知根据审核权限区分审核工作台与文档详情页', () => {
    expect(
      resolveNotificationTarget({
        type: 'review',
        link: '/review/documents/99',
        documentId: '99',
        canReview: true,
      })
    ).toEqual({
      url: '/review/documents/99',
      openInNewTab: true,
    });

    expect(
      resolveNotificationTarget({
        type: 'review',
        link: '/review/documents/99',
        documentId: '99',
        canReview: false,
      })
    ).toEqual({
      url: '/documents/99',
      openInNewTab: false,
    });
  });
});

describe('多标签页认证同步与个人中心角色展示', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tokenStorage.clearToken();
    localStorage.clear();
    useAuthStore.setState({
      user: null,
      token: null,
      isAuthenticated: false,
      isLoading: false,
    });
    mockUserService.getUserStats.mockResolvedValue({
      documentCount: 1,
      viewCount: 2,
      likeCount: 3,
      commentCount: 0,
    });
  });

  it('其他标签页切换账号或登出时，syncFromStorage 同步当前 Store 身份', async () => {
    tokenStorage.saveToken({
      accessToken: 'token-winston',
      refreshToken: 'refresh-winston',
      tokenType: 'Bearer',
      expiresIn: 3600,
      userInfo: {
        userId: '385761551153500160',
        username: 'winstonwang',
        roles: ['ROLE_USER'],
        permissions: ['document:list'],
      },
    });
    useAuthStore.setState({
      token: 'token-winston',
      isAuthenticated: true,
      user: {
        id: '385761551153500160',
        username: 'winstonwang',
        email: 'w@test.com',
        status: 1,
        role: 'USER',
        roles: ['ROLE_USER'],
        permissions: ['document:list'],
      },
    });

    // 模拟另一标签页登录为 admin 并刷新存储
    tokenStorage.saveToken({
      accessToken: 'token-admin',
      refreshToken: 'refresh-admin',
      tokenType: 'Bearer',
      expiresIn: 3600,
      userInfo: {
        userId: '1000000000000000001',
        username: 'admin',
        roles: ['ROLE_SUPER_ADMIN'],
        permissions: ['system:user'],
      },
    });
    mockAuthService.getCurrentUser.mockResolvedValue({
      id: '1000000000000000001',
      username: 'admin',
      email: 'admin@company.com',
      role: 'SUPER_ADMIN',
      roles: ['ROLE_SUPER_ADMIN'],
      permissions: ['system:user'],
      status: 1,
    });

    await act(async () => {
      await useAuthStore.getState().syncFromStorage();
    });

    expect(useAuthStore.getState().token).toBe('token-admin');
    expect(useAuthStore.getState().user?.username).toBe('admin');
    expect(useAuthStore.getState().user?.roles).toEqual(['ROLE_SUPER_ADMIN']);

    // 模拟另一标签页退出登录
    tokenStorage.clearToken();
    await act(async () => {
      await useAuthStore.getState().syncFromStorage();
    });

    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().token).toBeNull();
  });

  it('checkAuth 不会把旧账号的 user_info 字段混入新账号', async () => {
    tokenStorage.saveToken({
      accessToken: 'token-admin',
      refreshToken: 'refresh-admin',
      tokenType: 'Bearer',
      expiresIn: 3600,
      userInfo: {
        userId: '385761551153500160',
        username: 'winstonwang',
        phone: '13800000000',
        roles: ['ROLE_USER'],
        permissions: ['document:list'],
      },
    });
    mockAuthService.getCurrentUser.mockResolvedValue({
      id: '1000000000000000001',
      username: 'admin',
      email: 'admin@company.com',
      role: 'SUPER_ADMIN',
      roles: ['ROLE_SUPER_ADMIN'],
      permissions: ['system:user'],
      status: 1,
    });

    await act(async () => {
      await useAuthStore.getState().checkAuth();
    });

    const user = useAuthStore.getState().user;
    expect(user?.id).toBe('1000000000000000001');
    expect(user?.username).toBe('admin');
    expect(user?.phone).toBeUndefined();
  });

  it('ProfilePage 对 SUPER_ADMIN 展示超级管理员而不是普通用户，并随 user 变化同步表单', async () => {
    useAuthStore.setState({
      token: 'token-admin',
      isAuthenticated: true,
      user: {
        id: '1000000000000000001',
        username: 'admin',
        email: 'admin@company.com',
        role: 'SUPER_ADMIN',
        roles: ['ROLE_SUPER_ADMIN'],
        permissions: ['system:user'],
        status: 1,
      },
    });

    render(
      <MemoryRouter>
        <App>
          <ProfilePage />
        </App>
      </MemoryRouter>
    );

    expect(screen.getByText('超级管理员')).toBeTruthy();
    expect(screen.queryByText('普通用户')).toBeNull();

    // 切换用户后，角色标签与表单同步更新
    await act(async () => {
      useAuthStore.setState({
        user: {
          id: '385761551153500160',
          username: 'winstonwang',
          email: 'w@company.com',
          role: 'VIEWER',
          roles: ['ROLE_USER'],
          permissions: ['document:list'],
          status: 1,
        },
      });
    });

    await waitFor(() => {
      expect(screen.getByText('知识成员')).toBeTruthy();
      expect((screen.getByPlaceholderText('请输入用户名') as HTMLInputElement).value).toBe('winstonwang');
    });
  });
});
