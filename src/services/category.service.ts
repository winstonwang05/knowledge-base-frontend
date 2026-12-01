import { http } from './request';
import { DocumentCategory, CategoryTree, PageParams } from '@/types';

export interface CategoryCreateParams {
  name: string;
  description?: string;
  icon?: string;
  parentId?: string;
  sortOrder?: number;
}

// 与后端 CategoryDTO 对齐：排序字段名是 sortOrder，id 也在请求体里。
export interface CategoryUpdateParams {
  name?: string;
  description?: string;
  icon?: string;
  parentId?: string;
  sortOrder?: number;
}

export const categoryService = {
  // 获取分类列表（平铺）
  getCategories: () => {
    return http.get<DocumentCategory[]>('/document/categories');
  },

  // 获取分类树
  getCategoryTree: () => {
    return http.get<CategoryTree[]>('/document/categories/tree');
  },

  // 获取一级分类（rootOnly，用于侧边栏）
  getRootCategories: () => {
    return http.get<CategoryTree[]>('/document/categories/children/0');
  },

  // 获取分类详情
  getCategory: (id: string) => {
    return http.get<DocumentCategory>(`/document/categories/${id}`);
  },

  // 创建分类，后端返回新分类 ID（Long 序列化为字符串）
  createCategory: (data: CategoryCreateParams) => {
    return http.post<string>('/document/categories', data);
  },

  // 更新分类：后端 @PutMapping 挂在 /categories 上、无路径变量，id 必须放进请求体（CategoryDTO.id），返回是否成功
  updateCategory: (id: string, data: CategoryUpdateParams) => {
    return http.put<boolean>('/document/categories', { ...data, id });
  },

  // 删除分类
  deleteCategory: (id: string) => {
    return http.delete(`/document/categories/${id}`);
  },

  // 移动分类：后端是 @PutMapping("/{categoryId}/move")，id 走路径、newParentId 是必填 query 参数，
  // 后端只改 parent_id（0 表示顶级），返回是否成功。
  moveCategory: (categoryId: string, newParentId: string) => {
    return http.put<boolean>(`/document/categories/${categoryId}/move`, undefined, { params: { newParentId } });
  },

  // 批量删除分类
  batchDeleteCategories: (ids: string[]) => {
    return http.delete('/document/categories/batch', { data: { ids } });
  },

  // 获取分类下的文档
  getCategoryDocuments: (categoryId: string, params?: PageParams) => {
    return http.get(`/document/categories/${categoryId}/documents`, { params });
  },

  // 获取分类统计
  getCategoryStats: () => {
    return http.get<Array<{
      categoryId: string;
      categoryName: string;
      documentCount: number;
      viewCount: number;
    }>>('/document/categories/stats');
  },

  // 搜索分类
  searchCategories: (keyword: string) => {
    return http.get<DocumentCategory[]>('/document/categories/search', { params: { keyword } });
  },
};

export default categoryService;
