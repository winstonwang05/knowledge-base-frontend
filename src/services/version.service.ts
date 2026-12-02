import { http } from './request';
import { DocumentVersion } from '@/types';

export const versionService = {
  // 获取文档版本列表（兼容后端 IPage 分页结构与数组结构）
  getVersions: (documentId: string, current = 1, size = 50): Promise<DocumentVersion[]> => {
    return http
      .get<{ records?: DocumentVersion[] } | DocumentVersion[]>(`/document/documents/${documentId}/versions`, {
        params: { current, size },
      })
      .then((data) => {
        if (Array.isArray(data)) {
          return data;
        }
        return data?.records || [];
      });
  },

  // 获取版本详情（含完整正文）
  getVersion: (documentId: string, versionId: string) => {
    return http.get<DocumentVersion>(`/document/documents/${documentId}/versions/${versionId}`);
  },

  // 恢复到指定版本
  restoreVersion: (documentId: string, versionId: string, reason?: string) => {
    return http.post<DocumentVersion>(
      `/document/documents/${documentId}/versions/${versionId}/restore`,
      reason ? { reason } : {}
    );
  },

  // 比较两个版本
  compareVersions: (documentId: string, versionId1: string, versionId2: string) => {
    return http.get<{ old: DocumentVersion; new: DocumentVersion; diff: string }>(
      `/document/documents/${documentId}/versions/compare`,
      { params: { v1: versionId1, v2: versionId2 } }
    );
  },
};

export default versionService;
