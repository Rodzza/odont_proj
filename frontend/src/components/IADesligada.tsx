/** Aviso para quem usa o sistema: sem termos técnicos (quem liga a IA é o DentFlow, não o consultório). */
export function IADesligada({ oque = 'A IA' }: { oque?: string }) {
  return (
    <div className="aviso ia-desligada" role="status">
      <p>
        <b>{oque} ainda não está ligada.</b>
      </p>
      <p className="pequeno">Assim que for ligada, esta tela passa a funcionar sozinha. Se precisar dela agora, fale com o suporte do DentFlow.</p>
    </div>
  );
}
