import React, { useState } from 'react';
import { App } from 'antd';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const autoSaveMock = vi.hoisted(() => vi.fn());
vi.mock('@/services', () => ({
  documentService: {
    autoSaveDocument: autoSaveMock,
    dismissAutoSaveDrafts: vi.fn().mockResolvedValue(true),
  },
}));

import { DocumentTagInput } from '@/components/common/DocumentTagInput';
import { useAutoSave, type AutoSaveFormData } from '@/hooks/useAutoSave';

const TagInputHarness: React.FC<{ initialTags?: string[] }> = ({ initialTags = [] }) => {
  const [tags, setTags] = useState<string[]>(initialTags);
  return (
    <App>
      <DocumentTagInput tags={tags} onChange={setTags} />
      <div data-testid="tags-json">{JSON.stringify(tags)}</div>
    </App>
  );
};

interface AutoSaveHarnessProps {
  enabled: boolean;
  ready: boolean;
  formData: AutoSaveFormData;
}

const AutoSaveHarness: React.FC<AutoSaveHarnessProps> = ({ enabled, ready, formData }) => {
  const { saveStatus } = useAutoSave({
    documentId: '385986410047475712',
    formData,
    enabled,
    ready,
    interval: 1000,
  });
  return <div data-testid="save-status">{saveStatus}</div>;
};

const baseFormData: AutoSaveFormData = {
  title: '',
  content: '',
  summary: '',
  categoryId: '',
  teamId: '',
  tags: [],
  visibility: 'private',
  allowComments: true,
  allowEdit: false,
  aiIndex: true,
  saveOption: 'draft',
};

beforeEach(() => {
  localStorage.clear();
  autoSaveMock.mockReset();
  autoSaveMock.mockResolvedValue({ id: '385986410047475712' });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('DocumentTagInput 与编辑页自动保存保护', () => {
  it('包含逗号的标签在按回车后展示可见错误提示且不添加，合法标签可通过回车或按钮添加', () => {
    render(<TagInputHarness />);

    const input = screen.getByPlaceholderText('输入标签后按回车添加...');
    fireEvent.change(input, { target: { value: '测试,逗号' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(screen.getByRole('alert').textContent).toBe('标签不能包含逗号');
    expect(screen.getByTestId('tags-json').textContent).toBe('[]');

    fireEvent.change(input, { target: { value: '自动化验证' } });
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.getByTestId('tags-json').textContent).toBe('["自动化验证"]');

    fireEvent.change(input, { target: { value: 'Tag联调' } });
    fireEvent.click(screen.getByRole('button', { name: '添加' }));
    expect(screen.getByTestId('tags-json').textContent).toBe('["自动化验证","Tag联调"]');

    fireEvent.change(input, { target: { value: 'Tag联调' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.getByRole('alert').textContent).toBe('该标签已存在');

    fireEvent.click(screen.getByRole('button', { name: '移除标签 自动化验证' }));
    expect(screen.getByTestId('tags-json').textContent).toBe('["Tag联调"]');
  });

  it('已发布文档在编辑页加载或修改标签时不会触发 autosave 退回草稿', async () => {
    vi.useFakeTimers();

    const { rerender } = render(
      <AutoSaveHarness enabled={false} ready={false} formData={baseFormData} />,
    );

    const loadedPublished: AutoSaveFormData = {
      ...baseFormData,
      title: 'Tag 端到端测试文档',
      content: '# Tag 正文',
      tags: ['自动化验证', 'Tag联调'],
      visibility: 'public',
      saveOption: 'submit_review',
    };

    rerender(<AutoSaveHarness enabled={false} ready={true} formData={loadedPublished} />);
    expect(screen.getByTestId('save-status').textContent).toBe('idle');

    rerender(
      <AutoSaveHarness
        enabled={false}
        ready={true}
        formData={{ ...loadedPublished, tags: ['自动化验证', 'Tag联调', '新增标签'] }}
      />,
    );

    await act(async () => {
      vi.advanceTimersByTime(3000);
    });

    expect(screen.getByTestId('save-status').textContent).toBe('idle');
    expect(autoSaveMock).not.toHaveBeenCalled();
  });

  it('草稿文档异步加载完成后保持 idle，仅在用户实际修改后自动保存', async () => {
    vi.useFakeTimers();

    const { rerender } = render(
      <AutoSaveHarness enabled={false} ready={false} formData={baseFormData} />,
    );

    const loadedDraft: AutoSaveFormData = {
      ...baseFormData,
      title: '草稿文档',
      content: '正文',
      tags: ['初始标签'],
    };

    rerender(<AutoSaveHarness enabled={true} ready={true} formData={loadedDraft} />);
    expect(screen.getByTestId('save-status').textContent).toBe('idle');

    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(autoSaveMock).not.toHaveBeenCalled();

    rerender(
      <AutoSaveHarness
        enabled={true}
        ready={true}
        formData={{ ...loadedDraft, tags: ['初始标签', '新增草稿标签'] }}
      />,
    );
    expect(screen.getByTestId('save-status').textContent).toBe('unsaved');

    await act(async () => {
      vi.advanceTimersByTime(1100);
    });

    expect(autoSaveMock).toHaveBeenCalledTimes(1);
    expect(autoSaveMock).toHaveBeenCalledWith(
      expect.objectContaining({
        id: '385986410047475712',
        tags: '初始标签,新增草稿标签',
      }),
    );
  });
});
