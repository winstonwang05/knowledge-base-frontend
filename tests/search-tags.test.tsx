import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const transport = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@/services/request', () => ({ http: transport, default: transport }));
vi.mock('@/services', async () => ({
  searchService: (await import('@/services/search.service')).searchService,
}));
vi.mock('@/stores', () => ({
  useAppStore: (selector?: (state: { enableFullTextSearch: boolean }) => unknown) => {
    const state = { enableFullTextSearch: true };
    return selector ? selector(state) : state;
  },
}));

import SearchPage from '@/pages/SearchPage';

beforeEach(() => {
  transport.get.mockReset();
  transport.post.mockReset();
  transport.get.mockImplementation(async (url: string) => {
    if (url === '/search/hot' || url === '/search/history') return [];
    throw new Error(`Unexpected GET ${url}`);
  });
  transport.post.mockImplementation(async (url: string) => {
    if (url === '/search') {
      return {
        records: [{
          id: '1', title: '标签搜索结果', summary: '摘要', tagNames: ['Java', ' Spring Boot ', 'Java'],
          creatorName: '测试用户', publishAt: '2026-11-11', score: 0.9,
        }],
        total: 1, current: 1, size: 10,
      };
    }
    throw new Error(`Unexpected POST ${url}`);
  });
});

describe('搜索结果标签', () => {
  it('展示后端返回的全部有效标签并去除重复项', async () => {
    render(
      <MemoryRouter initialEntries={['/search?q=测试']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <SearchPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Java')).toBeTruthy();
    expect(screen.getByText('Spring Boot')).toBeTruthy();
    expect(screen.getAllByText('Java')).toHaveLength(1);
  });
});
