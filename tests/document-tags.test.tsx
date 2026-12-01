import React from 'react';
import { App } from 'antd';
import { MemoryRouter } from 'react-router-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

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

const documentRecord = {
  id: '900000000000000001', title: 'Java 标签测试文档', contentId: 'content-1',
  summary: '文档摘要', content: null, authorId: '1', authorName: '测试作者',
  categoryId: '2', categoryName: '技术文档', teamId: null, tags: 'Java,Spring Boot', status: 1,
  visibility: 'public', fileSize: 128, contentLength: 32,
  createdAt: '2026-11-11T10:00:00', updatedAt: '2026-11-11T10:00:00',
  publishTime: '2026-11-11T10:00:00', viewCount: 0, likeCount: 0, commentCount: 0,
};

beforeEach(() => {
  vi.clearAllMocks();
  transport.get.mockReset();
  useDocumentStore.getState().reset();
  useTeamStore.getState().reset();
  transport.get.mockImplementation(async (url: string) => {
    if (url === '/document/documents/page') {
      return { records: [documentRecord], total: 1, current: 1, size: 12 };
    }
    if (url === '/document/documents/tags') return ['Java', 'Spring Boot'];
    if (url === '/document/categories/tree') {
      return [{ id: '2', name: '技术文档', label: '技术文档', children: [] }];
    }
    throw new Error(`Unexpected GET ${url}`);
  });
});

describe('文档标签筛选', () => {
  it('展示真实文档标签，并将标签与分类作为独立条件一起查询', async () => {
    render(
      <App>
        <MemoryRouter initialEntries={['/documents']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <DocumentsPage />
        </MemoryRouter>
      </App>,
    );

    await screen.findByText('Java 标签测试文档');
    fireEvent.change(screen.getByDisplayValue('全部分类'), { target: { value: '2' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Java', exact: true }));

    await waitFor(() => {
      const pageCalls = transport.get.mock.calls.filter(([url]) => url === '/document/documents/page');
      expect(pageCalls.at(-1)?.[1].params).toMatchObject({ categoryId: '2', tag: 'Java', current: 1 });
    });
    expect(screen.getByDisplayValue('技术文档')).toBeTruthy();
  });

  it('点击全部时仅移除标签条件，保留分类条件', async () => {
    render(
      <App>
        <MemoryRouter initialEntries={['/documents?category=2']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <DocumentsPage />
        </MemoryRouter>
      </App>,
    );

    await screen.findByText('Java 标签测试文档');
    fireEvent.click(await screen.findByRole('button', { name: 'Java', exact: true }));
    await waitFor(() => {
      const pageCalls = transport.get.mock.calls.filter(([url]) => url === '/document/documents/page');
      expect(pageCalls.at(-1)?.[1].params).toMatchObject({ tag: 'Java' });
    });
    fireEvent.click(screen.getByRole('button', { name: '全部', exact: true }));

    await waitFor(() => {
      const pageCalls = transport.get.mock.calls.filter(([url]) => url === '/document/documents/page');
      const lastParams = pageCalls.at(-1)?.[1].params;
      expect(lastParams).toMatchObject({ categoryId: '2', current: 1 });
      expect(lastParams).not.toHaveProperty('tag');
    });
  });
});
