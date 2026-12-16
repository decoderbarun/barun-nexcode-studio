/// <reference types="vite/client" />
import type { IdeBridge } from '@shared/types';

declare global {
  interface Window {
    ideBridge?: IdeBridge;
  }
}

export {};
