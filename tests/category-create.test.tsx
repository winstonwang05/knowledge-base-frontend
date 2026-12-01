import React from 'react';
import { App } from 'antd';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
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
const otherId = '600000000000000003';
const createdId = '900000000000000001';
// CategoryVO emits sortOrder, not the legacy frontend sort field.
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
    id: otherId, parentId: '0', name: '产品文档', description: '', icon: 'product',
    sortOrder: 2, documentCount: 0, children: [],
  },
];
let serverTree: ServerCategory[];

beforeEach(() => {
  vi.clearAllMocks();
  http.get.mockReset();
  http.post.mockReset();
  useCategoryStore.getState().reset();
  serverTree = structuredClone(tree);
  http.get.mockImplementation(async (url: string) => {
    if (url === '/document/categories/tree') return structuredClone(serverTree);
    if (url === '/document/categories/children/0') {
      return serverTree.map(({ children: _children, ...category }) => category);
    }
    if (url === `/document/categories/${createdId}`) {
      return { id: createdId, parentId: '0', name: '安全规范', sortOrder: 7, documentCount: 0 };
    }
    throw new Error(`Unexpected GET ${url}`);
  });
  http.post.mockImplementation(async (_url: string, data: Record<string, unknown>) => {
    const category = { ...data, id: createdId, children: [], documentCount: 0 } as ServerCategory;
    const insert = (nodes: ServerCategory[]): boolean => nodes.some((node) => {
      if (node.id === category.parentId) {
        node.children = [...(node.children ?? []), category];
        return true;
      }
      return insert(node.children ?? []);
    });
    if (category.parentId === '0') serverTree.push(category);
    else insert(serverTree);
    return createdId;
  });
});

async function openPage() {
  render(<App><CategoriesPage /></App>);
  await screen.findByText('技术文档');
}

async function openCreate() {
  fireEvent.click(screen.getByRole('button', { name: /新建分类/ }));
  return screen.findByRole('dialog');
}

function nameCategory(dialog: HTMLElement, name = '安全规范') {
  fireEvent.change(within(dialog).getByLabelText('分类名称'), { target: { value: name } });
}

async function chooseParent(dialog: HTMLElement, label: string) {
  fireEvent.mouseDown(within(dialog).getByLabelText('父级分类'));
  await waitFor(() => {
    const option = Array.from(document.querySelectorAll('.ant-select-item-option'))
      .find((node) => node.textContent === label);
    expect(option, `parent option ${label}`).toBeTruthy();
    fireEvent.click(option!);
  });
}

async function submit(dialog: HTMLElement) {
  await act(async () => {
    fireEvent.click(within(dialog).getByRole('button', { name: /确\s*定|OK/ }));
  });
}

describe('分类管理的真实创建流程', () => {
  it('展示服务返回的嵌套子分类，而不是丢弃 children', async () => {
    await openPage();
    const row = screen.getByText('技术文档').closest('.ant-tree-treenode')!;
    fireEvent.click(row.querySelector('.ant-tree-switcher')!);
    expect(await screen.findByText('后端开发')).toBeTruthy();
  });

  it('创建顶级分类发送真实请求、保留排序，并在重新加载后显示服务器记录', async () => {
    await openPage();
    const dialog = await openCreate();
    nameCategory(dialog);
    fireEvent.change(within(dialog).getByLabelText('排序'), { target: { value: '7' } });
    await submit(dialog);
    expect(http.post).toHaveBeenCalledWith('/document/categories', {
      name: '安全规范', parentId: '0', sortOrder: 7, icon: 'tech', description: undefined,
    });
    await waitFor(() => expect(http.get.mock.calls.filter(([url]) => url === '/document/categories/tree')).toHaveLength(2));
    expect(await screen.findByText('安全规范')).toBeTruthy();
    await waitFor(() => expect(useCategoryStore.getState().categoryTree.some((cat) => cat.id === createdId)).toBe(true));
    fireEvent.click(screen.getByText('安全规范'));
    expect(await screen.findByText(`ID: ${createdId}`)).toBeTruthy();
    cleanup();
    await openPage();
    expect(await screen.findByText('安全规范')).toBeTruthy();
  });

  it('从新建分类入口选择父级，发送表单选择而不是默认的 0', async () => {
    await openPage();
    const dialog = await openCreate();
    nameCategory(dialog, '接口规范');
    await chooseParent(dialog, '技术文档');
    await submit(dialog);
    expect(http.post).toHaveBeenCalledWith('/document/categories', expect.objectContaining({ parentId: rootId }));
    expect(await screen.findByText('接口规范')).toBeTruthy();
  });

  it('添加子分类自动填父级，并允许用户在提交前更换父级', async () => {
    await openPage();
    const row = screen.getByText('技术文档').closest('.ant-tree-treenode') as HTMLElement;
    fireEvent.click(within(row).getAllByRole('button')[0]);
    const dialog = await screen.findByRole('dialog');
    expect(dialog.querySelector('.ant-select-selection-item')?.textContent).toBe('技术文档');
    nameCategory(dialog, '产品需求');
    await chooseParent(dialog, '产品文档');
    await submit(dialog);
    expect(http.post).toHaveBeenCalledWith('/document/categories', expect.objectContaining({ parentId: otherId }));
  });

  it('清空自动填入的父级后，能够改为创建顶级分类', async () => {
    await openPage();
    const row = screen.getByText('技术文档').closest('.ant-tree-treenode') as HTMLElement;
    fireEvent.click(within(row).getAllByRole('button')[0]);
    const dialog = await screen.findByRole('dialog');
    nameCategory(dialog);
    const clear = dialog.querySelector('.ant-select-clear');
    expect(clear).toBeTruthy();
    fireEvent.mouseDown(clear!);
    await submit(dialog);
    expect(http.post).toHaveBeenCalledWith('/document/categories', expect.objectContaining({ parentId: '0' }));
  });

  it('父级下拉框允许选择已有子分类，创建更深一级分类', async () => {
    await openPage();
    const dialog = await openCreate();
    nameCategory(dialog, 'Java开发');
    await chooseParent(dialog, '技术文档 / 后端开发');
    await submit(dialog);
    expect(http.post).toHaveBeenCalledWith('/document/categories', expect.objectContaining({ parentId: childId }));
    expect(await screen.findByText('Java开发')).toBeTruthy();
  });

  it('后端拒绝创建时不提示成功，不添加虚假记录，保留表单', async () => {
    http.post.mockRejectedValueOnce(new Error('分类名称已存在'));
    await openPage();
    const dialog = await openCreate();
    nameCategory(dialog);
    await submit(dialog);
    expect(http.post).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('创建成功')).toBeNull();
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(document.querySelector('.category-tree')?.textContent).not.toContain('安全规范');
  });

  it('必填校验失败时不发送请求', async () => {
    await openPage();
    const dialog = await openCreate();
    await submit(dialog);
    expect(http.post).not.toHaveBeenCalled();
    expect(await screen.findByText('请输入分类名称')).toBeTruthy();
  });

  it('请求未完成时保持弹窗且禁止重复提交', async () => {
    let resolvePost!: (id: string) => void;
    http.post.mockImplementationOnce(() => new Promise<string>((resolve) => { resolvePost = resolve; }));
    await openPage();
    const dialog = await openCreate();
    nameCategory(dialog);
    await submit(dialog);
    const ok = within(dialog).getByRole('button', { name: /确\s*定|OK/ });
    expect(ok.className).toContain('loading');
    await submit(dialog);
    expect(http.post).toHaveBeenCalledTimes(1);
    await act(async () => resolvePost(createdId));
  });

  it('保存成功但刷新未结束时，禁止重开创建弹窗', async () => {
    await openPage();
    let resolveTree!: (value: ServerCategory[]) => void;
    http.get.mockImplementationOnce(() => new Promise<ServerCategory[]>((resolve) => { resolveTree = resolve; }));
    const dialog = await openCreate();
    nameCategory(dialog);
    await submit(dialog);
    try {
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      const add = screen.getByRole('button', { name: /新建分类/ }) as HTMLButtonElement;
      expect(add.disabled).toBe(true);
      fireEvent.click(add);
      expect(screen.queryByRole('dialog')).toBeNull();
    } finally {
      await act(async () => resolveTree(structuredClone(serverTree)));
    }
    expect((screen.getByRole('button', { name: /新建分类/ }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('创建已成功但刷新失败时明确提示，不把保存成功说成创建失败', async () => {
    await openPage();
    http.get.mockRejectedValue(new Error('读取失败'));
    const dialog = await openCreate();
    nameCategory(dialog);
    await submit(dialog);
    expect(http.post).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByText(/创建成功.*刷新/)).toBeTruthy();
  });
});

describe('分类 store 创建返回值契约', () => {
  it('创建后按 ID 读取真实分类，不把 ID 当作分类对象写入 store', async () => {
    const category = await useCategoryStore.getState().createCategory({ name: '安全规范', sortOrder: 7 });
    expect(category).toMatchObject({ id: createdId, name: '安全规范' });
    expect(useCategoryStore.getState().categories).toEqual([expect.objectContaining({ id: createdId, name: '安全规范' })]);
  });
});
