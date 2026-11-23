/**
 * @file useSettings.js
 * @description Hook لجلب إعدادات النظام (Settings) مع cache بسيط.
 *
 * ✅ v10.24: جديد — لأن Dashboard/InvoiceDetail كانا يستخدمان useSettings (مفقود).
 */

import { useEffect, useState, useCallback } from 'react';
import * as settingsAPI from '../api/settingsAPI.js';

let cachedSettings = null;
let cacheTime = 0;
const CACHE_TTL_MS = 60 * 1000; // دقيقة

export function useSettings({ autoFetch = true } = {}) {
  const [settings, setSettings] = useState(cachedSettings);
  const [loading, setLoading] = useState(!cachedSettings);
  const [error, setError] = useState(null);

  const fetchSettings = useCallback(async (force = false) => {
    const now = Date.now();
    if (!force && cachedSettings && now - cacheTime < CACHE_TTL_MS) {
      setSettings(cachedSettings);
      setLoading(false);
      return cachedSettings;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await settingsAPI.getSettings();
      cachedSettings = data;
      cacheTime = Date.now();
      setSettings(data);
      return data;
    } catch (err) {
      const msg = err?.error?.message || err?.message || 'فشل تحميل الإعدادات.';
      setError(msg);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (autoFetch) fetchSettings();
  }, [autoFetch, fetchSettings]);

  return {
    settings,
    loading,
    error,
    refetch: () => fetchSettings(true),
    company: settings?.company || null,
  };
}

export default useSettings;