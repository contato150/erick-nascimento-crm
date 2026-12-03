'use client';

import { ESTADOS_CIVIS, type CamposExtraCliente } from '@/lib/dados-cliente-extra';
import { mascararCpf, mascararTelefone, type TipoDocumento } from '@/lib/documento-cliente';

interface Props {
  tipo: TipoDocumento;
  valores: CamposExtraCliente;
  onChange: (campo: keyof CamposExtraCliente, valor: string) => void;
  /** Classe dos campos de texto (muda entre o CRM escuro e a página pública clara). */
  classeCampo: string;
  classeRotulo: string;
  /** Mostra também contato de emergência (só no CRM; no link do cliente é opcional). */
  mostrarEmergencia?: boolean;
  /** Campos obrigatórios: ganham o asterisco vermelho. */
  obrigatorios?: Array<keyof CamposExtraCliente>;
  /** Campos obrigatórios ainda vazios: ficam com borda vermelha. */
  erros?: Array<keyof CamposExtraCliente>;
  /** Campos que não devem aparecer (ex.: razão social, quando já foi pedida acima). */
  ocultar?: Array<keyof CamposExtraCliente>;
}

/** Campos de Pessoa física ou Empresa além dos básicos, usados no cadastro, contrato e link do cliente. */
export default function CamposExtraClienteForm({ tipo, valores, onChange, classeCampo, classeRotulo, mostrarEmergencia = true, obrigatorios = [], erros = [], ocultar = [] }: Props) {
  const campo = (rotulo: string, chave: keyof CamposExtraCliente, opcoes: { tipo?: string; placeholder?: string; mascara?: (v: string) => string; inputMode?: 'numeric' | 'tel' } = {}) => ocultar.includes(chave) ? null : (
    <label data-erro={erros.includes(chave) ? 'true' : undefined} className={`grid gap-1.5 ${classeRotulo}`}><span>{rotulo}{obrigatorios.includes(chave) && <span className="text-rose-500"> *</span>}</span>
      <input
        type={opcoes.tipo || 'text'}
        inputMode={opcoes.inputMode}
        value={valores[chave]}
        placeholder={opcoes.placeholder}
        onChange={(e) => onChange(chave, opcoes.mascara ? opcoes.mascara(e.target.value) : e.target.value)}
        className={erros.includes(chave) ? `${classeCampo} !border-rose-500 !ring-2 !ring-rose-500/20` : classeCampo}
      />
      {erros.includes(chave) && <span className="text-xs font-medium text-rose-500">Preencha este campo</span>}
    </label>
  );

  if (tipo === 'cnpj') {
    return (
      <div className="grid gap-4 sm:grid-cols-2">
        {campo('Razão social', 'razao_social')}
        {campo('Nome fantasia', 'nome_fantasia')}
        {campo('Responsável que assina', 'responsavel_nome', { placeholder: 'Nome completo' })}
        {campo('CPF do responsável', 'responsavel_cpf', { mascara: mascararCpf, inputMode: 'numeric', placeholder: '000.000.000-00' })}
        {campo('Cargo do responsável', 'responsavel_cargo', { placeholder: 'Sócio, diretor...' })}
        {campo('Inscrição estadual ou municipal', 'inscricao_estadual_municipal')}
        {campo('Site', 'site', { placeholder: 'https://' })}
        {campo('E-mail financeiro (nota fiscal)', 'email_financeiro', { tipo: 'email' })}
      </div>
    );
  }
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {campo('Órgão emissor do RG', 'orgao_emissor_rg', { placeholder: 'Ex.: SSP/AL' })}
      {campo('Data de nascimento', 'data_nascimento', { tipo: 'date' })}
      <label className={`grid gap-1.5 ${classeRotulo}`}>Estado civil
        <select value={valores.estado_civil} onChange={(e) => onChange('estado_civil', e.target.value)} className={classeCampo}>
          <option value="">Selecione...</option>
          {ESTADOS_CIVIS.map((o) => <option key={o}>{o}</option>)}
        </select>
      </label>
      {campo('Profissão', 'profissao')}
      {campo('Nacionalidade', 'nacionalidade')}
      {mostrarEmergencia && campo('Contato de emergência', 'contato_emergencia_nome', { placeholder: 'Nome' })}
      {mostrarEmergencia && campo('Telefone do contato de emergência', 'contato_emergencia_telefone', { mascara: mascararTelefone, inputMode: 'tel' })}
    </div>
  );
}
