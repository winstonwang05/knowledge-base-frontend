import React from 'react';
import { App } from 'antd';
import { MemoryRouter } from 'react-router-dom';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const transport = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@/services/request', () => ({ http: transport, default: transport }));
vi.mock('@/services', async () => ({
  documentService: (await import('@/services/document.service')).documentService,
  categoryService: (await import('@/services/category.service')).categoryService,
}));
vi.mock('@/stores', async () => ({
  useAuthStore: (selector: (state: unknown) => unknown) => selector({
    user: { roles: [], permissions: ['document:list'] },
  }),
  useDocumentStore: (await import('@/stores/document.store')).useDocumentStore,
  useFavoriteStore: (await import('@/stores/favorite.store')).useFavoriteStore,
  useTeamStore: (await import('@/stores/team.store')).useTeamStore,
}));

import { DocumentsPage } from '@/pages/DocumentsPage';
import { useDocumentStore } from '@/stores/document.store';
import { useTeamStore } from '@/stores/team.store';

const ids = ['900000000000000001', '900000000000000002', '900000000000000003'];
const records = ids.map((id, index) => ({
  id, title: `导出测试文档${index + 1}`, contentId: `content-${index + 1}`,
  summary: '文档摘要', content: null, authorId: '1', authorName: '测试作者',
  categoryId: null, categoryName: null, teamId: null, tags: '', status: 1,
  visibility: 'public', fileSize: 128, contentLength: 32,
  createdAt: '2026-11-11T10:00:00', updatedAt: '2026-11-11T10:00:00',
  publishTime: '2026-11-11T10:00:00', viewCount: 0, likeCount: 0, commentCount: 0,
}));
const zipBytes = new Uint8Array([80, 75, 5, 6, ...Array(18).fill(0)]);
const zipResponse = () => ({
  data: new Blob([zipBytes], { type: 'application/zip' }),
  headers: {
    'content-type': 'application/zip',
    'content-disposition': "attachment; filename*=UTF-8''%E5%B7%B2%E9%80%89%E6%96%87%E6%A1%A3.zip",
  },
});
const createObjectURL = vi.fn<(blob: Blob) => string>(() => 'blob:document-export');
const revokeObjectURL = vi.fn();
let downloads: Array<{ href: string; filename: string }>;

beforeEach(() => {
  vi.clearAllMocks();
  transport.get.mockReset();
  transport.post.mockReset();
  useDocumentStore.getState().reset();
  useTeamStore.getState().reset();
  downloads = [];
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true, value: createObjectURL });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: revokeObjectURL });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    downloads.push({ href: this.href, filename: this.download });
  });
  transport.get.mockImplementation(async (url: string) => {
    if (url === '/document/documents/page') return { records, total: 3, current: 1, size: 12 };
    if (url === '/document/documents/tags') return [];
    if (url === '/document/categories/tree') return [];
    throw new Error(`Unexpected GET ${url}`);
  });
  transport.post.mockImplementation(async (url: string) => {
    if (url === '/document/documents/batch-export') return zipResponse();
    throw new Error(`Unexpected POST ${url}`);
  });
});

afterEach(() => vi.restoreAllMocks());

async function openPage() {
  render(
    <App>
      <MemoryRouter initialEntries={['/documents']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <DocumentsPage />
      </MemoryRouter>
    </App>,
  );
  await screen.findByText('导出测试文档1');
}

function selectDocument(index: number) {
  fireEvent.click(screen.getAllByRole('checkbox')[index + 1]);
}

function exportButton() {
  return screen.getByRole('button', { name: /批量导出PDF/ }) as HTMLButtonElement;
}

describe('文档中心批量导出 PDF', () => {
  it('未选择文档时不显示导出操作，选择后显示，清除选择后再次隐藏', async () => {
    await openPage();
    expect(screen.queryByRole('button', { name: /批量导出PDF/ })).toBeNull();
    selectDocument(0);
    expect(exportButton()).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '清除选择' }));
    expect(screen.queryByRole('button', { name: /批量导出PDF/ })).toBeNull();
    expect(transport.post).not.toHaveBeenCalled();
  });

  it('只提交选中的字符串 ID，以 PDF 格式请求并触发带正确文件名的 ZIP 下载', async () => {
    await openPage();
    selectDocument(0);
    selectDocument(2);
    fireEvent.click(exportButton());
    await waitFor(() => expect(downloads).toEqual([
      { href: 'blob:document-export', filename: '已选文档.zip' },
    ]));
    expect(transport.post).toHaveBeenCalledTimes(1);
    expect(transport.post).toHaveBeenCalledWith(
      '/document/documents/batch-export',
      { documentIds: ['900000000000000001', '900000000000000003'], format: 'pdf' },
      { responseType: 'blob', _download: true },
    );
    const blob = createObjectURL.mock.calls[0][0] as Blob;
    expect(blob.type).toBe('application/zip');
    expect(blob.size).toBe(zipBytes.length);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:document-export');
    expect(await screen.findByText(/成功导出 2 个文档/)).toBeTruthy();
    expect(screen.getByText('已选择 2 项')).toBeTruthy();
    expect(exportButton().disabled).toBe(false);
  });

  it('请求处理中禁用导出按钮，重复点击不会重复提交', async () => {
    let resolveExport!: (response: ReturnType<typeof zipResponse>) => void;
    transport.post.mockImplementationOnce(() => new Promise((resolve) => { resolveExport = resolve; }));
    await openPage();
    selectDocument(0);
    fireEvent.click(exportButton());
    expect(exportButton().disabled).toBe(true);
    expect(downloads).toHaveLength(0);
    fireEvent.click(exportButton());
    expect(transport.post).toHaveBeenCalledTimes(1);
    await act(async () => resolveExport(zipResponse()));
    expect(exportButton().disabled).toBe(false);
    expect(downloads).toHaveLength(1);
  });

  it('请求失败时不下载、不提示成功，保留选择并允许重试', async () => {
    transport.post.mockRejectedValueOnce(new Error('导出服务不可用'));
    await openPage();
    selectDocument(0);
    fireEvent.click(exportButton());
    expect(await screen.findByText(/导出失败/)).toBeTruthy();
    expect(screen.queryByText(/成功导出/)).toBeNull();
    expect(downloads).toHaveLength(0);
    expect(screen.getByText('已选择 1 项')).toBeTruthy();
    expect(exportButton().disabled).toBe(false);
    fireEvent.click(exportButton());
    await waitFor(() => expect(downloads).toHaveLength(1));
    expect(transport.post).toHaveBeenCalledTimes(2);
  });

  it('后端返回 JSON 错误时不把错误内容下载为 ZIP', async () => {
    transport.post.mockResolvedValueOnce({
      headers: { 'content-type': 'application/json' },
      data: { text: async () => JSON.stringify({ code: 500, message: '生成PDF失败' }) },
    });
    await openPage();
    selectDocument(0);
    fireEvent.click(exportButton());
    expect(await screen.findByText(/导出失败/)).toBeTruthy();
    expect(downloads).toHaveLength(0);
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(exportButton().disabled).toBe(false);
  });
});
