import React from 'react';
import { App } from 'antd';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aiService } from '@/services/ai.service';
import { useAIStore } from '@/stores/ai.store';
import { AIAssistantPage } from '@/pages/AIAssistantPage';

function encodeSse(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

describe('AI 对话停止生成功能', () => {
  const activeSpies: Array<{ mockRestore: () => void }> = [];

  const trackSpy = <T extends { mockRestore: () => void }>(spy: T): T => {
    activeSpies.push(spy);
    return spy;
  };

  beforeEach(() => {
    useAIStore.getState().reset();
  });

  afterEach(() => {
    useAIStore.getState().reset();
    while (activeSpies.length > 0) {
      activeSpies.pop()?.mockRestore();
    }
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('askStream 应解析 meta 事件并在 abort 时同步刷出缓冲区且正常 resolve', async () => {
    const controller = new AbortController();
    const receivedChunks: string[] = [];
    const receivedMetas: Array<{ conversationId: number | string }> = [];

    let readCount = 0;
    const cancelSpy = vi.fn().mockResolvedValue(undefined);
    let resolvePendingRead: ((value: ReadableStreamReadResult<Uint8Array>) => void) | null = null;

    const mockReader = {
      read: vi.fn(() => {
        readCount += 1;
        if (readCount === 1) {
          return Promise.resolve({
            done: false,
            value: encodeSse('event:meta\ndata:{"conversationId":9001}\n\nevent:message\ndata:你好'),
          });
        }
        if (readCount === 2) {
          return Promise.resolve({
            done: false,
            value: encodeSse('，世界\n\n'),
          });
        }
        return new Promise<ReadableStreamReadResult<Uint8Array>>((resolve) => {
          resolvePendingRead = resolve;
        });
      }),
      cancel: cancelSpy,
    };

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      body: {
        getReader: () => mockReader,
      },
    });
    vi.stubGlobal('fetch', fetchMock);

    const streamPromise = aiService.askStream(
      { question: '测试问题', model: 'qwen' },
      (chunk) => receivedChunks.push(chunk),
      undefined,
      undefined,
      {
        signal: controller.signal,
        onMeta: (meta) => receivedMetas.push(meta),
      },
    );

    // 等待前两次 read 写入批处理缓冲区（尚未满 80ms 定时器）
    await waitFor(() => {
      expect(readCount).toBe(3);
    });

    expect(receivedMetas).toEqual([{ conversationId: 9001 }]);

    // 触发中断：应同步刷出缓冲区中累积的 token，且不抛 AbortError
    controller.abort();
    resolvePendingRead?.({ done: true, value: undefined });

    await expect(streamPromise).resolves.toBeUndefined();
    expect(receivedChunks.join('')).toBe('你好，世界');
    expect(cancelSpy).toHaveBeenCalledTimes(1);
  });

  it('useAIStore.stopGeneration 应保留已输出内容与 meta 会话 ID 并忽略后续迟到回调', async () => {
    let capturedOnMessage: ((chunk: string) => void) | undefined;
    let capturedOnDone: ((result: any) => void) | undefined;
    let capturedOptions: { signal?: AbortSignal; onMeta?: (m: { conversationId: number | string }) => void } | undefined;
    let resolveStream: (() => void) | undefined;

    trackSpy(vi.spyOn(aiService, 'askStream')).mockImplementation(
      (_data, onMessage, onDone, _onError, options) => {
        capturedOnMessage = onMessage;
        capturedOnDone = onDone;
        capturedOptions = options;
        return new Promise<void>((resolve) => {
          resolveStream = resolve;
        });
      },
    );

    const sendPromise = useAIStore.getState().sendMessage('新对话问题');

    await waitFor(() => {
      expect(capturedOptions).toBeDefined();
    });

    act(() => {
      capturedOptions?.onMeta?.({ conversationId: '777' });
      capturedOnMessage?.('已生成的一半内容');
    });

    expect(useAIStore.getState().isStreaming).toBe(true);
    expect(useAIStore.getState().currentResponse).toBe('已生成的一半内容');

    act(() => {
      useAIStore.getState().stopGeneration();
    });

    expect(capturedOptions?.signal?.aborted).toBe(true);

    const afterStop = useAIStore.getState();
    expect(afterStop.isStreaming).toBe(false);
    expect(afterStop.isLoading).toBe(false);
    expect(afterStop.currentResponse).toBe('');
    expect(afterStop.currentConversation?.id).toBe('777');
    expect(afterStop.currentConversation?.messages).toHaveLength(2);
    expect(afterStop.currentConversation?.messages[1]).toMatchObject({
      role: 'assistant',
      content: '已生成的一半内容',
      stopped: true,
    });
    expect(afterStop.conversations.some((c) => String(c.id) === '777')).toBe(true);

    // 模拟停止后残留回调与 Promise resolve，不应覆盖已停止的对话
    act(() => {
      capturedOnMessage?.('迟到片段');
      capturedOnDone?.({ conversationId: '777', messageId: '888', content: '完整内容', tokens: 20 });
      resolveStream?.();
    });
    await sendPromise;

    const finalState = useAIStore.getState();
    expect(finalState.currentConversation?.messages).toHaveLength(2);
    expect(finalState.currentConversation?.messages[1].content).toBe('已生成的一半内容');
  });

  it('流式生成期间切换对话应自动中止旧流且不串台到新对话', async () => {
    let capturedOnMessage: ((chunk: string) => void) | undefined;
    let capturedSignal: AbortSignal | undefined;
    let resolveStream: (() => void) | undefined;

    trackSpy(vi.spyOn(aiService, 'askStream')).mockImplementation(
      (_data, onMessage, _onDone, _onError, options) => {
        capturedOnMessage = onMessage;
        capturedSignal = options?.signal;
        return new Promise<void>((resolve) => {
          resolveStream = resolve;
        });
      },
    );

    const convA = { id: '1', title: '对话A', messages: [] };
    const convB = {
      id: '2',
      title: '对话B',
      messages: [{ id: 'm-b', role: 'user' as const, content: 'B的问题', timestamp: '2026-12-06T10:00:00.000Z' }],
    };

    useAIStore.setState({
      conversations: [convA, convB],
      currentConversation: convA,
    });

    const sendPromise = useAIStore.getState().sendMessage('A的问题');

    await waitFor(() => {
      expect(capturedSignal).toBeDefined();
    });

    act(() => {
      capturedOnMessage?.('A的部分回答');
    });

    act(() => {
      useAIStore.getState().setCurrentConversation(convB);
    });

    expect(capturedSignal?.aborted).toBe(true);
    expect(useAIStore.getState().isStreaming).toBe(false);
    expect(useAIStore.getState().currentConversation?.id).toBe('2');
    expect(useAIStore.getState().currentConversation?.messages).toHaveLength(1);

    // 对话A 的消息列表中应已保存截断回复，且随后即使收到迟到 token 也不会污染对话B
    const savedConvA = useAIStore.getState().conversations.find((c) => String(c.id) === '1');
    expect(savedConvA?.messages).toHaveLength(2);
    expect(savedConvA?.messages[1]).toMatchObject({
      content: 'A的部分回答',
      stopped: true,
    });

    act(() => {
      capturedOnMessage?.('迟到给A的内容');
      resolveStream?.();
    });
    await sendPromise;

    expect(useAIStore.getState().currentConversation?.id).toBe('2');
    expect(useAIStore.getState().currentConversation?.messages).toHaveLength(1);
    expect(useAIStore.getState().currentResponse).toBe('');
  });

  it('AIAssistantPage 在流式生成期间展示停止按钮并在点击后停止生成与展示标记', async () => {
    trackSpy(vi.spyOn(aiService, 'getConversations')).mockResolvedValue([]);
    trackSpy(vi.spyOn(aiService, 'getSuggestions')).mockResolvedValue([]);
    trackSpy(vi.spyOn(aiService, 'getModels')).mockResolvedValue([
      { key: 'qwen', displayName: 'Qwen', description: '默认模型', isDefault: true },
    ]);

    let capturedOnMessage: ((chunk: string) => void) | undefined;
    let capturedSignal: AbortSignal | undefined;
    let resolveStream: (() => void) | undefined;

    trackSpy(vi.spyOn(aiService, 'askStream')).mockImplementation(
      (_data, onMessage, _onDone, _onError, options) => {
        capturedOnMessage = onMessage;
        capturedSignal = options?.signal;
        return new Promise<void>((resolve) => {
          resolveStream = resolve;
        });
      },
    );

    render(
      <App>
        <AIAssistantPage />
      </App>,
    );

    const input = await screen.findByPlaceholderText('输入您的问题，Enter 发送，Shift+Enter 换行');
    fireEvent.change(input, { target: { value: '请介绍知识库' } });
    fireEvent.click(screen.getByRole('button', { name: '发送' }));

    const stopButton = await screen.findByRole('button', { name: '停止生成' });
    expect(stopButton).toBeTruthy();

    await waitFor(() => {
      expect(capturedOnMessage).toBeDefined();
    });

    act(() => {
      capturedOnMessage?.('知识库支持全文检索与图谱推理');
    });

    fireEvent.click(stopButton);

    expect(capturedSignal?.aborted).toBe(true);
    await waitFor(() => {
      expect(screen.getByText('已停止生成')).toBeTruthy();
      expect(screen.getByText('知识库支持全文检索与图谱推理')).toBeTruthy();
      expect(screen.getByRole('button', { name: '发送' })).toBeTruthy();
    });

    resolveStream?.();
  });
});
