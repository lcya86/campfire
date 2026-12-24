/// <reference types="vite/client" />

declare module 'virtual:voice-clips' {
  export const VOICE_CLIPS: Record<string, string>;
  export default VOICE_CLIPS;
}

declare const __APP_VERSION__: string;
