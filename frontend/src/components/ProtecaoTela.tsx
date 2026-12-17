import { Component, type ErrorInfo, type ReactNode } from 'react';

/**
 * Se uma tela quebrar (erro no desenho do React), mostra um aviso no lugar dela em vez de deixar
 * o sistema inteiro em branco. O menu continua funcionando; "Tentar de novo" redesenha a tela.
 * `chave` muda quando a pessoa troca de tela: o aviso some sozinho.
 */
export class ProtecaoTela extends Component<{ children: ReactNode; chave?: string; inteira?: boolean }, { erro: boolean }> {
  state = { erro: false };

  static getDerivedStateFromError() {
    return { erro: true };
  }

  componentDidCatch(erro: Error, info: ErrorInfo) {
    // Só no console do navegador: nada do erro (que pode ter dado do paciente) vai para fora.
    console.error('Tela com erro:', erro, info.componentStack);
  }

  componentDidUpdate(anterior: { chave?: string }) {
    if (this.state.erro && anterior.chave !== this.props.chave) this.setState({ erro: false });
  }

  render() {
    if (!this.state.erro) return this.props.children;
    return (
      <div className={`vazio protecao-tela${this.props.inteira ? ' protecao-tela--inteira' : ''}`} role="alert">
        <p>
          <b>Esta tela teve um problema e não abriu.</b>
        </p>
        <p className="muted">Seus dados estão salvos. Tente de novo; se continuar, recarregue a página.</p>
        <div className="acoes protecao-acoes">
          <button type="button" className="botao" onClick={() => this.setState({ erro: false })}>
            Tentar de novo
          </button>
          <button type="button" className="botao secundario" onClick={() => window.location.reload()}>
            Recarregar a página
          </button>
        </div>
      </div>
    );
  }
}
