import axios, { AxiosError, AxiosInstance, AxiosRequestConfig, AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import { messageHolder as message } from '@/utils/message-holder';
import { tokenStorage } from '@/utils/token-storage';
import type { LoginResponse } from '@/utils/token-storage';

/**
 * HTTP请求配置
 *
 * <p>功能说明：</p>
 * <ul>
 *   <li>统一配置axios实例</li>
 *   <li>请求拦截：自动添加Token、处理加密</li>
 *   <li>响应拦截：统一处理响应数据、错误处理</li>
 *   <li>Token刷新：自动刷新过期Token</li>
 * </ul>
 *
 * @author 苏三
 * @since 1.0.0
 */

// 扩展AxiosRequestConfig类型，添加自定义配置选项
interface CustomAxiosRequestConfig extends AxiosRequestConfig {
  // 是否跳过Token验证
  skipAuth?: boolean;
  // 是否跳过错误提示
  skipErrorToast?: boolean;
  // 是否显示加载动画
  showLoading?: boolean;
  // 下载模式：返回完整 AxiosResponse 以便读取 Content-Disposition 等响应头
  _download?: boolean;
  // 内部标记：是否已通过刷新Token重放过该请求，防止401死循环
  _retry?: boolean;
}

/**
 * 创建axios实例
 *
 * <p>配置说明：</p>
 * <ul>
 *   <li>withCredentials: false - 不依赖Cookie自动携带</li>
 *   <li>Token通过Authorization Header传递（推荐方式）</li>
 *   <li>开发环境可以通过浏览器插件手动设置Cookie进行测试</li>
 * </ul>
 */
const request: AxiosInstance = axios.create({
  baseURL: '/api', // 使用代理路径，避免CORS问题
  timeout: 120000, // 2分钟，支持长耗时操作如文档导入
  headers: {
    'Content-Type': 'application/json;charset=UTF-8',
    'Accept': 'application/json;charset=UTF-8',
  },
  withCredentials: false, // 不自动携带Cookie，使用Authorization Header
});

/**
 * 是否正在刷新Token
 */
let isRefreshing = false;

interface PendingRequest {
  resolve: (token: string) => void;
  reject: (error: unknown) => void;
}

/**
 * 等待队列（Token刷新期间暂停的请求）
 */
let requests: PendingRequest[] = [];

function applyBearerToken(config: CustomAxiosRequestConfig, token: string): void {
  const authHeader = `Bearer ${token}`;
  if (!config.headers) {
    config.headers = { Authorization: authHeader };
    return;
  }
  const maybeAxiosHeaders = config.headers as { set?: (name: string, value: string) => void; Authorization?: string };
  if (typeof maybeAxiosHeaders.set === 'function') {
    maybeAxiosHeaders.set('Authorization', authHeader);
  } else {
    maybeAxiosHeaders.Authorization = authHeader;
  }
}

/**
 * 请求拦截器
 *
 * <p>主要功能：</p>
 * <ol>
 *   <li>自动添加Authorization Header</li>
 *   <li>添加CSRF Token</li>
 *   <li>添加请求追踪ID</li>
 *   <li>开发环境日志输出</li>
 * </ol>
 */
request.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    const customConfig = config as CustomAxiosRequestConfig;

    // 如果不是跳过认证的请求，添加Token
    if (!customConfig.skipAuth) {
      const authHeader = tokenStorage.getAuthorizationHeader();

      // 调试日志：显示Token获取情况（默认关闭）
      if (import.meta.env.DEV && false) {  // 设置为false以关闭调试日志
        console.log('🔐 Token获取情况:');
        console.log('  - authHeader:', authHeader ? authHeader.substring(0, 50) + '...' : '无');
        console.log('  - Cookie:', document.cookie.split('; ').find(c => c.startsWith('access_token='))?.substring(0, 50) + '...' || '无');
      }

      if (authHeader && config.headers) {
        config.headers.Authorization = authHeader;
      } else if (import.meta.env.DEV) {
        console.warn('⚠️ Token未找到，请求可能失败');
      }
    }

    // 添加CSRF Token（如果存在）
    const csrfToken = document
      .querySelector('meta[name="csrf-token"]')
      ?.getAttribute('content');
    if (csrfToken && config.headers) {
      config.headers['X-CSRF-TOKEN'] = csrfToken;
    }

    // 添加请求追踪ID（用于日志追踪）
    if (config.headers) {
      config.headers['X-Request-ID'] = generateRequestId();
      config.headers['X-Requested-With'] = 'XMLHttpRequest';
    }

    // 开发环境下添加调试信息（默认关闭，减少控制台输出）
    if (import.meta.env.DEV && false) {  // 设置为false以关闭调试日志
      console.log('🔵 Request:', config.method?.toUpperCase(), (config.baseURL || '') + (config.url || ''));
      console.log('🔵 Headers:', config.headers);
      console.log('🔵 Data:', config.data);
    }

    return config;
  },
  (error: AxiosError) => {
    console.error('请求拦截器错误:', error);
    return Promise.reject(error);
  }
);

/**
 * 响应拦截器
 *
 * <p>主要功能：</p>
 * <ol>
 *   <li>统一处理响应数据结构</li>
 *   <li>处理业务错误码</li>
 *   <li>自动刷新Token</li>
 *   <li>统一错误处理</li>
 * </ol>
 */
request.interceptors.response.use(
  (response: AxiosResponse) => {
    const { data, config } = response;
    const customConfig = config as CustomAxiosRequestConfig;

    // 下载请求：直接返回完整的 AxiosResponse，以便读取 Content-Disposition 等响应头
    if (customConfig._download) {
      return response;
    }

    // 开发环境下添加调试信息（默认关闭，减少控制台输出）
    if (import.meta.env.DEV && false) {  // 设置为false以关闭调试日志
      console.log('🟢 Response:', response.config.method?.toUpperCase(), response.config.url);
      console.log('🟢 Status:', response.status);
      console.log('🟢 Data:', data);
    }

    // 根据后端响应结构处理
    // 后端统一返回格式：{ code, message, data, timestamp }
    if (data && typeof data === 'object' && 'code' in data) {
      if (data.code === 200) {
        // 成功响应，优先返回data字段；无data时返回包含message的完整对象
        return data.data !== undefined ? data.data : data;
      }

      // 401未授权：尝试无感刷新Token并重放，已重试或跳过认证则直接登出
      if (data.code === 401) {
        if (!customConfig?.skipAuth && !customConfig?._retry) {
          return handleTokenExpired(customConfig);
        }
        if (!customConfig?.skipAuth) {
          handleUnauthorized();
        }
        return Promise.reject(new Error(data.message || '未授权，请重新登录'));
      }

      // 其他业务错误
      const errorMessage = data.message || '请求失败';
      if (!customConfig.skipErrorToast) {
        message.error(errorMessage);
      }
      return Promise.reject(new Error(errorMessage));
    }

    // 非标准响应格式，直接返回
    return data;
  },
  (error: AxiosError) => {
    const { config, response } = error;
    const customConfig = config as CustomAxiosRequestConfig;

    // 开发环境下添加调试信息（默认关闭，减少控制台输出）
    if (import.meta.env.DEV && false) {  // 设置为false以关闭调试日志
      console.error('🔴 Response Error:', error);
      console.error('🔴 Config:', error.config);
      console.error('🔴 Response:', error.response);
    }

    // 处理401未授权错误
    if (response?.status === 401) {
      // 未跳过认证且尚未重放过：进入Token刷新队列（并发请求由handleTokenExpired内部排队等待）
      if (customConfig && !customConfig.skipAuth && !customConfig._retry) {
        return handleTokenExpired(customConfig);
      }
      // 已重放仍401时清理登录态；skipAuth请求（如/auth/auth/refresh自身）由调用方统一处理
      if (!customConfig?.skipAuth) {
        handleUnauthorized();
      }
      return Promise.reject(new Error('未授权，请重新登录'));
    }

    // 处理其他错误
    return handleRequestError(error, customConfig);
  }
);

/**
 * 处理Token过期
 *
 * @param originalConfig 触发401的原请求配置
 * @returns Promise
 */
async function handleTokenExpired(originalConfig: CustomAxiosRequestConfig): Promise<any> {
  // 如果正在刷新Token，将请求加入等待队列
  if (isRefreshing) {
    return new Promise((resolve, reject) => {
      requests.push({
        resolve: (token: string) => {
          originalConfig._retry = true;
          applyBearerToken(originalConfig, token);
          resolve(request(originalConfig));
        },
        reject: (err: unknown) => {
          reject(err);
        },
      });
    });
  }

  isRefreshing = true;

  // 尝试刷新Token
  const refreshToken = tokenStorage.getRefreshToken();
  if (!refreshToken) {
    const missingTokenError = new Error('未授权，请重新登录');
    const pending = requests;
    requests = [];
    pending.forEach(({ reject }) => reject(missingTokenError));
    handleUnauthorized();
    isRefreshing = false;
    return Promise.reject(missingTokenError);
  }

  let newTokenInfo: LoginResponse;
  try {
    // 调用刷新Token接口（通过JSON Body传输RefreshToken，避免URL日志泄露）
    newTokenInfo = await request.post<any, LoginResponse>(
      '/auth/auth/refresh',
      { refreshToken },
      {
        skipAuth: true, // 刷新时不使用旧Token
        skipErrorToast: true,
      } as CustomAxiosRequestConfig
    );

    // 保存新Token
    tokenStorage.saveToken(newTokenInfo);
    isRedirectingToLogin = false;
    window.dispatchEvent(new CustomEvent('kb-auth-token-refreshed', { detail: newTokenInfo }));

    // 唤醒并清空等待队列中的请求
    const pending = requests;
    requests = [];
    pending.forEach(({ resolve }) => resolve(newTokenInfo.accessToken));
  } catch (refreshError) {
    // 刷新失败，通知排队请求并清空队列，清除Token跳转登录
    const pending = requests;
    requests = [];
    pending.forEach(({ reject }) => reject(refreshError));
    handleUnauthorized();
    return Promise.reject(new Error('Token刷新失败，请重新登录'));
  } finally {
    isRefreshing = false;
  }

  // 重试当前请求（置于刷新try/catch之外，避免重放401被误报为刷新失败）
  originalConfig._retry = true;
  applyBearerToken(originalConfig, newTokenInfo.accessToken);
  return request(originalConfig);
}

let isRedirectingToLogin = false;

/**
 * 处理未授权错误
 */
function handleUnauthorized(): void {
  // 清除Token
  tokenStorage.clearToken();

  // 清除用户信息及zustand持久化数据
  localStorage.removeItem('user');
  localStorage.removeItem('auth-storage');
  window.dispatchEvent(new CustomEvent('kb-auth-unauthorized'));

  if (isRedirectingToLogin || window.location.pathname === '/login') {
    return;
  }
  isRedirectingToLogin = true;

  // 显示提示
  message.warning('登录已过期，请重新登录');

  // 延迟跳转，避免阻塞
  setTimeout(() => {
    window.location.href = '/login';
  }, 1000);
}

/**
 * 处理禁止访问错误（403）
 * 当接口返回403时，表示已登录但权限不足，不清除Token，不跳转登录页
 */
function handleForbidden(): void {
  // 显示提示
  message.error('权限不足，无法访问该资源');
}

/**
 * 处理请求错误
 *
 * @param error Axios错误对象
 * @param customConfig 自定义配置
 * @returns Promise
 */
function handleRequestError(
  error: AxiosError,
  customConfig: CustomAxiosRequestConfig
): Promise<any> {
  let errorMessage = '请求失败';

  if (error.response) {
    const { status, data, config } = error.response;
    const requestUrl = config?.url || '';

    switch (status) {
      case 400:
        errorMessage = (data as any)?.message || '请求参数错误';
        break;
      case 403:
        errorMessage = (data as any)?.message || '权限不足，无法访问';
        break;
      case 404:
        errorMessage = '请求资源不存在';
        break;
      case 500:
        errorMessage = '服务器错误，请稍后重试';
        break;
      case 502:
        errorMessage = '网关错误，请稍后重试';
        break;
      case 503:
        errorMessage = '服务暂时不可用，请稍后重试';
        break;
      default:
        errorMessage = (data as any)?.message || `请求失败 (${status})`;
    }
  } else if (error.code === 'ECONNABORTED' || error.message?.includes('timeout')) {
    // 请求超时
    errorMessage = 'AI模型响应耗时较长导致请求超时，请稍后重试';
  } else if (error.request) {
    // 请求已发送但没有收到响应
    errorMessage = '网络连接异常或服务未响应，请检查服务状态';
  } else {
    // 请求配置错误
    errorMessage = error.message || '请求配置错误';
  }

  // 显示错误提示
  if (!customConfig?.skipErrorToast) {
    message.error(errorMessage);
  }

  return Promise.reject(new Error(errorMessage));
}

/**
 * 生成请求追踪ID
 *
 * @returns 追踪ID
 */
function generateRequestId(): string {
  return `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
}

/**
 * 封装常用请求方法
 */
export const http = {
  get: <T = any>(url: string, config?: CustomAxiosRequestConfig): Promise<T> => {
    return request.get(url, config);
  },

  post: <T = any>(
    url: string,
    data?: any,
    config?: CustomAxiosRequestConfig
  ): Promise<T> => {
    return request.post(url, data, config);
  },

  put: <T = any>(
    url: string,
    data?: any,
    config?: CustomAxiosRequestConfig
  ): Promise<T> => {
    return request.put(url, data, config);
  },

  delete: <T = any>(url: string, config?: CustomAxiosRequestConfig): Promise<T> => {
    return request.delete(url, config);
  },

  patch: <T = any>(
    url: string,
    data?: any,
    config?: CustomAxiosRequestConfig
  ): Promise<T> => {
    return request.patch(url, data, config);
  },

  /**
   * 表单提交（用于文件上传等）
   */
  postForm: <T = any>(url: string, data: FormData): Promise<T> => {
    return request.post(url, data, {
      headers: {
        // 不手动设置Content-Type，让浏览器自动设置（包括boundary）
        'Content-Type': undefined,
      },
    });
  },

  /**
   * 下载文件
   */
  download: (url: string, filename?: string): Promise<void> => {
    return request.get(url, {
      responseType: 'blob',
      _download: true,
    } as any).then((response: AxiosResponse) => {
      // 尝试从 Content-Disposition 响应头中提取文件名
      let finalFilename = filename || 'download.pdf';
      const contentDisposition = response.headers?.['content-disposition'];
      if (contentDisposition) {
        // 优先匹配 filename*=UTF-8''xxx 格式（RFC 5987）
        const rfc5987Match = contentDisposition.match(/filename\*=UTF-8''([^"';]+)/);
        if (rfc5987Match) {
          try {
            finalFilename = decodeURIComponent(rfc5987Match[1]);
          } catch (e) {
            finalFilename = rfc5987Match[1];
          }
        } else {
          // 回退匹配 filename="xxx" 格式
          const standardMatch = contentDisposition.match(/filename="([^"]+)"/);
          if (standardMatch) {
            finalFilename = standardMatch[1];
          }
        }
      }

      const blob = new Blob([response.data], { type: 'application/pdf' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = finalFilename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(link.href);
    });
  },

  /**
   * POST方式下载文件（用于批量导出等场景）
   */
  downloadPost: (url: string, data: any, filename?: string): Promise<void> => {
    return request.post(url, data, {
      responseType: 'blob',
    } as any).then((response: AxiosResponse) => {
      let finalFilename = filename || 'export.zip';
      const contentDisposition = response.headers?.['content-disposition'];
      if (contentDisposition) {
        const rfc5987Match = contentDisposition.match(/filename\*=UTF-8''([^"';]+)/);
        if (rfc5987Match) {
          try {
            finalFilename = decodeURIComponent(rfc5987Match[1]);
          } catch (e) {
            finalFilename = rfc5987Match[1];
          }
        } else {
          const standardMatch = contentDisposition.match(/filename="([^"]+)"/);
          if (standardMatch) {
            finalFilename = standardMatch[1];
          }
        }
      }

      const blob = new Blob([response.data], { type: 'application/zip' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = finalFilename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(link.href);
    });
  },
};

export default request;
