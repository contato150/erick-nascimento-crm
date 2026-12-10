// Datas comemorativas brasileiras para o cronograma de conteúdo.
// Feriados nacionais, datas do comércio, datas do ramo (foto e vídeo) e
// campanhas do mês. Feriados móveis (Carnaval, Páscoa, Corpus Christi) são calculados.

export type TipoDataComemorativa = 'feriado' | 'comercial' | 'ramo' | 'campanha';

export interface DataComemorativa {
  /** AAAA-MM-DD. Nas campanhas, é o dia 1º do mês. */
  data: string;
  nome: string;
  tipo: TipoDataComemorativa;
  /** Ideia rápida de pauta para a data. */
  ideia: string;
}

export const ROTULO_TIPO_DATA: Record<TipoDataComemorativa, string> = {
  feriado: 'Feriado',
  comercial: 'Comércio',
  ramo: 'Foto e vídeo',
  campanha: 'Campanha do mês',
};

export const COR_TIPO_DATA: Record<TipoDataComemorativa, string> = {
  feriado: '#9E3B32',
  comercial: '#B8A27A',
  ramo: '#2C6A43',
  campanha: '#5C4632',
};

function chave(ano: number, mes: number, dia: number) {
  return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher). */
export function domingoDePascoa(ano: number) {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(ano, mes - 1, dia, 12);
}

function deslocar(base: Date, dias: number) {
  const d = new Date(base.getTime());
  d.setDate(d.getDate() + dias);
  return chave(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

/** N-ésimo dia da semana do mês (ex.: 2º domingo de maio). diaSemana: 0 = domingo. */
function enesimoDiaDaSemana(ano: number, mes: number, diaSemana: number, n: number) {
  const primeiro = new Date(ano, mes - 1, 1, 12).getDay();
  const dia = 1 + ((diaSemana - primeiro + 7) % 7) + (n - 1) * 7;
  return chave(ano, mes, dia);
}

const FIXAS: Array<[number, number, string, TipoDataComemorativa, string]> = [
  [1, 1, 'Confraternização Universal', 'feriado', 'Post de boas-vindas ao ano com os melhores momentos do ano anterior'],
  [1, 8, 'Dia do Fotógrafo', 'ramo', 'Bastidores do seu trabalho e por que você ama fotografar'],
  [2, 1, 'Dia do Publicitário', 'comercial', 'Parcerias com agências e marcas que você já atendeu'],
  [3, 8, 'Dia Internacional da Mulher', 'comercial', 'Homenagem às clientes e mulheres que inspiram seu trabalho'],
  [3, 15, 'Dia do Consumidor', 'comercial', 'Condição especial ou depoimento de cliente'],
  [4, 21, 'Tiradentes', 'feriado', 'Aviso de horário e dica de passeio para fotos no feriado'],
  [5, 1, 'Dia do Trabalho', 'feriado', 'Bastidores da equipe e da rotina de trabalho'],
  [6, 12, 'Dia dos Namorados', 'comercial', 'Ensaio de casal, vale-presente ou making of'],
  [6, 19, 'Dia do Cinema Brasileiro', 'ramo', 'Referências de cinema que inspiram seus vídeos'],
  [6, 24, 'São João', 'comercial', 'Clima junino, bastidores das festas e ensaios temáticos'],
  [6, 30, 'Dia Mundial das Redes Sociais', 'ramo', 'Agradeça a quem acompanha o perfil e mostre a evolução'],
  [7, 20, 'Dia do Amigo', 'comercial', 'Ensaio entre amigos ou marque quem você levaria'],
  [7, 26, 'Dia dos Avós', 'comercial', 'Fotos de família com várias gerações'],
  [8, 19, 'Dia Mundial da Fotografia', 'ramo', 'Sua foto favorita e a história por trás dela'],
  [9, 7, 'Independência do Brasil', 'feriado', 'Aviso de feriado e conteúdo leve sobre o Brasil'],
  [9, 15, 'Dia do Cliente', 'comercial', 'Depoimentos e agradecimento a quem confia no seu trabalho'],
  [10, 12, 'Dia das Crianças e N. Sra. Aparecida', 'feriado', 'Ensaio infantil e lembranças de infância'],
  [10, 15, 'Dia do Professor', 'comercial', 'Homenagem a quem te ensinou a fotografar ou filmar'],
  [10, 31, 'Halloween', 'comercial', 'Ensaio temático ou bastidores divertidos'],
  [11, 2, 'Finados', 'feriado', 'Aviso de feriado (tom respeitoso)'],
  [11, 5, 'Dia Nacional do Cinema', 'ramo', 'Seu processo de filmagem do roteiro à edição'],
  [11, 15, 'Proclamação da República', 'feriado', 'Aviso de feriado e agenda da semana'],
  [11, 20, 'Dia da Consciência Negra', 'feriado', 'Conteúdo de valorização e representatividade'],
  [12, 24, 'Véspera de Natal', 'comercial', 'Mensagem de fim de ano e agradecimento'],
  [12, 25, 'Natal', 'feriado', 'Ensaio de Natal em família ou mensagem especial'],
  [12, 31, 'Réveillon', 'comercial', 'Retrospectiva do ano em fotos e vídeos'],
];

const CAMPANHAS: Array<[number, string, string]> = [
  [1, 'Janeiro Branco', 'Saúde mental: rotina de autocuidado e equilíbrio no trabalho criativo'],
  [2, 'Fevereiro Roxo e Laranja', 'Conscientização sobre lúpus, Alzheimer e leucemia'],
  [3, 'Março Lilás', 'Prevenção do câncer de colo do útero'],
  [4, 'Abril Azul', 'Conscientização sobre o autismo'],
  [5, 'Maio Amarelo', 'Segurança no trânsito'],
  [6, 'Junho Vermelho', 'Incentivo à doação de sangue'],
  [7, 'Julho Amarelo', 'Prevenção das hepatites virais'],
  [8, 'Agosto Dourado', 'Incentivo à amamentação: ensaio de família e newborn'],
  [9, 'Setembro Amarelo', 'Prevenção ao suicídio e valorização da vida'],
  [10, 'Outubro Rosa', 'Prevenção do câncer de mama: ensaio solidário ou homenagem'],
  [11, 'Novembro Azul', 'Saúde do homem e prevenção do câncer de próstata'],
  [12, 'Dezembro Vermelho', 'Prevenção ao HIV/aids'],
  [12, 'Temporada de formaturas', 'Formaturas e colações: bastidores, pacotes e entregas'],
];

/** Todas as datas do ano, em ordem. */
export function datasComemorativasDoAno(ano: number): DataComemorativa[] {
  const pascoa = domingoDePascoa(ano);
  const lista: DataComemorativa[] = FIXAS.map(([mes, dia, nome, tipo, ideia]) => ({ data: chave(ano, mes, dia), nome, tipo, ideia }));
  lista.push(
    { data: deslocar(pascoa, -48), nome: 'Carnaval (segunda)', tipo: 'feriado', ideia: 'Bastidores e cobertura de blocos e festas' },
    { data: deslocar(pascoa, -47), nome: 'Carnaval', tipo: 'feriado', ideia: 'Fantasias, cores e cobertura do Carnaval' },
    { data: deslocar(pascoa, -46), nome: 'Quarta-feira de Cinzas', tipo: 'feriado', ideia: 'Retrospectiva do Carnaval em fotos' },
    { data: deslocar(pascoa, -2), nome: 'Sexta-feira Santa', tipo: 'feriado', ideia: 'Aviso de feriado e mensagem de Páscoa' },
    { data: deslocar(pascoa, 0), nome: 'Páscoa', tipo: 'comercial', ideia: 'Ensaio de família ou infantil com tema de Páscoa' },
    { data: deslocar(pascoa, 60), nome: 'Corpus Christi', tipo: 'feriado', ideia: 'Aviso de feriado e agenda de ensaios' },
    { data: enesimoDiaDaSemana(ano, 5, 0, 2), nome: 'Dia das Mães', tipo: 'comercial', ideia: 'Ensaio mãe e filhos, vale-presente ou homenagem' },
    { data: enesimoDiaDaSemana(ano, 8, 0, 2), nome: 'Dia dos Pais', tipo: 'comercial', ideia: 'Ensaio pai e filhos ou depoimento emocionante' },
  );
  const quintaGratidao = enesimoDiaDaSemana(ano, 11, 4, 4);
  const blackFriday = deslocar(new Date(`${quintaGratidao}T12:00:00`), 1);
  lista.push(
    { data: blackFriday, nome: 'Black Friday', tipo: 'comercial', ideia: 'Condição especial em pacotes e vale-presente' },
    { data: deslocar(new Date(`${blackFriday}T12:00:00`), 3), nome: 'Cyber Monday', tipo: 'comercial', ideia: 'Última chance da condição especial' },
  );
  return lista.sort((a, b) => a.data.localeCompare(b.data) || a.nome.localeCompare(b.nome));
}

/** Datas de um dia específico (sem as campanhas do mês). */
export function datasDoMes(ano: number, mes0: number): DataComemorativa[] {
  const prefixo = `${ano}-${String(mes0 + 1).padStart(2, '0')}`;
  return datasComemorativasDoAno(ano).filter((d) => d.data.startsWith(prefixo));
}

/** Campanhas que duram o mês inteiro (Outubro Rosa, Novembro Azul...). */
export function campanhasDoMes(ano: number, mes0: number): DataComemorativa[] {
  return CAMPANHAS.filter(([mes]) => mes === mes0 + 1).map(([mes, nome, ideia]) => ({ data: chave(ano, mes, 1), nome, tipo: 'campanha', ideia }));
}
