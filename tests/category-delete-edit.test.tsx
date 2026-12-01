import React from 'react';
import { App } from 'antd';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }));
vi.mock('@/services/request', () => ({ http }));
// Avoid loading unrelated services/auth persistence; use the real category service and store.
vi.mock('@/services', async () => ({
  categoryService: (await import('@/services/category.service')).categoryService,
}));
vi.mock('@/stores', async () => ({
  useAuthStore: (selector: (state: unknown) => unknown) => selector({
    user: { roles: ['ROLE_SUPER_ADMIN'], permissions: [] },
  }),
  useCategoryStore: (await import('@/stores/category.store')).useCategoryStore,
}));

import { CategoriesPage } from '@/pages/admin/CategoriesPage';
import { useCategoryStore } from '@/stores/category.store';
import type { CategoryTree } from '@/types';

const rootId = '600000000000000001';
const childId = '600000000000000002';
const leafId = '600000000000000003';
type ServerCategory = Omit<CategoryTree, 'sort' | 'children'> & { children: ServerCategory[] };
const tree: ServerCategory[] = [
  {
    id: rootId, parentId: '0', name: '技术文档', description: '', icon: 'tech',
    sortOrder: 1, documentCount: 0,
    children: [{
      id: childId, parentId: rootId, name: '后端开发', description: '', icon: 'backend',
      sortOrder: 1, documentCount: 0, children: [],
    }],
  },
  {
    id: leafId, parentId: '0', name: '产品文档', description: '', icon: 'product',
    sortOrder: 2, documentCount: 0, children: [],
  },
];
let serverTree: ServerCategory[];

const findNode = (nodes: ServerCategory[], id: string): ServerCategory | undefined =>
  nodes.find((node) => node.id === id) ?? nodes.flatMap((node) => node.children ?? []).find((node) => node.id === id);

const removeNode = (nodes: ServerCategory[], id: string): boolean => {
  const index = nodes.findIndex((node) => node.id === id);
  if (index >= 0) {
    nodes.splice(index, 1);
    return true;
  }
  return nodes.some((node) => removeNode(node.children ?? [], id));
};

beforeEach(() => {
  vi.clearAllMocks();
  ['get', 'post', 'put', 'delete'].forEach((method) => http[method].mockReset());
  useCategoryStore.getState().reset();
  serverTree = structuredClone(tree);

  http.get.mockImplementation(async (url: string) => {
    if (url === '/document/categories/tree') return structuredClone(serverTree);
    if (url === '/document/categories/children/0') {
      return serverTree.map(({ children: _children, ...category }) => category);
    }
    throw new Error(`Unexpected GET ${url}`);
  });

  // 后端 DELETE /categories/{id} 返回 Boolean；删除是逻辑删，之后的查询不再返回该分类。
  http.delete.mockImplementation(async (url: string) => {
    const id = url.split('/').pop();
    if (!id || !findNode(serverTree, id)) throw new Error(`分类不存在: ${id}`);
    removeNode(serverTree, id);
    return true;
  });

  // 后端 PUT /categories 无路径变量，id 在请求体里，返回 Boolean。
  http.put.mockImplementation(async (_url: string, data: Record<string, unknown>) => {
    const node = findNode(serverTree, String(data.id));
    if (!node) throw new Error(`分类不存在: ${data.id}`);
    Object.assign(node, {
      name: data.name ?? node.name,
      description: data.description ?? node.description,
      icon: data.icon ?? node.icon,
      parentId: data.parentId ?? node.parentId,
      sortOrder: data.sortOrder ?? node.sortOrder,
    });
    return true;
  });
});

async function openPage() {
  render(<App><CategoriesPage /></App>);
  await screen.findByText('技术文档');
}

function rowButtons(name: string) {
  const row = screen.getByText(name).closest('.ant-tree-treenode') as HTMLElement;
  // 行内按钮顺序：添加子分类、编辑、删除
  return within(row).getAllByRole('button');
}

async function confirmPopconfirm(name: string) {
  fireEvent.click(rowButtons(name)[2]);
  const pop = await waitFor(() => {
    const element = document.querySelector('.ant-popconfirm') as HTMLElement;
    expect(element, '确认删除气泡').toBeTruthy();
    return element;
  });
  const ok = pop.querySelector('.ant-btn-primary') as HTMLButtonElement;
  await act(async () => {
    fireEvent.click(ok);
  });
}

function treeContent() {
  return document.querySelector('.category-tree')?.textContent ?? '';
}

describe('分类管理的真实删除流程', () => {
  it('删除叶子分类发送真实 DELETE 请求，重新加载后不再出现', async () => {
    await openPage();
    await confirmPopconfirm('产品文档');

    expect(http.delete).toHaveBeenCalledWith(`/document/categories/${leafId}`);
    await waitFor(() => expect(
      http.get.mock.calls.filter(([url]) => url === '/document/categories/tree')
    ).toHaveLength(2));
    expect(await screen.findByText('删除成功')).toBeTruthy();
    await waitFor(() => expect(treeContent()).not.toContain('产品文档'));

    cleanup();
    await openPage();
    expect(treeContent()).not.toContain('产品文档');
    expect(screen.getByText('技术文档')).toBeTruthy();
  });

  it('删除后同步刷新侧边栏分类数据', async () => {
    // 页面自身不预拉侧边栏（由 MainLayout 挂载时拉取），这里验证删除动作会触发侧边栏刷新。
    await openPage();
    await confirmPopconfirm('产品文档');

    await waitFor(() => expect(
      http.get.mock.calls.some(([url]) => url === '/document/categories/children/0')
    ).toBe(true));
    await waitFor(() => {
      const ids = useCategoryStore.getState().categoryTree.map((cat) => cat.id);
      expect(ids).not.toContain(leafId);
      expect(ids).toContain(rootId);
    });
  });

  it('有子分类时前端拦截，不发送删除请求', async () => {
    await openPage();
    await confirmPopconfirm('技术文档');

    expect(http.delete).not.toHaveBeenCalled();
    expect(await screen.findByText('该分类下有子分类，无法删除')).toBeTruthy();
    expect(treeContent()).toContain('技术文档');
  });

  it('后端拒绝删除时不提示成功、不隐藏节点', async () => {
    http.delete.mockRejectedValueOnce(new Error('该分类下有子分类，不能删除'));
    await openPage();
    await confirmPopconfirm('产品文档');

    expect(http.delete).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('删除成功')).toBeNull();
    // 删除未成功就不应重新拉取列表，节点保持原样。
    expect(http.get).toHaveBeenCalledTimes(1);
    expect(treeContent()).toContain('产品文档');
  });

  it('删除已成功但刷新失败时明确提示，不把删除成功说成删除失败', async () => {
    await openPage();
    http.get.mockRejectedValue(new Error('读取失败'));
    await confirmPopconfirm('产品文档');

    expect(http.delete).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/删除成功.*刷新/)).toBeTruthy();
    expect(screen.queryByText('删除失败')).toBeNull();
  });
});

describe('分类管理的真实编辑流程', () => {
  async function openEdit(name: string) {
    fireEvent.click(rowButtons(name)[1]);
    return screen.findByRole('dialog');
  }

  it('编辑分类发送真实 PUT 请求，id 放在请求体且不带路径变量', async () => {
    await openPage();
    const dialog = await openEdit('产品文档');
    fireEvent.change(within(dialog).getByLabelText('分类名称'), { target: { value: '需求文档' } });
    fireEvent.change(within(dialog).getByLabelText('排序'), { target: { value: '5' } });
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: /确\s*定|OK/ }));
    });

    expect(http.put).toHaveBeenCalledWith('/document/categories', expect.objectContaining({
      id: leafId,
      name: '需求文档',
      parentId: '0',
      sortOrder: 5,
    }));
    await waitFor(() => expect(
      http.get.mock.calls.filter(([url]) => url === '/document/categories/tree')
    ).toHaveLength(2));
    expect(await screen.findByText('更新成功')).toBeTruthy();
    expect(await screen.findByText('需求文档')).toBeTruthy();

    cleanup();
    await openPage();
    expect(screen.getByText('需求文档')).toBeTruthy();
    expect(treeContent()).not.toContain('产品文档');
  });

  it('编辑后同步刷新侧边栏分类名称', async () => {
    await openPage();
    const dialog = await openEdit('产品文档');
    fireEvent.change(within(dialog).getByLabelText('分类名称'), { target: { value: '需求文档' } });
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: /确\s*定|OK/ }));
    });

    await waitFor(() => expect(
      useCategoryStore.getState().categoryTree.find((cat) => cat.id === leafId)?.name
    ).toBe('需求文档'));
  });

  it('后端拒绝更新时不提示成功，保留弹窗与原数据', async () => {
    http.put.mockRejectedValueOnce(new Error('分类名称已被使用'));
    await openPage();
    const dialog = await openEdit('产品文档');
    fireEvent.change(within(dialog).getByLabelText('分类名称'), { target: { value: '技术文档' } });
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: /确\s*定|OK/ }));
    });

    expect(http.put).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('更新成功')).toBeNull();
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(findNode(serverTree, leafId)?.name).toBe('产品文档');
  });

  it('更新已成功但刷新失败时明确提示', async () => {
    await openPage();
    const dialog = await openEdit('产品文档');
    fireEvent.change(within(dialog).getByLabelText('分类名称'), { target: { value: '需求文档' } });
    http.get.mockRejectedValue(new Error('读取失败'));
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: /确\s*定|OK/ }));
    });

    expect(http.put).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByText(/更新成功.*刷新/)).toBeTruthy();
  });
});

describe('分类 store 更新返回值契约', () => {
  it('更新接口只回传 Boolean，store 不再把返回值当分类对象写入列表', async () => {
    const result = await useCategoryStore.getState().updateCategory(leafId, { name: '需求文档' });
    expect(result).toBeUndefined();
    expect(useCategoryStore.getState().categories).toEqual([]);
  });
});
