/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  test: {
    projects: [
      {
        extends: true,
        test: { name: 'site', environment: 'jsdom', include: ['src/**/*.test.{ts,tsx}'] },
      },
      {
        test: { name: 'sql', environment: 'node', include: ['supabase/tests/**/*.test.ts'], testTimeout: 30000 },
      },
    ],
  },
});
