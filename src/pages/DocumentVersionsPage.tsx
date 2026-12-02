import React, { useEffect, useState } from 'react';
import {
  Card,
  List,
  Typography,
  Tag,
  Button,
  Space,
  Modal,
  Result,
  Tooltip,
  Popconfirm,
  Spin,
  Descriptions,
} from 'antd';
import { App } from 'antd';
import {
  HistoryOutlined,
  UserOutlined,
  ClockCircleOutlined,
  RollbackOutlined,
  EyeOutlined,
  DiffOutlined,
} from '@ant-design/icons';
import { useParams, useNavigate } from 'react-router-dom';
import { PageHeader } from '@/components/common';
import UserAvatar from '@/components/common/UserAvatar';
import { useAuthStore, useVersionStore } from '@/stores';
import { documentService } from '@/services/document.service';
import { Document, DocumentVersion } from '@/types';
import { PERMISSIONS, getUserRoles, hasAnyPermission } from '@/utils/permission';
import dayjs from 'dayjs';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeRaw from 'rehype-raw';

const { Text } = Typography;

const getOperatorName = (version?: DocumentVersion | null) =>
  version?.author?.username || version?.operatorName || '系统用户';

const getChangeText = (version?: DocumentVersion | null) =>
  version?.changeLog || version?.changeDescription || '-';

export const DocumentVersionsPage: React.FC = () => {
  const { message } = App.useApp();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const [doc, setDoc] = useState<Document | null>(null);

  const isOwner = !!user?.id && (
    String(doc?.authorId) === String(user.id) ||
    String(doc?.author?.id) === String(user.id)
  );
  const isAdmin = getUserRoles(user).some((r) =>
    ['ROLE_ADMIN', 'ROLE_SUPER_ADMIN', 'ADMIN', 'SUPER_ADMIN'].includes(r)
  );
  const canRestore = hasAnyPermission(user, [PERMISSIONS.documentVersion, PERMISSIONS.documentEdit])
    && !!doc && (isOwner || isAdmin);
  const {
    versions,
    currentVersion,
    isLoading,
    isLoadingDetail,
    isComparing,
    compareResult,
    fetchVersions,
    fetchVersion,
    restoreVersion,
    compareVersions,
    reset,
  } = useVersionStore();

  const [selectedVersions, setSelectedVersions] = useState<string[]>([]);
  const [previewSummaryVersion, setPreviewSummaryVersion] = useState<DocumentVersion | null>(null);
  const [previewVisible, setPreviewVisible] = useState(false);
  const [compareModalVisible, setCompareModalVisible] = useState(false);

  useEffect(() => {
    let active = true;
    if (id) {
      fetchVersions(id);
      documentService.getDocument(id)
        .then((loadedDoc) => {
          if (active) {
            setDoc(loadedDoc);
          }
        })
        .catch(() => {
          // 忽略文档详情加载失败，保持恢复按钮隐藏
        });
    } else {
      setDoc(null);
    }
    return () => {
      active = false;
      reset();
    };
  }, [id, fetchVersions, reset]);

  const handleRestore = async (versionId: string) => {
    if (!id) return;

    try {
      await restoreVersion(id, versionId);
      setSelectedVersions([]);
      message.success('版本恢复成功');
    } catch (error) {
      // 请求拦截器已统一提示错误信息
    }
  };

  const handlePreview = async (version: DocumentVersion) => {
    if (!id) return;
    setPreviewSummaryVersion(version);
    setPreviewVisible(true);
    try {
      await fetchVersion(id, version.id);
    } catch (error) {
      // 请求拦截器已统一提示错误信息
    }
  };

  const handleCompare = () => {
    if (selectedVersions.length !== 2) {
      message.warning('请选择两个版本进行比较');
      return;
    }

    if (!id) return;

    setCompareModalVisible(true);
    compareVersions(id, selectedVersions[0], selectedVersions[1]);
  };

  const getVersionStatusTag = (version: DocumentVersion) => {
    if (version.isCurrent) {
      return <Tag color="green">当前版本</Tag>;
    }
    return <Tag>历史版本</Tag>;
  };

  const detailVersion =
    currentVersion && currentVersion.id === previewSummaryVersion?.id
      ? currentVersion
      : previewSummaryVersion;

  return (
    <div>
      <PageHeader
        title="版本历史"
        subtitle="查看文档正式发布版本记录，支持预览、对比与回滚"
        extra={
          <Space>
            <Button
              icon={<DiffOutlined />}
              disabled={selectedVersions.length !== 2}
              onClick={handleCompare}
            >
              比较版本
            </Button>
            {canRestore && (
              <Button
                icon={<HistoryOutlined />}
                onClick={() => navigate(`/documents/${id}/autosave-history`)}
              >
                自动保存历史
              </Button>
            )}
            <Button onClick={() => navigate(`/documents/${id}`)}>返回文档</Button>
          </Space>
        }
      />

      <Card style={{ borderRadius: 12 }}>
        <Spin spinning={isLoading}>
          {versions.length === 0 ? (
            <Result
              icon={<HistoryOutlined style={{ fontSize: 48, color: '#d9d9d9' }} />}
              title="暂无版本历史"
              subTitle="文档首次发布成功或审核通过后将自动生成 v1 版本"
            />
          ) : (
            <List
              dataSource={versions}
              renderItem={(version) => (
                <List.Item
                  key={version.id}
                  style={{
                    padding: '16px',
                    borderRadius: 8,
                    background: selectedVersions.includes(version.id) ? '#f0f7ff' : '#fff',
                    marginBottom: 8,
                    border: selectedVersions.includes(version.id)
                      ? '1px solid #91caff'
                      : '1px solid #f0f0f0',
                    cursor: 'pointer',
                  }}
                  onClick={() => {
                    const selectedIndex = selectedVersions.indexOf(version.id);
                    if (selectedIndex > -1) {
                      setSelectedVersions(selectedVersions.filter((itemId) => itemId !== version.id));
                    } else if (selectedVersions.length < 2) {
                      setSelectedVersions([...selectedVersions, version.id]);
                    } else {
                      setSelectedVersions([selectedVersions[1], version.id]);
                    }
                  }}
                  actions={[
                    <Tooltip key="preview" title="预览此版本">
                      <Button
                        type="text"
                        icon={<EyeOutlined />}
                        onClick={(e) => {
                          e.stopPropagation();
                          handlePreview(version);
                        }}
                      />
                    </Tooltip>,
                    !version.isCurrent && canRestore && (
                      <Popconfirm
                        key="restore"
                        title="确定要恢复到此版本吗？"
                        description="恢复后将回滚至此版本并生成新版本号；当前未发布的编辑内容会自动备份到自动保存历史"
                        onConfirm={(e) => {
                          e?.stopPropagation();
                          handleRestore(version.id);
                        }}
                        onCancel={(e) => e?.stopPropagation()}
                        okText="确定"
                        cancelText="取消"
                      >
                        <Button
                          type="text"
                          icon={<RollbackOutlined />}
                          onClick={(e) => e.stopPropagation()}
                          danger
                        >
                          恢复
                        </Button>
                      </Popconfirm>
                    ),
                  ]}
                >
                  <List.Item.Meta
                    avatar={
                      <div
                        style={{
                          position: 'relative',
                          display: 'inline-block',
                        }}
                      >
                        <UserAvatar
                          src={version.author?.avatar}
                          alt={getOperatorName(version)}
                          style={{
                            width: 48,
                            height: 48,
                            borderRadius: '50%',
                            objectFit: 'cover',
                            border: selectedVersions.includes(version.id)
                              ? '2px solid #1890ff'
                              : '2px solid transparent',
                          }}
                        />
                        {selectedVersions.includes(version.id) && (
                          <div
                            style={{
                              position: 'absolute',
                              bottom: -4,
                              right: -4,
                              background: '#1890ff',
                              color: '#fff',
                              borderRadius: '50%',
                              width: 20,
                              height: 20,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: 12,
                              fontWeight: 'bold',
                            }}
                          >
                            {selectedVersions.indexOf(version.id) + 1}
                          </div>
                        )}
                      </div>
                    }
                    title={
                      <Space>
                        <Text strong>v{version.version}</Text>
                        {getVersionStatusTag(version)}
                        <Text type="secondary">|</Text>
                        <Text>{version.title}</Text>
                      </Space>
                    }
                    description={
                      <div>
                        <Space size="large" wrap>
                          <Text type="secondary">
                            <ClockCircleOutlined /> {dayjs(version.createdAt).format('YYYY-MM-DD HH:mm')}
                          </Text>
                          <Text type="secondary">
                            <UserOutlined /> {getOperatorName(version)}
                          </Text>
                          {(version.changeLog || version.changeDescription) && (
                            <Text type="secondary">{getChangeText(version)}</Text>
                          )}
                        </Space>
                      </div>
                    }
                  />
                </List.Item>
              )}
            />
          )}
        </Spin>
      </Card>

      {/* 版本预览Modal */}
      <Modal
        title={`版本预览 - v${detailVersion?.version ?? ''}`}
        open={previewVisible}
        onCancel={() => setPreviewVisible(false)}
        footer={[
          <Button key="close" onClick={() => setPreviewVisible(false)}>
            关闭
          </Button>,
          !detailVersion?.isCurrent && canRestore && (
            <Popconfirm
              key="restore"
              title="确定要恢复到此版本吗？"
              onConfirm={() => {
                if (detailVersion && id) {
                  handleRestore(detailVersion.id);
                  setPreviewVisible(false);
                }
              }}
              okText="确定"
              cancelText="取消"
            >
              <Button type="primary" icon={<RollbackOutlined />} danger>
                恢复此版本
              </Button>
            </Popconfirm>
          ),
        ]}
        width={800}
      >
        {detailVersion && (
          <div>
            <Descriptions size="small" column={2} style={{ marginBottom: 16 }}>
              <Descriptions.Item label="版本号">v{detailVersion.version}</Descriptions.Item>
              <Descriptions.Item label="创建时间">
                {dayjs(detailVersion.createdAt).format('YYYY-MM-DD HH:mm:ss')}
              </Descriptions.Item>
              <Descriptions.Item label="创建人">{getOperatorName(detailVersion)}</Descriptions.Item>
              <Descriptions.Item label="变更说明">
                {getChangeText(detailVersion)}
              </Descriptions.Item>
            </Descriptions>
            <Card title="内容预览" size="small">
              <Spin spinning={isLoadingDetail}>
                <div style={{ maxHeight: 400, overflow: 'auto' }}>
                  <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeRaw]}>
                    {detailVersion.content || ''}
                  </ReactMarkdown>
                </div>
              </Spin>
            </Card>
          </div>
        )}
      </Modal>

      {/* 版本比较Modal */}
      <Modal
        title={
          <Space>
            <DiffOutlined />
            <span>版本比较</span>
          </Space>
        }
        open={compareModalVisible}
        onCancel={() => setCompareModalVisible(false)}
        footer={[
          <Button key="close" onClick={() => setCompareModalVisible(false)}>
            关闭
          </Button>,
        ]}
        width={1000}
      >
        {isComparing ? (
          <div style={{ textAlign: 'center', padding: '40px 0' }}>
            <Spin size="large" />
          </div>
        ) : compareResult ? (
          <div>
            <Descriptions size="small" column={2} style={{ marginBottom: 16 }}>
              <Descriptions.Item label="旧版本">
                v{compareResult.old?.version} ({dayjs(compareResult.old?.createdAt).format('YYYY-MM-DD HH:mm')})
              </Descriptions.Item>
              <Descriptions.Item label="新版本">
                v{compareResult.new?.version} ({dayjs(compareResult.new?.createdAt).format('YYYY-MM-DD HH:mm')})
              </Descriptions.Item>
            </Descriptions>
            <Card title="差异对比" size="small">
              <div
                dangerouslySetInnerHTML={{ __html: compareResult.diff }}
                style={{
                  maxHeight: 450,
                  overflow: 'auto',
                  fontFamily: 'Monaco, Menlo, Consolas, monospace',
                  fontSize: 13,
                }}
              />
            </Card>
          </div>
        ) : null}
      </Modal>
    </div>
  );
};

export default DocumentVersionsPage;
