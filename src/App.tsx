import React, { useEffect } from 'react';
import { RouterProvider } from 'react-router-dom';
import { ConfigProvider, theme, App as AntdApp } from 'antd';
import { setMessageApi } from '@/utils/message-holder';
import zhCN from 'antd/locale/zh_CN';
import { router } from './router';
import { useAuthStore } from './stores';
import { tokenStorage } from '@/utils/token-storage';
import dayjs from 'dayjs';
import 'dayjs/locale/zh-cn';

import 'antd/dist/reset.css';
import './styles/global.css';

dayjs.locale('zh-cn');

/**
 * 全局消息注入组件
 * 从 AntdApp.useApp() 获取 message 实例，注入到 messageHolder 供非组件文件使用
 */
const GlobalMessageHolder: React.FC = () => {
  const { message } = AntdApp.useApp();
  useEffect(() => {
    setMessageApi(message);
  }, [message]);
  return null;
};

const AUTH_STORAGE_SYNC_KEYS = new Set([
  'access_token',
  'refresh_token',
  'user_info',
  'auth-storage',
  'token',
]);

const App: React.FC = () => {
  const { checkAuth, syncFromStorage, isAuthenticated } = useAuthStore();

  useEffect(() => {
    // 页面加载时检查用户认证状态（只执行一次）
    const token = tokenStorage.getAccessToken() || localStorage.getItem('token');

    console.log('🔐 App初始化 - 检查登录状态:');
    console.log('  - 从Cookie获取Token:', tokenStorage.getAccessToken() ? '✅ 有' : '❌ 无');
    console.log('  - 从LocalStorage获取Token:', localStorage.getItem('token') ? '✅ 有' : '❌ 无');
    console.log('  - store中的isAuthenticated:', isAuthenticated);

    // 若本地存有Token，先对齐存储态并在未认证或存储与内存不一致时调用checkAuth
    const storeState = useAuthStore.getState();
    const storedUserId = tokenStorage.getUserInfo()?.userId;
    const identityMismatch =
      Boolean(token && storeState.token && token !== storeState.token) ||
      Boolean(storedUserId && storeState.user?.id && String(storedUserId) !== String(storeState.user.id));

    if ((!isAuthenticated || identityMismatch) && token) {
      console.log('✅ 发现Token且未认证或身份不一致，调用checkAuth验证...');
      checkAuth().catch(error => {
        console.error('❌ checkAuth失败:', error);
        tokenStorage.clearToken();
      });
    } else if (!token && isAuthenticated) {
      void syncFromStorage();
    } else if (isAuthenticated) {
      console.log('✅ 用户已认证，跳过checkAuth调用');
    } else {
      console.log('⚠️ 未发现Token，用户未登录');
    }
  }, []); // 移除isAuthenticated依赖，避免重复调用

  useEffect(() => {
    // 跨标签页与标签激活时同步认证态，避免其他标签页切换账号或登出后出现界面与Token不一致
    const handleStorageChange = (event: StorageEvent) => {
      if (event.key === null || AUTH_STORAGE_SYNC_KEYS.has(event.key)) {
        void syncFromStorage();
      }
    };

    const handleFocusOrVisible = () => {
      if (document.visibilityState === 'hidden') return;
      void syncFromStorage();
    };

    const handleTokenRefreshed = () => {
      void syncFromStorage();
    };

    const handleUnauthorizedEvent = () => {
      useAuthStore.setState({ user: null, token: null, isAuthenticated: false, isLoading: false });
    };

    window.addEventListener('storage', handleStorageChange);
    window.addEventListener('focus', handleFocusOrVisible);
    document.addEventListener('visibilitychange', handleFocusOrVisible);
    window.addEventListener('kb-auth-token-refreshed', handleTokenRefreshed);
    window.addEventListener('kb-auth-unauthorized', handleUnauthorizedEvent);

    return () => {
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('focus', handleFocusOrVisible);
      document.removeEventListener('visibilitychange', handleFocusOrVisible);
      window.removeEventListener('kb-auth-token-refreshed', handleTokenRefreshed);
      window.removeEventListener('kb-auth-unauthorized', handleUnauthorizedEvent);
    };
  }, [syncFromStorage]);

  return (
    <ConfigProvider
      locale={zhCN}
      theme={{
        algorithm: theme.defaultAlgorithm,
        token: {
          colorPrimary: '#2563eb',
          colorSuccess: '#10b981',
          colorWarning: '#f59e0b',
          colorError: '#ef4444',
          colorInfo: '#3b82f6',
          colorBgBase: '#ffffff',
          colorBgContainer: '#ffffff',
          colorBorder: '#e2e8f0',
          colorBorderSecondary: '#f1f5f9',
          colorTextBase: '#0f172a',
          colorTextSecondary: '#475569',
          colorTextTertiary: '#94a3b8',
          borderRadius: 8,
          borderRadiusLG: 12,
          borderRadiusSM: 4,
          fontFamily: `-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif`,
          fontSize: 14,
          fontSizeHeading1: 32,
          fontSizeHeading2: 24,
          fontSizeHeading3: 20,
          fontSizeHeading4: 16,
          fontSizeHeading5: 14,
        },
        components: {
          Layout: {
            headerBg: '#ffffff',
            headerHeight: 64,
            siderBg: '#ffffff',
          },
          Menu: {
            itemBorderRadius: 8,
            itemMarginInline: 8,
            itemPaddingInline: 12,
          },
          Card: {
            borderRadiusLG: 12,
          },
          Button: {
            borderRadius: 8,
            controlHeight: 36,
            controlHeightLG: 44,
            controlHeightSM: 28,
          },
          Input: {
            borderRadius: 8,
            controlHeight: 36,
            controlHeightLG: 44,
            controlHeightSM: 28,
          },
        },
      }}
    >
      <AntdApp>
        <GlobalMessageHolder />
        <RouterProvider router={router} />
      </AntdApp>
    </ConfigProvider>
  );
};

export default App;
