import { create } from 'zustand';
import { DocumentVersion } from '@/types';
import { versionService } from '@/services';

interface VersionState {
  versions: DocumentVersion[];
  currentVersion: DocumentVersion | null;
  isLoading: boolean;
  isLoadingDetail: boolean;
  isComparing: boolean;
  compareResult: { old: DocumentVersion; new: DocumentVersion; diff: string } | null;

  // Actions
  fetchVersions: (documentId: string) => Promise<void>;
  fetchVersion: (documentId: string, versionId: string) => Promise<DocumentVersion>;
  restoreVersion: (documentId: string, versionId: string, reason?: string) => Promise<DocumentVersion>;
  compareVersions: (documentId: string, versionId1: string, versionId2: string) => Promise<void>;
  reset: () => void;
}

export const useVersionStore = create<VersionState>((set, get) => ({
  versions: [],
  currentVersion: null,
  isLoading: false,
  isLoadingDetail: false,
  isComparing: false,
  compareResult: null,

  fetchVersions: async (documentId: string) => {
    set({ isLoading: true });
    try {
      const versions = await versionService.getVersions(documentId);
      set({ versions, isLoading: false });
    } catch (error) {
      set({ isLoading: false });
      throw error;
    }
  },

  fetchVersion: async (documentId: string, versionId: string) => {
    set({ isLoadingDetail: true, currentVersion: null });
    try {
      const version = await versionService.getVersion(documentId, versionId);
      set({ currentVersion: version, isLoadingDetail: false });
      return version;
    } catch (error) {
      set({ isLoadingDetail: false });
      throw error;
    }
  },

  restoreVersion: async (documentId: string, versionId: string, reason?: string) => {
    const restored = await versionService.restoreVersion(documentId, versionId, reason);
    await get().fetchVersions(documentId);
    return restored;
  },

  compareVersions: async (documentId: string, versionId1: string, versionId2: string) => {
    set({ isComparing: true, compareResult: null });
    try {
      const result = await versionService.compareVersions(documentId, versionId1, versionId2);
      set({ compareResult: result, isComparing: false });
    } catch (error) {
      set({ isComparing: false });
      throw error;
    }
  },

  reset: () => {
    set({
      versions: [],
      currentVersion: null,
      isLoading: false,
      isLoadingDetail: false,
      isComparing: false,
      compareResult: null,
    });
  },
}));
