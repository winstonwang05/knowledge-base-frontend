import { create } from 'zustand';
import { DocumentCategory, CategoryTree } from '@/types';
import { categoryService, type CategoryCreateParams, type CategoryUpdateParams } from '@/services/category.service';

interface CategoryState {
  categories: DocumentCategory[];
  categoryTree: CategoryTree[];
  isLoading: boolean;

  // Actions
  fetchCategories: () => Promise<void>;
  fetchCategoryTree: () => Promise<void>;
  createCategory: (data: CategoryCreateParams) => Promise<DocumentCategory>;
  updateCategory: (id: string, data: CategoryUpdateParams) => Promise<void>;
  deleteCategory: (id: string) => Promise<void>;
  moveCategory: (categoryId: string, newParentId: string) => Promise<void>;
  reset: () => void;
}

export const useCategoryStore = create<CategoryState>((set) => ({
  categories: [],
  categoryTree: [],
  isLoading: false,

  fetchCategories: async () => {
    set({ isLoading: true });
    try {
      const categories = await categoryService.getCategories();
      set({ categories, isLoading: false });
    } catch (error) {
      set({ isLoading: false });
      throw error;
    }
  },

  fetchCategoryTree: async () => {
    set({ isLoading: true });
    try {
      const tree = await categoryService.getRootCategories();
      set({ categoryTree: tree, isLoading: false });
    } catch (error) {
      set({ isLoading: false });
      throw error;
    }
  },

  createCategory: async (data) => {
    const categoryId = await categoryService.createCategory(data);
    const category = await categoryService.getCategory(categoryId);
    set((state) => ({
      categories: [...state.categories, category],
    }));
    return category;
  },

  updateCategory: async (id: string, data: CategoryUpdateParams) => {
    // 后端更新接口只返回 Boolean，不回传分类对象；需要最新数据时由调用方重新拉取列表。
    await categoryService.updateCategory(id, data);
  },

  deleteCategory: async (id: string) => {
    await categoryService.deleteCategory(id);
    set((state) => ({
      categories: state.categories.filter((c) => c.id !== id),
    }));
  },

  // 后端只返回 Boolean，不返回移动后的分类；调用方自己负责刷新平铺列表和侧边栏树，
  // 才能区分「移动成功但刷新失败」。
  moveCategory: async (categoryId, newParentId) => {
    await categoryService.moveCategory(categoryId, newParentId);
  },

  reset: () => {
    set({
      categories: [],
      categoryTree: [],
    });
  },
}));
