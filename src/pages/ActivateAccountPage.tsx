import React, { useEffect, useState } from 'react';
import { App, Typography, Spin, Result, Button, Input, Space } from 'antd';
import { Link, useSearchParams } from 'react-router-dom';
import { authService } from '@/services';

const { Text } = Typography;

/**
 * 账户激活页面
 *
 * <p>通过邮件中的激活链接进入此页面（/activate?token=xxx），
 * 验证邮箱并激活账户，成功后跳转至登录页。</p>
 *
 * @author 苏三
 * @since 1.0.0
 */
const ActivateAccountPage: React.FC = () => {
  const { message: antdMessage } = App.useApp();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');

  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState<string>('');
  const [resendEmail, setResendEmail] = useState<string>('');
  const [resending, setResending] = useState<boolean>(false);

  useEffect(() => {
    if (!token) {
      setStatus('error');
      setMessage('激活链接无效：缺少激活令牌');
      return;
    }

    let cancelled = false;

    authService
      .verifyEmail(token)
      .then((msg) => {
        if (cancelled) return;
        setStatus('success');
        const safeMsg =
          typeof msg === 'string'
            ? msg
            : (msg as { message?: string } | null)?.message;
        setMessage(safeMsg || '账户激活成功');
      })
      .catch((err) => {
        if (cancelled) return;
        setStatus('error');
        // 后端返回的通常是 Result 包装的错误信息
        const rawErrorMsg =
          err?.response?.data?.message ||
          err?.message ||
          '激活失败，请稍后重试';
        setMessage(typeof rawErrorMsg === 'string' ? rawErrorMsg : '激活失败，请稍后重试');
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  if (status === 'loading') {
    return (
      <div style={{ textAlign: 'center', padding: '80px 0' }}>
        <Spin size="large" />
        <div style={{ marginTop: 16 }}>
          <Text type="secondary">正在验证激活链接...</Text>
        </div>
      </div>
    );
  }

  const handleResendActivation = async () => {
    const trimmed = resendEmail.trim();
    if (!trimmed) {
      antdMessage.warning('请输入注册邮箱');
      return;
    }
    setResending(true);
    try {
      await authService.resendActivation(trimmed);
      antdMessage.success('激活邮件已重新发送，请查收邮箱');
    } catch {
      // 错误提示由 HTTP 拦截器统一处理
    } finally {
      setResending(false);
    }
  };

  if (status === 'error') {
    return (
      <Result
        status="error"
        title="激活失败"
        subTitle={message}
        extra={[
          <div key="resend" style={{ marginBottom: 16 }}>
            <Space.Compact style={{ width: '100%', maxWidth: 360 }}>
              <Input
                placeholder="输入注册邮箱重新发送激活邮件"
                value={resendEmail}
                onChange={(e) => setResendEmail(e.target.value)}
                onPressEnter={handleResendActivation}
              />
              <Button loading={resending} onClick={handleResendActivation}>
                重发激活邮件
              </Button>
            </Space.Compact>
          </div>,
          <Space key="actions">
            <Link to="/login?tab=register">
              <Button type="primary">前往重新注册</Button>
            </Link>
            <Link to="/login">
              <Button>返回登录</Button>
            </Link>
          </Space>,
        ]}
      />
    );
  }

  return (
    <Result
      status="success"
      title="激活成功"
      subTitle={message}
      extra={[
        <Link to="/login" key="login">
          <Button type="primary">前往登录</Button>
        </Link>,
      ]}
    />
  );
};

export default ActivateAccountPage;
