/** Acceso seguro a localStorage (también funciona en modo privado o file://). */

export const STORAGE_KEYS = {
  sound: 'llavero:sound',
  bestStreak: 'llavero:best-streak',
} as const;

const memory = new Map<string, string>();

function read(key: string): string | null {
  try {
    return globalThis.localStorage?.getItem(key) ?? memory.get(key) ?? null;
  } catch {
    return memory.get(key) ?? null;
  }
}

function write(key: string, value: string): void {
  memory.set(key, value);
  try {
    globalThis.localStorage?.setItem(key, value);
  } catch {
    // Sin persistencia disponible: alcanza con la copia en memoria.
  }
}

export const storage = {
  getBoolean(key: string, fallback: boolean): boolean {
    const value = read(key);
    return value === null ? fallback : value === '1';
  },

  setBoolean(key: string, value: boolean): void {
    write(key, value ? '1' : '0');
  },

  getNumber(key: string, fallback: number): number {
    const value = Number(read(key));
    return Number.isFinite(value) ? value : fallback;
  },

  setNumber(key: string, value: number): void {
    write(key, String(value));
  },
};
