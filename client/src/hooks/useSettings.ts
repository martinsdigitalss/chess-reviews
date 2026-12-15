import { useCallback, useEffect, useState } from 'react';
import { ANALYSIS_DEPTHS, DEFAULT_SETTINGS, type AppSettings } from '../types/chess';
import { BOARD_THEMES, PIECE_SETS } from '../constants/pieces';

const STORAGE_KEY = 'chess-review-settings-v1';

function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    const merged: AppSettings = { ...DEFAULT_SETTINGS, ...parsed };
    // Drop values that no longer exist (e.g. a removed piece set) so the UI never renders blank pieces.
    const validPieceSet =
      merged.pieceSet === 'default' ||
      merged.pieceSet === 'custom' ||
      PIECE_SETS.some((set) => set.id === merged.pieceSet);
    return {
      ...merged,
      pieceSet: validPieceSet ? merged.pieceSet : DEFAULT_SETTINGS.pieceSet,
      boardTheme: merged.boardTheme in BOARD_THEMES ? merged.boardTheme : DEFAULT_SETTINGS.boardTheme,
      analysisDepth: merged.analysisDepth in ANALYSIS_DEPTHS ? merged.analysisDepth : DEFAULT_SETTINGS.analysisDepth,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function useSettings() {
  const [settings, setSettings] = useState<AppSettings>(loadSettings);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      /* storage unavailable */
    }
  }, [settings]);

  const update = useCallback(<K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    setSettings((current) => ({ ...current, [key]: value }));
  }, []);

  const reset = useCallback(() => {
    setSettings(DEFAULT_SETTINGS);
  }, []);

  return { settings, update, reset };
}
