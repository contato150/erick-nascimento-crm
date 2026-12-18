'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import {
  Bell,
  BriefcaseBusiness,
  Camera,
  Check,
  ChevronRight,
  CircleDollarSign,
  ImagePlus,
  LockKeyhole,
  Mail,
  MapPin,
  Plus,
  Receipt,
  ShieldCheck,
  Trash2,
  UserRound,
  UsersRound,
  X,
} from 'lucide-react';
import Image from 'next/image';
import { createClient } from '@/lib/supabase/client';
import SegurancaConta from '@/components/integracoes/SegurancaConta';
import DadosFiscaisModal from '@/components/DadosFiscaisModal';
import LixeiraView from '@/components/LixeiraView';
import { obterDadosFiscais, type DadosFiscais } from '@/lib/dados-fiscais';
import {
  CONFIGURACOES_USUARIO_PADRAO,
  PREFERENCIAS_AVISOS_PADRAO,
  adicionarMembroEquipe,
  atualizarMembroEquipe,
  listarEquipe,
  removerMembroEquipe,
  salvarComoVoceTrabalha,
  salvarConfiguracoesDinheiro,
  salvarPerfilUsuario,
  salvarPreferenciasAvisos,
  type CampoPersonalizadoCliente,
  type ComoVoceTrabalhaInput,
  type ConfiguracoesDinheiroInput,
  type ConfiguracoesProdutora,
  type ConfiguracoesUsuario,
  type EquipeMembroCRM,
  type FuncaoEquipe,
  type ModalidadeTrabalho,
  type PermissaoEquipe,
  type PerfilUsuarioInput,
  type PreferenciasAvisos,
  type TagCliente,
  type TipoTrabalhoConfigurado,
} from '@/lib/crm-service';

type AbaConfiguracoes = 'geral' | 'equipe';
type SecaoConfiguracao = 'perfil' | 'dinheiro' | 'trabalho' | 'avisos' | 'seguranca' | 'fiscal';
type ConfiguracoesCompleta = ConfiguracoesUsuario & ConfiguracoesProdutora & {
  meta_mensal?: number;
  nome_estudio?: string;
};
type EquipeDraft = {
  nome: string;
  email: string;
  funcao: FuncaoEquipe;
  permissoes: PermissaoEquipe[];
  ativo: boolean;
};

const INPUT = 'min-h-11 w-full rounded-xl border border-linha bg-fundo px-3 text-base text-texto outline-none transition placeholder:text-texto-suave focus:border-primaria sm:text-sm';
const CORES = ['#0D351D', '#2C6A43', '#6B6B3A', '#8C7A55', '#B8A27A', '#5C4632', '#5E6E64', '#7F7A6F'];
const FUNCOES: FuncaoEquipe[] = ['Fotógrafo', 'Filmmaker', 'Editor', 'Assistente', 'Comercial / Atendimento', 'Administrador'];
const PERMISSOES: { id: PermissaoEquipe; nome: string }[] = [
  { id: 'inicio', nome: 'Início' },
  { id: 'agenda', nome: 'Agenda' },
  { id: 'contratos', nome: 'Contratos' },
  { id: 'financeiro', nome: 'Financeiro' },
  { id: 'vendas', nome: 'Vendas' },
  { id: 'producao', nome: 'Produção' },
  { id: 'configuracoes', nome: 'Configurações' },
];
const ORIGENS_PADRAO = CONFIGURACOES_USUARIO_PADRAO.origens_orcamento;
const MODALIDADES: { id: ModalidadeTrabalho; nome: string; tag: string }[] = [
  { id: 'fotografia', nome: 'Apenas Fotografia', tag: 'Foto' },
  { id: 'audiovisual', nome: 'Audiovisual / Vídeo', tag: 'Vídeo' },
  { id: 'foto_video', nome: 'Foto + Vídeo', tag: 'Foto + Vídeo' },
];
const FUSOS = [
  ['America/Sao_Paulo', 'Brasília (São Paulo)'],
  ['America/Manaus', 'Manaus'],
  ['America/Fortaleza', 'Fortaleza'],
  ['America/Belem', 'Belém'],
  ['America/Recife', 'Recife'],
  ['America/Cuiaba', 'Cuiabá'],
  ['America/Campo_Grande', 'Campo Grande'],
  ['America/Rio_Branco', 'Rio Branco'],
  ['America/Noronha', 'Fernando de Noronha'],
] as const;
const CARDS: {
  id: SecaoConfiguracao;
  titulo: string;
  descricao: string;
  icon: typeof UserRound;
  cor: string;
}[] = [
  { id: 'perfil', titulo: 'Meu Perfil', descricao: 'Sua foto, seus dados, a empresa e onde te acham', icon: UserRound, cor: 'text-texto-suave bg-destaque/30' },
  { id: 'dinheiro', titulo: 'Dinheiro', descricao: 'Moeda, metas comerciais e categorias de despesa', icon: CircleDollarSign, cor: 'text-sucesso bg-superficie-suave' },
  { id: 'trabalho', titulo: 'Como você trabalha', descricao: 'Tipos de trabalho, origens, campos, tags e contratos', icon: BriefcaseBusiness, cor: 'text-texto-suave bg-destaque/30' },
  { id: 'avisos', titulo: 'Avisos', descricao: 'O que o sistema avisa para você e para o seu cliente', icon: Bell, cor: 'text-aviso bg-superficie border border-aviso/40' },
  { id: 'fiscal', titulo: 'Dados fiscais', descricao: 'MEI, Simples Nacional ou contador: define como você emite notas', icon: Receipt, cor: 'text-sucesso bg-superficie-suave' },
  { id: 'seguranca', titulo: 'Alterar senha', descricao: 'Troque a senha de acesso ao CRM', icon: LockKeyhole, cor: 'text-alerta bg-superficie border-alerta/40 border' },
];
const TITULOS_MODAL: Record<SecaoConfiguracao, { titulo: string; descricao: string }> = {
  perfil: { titulo: 'Meu Perfil', descricao: 'Seus dados aparecem automaticamente nos próximos documentos.' },
  dinheiro: { titulo: 'Dinheiro', descricao: 'Organize metas e despesas para acompanhar seu negócio.' },
  trabalho: { titulo: 'Como você trabalha', descricao: 'Personalize os serviços, origens e informações do cliente.' },
  avisos: { titulo: 'Avisos', descricao: 'Escolha quais avisos o sistema deve preparar para você e seus clientes.' },
  seguranca: { titulo: 'Alterar senha', descricao: 'Atualize sua senha de acesso com segurança.' },
  fiscal: { titulo: 'Dados fiscais', descricao: 'Como você emite suas notas fiscais.' },
};
const PERFIL_VAZIO = CONFIGURACOES_USUARIO_PADRAO;

function gerarId() {
  return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function textoDoErro(error: unknown) {
  return error instanceof Error ? error.message : 'Ocorreu um erro inesperado. Tente novamente.';
}

function Campo({ label, children, dica }: { label: string; children: ReactNode; dica?: string }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1.5 block text-xs font-semibold text-texto">{label}</span>
      {children}
      {dica && <span className="mt-1 block text-xs leading-relaxed text-texto-suave">{dica}</span>}
    </label>
  );
}

function BotaoSalvar({ salvando, texto = 'Salvar alterações' }: { salvando: boolean; texto?: string }) {
  return (
    <button type="submit" disabled={salvando} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-primaria px-2 text-sm font-bold sm:px-4 text-texto-sobre-primaria hover:bg-primaria/90 disabled:cursor-wait disabled:opacity-60">
      {salvando ? 'Salvando...' : <><Check className="h-4 w-4" />{texto}</>}
    </button>
  );
}

function ModalConfiguracao({
  titulo,
  descricao,
  onClose,
  onSubmit,
  salvando,
  children,
  submitText,
}: {
  titulo: string;
  descricao: string;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  salvando: boolean;
  children: ReactNode;
  submitText?: string;
}) {
  useEffect(() => {
    const fecharComEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', fecharComEsc);
    return () => window.removeEventListener('keydown', fecharComEsc);
  }, [onClose]);

  return (
    <div
      role="presentation"
      className="fixed inset-0 z-[70] flex items-end justify-center bg-preto/60 p-0 sm:items-center sm:p-4"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-configuracao-titulo"
        onSubmit={onSubmit}
        className="flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-linha bg-superficie shadow-cartao sm:max-w-3xl sm:rounded-3xl"
      >
        <header className="flex shrink-0 items-center gap-3 border-b border-linha px-5 py-4 sm:px-6">
          <div className="min-w-0 flex-1">
            <h2 id="modal-configuracao-titulo" className="text-lg font-bold text-texto">{titulo}</h2>
            <p className="mt-1 text-xs text-texto-suave">{descricao}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-texto-suave hover:bg-superficie-suave hover:text-texto">
            <X className="h-5 w-5" />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5 sm:p-6">{children}</div>
        <footer className="flex shrink-0 gap-3 border-t border-linha bg-superficie px-5 py-4 sm:px-6">
          <button type="button" onClick={onClose} className="min-h-11 flex-1 rounded-xl border border-linha px-4 text-sm font-semibold text-texto hover:bg-superficie-suave">Cancelar</button>
          <BotaoSalvar salvando={salvando} texto={submitText} />
        </footer>
      </form>
    </div>
  );
}

function redimensionarImagem(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const imagem = new window.Image();
    imagem.onload = () => {
      URL.revokeObjectURL(url);
      const escala = Math.min(1, 300 / Math.max(imagem.naturalWidth, imagem.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(imagem.naturalWidth * escala));
      canvas.height = Math.max(1, Math.round(imagem.naturalHeight * escala));
      const contexto = canvas.getContext('2d');
      if (!contexto) {
        reject(new Error('Não foi possível processar esta imagem no navegador.'));
        return;
      }
      contexto.drawImage(imagem, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', 0.78));
    };
    imagem.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Não foi possível abrir o arquivo de imagem selecionado.'));
    };
    imagem.src = url;
  });
}

function numeroOuZero(value: string) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

export default function ConfiguracoesView({
  config,
  abaInicial = 'geral',
  onDadosAtualizados,
  onNotificar,
  googleConectado = false,
  onDesconectarGoogle,
}: {
  config: ConfiguracoesCompleta;
  abaInicial?: AbaConfiguracoes;
  googleConectado?: boolean;
  onDesconectarGoogle?: () => Promise<void>;
  onDadosAtualizados: () => Promise<void>;
  onNotificar: (mensagem: string, erro?: boolean) => void;
}) {
  const [aba, setAba] = useState<AbaConfiguracoes>(abaInicial);
  const [secao, setSecao] = useState<SecaoConfiguracao | null>(null);
  const [fiscalAberto, setFiscalAberto] = useState(false);
  const [dadosFiscais, setDadosFiscais] = useState<DadosFiscais | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [perfil, setPerfil] = useState<PerfilUsuarioInput>(() => ({
    ...PERFIL_VAZIO,
    ...config,
    nome_produtora: config.nome_produtora || config.nome_estudio || '',
    documento_produtora: config.documento_produtora || '',
    avatar_url: config.avatar_url || '',
    capa_url: config.capa_url || '',
    instagram_produtora: config.instagram_produtora || '',
    site_produtora: config.site_produtora || '',
    portfolio_produtora: config.portfolio_produtora || '',
  }));
  const [dinheiro, setDinheiro] = useState<ConfiguracoesDinheiroInput>(() => ({
    moeda: config.moeda || 'BRL',
    meta_contratos_mes: config.meta_contratos_mes ?? CONFIGURACOES_USUARIO_PADRAO.meta_contratos_mes,
    meta_orcamentos_mes: config.meta_orcamentos_mes ?? CONFIGURACOES_USUARIO_PADRAO.meta_orcamentos_mes,
    meta_taxa_conversao: config.meta_taxa_conversao ?? CONFIGURACOES_USUARIO_PADRAO.meta_taxa_conversao,
    meta_ticket_medio: config.meta_ticket_medio ?? CONFIGURACOES_USUARIO_PADRAO.meta_ticket_medio,
    categorias_despesa: config.categorias_despesa?.length ? config.categorias_despesa : [...CONFIGURACOES_USUARIO_PADRAO.categorias_despesa],
    sincronizar_meta_mensal: false,
  }));
  const [trabalho, setTrabalho] = useState<ComoVoceTrabalhaInput>(() => ({
    tipos_trabalho: config.tipos_trabalho || [],
    origens_orcamento: config.origens_orcamento?.length ? config.origens_orcamento : [...ORIGENS_PADRAO],
    campos_personalizados_cliente: config.campos_personalizados_cliente || [],
    tags_clientes: config.tags_clientes || [],
    modo_exibicao_contrato: config.modo_exibicao_contrato || 'titulo_agendamento',
  }));
  const [avisos, setAvisos] = useState<PreferenciasAvisos>(() => ({
    produtora: { ...PREFERENCIAS_AVISOS_PADRAO.produtora, ...(config.preferencias_avisos?.produtora || {}) },
    cliente: { ...PREFERENCIAS_AVISOS_PADRAO.cliente, ...(config.preferencias_avisos?.cliente || {}) },
  }));
  const [equipe, setEquipe] = useState<EquipeMembroCRM[]>([]);
  const [carregandoEquipe, setCarregandoEquipe] = useState(abaInicial === 'equipe');
  const [modalEquipe, setModalEquipe] = useState(false);
  const [membroEditando, setMembroEditando] = useState<EquipeMembroCRM | null>(null);
  const [membroDraft, setMembroDraft] = useState<EquipeDraft>({
    nome: '',
    email: '',
    funcao: 'Fotógrafo',
    permissoes: ['agenda'],
    ativo: true,
  });
  const [funcoesAbertas, setFuncoesAbertas] = useState(false);
  const [remocaoConfirmada, setRemocaoConfirmada] = useState<string | null>(null);
  const [accountEmail, setAccountEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [confirmacaoSenha, setConfirmacaoSenha] = useState('');
  const [cepStatus, setCepStatus] = useState('');
  const [erroImagem, setErroImagem] = useState('');

  useEffect(() => {
    if (aba !== 'equipe') return;
    let ativo = true;
    void listarEquipe()
      .then((membros) => { if (ativo) setEquipe(membros); })
      .catch((error: unknown) => { if (ativo) onNotificar(textoDoErro(error), true); })
      .finally(() => { if (ativo) setCarregandoEquipe(false); });
    return () => { ativo = false; };
  }, [aba, onNotificar]);

  const moedaFormatada = useMemo(() => new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: dinheiro.moeda,
    maximumFractionDigits: 0,
  }), [dinheiro.moeda]);
  const faturamentoProjetado = dinheiro.meta_contratos_mes * dinheiro.meta_ticket_medio;

  const abrirSecao = (id: SecaoConfiguracao) => {
    if (id === 'fiscal') {
      void obterDadosFiscais().then((d) => { setDadosFiscais(d); setFiscalAberto(true); });
      return;
    }
    setErroImagem('');
    if (id === 'perfil') {
      setPerfil({
        ...PERFIL_VAZIO,
        ...config,
        nome_produtora: config.nome_produtora || config.nome_estudio || '',
        documento_produtora: config.documento_produtora || '',
        avatar_url: config.avatar_url || '',
        capa_url: config.capa_url || '',
        instagram_produtora: config.instagram_produtora || '',
        site_produtora: config.site_produtora || '',
        portfolio_produtora: config.portfolio_produtora || '',
      });
    }
    if (id === 'dinheiro') {
      setDinheiro({
        moeda: config.moeda || 'BRL',
        meta_contratos_mes: config.meta_contratos_mes ?? CONFIGURACOES_USUARIO_PADRAO.meta_contratos_mes,
        meta_orcamentos_mes: config.meta_orcamentos_mes ?? CONFIGURACOES_USUARIO_PADRAO.meta_orcamentos_mes,
        meta_taxa_conversao: config.meta_taxa_conversao ?? CONFIGURACOES_USUARIO_PADRAO.meta_taxa_conversao,
        meta_ticket_medio: config.meta_ticket_medio ?? CONFIGURACOES_USUARIO_PADRAO.meta_ticket_medio,
        categorias_despesa: config.categorias_despesa?.length ? [...config.categorias_despesa] : [...CONFIGURACOES_USUARIO_PADRAO.categorias_despesa],
        sincronizar_meta_mensal: false,
      });
    }
    if (id === 'trabalho') {
      setTrabalho({
        tipos_trabalho: config.tipos_trabalho || [],
        origens_orcamento: config.origens_orcamento?.length ? [...config.origens_orcamento] : [...ORIGENS_PADRAO],
        campos_personalizados_cliente: config.campos_personalizados_cliente || [],
        tags_clientes: config.tags_clientes || [],
        modo_exibicao_contrato: config.modo_exibicao_contrato || 'titulo_agendamento',
      });
    }
    if (id === 'avisos') {
      setAvisos({
        produtora: { ...PREFERENCIAS_AVISOS_PADRAO.produtora, ...(config.preferencias_avisos?.produtora || {}) },
        cliente: { ...PREFERENCIAS_AVISOS_PADRAO.cliente, ...(config.preferencias_avisos?.cliente || {}) },
      });
    }
    if (id === 'seguranca') {
      setSenha('');
      setConfirmacaoSenha('');
      void createClient().auth.getUser().then(({ data, error }) => {
        if (error) onNotificar(error.message, true);
        else setAccountEmail(data.user?.email || '');
      }).catch((error: unknown) => onNotificar(textoDoErro(error), true));
    }
    setSecao(id);
  };

  const fecharSecao = useCallback(() => setSecao(null), []);

  async function salvarSecao(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!secao) return;
    setSalvando(true);
    try {
      if (secao === 'perfil') await salvarPerfilUsuario(perfil);
      if (secao === 'dinheiro') await salvarConfiguracoesDinheiro(dinheiro);
      if (secao === 'trabalho') await salvarComoVoceTrabalha(trabalho);
      if (secao === 'avisos') await salvarPreferenciasAvisos(avisos);
      if (secao === 'seguranca') {
        if (senha.length < 6) throw new Error('A senha precisa ter pelo menos 6 caracteres.');
        if (senha !== confirmacaoSenha) throw new Error('A confirmação de senha não corresponde.');
        const { error } = await createClient().auth.updateUser({ password: senha });
        if (error) throw new Error(error.message);
      }
      setSecao(null);
      onNotificar(secao === 'seguranca' ? 'Senha atualizada com sucesso.' : 'Configurações salvas com sucesso.');
      await onDadosAtualizados();
    } catch (error) {
      onNotificar(textoDoErro(error), true);
    } finally {
      setSalvando(false);
    }
  }

  async function consultarCep() {
    const cep = perfil.cep_produtora.replace(/\D/g, '');
    if (cep.length !== 8) {
      setCepStatus(cep ? 'Digite um CEP com 8 números.' : '');
      return;
    }
    setCepStatus('Buscando endereço...');
    try {
      const response = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
      if (!response.ok) throw new Error('A busca de CEP está indisponível. Preencha o endereço manualmente.');
      const resultado = await response.json() as { erro?: boolean; logradouro?: string; localidade?: string; uf?: string };
      if (resultado.erro) throw new Error('CEP não encontrado. Confira o número e tente novamente.');
      setPerfil((atual) => ({
        ...atual,
        logradouro_produtora: resultado.logradouro || atual.logradouro_produtora,
        cidade_produtora: resultado.localidade || atual.cidade_produtora,
        estado_produtora: resultado.uf || atual.estado_produtora,
      }));
      setCepStatus('Endereço preenchido pelo ViaCEP.');
    } catch (error) {
      setCepStatus(textoDoErro(error));
    }
  }

  async function atualizarImagem(file: File | undefined, campo: 'avatar_url' | 'capa_url') {
    if (!file) return;
    setErroImagem('');
    if (!file.type.startsWith('image/')) {
      setErroImagem('Selecione um arquivo de imagem.');
      return;
    }
    try {
      const dataUrl = await redimensionarImagem(file);
      setPerfil((atual) => ({ ...atual, [campo]: dataUrl }));
    } catch (error) {
      setErroImagem(textoDoErro(error));
    }
  }

  function abrirMembro(membro?: EquipeMembroCRM) {
    setMembroEditando(membro || null);
    setMembroDraft(membro ? {
      nome: membro.nome,
      email: membro.email,
      funcao: membro.funcao,
      permissoes: [...membro.permissoes],
      ativo: membro.ativo,
    } : { nome: '', email: '', funcao: 'Fotógrafo', permissoes: ['agenda'], ativo: true });
    setModalEquipe(true);
  }

  async function salvarMembro(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSalvando(true);
    try {
      const membro = membroEditando
        ? await atualizarMembroEquipe(membroEditando.id, membroDraft)
        : await adicionarMembroEquipe(membroDraft);
      setEquipe((atuais) => membroEditando
        ? atuais.map((item) => item.id === membro.id ? membro : item)
        : [...atuais, membro]);
      setModalEquipe(false);
      setMembroEditando(null);
      onNotificar('Cadastro da equipe salvo. Este registro não cria acesso ao CRM nem envia e-mail de convite.');
    } catch (error) {
      onNotificar(textoDoErro(error), true);
    } finally {
      setSalvando(false);
    }
  }

  async function excluirMembro(membro: EquipeMembroCRM) {
    setSalvando(true);
    try {
      await removerMembroEquipe(membro.id);
      setEquipe((atuais) => atuais.filter((item) => item.id !== membro.id));
      setRemocaoConfirmada(null);
      onNotificar('Membro removido da lista da equipe.');
    } catch (error) {
      onNotificar(textoDoErro(error), true);
    } finally {
      setSalvando(false);
    }
  }

  function mudarAviso(grupo: keyof PreferenciasAvisos, chave: string, valor: boolean) {
    setAvisos((atual) => ({
      ...atual,
      [grupo]: { ...atual[grupo], [chave]: valor },
    }));
  }

  const mensagemProdutora: { chave: keyof PreferenciasAvisos['produtora']; label: string }[] = [
    { chave: 'novo_lead', label: 'Novo lead / orçamento recebido' },
    { chave: 'contrato_assinado', label: 'Cliente assinou contrato digital' },
    { chave: 'pagamento_confirmado', label: 'Sinal / pagamento confirmado' },
    { chave: 'parcela_vencendo', label: 'Parcela vencendo ou em atraso' },
    { chave: 'lembrete_agenda', label: 'Lembrete de trabalho na agenda (24h antes)' },
  ];
  const mensagemCliente: { chave: keyof PreferenciasAvisos['cliente']; label: string }[] = [
    { chave: 'link_contrato_assinatura', label: 'Envio do link de contrato e confirmação de assinatura' },
    { chave: 'lembrete_assinatura', label: 'Lembrete de assinatura pendente' },
    { chave: 'confirmacao_data_sinal', label: 'Confirmação de data após pagamento do sinal' },
    { chave: 'lembrete_pre_evento', label: 'Lembrete pré-evento (48h antes do trabalho)' },
    { chave: 'lembrete_vencimento', label: 'Lembrete amigável de vencimento de parcela' },
  ];

  return (
    <section className="space-y-6">
      {fiscalAberto && <DadosFiscaisModal inicial={dadosFiscais} onFechar={() => setFiscalAberto(false)} onSalvo={() => { setFiscalAberto(false); onNotificar('Dados fiscais salvos.'); }} onErro={(m) => onNotificar(m, true)} />}
      <header className="rounded-3xl border border-linha bg-superficie p-5 sm:p-7">
        <p className="text-xs font-bold uppercase tracking-[0.02em] text-sucesso">Personalize sua conta</p>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-texto sm:text-3xl">Configurações</h1>
            <p className="mt-2 text-sm text-texto-suave">Personalize sua conta e preferências do sistema.</p>
          </div>
          <div role="tablist" aria-label="Seções de configurações" className="inline-flex rounded-xl border border-linha bg-fundo p-1">
            {(['geral', 'equipe'] as const).map((item) => (
              <button key={item} type="button" role="tab" aria-selected={aba === item} onClick={() => { if (item === 'equipe' && aba !== 'equipe') setCarregandoEquipe(true); setAba(item); }} className={`min-h-10 rounded-lg px-4 text-sm font-semibold transition-colors ${aba === item ? 'bg-primaria text-texto-sobre-primaria' : 'text-texto-suave hover:text-texto'}`}>
                {item === 'geral' ? 'Geral' : 'Equipe'}
              </button>
            ))}
          </div>
        </div>
      </header>

      {aba === 'geral' ? (
        <div className="space-y-6">
        <div className="grid gap-3 md:grid-cols-2">
          {CARDS.map(({ id, titulo, descricao, icon: Icon, cor }) => (
            <button key={id} type="button" onClick={() => abrirSecao(id)} className="group flex min-h-24 items-center gap-4 rounded-2xl border border-linha bg-superficie p-4 text-left transition hover:border-linha-forte hover:bg-superficie-suave sm:p-5">
              <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${cor}`}><Icon className="h-5 w-5" /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-texto">{titulo}</span>
                <span className="mt-1 block text-xs leading-relaxed text-texto-suave">{descricao}</span>
              </span>
              <ChevronRight className="h-5 w-5 shrink-0 text-texto-suave transition group-hover:translate-x-0.5 group-hover:text-texto" />
            </button>
          ))}
        </div>
        {onDesconectarGoogle && (
          <SegurancaConta googleConectado={googleConectado} onDesconectarGoogle={onDesconectarGoogle} />
        )}
        <LixeiraView onNotificar={onNotificar} />
        </div>
      ) : (
        <section className="rounded-3xl border border-linha bg-superficie p-5 sm:p-7">
          <header className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.02em] text-sucesso">Gerenciar equipe</p>
              <h2 className="mt-1 text-xl font-bold text-texto">Pessoas que trabalham com você</h2>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setFuncoesAbertas((atual) => !atual)} className="min-h-11 rounded-xl border border-linha px-4 text-sm font-semibold text-texto hover:bg-superficie-suave">Gerenciar Funções</button>
              <button type="button" onClick={() => abrirMembro()} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primaria px-4 text-sm font-bold text-texto-sobre-primaria hover:bg-primaria/90"><Plus className="h-4 w-4" />Convidar Membro</button>
            </div>
          </header>
          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-linha bg-fundo p-4">
              <p className="text-xs text-texto-suave">Assentos de equipe</p>
              <p className="mt-1 text-2xl font-bold text-texto">{equipe.filter((membro) => membro.ativo).length}</p>
              <p className="mt-1 text-xs text-texto-suave">membros ativos cadastrados</p>
            </div>
            <div className="rounded-2xl border border-linha bg-fundo p-4 sm:col-span-2">
              <p className="flex items-center gap-2 text-sm font-semibold text-texto"><ShieldCheck className="h-4 w-4 text-sucesso" />Cadastros e permissões</p>
              <p className="mt-1 text-xs leading-relaxed text-texto-suave">As funções e permissões organizam sua equipe. Este cadastro não cria usuário, login ou acesso ao CRM.</p>
            </div>
          </div>
          {funcoesAbertas && (
            <div className="mt-4 rounded-2xl border border-linha bg-superficie p-4">
              <h3 className="text-sm font-bold text-texto">Funções disponíveis</h3>
              <p className="mt-1 text-xs leading-relaxed text-texto">{FUNCOES.join(' · ')}</p>
              <p className="mt-2 text-xs text-texto-suave">A função escolhida é uma referência para organização; permissões são configuradas individualmente por membro.</p>
            </div>
          )}
          <div className="mt-6">
            <h3 className="mb-3 text-sm font-bold text-texto">Membros ativos</h3>
            {carregandoEquipe ? (
              <p role="status" className="rounded-xl border border-linha p-5 text-sm text-texto-suave">Carregando equipe...</p>
            ) : equipe.filter((membro) => membro.ativo).length ? (
              <div className="space-y-2">
                {equipe.filter((membro) => membro.ativo).map((membro) => (
                  <article key={membro.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-linha bg-fundo p-4">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-destaque/30 text-texto-suave"><UsersRound className="h-4 w-4" /></span>
                    <div className="min-w-0 flex-[1_1_11rem]">
                      <p className="truncate text-sm font-semibold text-texto">{membro.nome}</p>
                      <p className="truncate text-xs text-texto-suave">{membro.email}</p>
                      <p className="mt-1 text-xs text-texto-suave">{membro.funcao} · {membro.permissoes.length} permissões</p>
                    </div>
                    {remocaoConfirmada === membro.id ? (
                      <div className="flex items-center gap-2 text-xs">
                        <span className="text-texto-suave">Remover?</span>
                        <button type="button" disabled={salvando} onClick={() => void excluirMembro(membro)} className="min-h-10 rounded-lg bg-superficie px-3 font-semibold text-alerta border-alerta/40 border">Confirmar</button>
                        <button type="button" onClick={() => setRemocaoConfirmada(null)} className="min-h-10 rounded-lg px-3 text-texto-suave">Cancelar</button>
                      </div>
                    ) : (
                      <div className="flex w-full gap-2 sm:w-auto">
                        <button type="button" onClick={() => abrirMembro(membro)} className="min-h-10 flex-1 rounded-lg border border-linha px-3 text-xs font-semibold text-texto hover:bg-superficie-suave">Editar permissões</button>
                        <button type="button" onClick={() => setRemocaoConfirmada(membro.id)} aria-label={`Remover ${membro.nome}`} className="flex h-10 w-10 items-center justify-center rounded-lg border border-alerta/20 text-alerta hover:bg-superficie-suave"><Trash2 className="h-4 w-4" /></button>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-linha p-7 text-center">
                <UsersRound className="mx-auto h-7 w-7 text-texto-suave" />
                <p className="mt-2 text-sm font-semibold text-texto">Nenhum membro cadastrado</p>
                <p className="mt-1 text-xs text-texto-suave">Adicione pessoas para organizar funções e permissões da equipe.</p>
              </div>
            )}
          </div>
        </section>
      )}

      {secao && (
        <ModalConfiguracao
          titulo={TITULOS_MODAL[secao].titulo}
          descricao={TITULOS_MODAL[secao].descricao}
          onClose={fecharSecao}
          onSubmit={(event) => void salvarSecao(event)}
          salvando={salvando}
          submitText={secao === 'seguranca' ? 'Atualizar senha' : 'Salvar alterações'}
        >
          {secao === 'perfil' && (
            <div className="space-y-6">
              <section className="overflow-hidden rounded-2xl border border-linha bg-superficie">
                <div className="relative h-24 bg-menu bg-cover bg-center sm:h-32" style={perfil.capa_url ? { backgroundImage: `url("${perfil.capa_url}")` } : undefined}>
                  <label className="absolute right-4 top-3 inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-linha bg-superficie px-3 text-xs font-semibold text-texto hover:bg-superficie-suave has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-destaque sm:right-5">
                    <ImagePlus className="h-4 w-4" />Alterar capa
                    <input type="file" accept="image/*" className="sr-only" onChange={(event) => void atualizarImagem(event.target.files?.[0], 'capa_url')} />
                  </label>
                </div>
                <div className="px-4 pb-4 sm:px-5 sm:pb-5">
                  <div className="flex items-end justify-between gap-3">
                    {/* relative: sem ele a capa, que é posicionada, cobre a metade de cima da foto */}
                    <div className="relative -mt-10 flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full border-4 border-superficie bg-superficie-suave text-texto sm:-mt-12 sm:h-24 sm:w-24">
                      {perfil.avatar_url ? <Image src={perfil.avatar_url} alt="Prévia da foto de perfil" width={96} height={96} unoptimized className="h-full w-full object-cover" /> : <Camera className="h-7 w-7" />}
                    </div>
                    <label className="relative mt-3 inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-linha px-3 text-xs font-semibold text-texto hover:bg-superficie-suave has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primaria">
                      <Camera className="h-4 w-4" />Alterar foto
                      <input type="file" accept="image/*" className="sr-only" onChange={(event) => void atualizarImagem(event.target.files?.[0], 'avatar_url')} />
                    </label>
                  </div>
                  <p className="mt-3 break-words text-lg font-bold leading-tight text-texto">{perfil.nome_produtora || 'Nome da empresa'}</p>
                  <p className="mt-1 break-words text-xs leading-relaxed text-texto-suave">{[perfil.cidade_produtora, perfil.estado_produtora].filter(Boolean).join('/') || 'Cidade/UF'} · {perfil.instagram_produtora ? `@${perfil.instagram_produtora.replace(/^@/, '')}` : 'Instagram'} · {perfil.site_produtora ? perfil.site_produtora.replace(/^https?:\/\//, '').replace(/\/$/, '') : 'Seu site'}</p>
                </div>
              </section>
              {erroImagem && <p role="alert" className="text-xs text-alerta">{erroImagem}</p>}
              <section className="space-y-3">
                <h3 className="font-bold text-texto">Você</h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Campo label="Nome completo *"><input required value={perfil.nome_completo} onChange={(event) => setPerfil((atual) => ({ ...atual, nome_completo: event.target.value }))} className={INPUT} /></Campo>
                  <Campo label="E-mail de contato" dica="Este e-mail é para contato e não altera seu e-mail de login."><input type="email" value={perfil.email_contato} onChange={(event) => setPerfil((atual) => ({ ...atual, email_contato: event.target.value }))} className={INPUT} /></Campo>
                  <Campo label="Telefone com DDI"><input type="tel" value={perfil.telefone_contato} onChange={(event) => setPerfil((atual) => ({ ...atual, telefone_contato: event.target.value }))} placeholder="+55 (11) 99999-9999" className={INPUT} /></Campo>
                  <Campo label="Fuso horário"><select value={perfil.fuso_horario} onChange={(event) => setPerfil((atual) => ({ ...atual, fuso_horario: event.target.value }))} className={INPUT}>{FUSOS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Campo>
                </div>
              </section>
              <section className="space-y-3">
                <div><h3 className="font-bold text-texto">Sua empresa</h3><p className="text-xs text-texto-suave">O que sai nos contratos, recibos e relatórios.</p></div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Campo label="Nome da empresa *"><input required value={perfil.nome_produtora} onChange={(event) => setPerfil((atual) => ({ ...atual, nome_produtora: event.target.value }))} className={INPUT} /></Campo>
                  <Campo label="CPF ou CNPJ"><input value={perfil.documento_produtora} onChange={(event) => setPerfil((atual) => ({ ...atual, documento_produtora: event.target.value }))} className={INPUT} /></Campo>
                </div>
              </section>
              <section className="space-y-3">
                <div><h3 className="font-bold text-texto">Onde você está</h3><p className="text-xs text-texto-suave">Endereço do estúdio usado nos documentos.</p></div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Campo label="CEP">
                    <div className="flex gap-2"><input inputMode="numeric" value={perfil.cep_produtora} onChange={(event) => setPerfil((atual) => ({ ...atual, cep_produtora: event.target.value }))} onBlur={() => void consultarCep()} className={INPUT} /><button type="button" onClick={() => void consultarCep()} aria-label="Buscar CEP" className="flex h-11 w-12 shrink-0 items-center justify-center rounded-xl border border-linha text-texto hover:bg-superficie-suave"><MapPin className="h-4 w-4" /></button></div>
                    {cepStatus && <span role={cepStatus.includes('não') || cepStatus.includes('indisponível') || cepStatus.includes('Digite') ? 'alert' : 'status'} className={`mt-1 block text-xs ${cepStatus.includes('não') || cepStatus.includes('indisponível') || cepStatus.includes('Digite') ? 'text-alerta' : 'text-texto-suave'}`}>{cepStatus}</span>}
                  </Campo>
                  <Campo label="Logradouro"><input value={perfil.logradouro_produtora} onChange={(event) => setPerfil((atual) => ({ ...atual, logradouro_produtora: event.target.value }))} className={INPUT} /></Campo>
                  <Campo label="Número"><input value={perfil.numero_produtora} onChange={(event) => setPerfil((atual) => ({ ...atual, numero_produtora: event.target.value }))} className={INPUT} /></Campo>
                  <Campo label="Cidade"><input value={perfil.cidade_produtora} onChange={(event) => setPerfil((atual) => ({ ...atual, cidade_produtora: event.target.value }))} className={INPUT} /></Campo>
                  <Campo label="Estado"><input maxLength={2} value={perfil.estado_produtora} onChange={(event) => setPerfil((atual) => ({ ...atual, estado_produtora: event.target.value.toUpperCase() }))} className={INPUT} /></Campo>
                </div>
              </section>
              <section className="space-y-3">
                <h3 className="font-bold text-texto">Onde te acham</h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Campo label="Instagram"><input value={perfil.instagram_produtora} onChange={(event) => setPerfil((atual) => ({ ...atual, instagram_produtora: event.target.value }))} placeholder="@seuusuario" className={INPUT} /></Campo>
                  <Campo label="Site"><input type="url" value={perfil.site_produtora} onChange={(event) => setPerfil((atual) => ({ ...atual, site_produtora: event.target.value }))} placeholder="https://..." className={INPUT} /></Campo>
                  <Campo label="Portfólio"><input type="url" value={perfil.portfolio_produtora} onChange={(event) => setPerfil((atual) => ({ ...atual, portfolio_produtora: event.target.value }))} placeholder="https://..." className={INPUT} /></Campo>
                </div>
              </section>
              <p className="rounded-xl border border-linha bg-superficie p-3 text-xs leading-relaxed text-sucesso">Estes dados são usados automaticamente como modelo em todos os próximos contratos e links de fechamento.</p>
            </div>
          )}

          {secao === 'dinheiro' && (
            <div className="space-y-5">
              <Campo label="Moeda">
                <select value={dinheiro.moeda} onChange={(event) => setDinheiro((atual) => ({ ...atual, moeda: event.target.value as ConfiguracoesDinheiroInput['moeda'] }))} className={INPUT}>
                  <option value="BRL">Real (R$)</option><option value="USD">Dólar (US$)</option><option value="EUR">Euro (€)</option>
                </select>
              </Campo>
              <section className="space-y-3">
                <h3 className="font-bold text-texto">Metas comerciais</h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Campo label="Meta de contratos / mês"><input type="number" min="0" step="1" value={dinheiro.meta_contratos_mes} onChange={(event) => setDinheiro((atual) => ({ ...atual, meta_contratos_mes: numeroOuZero(event.target.value) }))} className={INPUT} /></Campo>
                  <Campo label="Meta de orçamentos / mês"><input type="number" min="0" step="1" value={dinheiro.meta_orcamentos_mes} onChange={(event) => setDinheiro((atual) => ({ ...atual, meta_orcamentos_mes: numeroOuZero(event.target.value) }))} className={INPUT} /></Campo>
                  <Campo label="Meta de taxa de conversão (%)"><input type="number" min="0" max="100" step="1" value={dinheiro.meta_taxa_conversao} onChange={(event) => setDinheiro((atual) => ({ ...atual, meta_taxa_conversao: numeroOuZero(event.target.value) }))} className={INPUT} /></Campo>
                  <Campo label={`Meta de ticket médio (${dinheiro.moeda})`}><input type="number" min="0" step="0.01" value={dinheiro.meta_ticket_medio} onChange={(event) => setDinheiro((atual) => ({ ...atual, meta_ticket_medio: numeroOuZero(event.target.value) }))} className={INPUT} /></Campo>
                </div>
                <div className="rounded-2xl border border-linha bg-superficie p-4">
                  <p className="text-sm font-semibold text-sucesso">Faturamento projetado: {moedaFormatada.format(faturamentoProjetado)}/mês</p>
                  <p className="mt-1 text-xs text-texto-suave">Contratos por mês × ticket médio.</p>
                  <label className="mt-3 flex cursor-pointer items-start gap-2 text-xs text-texto"><input type="checkbox" checked={dinheiro.sincronizar_meta_mensal === true} onChange={(event) => setDinheiro((atual) => ({ ...atual, sincronizar_meta_mensal: event.target.checked }))} className="mt-0.5 h-4 w-4 accent-primaria" />Atualizar também a Meta Mensal do painel Início com esse valor ao salvar.</label>
                </div>
              </section>
              <section className="space-y-3">
                <div><h3 className="font-bold text-texto">Categorias de despesa</h3><p className="text-xs text-texto-suave">Estas opções serão usadas no formulário de nova despesa.</p></div>
                <ul className="space-y-2">
                  {dinheiro.categorias_despesa.map((categoria, index) => (
                    <li key={`${index}-${categoria}`} className="flex items-center gap-2">
                      <input aria-label={`Categoria ${index + 1}`} value={categoria} onChange={(event) => setDinheiro((atual) => ({ ...atual, categorias_despesa: atual.categorias_despesa.map((item, i) => i === index ? event.target.value : item) }))} className={INPUT} />
                      <button type="button" onClick={() => setDinheiro((atual) => ({ ...atual, categorias_despesa: atual.categorias_despesa.filter((_, i) => i !== index) }))} aria-label={`Excluir categoria ${categoria || index + 1}`} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-alerta/20 text-alerta"><Trash2 className="h-4 w-4" /></button>
                    </li>
                  ))}
                </ul>
                <button type="button" onClick={() => setDinheiro((atual) => ({ ...atual, categorias_despesa: [...atual.categorias_despesa, ''] }))} className="inline-flex min-h-10 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-sucesso hover:bg-superficie-suave"><Plus className="h-4 w-4" />Adicionar categoria</button>
              </section>
            </div>
          )}

          {secao === 'trabalho' && (
            <div className="space-y-6">
              <section className="space-y-3">
                <div><h3 className="font-bold text-texto">Tipos de trabalho</h3><p className="text-xs text-texto-suave">Organize seus serviços por modalidade para o cliente identificar se o projeto é fotografia, audiovisual ou ambos.</p></div>
                <div className="space-y-2">
                  {trabalho.tipos_trabalho.map((tipo, index) => (
                    <div key={tipo.id} className="grid gap-2 rounded-xl border border-linha p-3 sm:grid-cols-[minmax(0,1fr)_auto_auto_auto] sm:items-center">
                      <input aria-label="Nome do tipo de trabalho" value={tipo.nome} onChange={(event) => setTrabalho((atual) => ({ ...atual, tipos_trabalho: atual.tipos_trabalho.map((item, i) => i === index ? { ...item, nome: event.target.value } : item) }))} className={INPUT} />
                      <select aria-label="Modalidade" value={tipo.modalidade} onChange={(event) => setTrabalho((atual) => ({ ...atual, tipos_trabalho: atual.tipos_trabalho.map((item, i) => i === index ? { ...item, modalidade: event.target.value as ModalidadeTrabalho } : item) }))} className={INPUT}>{MODALIDADES.map((item) => <option key={item.id} value={item.id}>{item.tag}</option>)}</select>
                      <input type="color" aria-label="Cor do tipo de trabalho" value={tipo.cor} onChange={(event) => setTrabalho((atual) => ({ ...atual, tipos_trabalho: atual.tipos_trabalho.map((item, i) => i === index ? { ...item, cor: event.target.value } : item) }))} className="h-11 w-full cursor-pointer rounded-xl border border-linha bg-fundo p-1 sm:w-16" />
                      <button type="button" onClick={() => setTrabalho((atual) => ({ ...atual, tipos_trabalho: atual.tipos_trabalho.filter((item) => item.id !== tipo.id) }))} aria-label={`Remover tipo ${tipo.nome}`} className="flex h-11 w-11 items-center justify-center rounded-xl text-alerta hover:bg-superficie-suave"><Trash2 className="h-4 w-4" /></button>
                    </div>
                  ))}
                </div>
                <AdicionarTipo onAdicionar={(tipo) => setTrabalho((atual) => ({ ...atual, tipos_trabalho: [...atual.tipos_trabalho, tipo] }))} />
              </section>
              <section className="space-y-3">
                <div><h3 className="font-bold text-texto">Origens de orçamento</h3><p className="text-xs text-texto-suave">Alimenta os formulários de Leads/Vendas e Contratos.</p></div>
                <ListaEditavel lista={trabalho.origens_orcamento} label="Origem" onChange={(lista) => setTrabalho((atual) => ({ ...atual, origens_orcamento: lista }))} />
              </section>
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2"><div><h3 className="font-bold text-texto">Campos personalizados do cliente</h3><p className="text-xs text-texto-suave">Informações extras para seu cadastro.</p></div><button type="button" onClick={() => setTrabalho((atual) => ({ ...atual, campos_personalizados_cliente: [...atual.campos_personalizados_cliente, { id: gerarId(), nome: '', tipo: 'texto', obrigatorio: false }] }))} className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-sucesso"><Plus className="h-4 w-4" />Novo campo</button></div>
                <div className="space-y-2">
                  {trabalho.campos_personalizados_cliente.map((campo, index) => (
                    <CampoCliente key={campo.id} campo={campo} onChange={(atualizado) => setTrabalho((atual) => ({ ...atual, campos_personalizados_cliente: atual.campos_personalizados_cliente.map((item, i) => i === index ? atualizado : item) }))} onRemove={() => setTrabalho((atual) => ({ ...atual, campos_personalizados_cliente: atual.campos_personalizados_cliente.filter((item) => item.id !== campo.id) }))} />
                  ))}
                </div>
              </section>
              <section className="space-y-3">
                <div><h3 className="font-bold text-texto">Exibição dos contratos</h3><p className="text-xs text-texto-suave">Como identificar o trabalho na Agenda e nas telas relacionadas.</p></div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {([
                    ['titulo_agendamento', 'Título do Agendamento', 'Usa o título preenchido no contrato, ex.: Casamento Ana & Bruno.'],
                    ['nome_cliente', 'Nome do Cliente', 'Usa o nome do cliente na agenda, parcelas e demais telas.'],
                  ] as const).map(([id, titulo, descricao]) => (
                    <label key={id} className={`flex cursor-pointer gap-3 rounded-xl border p-4 ${trabalho.modo_exibicao_contrato === id ? 'border-primaria bg-superficie-suave text-texto' : 'border-linha'}`}>
                      <input type="radio" name="modo-exibicao" checked={trabalho.modo_exibicao_contrato === id} onChange={() => setTrabalho((atual) => ({ ...atual, modo_exibicao_contrato: id }))} className="mt-1 h-4 w-4 accent-primaria" />
                      <span><span className="block text-sm font-semibold text-texto">{titulo}</span><span className="mt-1 block text-xs leading-relaxed text-texto-suave">{descricao}</span></span>
                    </label>
                  ))}
                </div>
              </section>
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2"><div><h3 className="font-bold text-texto">Tags de clientes</h3><p className="text-xs text-texto-suave">Crie marcadores coloridos para segmentar seus clientes.</p></div><button type="button" onClick={() => setTrabalho((atual) => ({ ...atual, tags_clientes: [...atual.tags_clientes, { id: gerarId(), nome: '', cor: CORES[0] }] }))} className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-sucesso"><Plus className="h-4 w-4" />Nova tag</button></div>
                <div className="flex flex-wrap gap-2">
                  {trabalho.tags_clientes.map((tag, index) => <TagEditavel key={tag.id} tag={tag} onChange={(atualizada) => setTrabalho((atual) => ({ ...atual, tags_clientes: atual.tags_clientes.map((item, i) => i === index ? atualizada : item) }))} onRemove={() => setTrabalho((atual) => ({ ...atual, tags_clientes: atual.tags_clientes.filter((item) => item.id !== tag.id) }))} />)}
                  {!trabalho.tags_clientes.length && <p className="text-xs text-texto-suave">Nenhuma tag criada.</p>}
                </div>
              </section>
            </div>
          )}

          {secao === 'avisos' && (
            <div className="space-y-5">
              <GrupoAvisos
                titulo="Avisos para você (Produtora)"
                itens={mensagemProdutora}
                valores={avisos.produtora}
                onMudar={(chave, valor) => mudarAviso('produtora', chave, valor)}
                onTudo={(valor) => setAvisos((atual) => ({ ...atual, produtora: Object.fromEntries(Object.keys(atual.produtora).map((chave) => [chave, valor])) as PreferenciasAvisos['produtora'] }))}
              />
              <GrupoAvisos
                titulo="Avisos para o Cliente (Base de automações)"
                itens={mensagemCliente}
                valores={avisos.cliente}
                onMudar={(chave, valor) => mudarAviso('cliente', chave, valor)}
                onTudo={(valor) => setAvisos((atual) => ({ ...atual, cliente: Object.fromEntries(Object.keys(atual.cliente).map((chave) => [chave, valor])) as PreferenciasAvisos['cliente'] }))}
              />
              <p className="rounded-xl border border-aviso/20 bg-superficie p-3 text-xs leading-relaxed text-aviso">Estas preferências controlam os alertas internos do sistema e servem de base para disparos automáticos via WhatsApp/E-mail.</p>
            </div>
          )}

          {secao === 'seguranca' && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-linha bg-fundo p-4">
                <p className="text-xs text-texto-suave">E-mail da conta logada</p>
                <p className="mt-1 flex items-center gap-2 text-sm font-semibold text-texto"><Mail className="h-4 w-4 text-sucesso" />{accountEmail || 'Carregando...'}</p>
              </div>
              <Campo label="Nova senha"><input type="password" autoComplete="new-password" minLength={6} required value={senha} onChange={(event) => setSenha(event.target.value)} className={INPUT} /></Campo>
              <Campo label="Confirme a nova senha"><input type="password" autoComplete="new-password" minLength={6} required value={confirmacaoSenha} onChange={(event) => setConfirmacaoSenha(event.target.value)} className={INPUT} /></Campo>
              <p className="text-xs text-texto-suave">Use pelo menos 6 caracteres. O e-mail de login não é alterado por esta tela.</p>
            </div>
          )}
        </ModalConfiguracao>
      )}

      {modalEquipe && (
        <ModalConfiguracao
          titulo={membroEditando ? 'Editar membro' : 'Convidar membro'}
          descricao="Cadastro organizacional da equipe; não cria usuário ou acesso ao CRM."
          onClose={() => { setModalEquipe(false); setMembroEditando(null); }}
          onSubmit={(event) => void salvarMembro(event)}
          salvando={salvando}
          submitText={membroEditando ? 'Salvar membro' : 'Adicionar à equipe'}
        >
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo label="Nome"><input required value={membroDraft.nome} onChange={(event) => setMembroDraft((atual) => ({ ...atual, nome: event.target.value }))} className={INPUT} /></Campo>
              <Campo label="E-mail"><input required type="email" value={membroDraft.email} onChange={(event) => setMembroDraft((atual) => ({ ...atual, email: event.target.value }))} className={INPUT} /></Campo>
            </div>
            <Campo label="Função"><select value={membroDraft.funcao} onChange={(event) => setMembroDraft((atual) => ({ ...atual, funcao: event.target.value as FuncaoEquipe }))} className={INPUT}>{FUNCOES.map((funcao) => <option key={funcao}>{funcao}</option>)}</select></Campo>
            <fieldset>
              <legend className="mb-2 text-xs font-semibold text-texto">Permissões organizacionais</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {PERMISSOES.map(({ id, nome }) => (
                  <label key={id} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-linha px-3 text-sm text-texto">
                    <input type="checkbox" checked={membroDraft.permissoes.includes(id)} onChange={(event) => setMembroDraft((atual) => ({ ...atual, permissoes: event.target.checked ? [...atual.permissoes, id] : atual.permissoes.filter((item) => item !== id) }))} className="h-4 w-4 accent-primaria" />{nome}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="flex cursor-pointer items-center gap-2 text-sm text-texto"><input type="checkbox" checked={membroDraft.ativo} onChange={(event) => setMembroDraft((atual) => ({ ...atual, ativo: event.target.checked }))} className="h-4 w-4 accent-primaria" />Membro ativo</label>
          </div>
        </ModalConfiguracao>
      )}
    </section>
  );
}

function AdicionarTipo({ onAdicionar }: { onAdicionar: (tipo: TipoTrabalhoConfigurado) => void }) {
  const [nome, setNome] = useState('');
  const [modalidade, setModalidade] = useState<ModalidadeTrabalho>('fotografia');
  const [cor, setCor] = useState(CORES[0]);
  return (
    <div className="space-y-2 rounded-xl border border-dashed border-linha p-3">
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
        <input value={nome} onChange={(event) => setNome(event.target.value)} placeholder="Nome do tipo de trabalho" className={INPUT} />
        <select value={modalidade} onChange={(event) => setModalidade(event.target.value as ModalidadeTrabalho)} className={INPUT}>{MODALIDADES.map((item) => <option key={item.id} value={item.id}>{item.nome}</option>)}</select>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {CORES.map((item) => <button key={item} type="button" onClick={() => setCor(item)} aria-label={`Selecionar cor ${item}`} aria-pressed={cor === item} className={`h-7 w-7 rounded-full border-2 ${cor === item ? 'border-superficie' : 'border-transparent'}`} style={{ backgroundColor: item }} />)}
        <button type="button" disabled={!nome.trim()} onClick={() => { onAdicionar({ id: gerarId(), nome: nome.trim(), modalidade, cor }); setNome(''); }} className="ml-auto inline-flex min-h-10 items-center gap-1 rounded-lg bg-superficie-suave px-3 text-xs font-bold text-sucesso disabled:opacity-40"><Plus className="h-4 w-4" />Adicionar</button>
      </div>
    </div>
  );
}

function ListaEditavel({ lista, label, onChange }: { lista: string[]; label: string; onChange: (lista: string[]) => void }) {
  const [nova, setNova] = useState('');
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {lista.map((item, index) => (
          <span key={`${index}-${item}`} className="inline-flex min-h-10 items-center gap-1 rounded-full border border-linha bg-fundo px-3">
            <input aria-label={`${label} ${index + 1}`} value={item} onChange={(event) => onChange(lista.map((atual, i) => i === index ? event.target.value : atual))} className="w-24 bg-transparent text-base sm:w-28 text-texto outline-none sm:text-sm" />
            <button type="button" aria-label={`Remover ${item || label}`} onClick={() => onChange(lista.filter((_, i) => i !== index))} className="-mr-3 flex min-h-10 w-9 items-center justify-center text-texto-suave hover:text-alerta"><X className="h-4 w-4" /></button>
          </span>
        ))}
      </div>
      <div className="flex gap-2"><input value={nova} onChange={(event) => setNova(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && nova.trim()) { event.preventDefault(); onChange([...lista, nova.trim()]); setNova(''); } }} placeholder={`Adicionar ${label.toLocaleLowerCase('pt-BR')}`} className={INPUT} /><button type="button" disabled={!nova.trim()} onClick={() => { onChange([...lista, nova.trim()]); setNova(''); }} className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-xl border border-linha px-3 text-sm font-semibold text-sucesso disabled:opacity-40"><Plus className="h-4 w-4" />Adicionar</button></div>
    </div>
  );
}

function CampoCliente({ campo, onChange, onRemove }: { campo: CampoPersonalizadoCliente; onChange: (campo: CampoPersonalizadoCliente) => void; onRemove: () => void }) {
  return (
    <div className="grid gap-2 rounded-xl border border-linha p-3 sm:grid-cols-[minmax(0,1fr)_auto_auto_auto] sm:items-center">
      <input aria-label="Nome do campo personalizado" value={campo.nome} onChange={(event) => onChange({ ...campo, nome: event.target.value })} placeholder="Ex.: Local da cerimônia" className={INPUT} />
      <select aria-label="Tipo do campo" value={campo.tipo} onChange={(event) => onChange({ ...campo, tipo: event.target.value as CampoPersonalizadoCliente['tipo'] })} className={INPUT}><option value="texto">Texto</option><option value="numero">Número</option><option value="data">Data</option></select>
      <label className="flex min-h-11 items-center gap-2 text-xs text-texto"><input type="checkbox" checked={campo.obrigatorio} onChange={(event) => onChange({ ...campo, obrigatorio: event.target.checked })} className="h-4 w-4 accent-primaria" />Obrigatório</label>
      <button type="button" onClick={onRemove} aria-label={`Remover campo ${campo.nome}`} className="flex h-11 w-11 items-center justify-center rounded-xl text-alerta hover:bg-superficie-suave"><Trash2 className="h-4 w-4" /></button>
    </div>
  );
}

function TagEditavel({ tag, onChange, onRemove }: { tag: TagCliente; onChange: (tag: TagCliente) => void; onRemove: () => void }) {
  return (
    <span className="inline-flex min-h-11 items-center gap-2 rounded-full border px-3" style={{ borderColor: `${tag.cor}70`, backgroundColor: `${tag.cor}15` }}>
      <input aria-label="Nome da tag" value={tag.nome} onChange={(event) => onChange({ ...tag, nome: event.target.value })} className="w-24 bg-transparent text-base text-texto outline-none sm:text-sm" />
      <input type="color" aria-label="Cor da tag" value={tag.cor} onChange={(event) => onChange({ ...tag, cor: event.target.value })} className="h-6 w-6 cursor-pointer rounded-full border-0 bg-transparent p-0" />
      <button type="button" onClick={onRemove} aria-label={`Remover tag ${tag.nome}`} className="text-texto-suave hover:text-alerta"><X className="h-4 w-4" /></button>
    </span>
  );
}

function GrupoAvisos<T extends string>({
  titulo,
  itens,
  valores,
  onMudar,
  onTudo,
}: {
  titulo: string;
  itens: { chave: T; label: string }[];
  valores: Record<T, boolean>;
  onMudar: (chave: T, valor: boolean) => void;
  onTudo: (valor: boolean) => void;
}) {
  return (
    <section className="rounded-2xl border border-linha bg-fundo p-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold text-texto">{titulo}</h3>
        <div className="flex gap-2"><button type="button" onClick={() => onTudo(true)} className="min-h-9 rounded-lg px-2 text-xs font-semibold text-sucesso hover:bg-superficie-suave">Ativar todos</button><button type="button" onClick={() => onTudo(false)} className="min-h-9 rounded-lg px-2 text-xs font-semibold text-texto-suave hover:bg-superficie-suave">Desativar todos</button></div>
      </header>
      <div className="mt-2 divide-y divide-linha">
        {itens.map(({ chave, label }) => (
          <label key={chave} className="flex min-h-12 cursor-pointer items-center justify-between gap-3 py-2 text-sm text-texto">
            <span>{label}</span>
            <input type="checkbox" role="switch" checked={valores[chave]} onChange={(event) => onMudar(chave, event.target.checked)} className="h-5 w-5 shrink-0 accent-primaria" />
          </label>
        ))}
      </div>
    </section>
  );
}
