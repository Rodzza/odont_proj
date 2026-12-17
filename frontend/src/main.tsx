import '@fontsource/instrument-sans/400.css';
import '@fontsource/instrument-sans/500.css';
import '@fontsource/instrument-sans/600.css';
import '@fontsource/instrument-sans/700.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { ProtecaoTela } from './components/ProtecaoTela';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ProtecaoTela inteira>
      <App />
    </ProtecaoTela>
  </StrictMode>,
);

// Tira a animação de carregamento do index.html (a tela seguinte já está desenhada por baixo).
const splash = document.getElementById('splash');
if (splash) {
  splash.classList.add('saindo');
  window.setTimeout(() => splash.remove(), 500);
}
