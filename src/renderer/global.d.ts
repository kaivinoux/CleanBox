/// <reference types="vite/client" />
import type { CleanBoxApi } from "../main/preload.cjs";

declare global {
  interface Window {
    cleanbox: CleanBoxApi;
  }
}
export {};
