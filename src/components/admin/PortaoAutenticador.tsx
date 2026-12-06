'use client';

import { useState, type FormEvent } from 'react';
import { CircleAlert, KeyRound, Loader2, ShieldCheck, Smartphone } from 'lucide-react';
import { concluirCadastro, confirmarCodigo, iniciarCadastro, type CadastroIniciado } from '@/lib/autenticador-cliente';

// Porta de entrada da aba Administração: cadastrar o autenticador (primeira
// vez) ou digitar o código de 6 números.

const INPUT_CODIGO = 'min-h-12 w-full max-w-[220px] rounded-xl border border-linha bg-fundo px-3 text-center font-mono text-xl tracking-[0.4em] text-texto outline-none placeholder:text-texto-suave focus:border-primaria';

function CampoCodigo({ valor, onChange }: { valor: string; onChange: (valor: string) => void }) {
  return (
    <input
      value={valor}
      onChange={(evento) => onChange(evento.target.value.replace(/\D/g, '').slice(0, 6))}
      inputMode="numeric"
      autoComplete="one-time-code"
      autoFocus
      aria-label="Código de 6 números do autenticador"
      placeholder="000000"
      className={INPUT_CODIGO}
    />
  );
}

export default function PortaoAutenticador({ modo, motivo, onLiberado }: {
  modo: 'sem_fator' | 'precisa_codigo';
  motivo?: string;
  onLiberado: () => void;
}) {
  const [codigo, setCodigo] = useState('');
  const [cadastro, setCadastro] = useState<CadastroIniciado | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');

  async function comecar() {
    setErro('');
    setOcupado(true);
    try {
      setCadastro(await iniciarCadastro());
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'Não foi possível começar.');
    } finally {
      setOcupado(false);
    }
  }

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    setErro('');
    setOcupado(true);
    try {
      if (modo === 'sem_fator') {
        if (!cadastro) return;
        await concluirCadastro(cadastro.factorId, codigo);
      } else {
        await confirmarCodigo(codigo);
      }
      setCodigo('');
      onLiberado();
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'Não foi possível confirmar.');
    } finally {
      setOcupado(false);
    }
  }

  const botao = (texto: string) => (
    <button type="submit" disabled={ocupado || codigo.length !== 6} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primaria px-4 text-sm font-bold text-texto-sobre-primaria hover:bg-primaria/90 disabled:opacity-50">
      {ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />} {texto}
    </button>
  );

  return (
    <section className="mx-auto max-w-xl rounded-3xl border border-destaque obs-card p-5 sm:p-7">
      <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-destaque bg-destaque/30 text-texto-destaque">
        {modo === 'sem_fator' ? <Smartphone className="h-5 w-5" /> : <KeyRound className="h-5 w-5" />}
      </span>

      {modo === 'precisa_codigo' ? (
        <form onSubmit={enviar} className="mt-4 space-y-4">
          <div>
            <h2 className="text-lg font-bold text-texto">Digite o código do autenticador</h2>
            <p className="mt-1 text-sm text-texto-suave">{motivo || 'A área de administração pede o código de 6 números do app autenticador do seu celular.'}</p>
          </div>
          <CampoCodigo valor={codigo} onChange={setCodigo} />
          {erro && <p role="alert" className="flex items-start gap-2 rounded-xl bg-superficie p-3 text-sm text-alerta border-alerta/40 border"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" /> {erro}</p>}
          {botao('Entrar na administração')}
        </form>
      ) : (
        <div className="mt-4 space-y-4">
          <div>
            <h2 className="text-lg font-bold text-texto">Proteja a administração com o celular</h2>
            <p className="mt-1 text-sm text-texto-suave">A partir de agora, para abrir esta área, além da senha você vai digitar um código de 6 números que muda a cada 30 segundos no seu celular. Mesmo que alguém descubra a sua senha, não entra aqui.</p>
          </div>
          {!cadastro ? (
            <>
              <ol className="list-decimal space-y-1 pl-5 text-sm text-texto">
                <li>Instale no celular um app autenticador: Google Authenticator ou Microsoft Authenticator.</li>
                <li>Clique no botão abaixo para gerar o seu QR code.</li>
              </ol>
              {erro && <p role="alert" className="flex items-start gap-2 rounded-xl bg-superficie p-3 text-sm text-alerta border-alerta/40 border"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" /> {erro}</p>}
              <button type="button" onClick={() => void comecar()} disabled={ocupado} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primaria px-4 text-sm font-bold text-texto-sobre-primaria hover:bg-primaria/90 disabled:opacity-50">
                {ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : <Smartphone className="h-4 w-4" />} Gerar QR code
              </button>
            </>
          ) : (
            <form onSubmit={enviar} className="space-y-4">
              <p className="text-sm text-texto">No app, toque em <strong>+</strong> e leia este QR code:</p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={cadastro.qrCode} alt="QR code para o app autenticador" width={200} height={200} className="rounded-xl bg-superficie p-2" />
              <details className="text-xs text-texto-suave">
                <summary className="cursor-pointer">Não consegue ler o QR code? Digite esta chave no app</summary>
                <code className="mt-2 block break-all rounded-lg bg-superficie p-2 text-texto">{cadastro.segredo}</code>
              </details>
              <p className="text-sm text-texto">Depois digite aqui o código que o app mostrar:</p>
              <CampoCodigo valor={codigo} onChange={setCodigo} />
              {erro && <p role="alert" className="flex items-start gap-2 rounded-xl bg-superficie p-3 text-sm text-alerta border-alerta/40 border"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" /> {erro}</p>}
              {botao('Confirmar e ativar')}
            </form>
          )}
        </div>
      )}
    </section>
  );
}
