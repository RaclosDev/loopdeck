/**
 * LoopDeck - Global Store (Zustand)
 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface Settings {
  showTimer: boolean;
  animationsEnabled: boolean;
  studyOrder: string;
  theme: 'dark' | 'light';
}

interface StoreState {
  deferredPrompt: BeforeInstallPromptEvent | null;
  setDeferredPrompt: (prompt: BeforeInstallPromptEvent | null) => void;

  settings: Settings;
  updateSettings: (newSettings: Partial<Settings>) => void;
}

const useStore = create<StoreState>()(
  persist(
    (set) => ({
      deferredPrompt: null,
      setDeferredPrompt: (prompt: BeforeInstallPromptEvent | null) =>
        set({ deferredPrompt: prompt }),

      settings: {
        showTimer: false,
        animationsEnabled: true,
        studyOrder: 'new_first',
        theme: 'light',
      },
      updateSettings: (newSettings: Partial<Settings>) =>
        set((s) => ({ settings: { ...s.settings, ...newSettings } })),
    }),
    {
      name: 'loopdeck-settings',
      partialize: (state) => ({ settings: state.settings }),
    },
  ),
);

export default useStore;
