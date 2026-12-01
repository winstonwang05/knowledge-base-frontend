import React, { useState, useEffect, useRef } from 'react';
import {
  Tree,
  Button,
  Modal,
  Form,
  Input,
  InputNumber,
  Card,
  Space,
  Popconfirm,
  Row,
  Col,
  Typography,
  Tag,
  Tooltip,
  Divider,
  Select,
} from 'antd';
import { App } from 'antd';
import {
  PlusOutlined,
  EditOutlined,
  DeleteOutlined,
  FolderOutlined,
  FolderOpenOutlined,
  SearchOutlined,
  FolderAddOutlined,
  InfoCircleOutlined,
} from '@ant-design/icons';
import type { DataNode, TreeProps } from 'antd/es/tree';
import { CategoryTree } from '@/types';
import { categoryService } from '@/services';
import CategoryIcon from '@/components/common/CategoryIcon';
import { useAuthStore, useCategoryStore } from '@/stores';
import { PERMISSIONS, hasPermission } from '@/utils/permission';
import './AdminPages.css';

const { Title, Text } = Typography;
const { Search } = Input;

interface ExtendedDataNode extends DataNode {
  data?: CategoryTree;
  children?: ExtendedDataNode[];
}

type ManagedCategory = CategoryTree & { label?: string };

// 接口返回嵌套树；页面的树构建、父级选择和详情查询统一使用平铺列表。
const flattenCategories = (nodes: CategoryTree[], prefix = ''): ManagedCategory[] =>
  nodes.flatMap(({ children, ...category }) => {
    const label = prefix ? `${prefix} / ${category.name}` : category.name;
    return [
      {
        ...category,
        id: String(category.id),
        parentId: String(category.parentId ?? '0'),
        sort: category.sortOrder ?? category.sort ?? 0,
        label,
      },
      ...flattenCategories(children ?? [], label),
    ];
  });

export const CategoriesPage: React.FC = () => {
  const { message } = App.useApp();
  const user = useAuthStore((state) => state.user);
  const refreshSidebarCategories = useCategoryStore((state) => state.fetchCategoryTree);
  const canManageCategories = hasPermission(user, PERMISSIONS.documentCategory);
  const [categories, setCategories] = useState<ManagedCategory[]>([]);
  const [treeData, setTreeData] = useState<ExtendedDataNode[]>([]);
  const [isModalVisible, setIsModalVisible] = useState(false);
  const [editingCategory, setEditingCategory] = useState<CategoryTree | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const movingRef = useRef(false);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [expandedKeys, setExpandedKeys] = useState<string[]>([]);
  const [form] = Form.useForm();

  useEffect(() => {
    fetchCategories().catch(() => message.error('获取分类列表失败'));
  }, []);

  useEffect(() => {
    buildTreeData();
  }, [categories]);

  const fetchCategories = async () => {
    const data = await categoryService.getCategoryTree();
    const flattened = flattenCategories(data);
    setCategories(flattened);
    return flattened;
  };

  const buildTreeData = () => {
    const buildNode = (parentId: string = '0'): ExtendedDataNode[] => {
      return categories
        .filter((cat) => cat.parentId === parentId)
        .sort((a, b) => (a.sortOrder ?? a.sort ?? 0) - (b.sortOrder ?? b.sort ?? 0))
        .map((cat) => ({
          key: cat.id,
          title: cat.name,
          children: buildNode(cat.id),
          data: cat,
        }));
    };

    setTreeData(buildNode());
  };

  const handleAdd = (parentId: string = '0') => {
    if (submittingRef.current) return;
    setEditingCategory(null);
    form.resetFields();
    form.setFieldsValue({ parentId: parentId === '0' ? undefined : parentId });
    setIsModalVisible(true);
  };

  const handleEdit = (category: CategoryTree) => {
    if (submittingRef.current) return;
    setEditingCategory(category);
    form.setFieldsValue(category);
    setIsModalVisible(true);
  };

  const handleDelete = async (categoryId: string) => {
    // 本地先拦一道；权威校验在后端，口径同样只统计启用中的子分类。
    const hasChildren = categories.some((cat) => cat.parentId === categoryId);
    if (hasChildren) {
      message.warning('该分类下有子分类，无法删除');
      return;
    }

    try {
      await categoryService.deleteCategory(categoryId);
    } catch {
      // 请求封装已按后端 message 弹错误提示（如「该分类下有子分类，不能删除」），不再重复提示。
      return;
    }

    if (selectedCategory === categoryId) {
      setSelectedCategory(null);
    }

    // 删除已经落库，读取失败不能误报为删除失败，避免用户反复删除。
    const results = await Promise.allSettled([
      fetchCategories(),
      refreshSidebarCategories(),
    ]);
    if (results.some((result) => result.status === 'rejected')) {
      message.warning('分类已删除成功，但列表刷新失败，请刷新页面查看');
    } else {
      message.success('删除成功');
    }
  };

  const handleModalOk = async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setIsSubmitting(true);

    try {
      // 校验错误交由表单就地展示，不发送请求。
      const values = await form.validateFields().catch(() => null);
      if (!values) return;

      if (editingCategory) {
        await categoryService.updateCategory(editingCategory.id, {
          name: values.name,
          description: values.description,
          icon: values.icon,
          parentId: values.parentId || '0',
          sortOrder: values.sort ?? 0,
        });
        setIsModalVisible(false);
        setEditingCategory(null);
        form.resetFields();

        // 更新已经落库，读取失败不能误报为更新失败，避免用户重复提交。
        const results = await Promise.allSettled([
          fetchCategories(),
          refreshSidebarCategories(),
        ]);
        if (results.some((result) => result.status === 'rejected')) {
          message.warning('分类已更新成功，但列表刷新失败，请刷新页面查看');
        } else {
          message.success('更新成功');
        }
        return;
      }

      const parentId = values.parentId || '0';
      await categoryService.createCategory({
        name: values.name,
        description: values.description,
        icon: values.icon,
        parentId,
        sortOrder: values.sort ?? 0,
      });
      setIsModalVisible(false);
      form.resetFields();

      // 已经保存成功，读取失败不能误报为创建失败，避免用户重复创建。
      const results = await Promise.allSettled([
        fetchCategories(),
        refreshSidebarCategories(),
      ]);
      if (results[0].status === 'fulfilled') {
        const byId = new Map(results[0].value.map((category) => [category.id, category]));
        const ancestorIds = new Set<string>();
        let currentId = parentId;
        while (currentId !== '0' && byId.has(currentId) && !ancestorIds.has(currentId)) {
          ancestorIds.add(currentId);
          currentId = byId.get(currentId)?.parentId ?? '0';
        }
        setExpandedKeys((keys) => [...new Set([...keys, ...ancestorIds])]);
      }
      if (results.some((result) => result.status === 'rejected')) {
        message.warning('分类已创建成功，但列表刷新失败，请刷新页面查看');
      } else {
        message.success('创建成功');
      }
    } catch (error) {
      message.error(error instanceof Error ? error.message : '创建分类失败');
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleDrop: TreeProps['onDrop'] = async (info) => {
    const dragKey = String(info.dragNode?.key ?? '');
    const dropKey = String(info.node.key);
    const dropPos = String(info.node.pos).split('-');
    // antd 给的 dropPosition 是绝对位置，减去自身序号后：0 = 放进目标内部，±1 = 插在目标上/下缝隙。
    const dropPosition = info.dropPosition - Number(dropPos[dropPos.length - 1]);

    if (!dragKey || dragKey === dropKey || movingRef.current) return;

    const dragCategory = categories.find((cat) => cat.id === dragKey);
    const isDropToRootGap =
      dropPosition !== 0 &&
      dropPos.length === 2 &&
      Boolean(dragCategory && dragCategory.parentId !== '0');

    // 后端 moveCategory 只改 parent_id，没有同级排序接口；仅把非顶级分类拖到根级缝隙时移至顶级。
    if (dropPosition !== 0 && !isDropToRootGap) {
      message.info('同级之间调整顺序暂不支持，只能把分类移动到另一个分类内部');
      return;
    }

    const targetParentId = dropPosition === 0 ? dropKey : '0';
    movingRef.current = true;
    try {
      try {
        await categoryService.moveCategory(dragKey, targetParentId);
      } catch {
        // 请求封装已按后端 message 弹错误提示（如「不能移动到自己的子分类下」），不再重复提示。
        return;
      }

      // 移动已经落库，读取失败不能误报为移动失败，否则用户会以为要重拖一次。
      const results = await Promise.allSettled([
        fetchCategories(),
        refreshSidebarCategories(),
      ]);
      if (results.some((result) => result.status === 'rejected')) {
        message.warning('分类已移动成功，但列表刷新失败，请刷新页面查看');
      } else {
        message.success(isDropToRootGap ? '移动成功（已移至顶级）' : '移动成功');
      }
    } finally {
      movingRef.current = false;
    }
  };

  const getTreeIcon = ({ expanded }: { expanded?: boolean }) => {
    return expanded ? <FolderOpenOutlined /> : <FolderOutlined />;
  };

  return (
    <div style={{ padding: '8px 8px', background: '#f8fafc', minHeight: '100vh' }}>
      {/* 页面头部 */}
      <div style={{ marginBottom: 32, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <Title level={2} style={{ margin: 0, marginBottom: 8, fontSize: 28, fontWeight: 700 }}>
            分类管理
          </Title>
          <Text type="secondary">管理文档分类结构和层级关系</Text>
        </div>
        {canManageCategories && (
          <Space>
            <Button type="primary" icon={<FolderAddOutlined />} disabled={isSubmitting} onClick={() => handleAdd()}>
              新建分类
            </Button>
          </Space>
        )}
      </div>

      <Row gutter={24}>
        {/* 左侧分类树 */}
        <Col span={10}>
          <Card
            title="分类树"
            extra={
              <Space>
                <Text type="secondary">共 {categories.length} 个分类</Text>
              </Space>
            }
            style={{ borderRadius: 12, height: 'fit-content' }}
            styles={{ body: { padding: 16 } }}
          >
            <Search
              placeholder="搜索分类"
              prefix={<SearchOutlined />}
              style={{ marginBottom: 16 }}
            />
            <div style={{ marginBottom: 16, display: 'flex', gap: 8 }}>
              <Text type="secondary" style={{ fontSize: 12 }}>
                <InfoCircleOutlined style={{ marginRight: 4 }} />
                拖拽分类可调整层级：放进其他分类内部；同级排序暂不支持
              </Text>
            </div>
            <Tree
              className="category-tree"
              treeData={treeData}
              icon={getTreeIcon}
              showLine
              draggable
              blockNode
              onDrop={handleDrop}
              selectedKeys={selectedCategory ? [selectedCategory] : []}
              onSelect={(keys) => setSelectedCategory(keys[0] as string)}
              expandedKeys={expandedKeys}
              onExpand={(keys) => setExpandedKeys(keys as string[])}
              titleRender={(nodeData: ExtendedDataNode) => {
                const category = nodeData.data as CategoryTree;
                return (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '4px 0',
                      width: '100%',
                    }}
                  >
                    <CategoryIcon icon={category.icon} variant="sidebar" />
                    <span style={{ flex: 1 }}>{category.name}</span>
                    <Tag color="blue" style={{ margin: 0 }}>
                      {category.documentCount ?? 0}
                    </Tag>
                    {canManageCategories && (
                      <Space className="category-actions" size="small">
                        <Tooltip title="添加子分类">
                          <Button
                            type="text"
                            size="small"
                            icon={<PlusOutlined />}
                            disabled={isSubmitting}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleAdd(category.id);
                            }}
                          />
                        </Tooltip>
                        <Tooltip title="编辑">
                          <Button
                            type="text"
                            size="small"
                            icon={<EditOutlined />}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleEdit(category);
                            }}
                          />
                        </Tooltip>
                        <Popconfirm
                          title="确定删除该分类吗？"
                          onConfirm={(e) => {
                            e?.stopPropagation();
                            handleDelete(category.id);
                          }}
                          onCancel={(e) => e?.stopPropagation()}
                        >
                          <Button
                            type="text"
                            size="small"
                            danger
                            icon={<DeleteOutlined />}
                            onClick={(e) => e.stopPropagation()}
                          />
                        </Popconfirm>
                      </Space>
                    )}
                  </div>
                );
              }}
            />
          </Card>
        </Col>

        {/* 右侧分类详情 */}
        <Col span={14}>
          <Card
            title={
              <Space>
                <FolderOutlined style={{ color: '#2563eb' }} />
                <Text strong>分类详情</Text>
              </Space>
            }
            style={{ borderRadius: 12 }}
          >
            {!selectedCategory ? (
              <div style={{ padding: '24px 0', textAlign: 'center' }}>
                <FolderOutlined style={{ fontSize: 64, color: '#e2e8f0', marginBottom: 16 }} />
                <Title level={4} type="secondary">
                  选择左侧分类查看详情
                </Title>
                <Text type="secondary">点击分类树中的项目可以查看和编辑详细信息</Text>
              </div>
            ) : (
              <div>
                {(() => {
                  const category = categories.find(c => c.id === selectedCategory);
                  if (!category) return null;
                  return (
                    <div>
                      <Row gutter={[16, 16]}>
                        <Col span={24}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
                            <CategoryIcon icon={category.icon || undefined} variant="avatar" size={56} />
                            <div>
                              <Title level={4} style={{ margin: 0 }}>{category.name}</Title>
                              <Text type="secondary">ID: {category.id}</Text>
                            </div>
                          </div>
                        </Col>
                        <Col span={12}>
                          <Form.Item label="分类名称" style={{ marginBottom: 12 }}>
                            <Input value={category.name} disabled />
                          </Form.Item>
                        </Col>
                        <Col span={12}>
                          <Form.Item label="排序" style={{ marginBottom: 12 }}>
                            <InputNumber value={category.sortOrder ?? category.sort ?? 1} disabled style={{ width: '100%' }} />
                          </Form.Item>
                        </Col>
                        <Col span={24}>
                          <Form.Item label="分类描述" style={{ marginBottom: 12 }}>
                            <Input.TextArea value={category.description || '暂无描述'} rows={3} disabled />
                          </Form.Item>
                        </Col>
                        <Col span={12}>
                          <Form.Item label="文档数量" style={{ marginBottom: 12 }}>
                            <InputNumber value={category.documentCount ?? 0} disabled style={{ width: '100%' }} />
                          </Form.Item>
                        </Col>
                        <Col span={12}>
                          <Form.Item label="层级" style={{ marginBottom: 12 }}>
                            <InputNumber value={category.level ?? 1} disabled style={{ width: '100%' }} />
                          </Form.Item>
                        </Col>
                      </Row>
                      <Divider />
                      {canManageCategories && (
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                          <Button
                            type="primary"
                            onClick={() => handleEdit(category)}
                          >
                            编辑分类
                          </Button>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}

            <Divider />

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Space>
                <Text type="secondary">
                  <InfoCircleOutlined style={{ marginRight: 8 }} />
                  分类变更会影响文档的归类
                </Text>
              </Space>
            </div>
          </Card>
        </Col>
      </Row>

      <Modal
        title={editingCategory ? '编辑分类' : '新建分类'}
        open={isModalVisible}
        forceRender
        confirmLoading={isSubmitting}
        cancelButtonProps={{ disabled: isSubmitting }}
        closable={!isSubmitting}
        maskClosable={!isSubmitting}
        keyboard={!isSubmitting}
        onOk={handleModalOk}
        onCancel={() => {
          if (submittingRef.current) return;
          setIsModalVisible(false);
          form.resetFields();
        }}
        width={600}
      >
        <Form form={form} layout="vertical" disabled={isSubmitting}>
          <Form.Item
            label="分类名称"
            name="name"
            rules={[{ required: true, message: '请输入分类名称' }]}
          >
            <Input placeholder="请输入分类名称" />
          </Form.Item>

          <Form.Item
            label="分类描述"
            name="description"
          >
            <Input.TextArea
              placeholder="请输入分类描述"
              rows={4}
            />
          </Form.Item>

          <Form.Item
            label="图标"
            name="icon"
            initialValue="tech"
          >
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              {([
                { key: 'tech', label: '技术' },
                { key: 'product', label: '产品' },
                { key: 'business', label: '业务' },
                { key: 'hr', label: '人力' },
                { key: 'finance', label: '财务' },
                { key: 'marketing', label: '市场' },
                { key: 'legal', label: '合规' },
                { key: 'training', label: '培训' },
                { key: 'backend', label: '后端' },
                { key: 'frontend', label: '前端' },
                { key: 'database', label: '数据库' },
                { key: 'devops', label: 'DevOps' },
                { key: 'architecture', label: '架构' },
                { key: 'requirement', label: '需求' },
                { key: 'design', label: 'UI设计' },
                { key: 'planning', label: '规划' },
                { key: 'competitive', label: '竞品' },
              ] as const).map(({ key, label }) => {
                const currentIcon = form.getFieldValue('icon');
                const isSelected = currentIcon === key;
                return (
                  <div
                    key={key}
                    onClick={() => form.setFieldValue('icon', key)}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 2,
                      padding: '6px 10px',
                      borderRadius: 10,
                      cursor: 'pointer',
                      border: `2px solid ${isSelected ? '#3b82f6' : 'var(--border-color)'}`,
                      background: isSelected ? 'rgba(59, 130, 246, 0.08)' : 'transparent',
                      transition: 'all 0.2s',
                    }}
                    title={label}
                  >
                    <CategoryIcon icon={key} variant="sidebar" />
                    <span style={{ fontSize: 10, color: 'var(--text-secondary)' }}>{label}</span>
                  </div>
                );
              })}
            </div>
          </Form.Item>

          <Form.Item
            label="父级分类"
            name="parentId"
          >
            <Select
              placeholder="不选择则创建顶级分类"
              allowClear
              showSearch
              optionFilterProp="label"
              options={categories
                .filter(cat => !editingCategory || cat.id !== String(editingCategory.id))
                .map(cat => ({
                  label: cat.label ?? cat.name,
                  value: cat.id,
                }))}
            />
          </Form.Item>

          <Form.Item
            label="排序"
            name="sort"
            initialValue={1}
          >
            <InputNumber min={1} max={999} style={{ width: '100%' }} />
          </Form.Item>
        </Form>
      </Modal>

      <style>{`
        .category-tree .ant-tree-node-content-wrapper {
          border-radius: 8px;
          padding: 4px 8px;
          margin: 2px 0;
          transition: all 0.2s;
        }
        .category-tree .ant-tree-node-content-wrapper:hover {
          background-color: #f1f5f9;
        }
        .category-tree .ant-tree-node-content-wrapper.ant-tree-node-selected {
          background-color: rgba(37, 99, 235, 0.1);
        }
        .category-actions {
          opacity: 0;
          transition: opacity 0.2s;
        }
        .ant-tree-node-content-wrapper:hover .category-actions {
          opacity: 1;
        }
      `}</style>
    </div>
  );
};

export default CategoriesPage;
