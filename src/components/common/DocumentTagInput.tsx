import React, { useState } from 'react';
import { App } from 'antd';
import { validateDocumentTagInput } from '@/utils/document-tags';

interface DocumentTagInputProps {
  tags: string[];
  onChange: (nextTags: string[]) => void;
}

export const DocumentTagInput: React.FC<DocumentTagInputProps> = ({ tags, onChange }) => {
  const { message } = App.useApp();
  const [inputTag, setInputTag] = useState('');
  const [tagError, setTagError] = useState<string | null>(null);

  const handleAddTag = () => {
    const trimmed = inputTag.trim();
    if (!trimmed) {
      return;
    }
    const validationError = validateDocumentTagInput(trimmed);
    if (validationError) {
      setTagError(validationError);
      message?.warning?.(validationError);
      return;
    }
    if (tags.includes(trimmed)) {
      const duplicateMessage = '该标签已存在';
      setTagError(duplicateMessage);
      message?.warning?.(duplicateMessage);
      return;
    }
    onChange([...tags, trimmed]);
    setInputTag('');
    setTagError(null);
  };

  const handleRemoveTag = (index: number) => {
    onChange(tags.filter((_, i) => i !== index));
  };

  return (
    <div>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: '8px',
          padding: '8px',
          border: `1px solid ${tagError ? 'var(--danger-color, #ef4444)' : 'var(--border-color)'}`,
          borderRadius: 'var(--radius-md)',
          background: 'var(--bg-primary)',
          minHeight: '40px',
        }}
      >
        {tags.map((tag, index) => (
          <span
            key={tag}
            style={{
              padding: '4px 12px',
              background: 'var(--primary-color)',
              color: 'white',
              borderRadius: 'var(--radius-lg)',
              fontSize: '12px',
              fontWeight: '600',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            {tag}
            <button
              type="button"
              aria-label={`移除标签 ${tag}`}
              onClick={() => handleRemoveTag(index)}
              style={{
                border: 'none',
                background: 'transparent',
                color: 'inherit',
                padding: 0,
                lineHeight: 1,
                cursor: 'pointer',
                opacity: 0.8,
                transition: 'opacity 0.2s',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.opacity = '1';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.opacity = '0.8';
              }}
            >
              ×
            </button>
          </span>
        ))}
        <input
          type="text"
          value={inputTag}
          onChange={(e) => {
            setInputTag(e.target.value);
            if (tagError) {
              setTagError(null);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              handleAddTag();
            }
          }}
          placeholder="输入标签后按回车添加..."
          style={{
            flex: 1,
            minWidth: '100px',
            border: 'none',
            outline: 'none',
            fontSize: '14px',
            background: 'transparent',
          }}
        />
        {inputTag.trim() && (
          <button
            type="button"
            onClick={handleAddTag}
            style={{
              padding: '2px 10px',
              borderRadius: 'var(--radius-sm, 6px)',
              border: '1px solid var(--border-color)',
              background: 'var(--bg-secondary)',
              color: 'var(--text-primary)',
              fontSize: '12px',
              cursor: 'pointer',
            }}
          >
            添加
          </button>
        )}
      </div>
      {tagError && (
        <div
          role="alert"
          style={{
            color: 'var(--danger-color, #ef4444)',
            fontSize: '12px',
            marginTop: '6px',
          }}
        >
          {tagError}
        </div>
      )}
    </div>
  );
};
