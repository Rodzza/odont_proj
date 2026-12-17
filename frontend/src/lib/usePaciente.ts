import { useEffect, useState } from 'react';
import { api, type Paciente } from './api';

/** Dados do paciente para quem assina (nome, responsável) e para o cabeçalho da impressão. */
export function usePaciente(id: number): Paciente | null {
  const [p, setP] = useState<Paciente | null>(null);
  useEffect(() => {
    let ativo = true;
    api<Paciente>(`/pacientes/${id}`)
      .then((x) => ativo && setP(x))
      .catch(() => undefined);
    return () => {
      ativo = false;
    };
  }, [id]);
  return p;
}
