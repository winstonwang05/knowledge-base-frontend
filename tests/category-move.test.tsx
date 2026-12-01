import React from 'react';
import { App } from 'antd';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }));
vi.mock('@/services/request', () => ({ http }));
// Avoid loading unrelated services/auth persistence; use the real category service and store.
vi.mock('@/services', async () => {
  const category = await import('@/services/category.service');
  return { categoryService: category.categoryService };
});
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

// CategoryVO emits sortOrder, not the legacy frontend sort field.
type ServerCategory = Omit<CategoryTree, 'sort' | 'children'> & { children: ServerCategory[] };
const seedTree = (): ServerCategory[] => [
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

function findNode(nodes: ServerCategory[], id: string): ServerCategory | undefined {
  for (const node of nodes) {
    if (node.id === id) return node;
    const hit = findNode(node.children ?? [], id);
    if (hit) return hit;
  }
  return undefined;
}

/** 后端 moveCategory 只做一件事：把这一行的 parent_id 改成新父级（0 表示顶级）。 */
function serverMove(movedId: string, newParentId: string): boolean {
  const moved = findNode(serverTree, movedId);
  if (!moved) return false;
  const detach = (nodes: ServerCategory[]): boolean =>
    nodes.some((node, index) => {
      if (node.id === movedId) { nodes.splice(index, 1); return true; }
      return detach(node.children ?? []);
    });
  detach(serverTree);
  moved.parentId = newParentId;
  if (newParentId === '0') {
    serverTree.push(moved);
    serverTree.sort((a, b) => a.sortOrder - b.sortOrder);
    return true;
  }
  const parent = findNode(serverTree, newParentId);
  if (!parent) return false;
  parent.children = [...(parent.children ?? []), moved];
  return true;
}

beforeEach(() => {
  vi.clearAllMocks();
  http.get.mockReset();
  http.post.mockReset();
  http.put.mockReset();
  http.delete.mockReset();
  useCategoryStore.getState().reset();
  serverTree = seedTree();
  http.get.mockImplementation(async (url: string) => {
    if (url === '/document/categories/tree') return structuredClone(serverTree);
    if (url === '/document/categories/children/0') {
      return serverTree.map(({ children: _children, ...category }) => category);
    }
    throw new Error(`Unexpected GET ${url}`);
  });
  http.put.mockImplementation(async (
    url: string,
    _data: unknown,
    config?: { params?: { newParentId?: string } },
  ) => {
    const [id, action] = url.split('/').slice(-2);
    if (action !== 'move') throw new Error(`Unexpected PUT ${url}`);
    const newParentId = config?.params?.newParentId;
    if (!newParentId) throw new Error('缺少 newParentId：后端 @RequestParam Long newParentId 是必填');
    return serverMove(id, newParentId);
  });
});

async function openPage() {
  render(<App><CategoriesPage /></App>);
  await screen.findByText('技术文档');
  // 首屏读取完成后才会剩下「移动」带来的第二次刷新计数
  await waitFor(() => expect(http.get.mock.calls.filter(([url]) => url === '/document/categories/tree')).toHaveLength(1));
}

function nodeOf(name: string): HTMLElement {
  return screen.getByText(name).closest('.ant-tree-treenode') as HTMLElement;
}

/**
 * rc-tree 用 event.target 的矩形上半/下半区分「放进内部」和「插到缝隙」，
 * 而 jsdom 的矩形恒为 0，所以必须手动给出 top/height；
 * 坐标也不能交给 fireEvent —— 它会塞给 DragEvent 构造器，jsdom 不认，最后拿到 undefined。
 */
function dragStep(el: HTMLElement, type: string, clientX: number, clientY: number) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY });
  act(() => { el.dispatchEvent(event); });
}

function dragOnto(dragName: string, dropName: string, mode: 'inside' | 'gap' = 'inside') {
  const dragRow = nodeOf(dragName);
  const dropTarget = (nodeOf(dropName).querySelector('.ant-tree-node-content-wrapper') ?? nodeOf(dropName)) as HTMLElement;
  dropTarget.getBoundingClientRect = () => ({
    top: 100, bottom: 140, height: 40, left: 0, right: 200, width: 200, x: 0, y: 100,
    toJSON: () => ({}),
  } as DOMRect);
  // 目标节点上半个高度 = 缝隙（dropPosition -1），下半个高度 = 内部（0）
  const clientY = mode === 'gap' ? 110 : 130;
  dragStep(dragRow, 'dragstart', 0, 0);
  dragStep(dropTarget, 'dragover', 0, clientY);
  dragStep(dropTarget, 'drop', 0, clientY);
}

async function expand(name: string) {
  fireEvent.click(nodeOf(name).querySelector('.ant-tree-switcher')!);
}

describe('分类拖拽移动接通后端', () => {
  it('拖进另一个分类内部，按后端契约发 PUT /categories/{id}/move 并带 newParentId', async () => {
    await openPage();
    dragOnto('产品文档', '技术文档');
    await waitFor(() => expect(http.put).toHaveBeenCalledTimes(1));
    expect(http.put).toHaveBeenCalledWith(
      `/document/categories/${otherId}/move`,
      undefined,
      { params: { newParentId: rootId } },
    );
    expect((await screen.findAllByText('移动成功')).length).toBeGreaterThan(0);
  });

  it('移动成功后重新拉取页面树与侧边栏树，新层级按服务器结果呈现', async () => {
    await openPage();
    dragOnto('产品文档', '技术文档');
    await waitFor(() => expect(http.get.mock.calls.filter(([url]) => url === '/document/categories/tree')).toHaveLength(2));
    // 侧边栏树只在移动成功后被显式刷新一次（页面挂载时并不读它）
    await waitFor(() => expect(http.get.mock.calls.filter(([url]) => url === '/document/categories/children/0')).toHaveLength(1));
    // 已成为子级：父级未展开时不该出现在顶层
    expect(screen.queryByText('产品文档')).toBeNull();
    await expand('技术文档');
    const childRow = await screen.findByText('产品文档');
    expect(childRow.closest('.ant-tree-treenode')).toBeTruthy();
    expect(findNode(serverTree, otherId)?.parentId).toBe(rootId);
    // 侧边栏只保留顶级分类
    expect(useCategoryStore.getState().categoryTree.map((cat) => cat.id)).toEqual([rootId]);
  });

  it('后端拒绝时不提示成功、不本地改层级', async () => {
    http.put.mockRejectedValueOnce(new Error('不能移动到自己的子分类下'));
    await openPage();
    dragOnto('产品文档', '技术文档');
    await waitFor(() => expect(http.put).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('移动成功')).toBeNull();
    // 本地没有偷偷改写：产品文档仍在顶层
    expect(nodeOf('产品文档')).toBeTruthy();
    expect(findNode(serverTree, otherId)?.parentId).toBe('0');
    expect(screen.getAllByText('产品文档').length).toBe(1);
  });

  it('刷新失败时明确区分：已移动成功不等于移动失败', async () => {
    await openPage();
    http.get.mockRejectedValue(new Error('读取失败'));
    dragOnto('产品文档', '技术文档');
    await waitFor(() => expect(http.put).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('移动成功')).toBeNull();
    expect(await screen.findByText(/已移动成功.*刷新失败/)).toBeTruthy();
  });

  it('拖到两个分类之间只改顺序：后端没有排序接口，不发请求并说明不支持', async () => {
    await openPage();
    dragOnto('产品文档', '技术文档', 'gap');
    await act(async () => { await Promise.resolve(); });
    expect(http.put).not.toHaveBeenCalled();
    expect(await screen.findByText(/同级之间调整顺序暂不支持/)).toBeTruthy();
    expect(nodeOf('产品文档')).toBeTruthy();
  });

  it('请求未结束时禁止重复提交，避免同一分类被并发移动', async () => {
    await openPage();
    let resolvePut!: (ok: boolean) => void;
    http.put.mockImplementationOnce(() => new Promise<boolean>((resolve) => { resolvePut = resolve; }));
    dragOnto('产品文档', '技术文档');
    await waitFor(() => expect(http.put).toHaveBeenCalledTimes(1));
    // 第一次请求还没返回，再次拖拽不该发出第二个移动请求
    dragOnto('产品文档', '技术文档');
    await act(async () => { await Promise.resolve(); });
    expect(http.put).toHaveBeenCalledTimes(1);
    await act(async () => resolvePut(true));
    await screen.findByText('移动成功');
  });

  it('页面提示与实际能力一致：只说能调整层级，不把排序说成已支持', async () => {
    await openPage();
    const hint = screen.getByText(/拖拽分类可调整层级/);
    expect(hint.textContent).toContain('同级排序暂不支持');
    expect(within(document.body).queryByText('拖拽分类可调整排序和层级')).toBeNull();
  });
});
