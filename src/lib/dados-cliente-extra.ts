import { mascararCpf, somenteDigitos, type TipoDocumento } from '@/lib/documento-cliente';

/** Dados complementares do cliente, guardados em colunas próprias da tabela clientes. */
export interface CamposExtraCliente {
  data_nascimento: string;
  estado_civil: string;
  profissao: string;
  nacionalidade: string;
  orgao_emissor_rg: string;
  contato_emergencia_nome: string;
  contato_emergencia_telefone: string;
  razao_social: string;
  nome_fantasia: string;
  responsavel_nome: string;
  responsavel_cpf: string;
  responsavel_cargo: string;
  inscricao_estadual_municipal: string;
  site: string;
  email_financeiro: string;
}

export const ESTADOS_CIVIS = ['Solteiro(a)', 'Casado(a)', 'União estável', 'Divorciado(a)', 'Viúvo(a)'];

export function extraVazio(): CamposExtraCliente {
  return {
    data_nascimento: '', estado_civil: '', profissao: '', nacionalidade: 'Brasileiro(a)', orgao_emissor_rg: '',
    contato_emergencia_nome: '', contato_emergencia_telefone: '', razao_social: '', nome_fantasia: '',
    responsavel_nome: '', responsavel_cpf: '', responsavel_cargo: '', inscricao_estadual_municipal: '',
    site: '', email_financeiro: '',
  };
}

export function extraDeCliente(origem: Partial<Record<keyof CamposExtraCliente, string | null | undefined>> | null | undefined): CamposExtraCliente {
  const base = extraVazio();
  if (!origem) return base;
  for (const chave of Object.keys(base) as Array<keyof CamposExtraCliente>) {
    const valor = origem[chave];
    if (valor) base[chave] = String(valor);
  }
  return base;
}

/** Colunas a gravar, só as que fazem sentido para Pessoa física ou Empresa. */
export function extraParaRegistro(tipo: TipoDocumento, extra: CamposExtraCliente) {
  const texto = (valor: string) => valor.trim() || null;
  if (tipo === 'cnpj') {
    return {
      razao_social: texto(extra.razao_social),
      nome_fantasia: texto(extra.nome_fantasia),
      responsavel_nome: texto(extra.responsavel_nome),
      responsavel_cpf: somenteDigitos(extra.responsavel_cpf) ? mascararCpf(extra.responsavel_cpf) : null,
      responsavel_cargo: texto(extra.responsavel_cargo),
      inscricao_estadual_municipal: texto(extra.inscricao_estadual_municipal),
      site: texto(extra.site),
      email_financeiro: texto(extra.email_financeiro),
    };
  }
  return {
    data_nascimento: extra.data_nascimento || null,
    estado_civil: extra.estado_civil || null,
    profissao: texto(extra.profissao),
    nacionalidade: texto(extra.nacionalidade),
    orgao_emissor_rg: texto(extra.orgao_emissor_rg),
    contato_emergencia_nome: texto(extra.contato_emergencia_nome),
    contato_emergencia_telefone: texto(extra.contato_emergencia_telefone),
  };
}

/** Variáveis do texto do contrato geradas a partir dos dados complementares. */
export function variaveisContratoExtra(extra: CamposExtraCliente) {
  const nascimento = extra.data_nascimento ? extra.data_nascimento.split('-').reverse().join('/') : '';
  return {
    razao_social_cliente: extra.razao_social,
    nome_fantasia_cliente: extra.nome_fantasia,
    responsavel_nome_cliente: extra.responsavel_nome,
    responsavel_cpf_cliente: extra.responsavel_cpf,
    responsavel_cargo_cliente: extra.responsavel_cargo,
    inscricao_cliente: extra.inscricao_estadual_municipal,
    email_financeiro_cliente: extra.email_financeiro,
    estado_civil_cliente: extra.estado_civil,
    profissao_cliente: extra.profissao,
    nacionalidade_cliente: extra.nacionalidade,
    data_nascimento_cliente: nascimento,
    orgao_emissor_rg_cliente: extra.orgao_emissor_rg,
  };
}
