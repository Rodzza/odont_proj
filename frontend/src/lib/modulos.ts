import { useEffect, useState } from 'react';
import { api } from './api';

/** Carrega os módulos liberados para a clínica (usado pela ficha para mostrar ou não a aba). */
export function useModulos(): string[] {
  const [mods, setMods] = useState<string[]>(['perio']);
  useEffect(() => {
    api<string[]>('/modulos').then(setMods).catch(() => setMods(['perio']));
  }, []);
  return mods;
}
