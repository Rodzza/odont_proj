// Perguntas da ficha de anamnese padrão (sim / não / não sei). As chaves são as mesmas do backend (schemas.SAUDE e schemas.OCLUSAO).

export const SAUDE: [string, string][] = [
  ['hepatite', 'Hepatite'],
  ['tuberculose', 'Tuberculose'],
  ['artrite', 'Artrite'],
  ['asma', 'Asma'],
  ['reumatismo', 'Reumatismo'],
  ['febre_reumatica', 'Febre reumática'],
  ['disturbio_pressao', 'Teve algum distúrbio da pressão arterial'],
  ['marcapasso', 'É portador de marcapasso'],
  ['protese_cardiaca', 'É portador de próteses cardíacas'],
  ['doenca_dermatologica', 'Teve alguma doença dermatológica'],
  ['sinusite', 'Sinusite'],
  ['anemia', 'Anemia'],
  ['epilepsia', 'Epilepsia (tontura, desmaios ou convulsões)'],
  ['ulcera_estomacal', 'Úlcera estomacal'],
  ['neoplasias', 'Neoplasias'],
  ['problemas_renais', 'Problemas renais'],
];

export const OCLUSAO: [string, string][] = [
  ['dentes_abalados', 'Sente os dentes abalados?'],
  ['dente_mudou_lugar', 'Algum dente mudou de lugar?'],
  ['espacos_novos', 'Tem espaços entre os dentes que antes não existiam?'],
  ['dor_rosto_manha', 'Sente dores no rosto pela manhã?'],
  ['dor_cabeca', 'Tem muita dor de cabeça?'],
  ['morde_objetos', 'Tem hábito de morder objetos?'],
  ['ruido_abrir_mastigar', 'Sente algum ruído quando abre a boca ou mastiga?'],
  ['dificuldade_abrir_boca', 'Tem dificuldade de abrir muito a boca?'],
  ['toque_prematuro', 'Sente algum dente tocar primeiro no outro quando fecha a boca?'],
];
