import { describe, expect, it } from 'vitest';
import { parseDocumentTags, validateDocumentTagInput } from '@/utils/document-tags';

describe('文档标签解析', () => {
  it('去除首尾空格、空项和重复项', () => {
    expect(parseDocumentTags(' Java, Spring Boot,,Java,后端 ')).toEqual(['Java', 'Spring Boot', '后端']);
  });

  it('兼容空值和数组返回值', () => {
    expect(parseDocumentTags(null)).toEqual([]);
    expect(parseDocumentTags([' Java ', '', 'Java', '后端'])).toEqual(['Java', '后端']);
  });

  it('拒绝会破坏逗号分隔存储格式的标签', () => {
    expect(validateDocumentTagInput('Java,Spring')).toBe('标签不能包含逗号');
    expect(validateDocumentTagInput('Java，Spring')).toBe('标签不能包含逗号');
    expect(validateDocumentTagInput('Spring Boot')).toBeNull();
  });
});
