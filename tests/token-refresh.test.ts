import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AxiosAdapter, AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import request from '@/services/request';
import { tokenStorage } from '@/utils/token-storage';

function makeResponse<T>(
  config: InternalAxiosRequestConfig,
  status: number,
  data: T
): AxiosResponse<T> {
  return {
    data,
    status,
    statusText: String(status),
    headers: {},
    config,
  };
}

function make401Error(config: InternalAxiosRequestConfig, data: any = { code: 401, message: '请先登录' }) {
  return Object.assign(new Error('Request failed with status code 401'), {
    isAxiosError: true,
    config,
    response: makeResponse(config, 401, data),
  });
}

describe('双Token自动续期与并发队列拦截器', () => {
  const originalAdapter = request.defaults.adapter;

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    document.cookie.split(';').forEach((c) => {
      const name = c.trim().split('=')[0];
      if (name) {
        document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
      }
    });
    tokenStorage.saveToken({
      accessToken: 'expired-access-token',
      refreshToken: 'valid-refresh-token',
      tokenType: 'Bearer',
      expiresIn: 3600,
      refreshExpiresIn: 604800,
      userInfo: {
        userId: '101',
        username: 'alice',
      },
    });
  });

  afterEach(() => {
    request.defaults.adapter = originalAdapter;
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('单次HTTP 401应通过JSON Body刷新Token并重放原请求', async () => {
    let refreshCalls = 0;
    let capturedRefreshBody: any = null;
    let capturedRefreshParams: any = null;

    const adapter: AxiosAdapter = vi.fn(async (config) => {
      if (config.url === '/auth/auth/refresh') {
        refreshCalls++;
        capturedRefreshBody = typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
        capturedRefreshParams = config.params;
        return makeResponse(config, 200, {
          code: 200,
          message: 'success',
          data: {
            accessToken: 'new-access-token',
            refreshToken: 'new-refresh-token',
            tokenType: 'Bearer',
            expiresIn: 3600,
            refreshExpiresIn: 604800,
            userInfo: { userId: '101', username: 'alice' },
          },
        });
      }

      const authHeader =
        (config.headers as any)?.get?.('Authorization') ?? (config.headers as any)?.Authorization;
      if (authHeader === 'Bearer expired-access-token') {
        throw make401Error(config);
      }
      if (authHeader === 'Bearer new-access-token') {
        return makeResponse(config, 200, {
          code: 200,
          message: 'success',
          data: { ok: true },
        });
      }
      throw make401Error(config);
    });

    request.defaults.adapter = adapter;

    const result = await request.get('/document/list');

    expect(result).toEqual({ ok: true });
    expect(refreshCalls).toBe(1);
    expect(capturedRefreshBody).toEqual({ refreshToken: 'valid-refresh-token' });
    expect(capturedRefreshParams).toBeUndefined();
    expect(tokenStorage.getAccessToken()).toBe('new-access-token');
    expect(tokenStorage.getRefreshToken()).toBe('new-refresh-token');
  });

  it('3个并发HTTP 401请求应只触发1次刷新并在刷新后全部重放成功', async () => {
    let refreshCalls = 0;

    const adapter: AxiosAdapter = vi.fn(async (config) => {
      if (config.url === '/auth/auth/refresh') {
        refreshCalls++;
        return makeResponse(config, 200, {
          code: 200,
          message: 'success',
          data: {
            accessToken: 'concurrent-new-access',
            refreshToken: 'concurrent-new-refresh',
            tokenType: 'Bearer',
            expiresIn: 3600,
            refreshExpiresIn: 604800,
            userInfo: { userId: '101', username: 'alice' },
          },
        });
      }

      const authHeader =
        (config.headers as any)?.get?.('Authorization') ?? (config.headers as any)?.Authorization;
      if (authHeader === 'Bearer expired-access-token') {
        throw make401Error(config);
      }
      if (authHeader === 'Bearer concurrent-new-access') {
        return makeResponse(config, 200, {
          code: 200,
          message: 'success',
          data: { url: config.url },
        });
      }
      throw make401Error(config);
    });

    request.defaults.adapter = adapter;

    const [r1, r2, r3] = await Promise.all([
      request.get('/doc/1'),
      request.get('/doc/2'),
      request.get('/doc/3'),
    ]);

    expect(refreshCalls).toBe(1);
    expect(r1).toEqual({ url: '/doc/1' });
    expect(r2).toEqual({ url: '/doc/2' });
    expect(r3).toEqual({ url: '/doc/3' });
  });

  it('刷新Token失败时应reject所有并发队列请求并清理本地Token', async () => {
    const adapter: AxiosAdapter = vi.fn(async (config) => {
      if (config.url === '/auth/auth/refresh') {
        throw make401Error(config, { code: 401, message: '刷新失败' });
      }
      throw make401Error(config);
    });

    request.defaults.adapter = adapter;

    const results = await Promise.allSettled([request.get('/doc/a'), request.get('/doc/b')]);

    expect(results[0].status).toBe('rejected');
    expect(results[1].status).toBe('rejected');
    expect(tokenStorage.getAccessToken()).toBeNull();
    expect(tokenStorage.getRefreshToken()).toBeNull();
  });

  it('重放请求再次401时应触发_retry防护避免死循环', async () => {
    let refreshCalls = 0;

    const adapter: AxiosAdapter = vi.fn(async (config) => {
      if (config.url === '/auth/auth/refresh') {
        refreshCalls++;
        return makeResponse(config, 200, {
          code: 200,
          message: 'success',
          data: {
            accessToken: 'still-invalid-access',
            refreshToken: 'new-refresh',
            tokenType: 'Bearer',
            expiresIn: 3600,
            refreshExpiresIn: 604800,
            userInfo: { userId: '101', username: 'alice' },
          },
        });
      }
      throw make401Error(config);
    });

    request.defaults.adapter = adapter;

    await expect(request.get('/doc/loop')).rejects.toThrow('未授权，请重新登录');
    expect(refreshCalls).toBe(1);
    expect(tokenStorage.getAccessToken()).toBeNull();
  });

  it('HTTP 200 业务码401也应触发无感刷新并重放', async () => {
    let refreshCalls = 0;

    const adapter: AxiosAdapter = vi.fn(async (config) => {
      if (config.url === '/auth/auth/refresh') {
        refreshCalls++;
        return makeResponse(config, 200, {
          code: 200,
          message: 'success',
          data: {
            accessToken: 'biz-new-access',
            refreshToken: 'biz-new-refresh',
            tokenType: 'Bearer',
            expiresIn: 3600,
            refreshExpiresIn: 604800,
            userInfo: { userId: '101', username: 'alice' },
          },
        });
      }

      const authHeader =
        (config.headers as any)?.get?.('Authorization') ?? (config.headers as any)?.Authorization;
      if (authHeader === 'Bearer expired-access-token') {
        return makeResponse(config, 200, { code: 401, message: '未登录' });
      }
      return makeResponse(config, 200, { code: 200, message: 'success', data: 'replayed' });
    });

    request.defaults.adapter = adapter;

    const res = await request.get('/ai/chat');
    expect(refreshCalls).toBe(1);
    expect(res).toBe('replayed');
  });

  it('saveToken应使用refreshExpiresIn设置refresh_token Cookie过期时间', () => {
    const cookieSpy = vi.spyOn(document, 'cookie', 'set');

    tokenStorage.saveToken({
      accessToken: 'a-token',
      refreshToken: 'r-token',
      tokenType: 'Bearer',
      expiresIn: 3600,
      refreshExpiresIn: 604800,
      userInfo: { userId: '1', username: 'u1' },
    });

    const refreshCookieCall = cookieSpy.mock.calls.find(([val]) => val.startsWith('refresh_token='))?.[0];
    expect(refreshCookieCall).toBeDefined();
    const expiresMatch = refreshCookieCall?.match(/expires=([^;]+)/i);
    expect(expiresMatch).toBeTruthy();
    const cookieExpireMs = new Date(expiresMatch![1]).getTime();
    const diffDays = (cookieExpireMs - Date.now()) / (24 * 3600 * 1000);
    expect(diffDays).toBeGreaterThan(6.9);
    expect(diffDays).toBeLessThan(7.1);
  });
});
