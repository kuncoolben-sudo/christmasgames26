/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base URL of the game server, e.g. `https://reindeer-race.onrender.com`. */
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
