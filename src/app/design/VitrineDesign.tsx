'use client';

import { motion } from 'framer-motion';
import { useState } from 'react';
import { CalendarDays, CheckCircle2, Inbox, Plus, Sparkles, TrendingUp, Trash2 } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { AreaTexto, Campo, LegendaObrigatorio, Selecao } from '@/components/ui/Campo';
import { Cartao, CabecalhoCartao } from '@/components/ui/Cartao';
import { Selo } from '@/components/ui/Selo';
import { Abas } from '@/components/ui/Abas';
import { EstadoVazio } from '@/components/ui/EstadoVazio';
import { EsqueletoCartao } from '@/components/ui/Esqueleto';
import { ProvedorAvisos, useAviso } from '@/components/ui/Toast';
import { AnimatedCurrency } from '@/components/ui/MotionPrimitives';
import { cascata, entrar } from '@/components/ui/movimento';

type AbaDemo = 'pecas' | 'formulario' | 'carregando';

function Conteudo() {
  const avisar = useAviso();
  const [aba, setAba] = useState<AbaDemo>('pecas');
  const [nome, setNome] = useState('');
  const [valor, setValor] = useState(4850);

  return (
    <main className="min-h-dvh bg-obsidian px-4 py-8 text-zinc-100 sm:px-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <section className="obs-hero rounded-[var(--obs-radius-xl)] p-5 sm:p-7">
          <p className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-gold-text"><Sparkles className="h-4 w-4" /> Sistema de design</p>
          <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">Peças base do CRM</h1>
          <p className="mt-2 max-w-2xl text-sm text-zinc-300">Todas as telas vão usar estas peças. Assim as cores, os tamanhos e as animações ficam iguais em todo lugar.</p>
        </section>

        <Abas<AbaDemo>
          rotuloGrupo="Seções da vitrine"
          ativa={aba}
          onTrocar={setAba}
          abas={[
            { id: 'pecas', rotulo: 'Peças', icone: <Sparkles className="h-4 w-4" /> },
            { id: 'formulario', rotulo: 'Formulário', icone: <Inbox className="h-4 w-4" /> },
            { id: 'carregando', rotulo: 'Carregando', icone: <CalendarDays className="h-4 w-4" />, contador: 3 },
          ]}
        />

        <motion.div key={aba} variants={cascata} initial="oculto" animate="visivel" className="grid gap-4 md:grid-cols-2">
          {aba === 'pecas' && (
            <>
              <motion.div variants={entrar}>
                <Cartao>
                  <CabecalhoCartao icone={<CheckCircle2 className="h-5 w-5" />} titulo="Botões" descricao="Cada cor tem um significado. O botão encolhe um pouco ao tocar." />
                  <div className="mt-5 flex flex-wrap gap-2">
                    <Botao icone={<Plus className="h-4 w-4" />} onClick={() => avisar({ tipo: 'sucesso', texto: 'Contrato salvo.', acao: { rotulo: 'Desfazer', onClick: () => avisar({ tipo: 'info', texto: 'Desfeito.' }) } })}>Salvar</Botao>
                    <Botao variante="secundario" onClick={() => avisar({ tipo: 'info', texto: 'Um aviso neutro.' })}>Secundário</Botao>
                    <Botao variante="dourado">Destaque</Botao>
                    <Botao variante="fantasma">Fantasma</Botao>
                    <Botao variante="perigo" icone={<Trash2 className="h-4 w-4" />} onClick={() => avisar({ tipo: 'erro', texto: 'Não foi possível apagar.' })}>Apagar</Botao>
                    <Botao carregando>Salvando</Botao>
                  </div>
                </Cartao>
              </motion.div>
              <motion.div variants={entrar}>
                <Cartao>
                  <CabecalhoCartao tom="esmeralda" icone={<TrendingUp className="h-5 w-5" />} titulo="Selos e números" descricao="Status sempre com cor forte e texto. Números contam até o valor novo." />
                  <div className="mt-5 flex flex-wrap gap-1.5">
                    <Selo tom="positivo">Pago</Selo>
                    <Selo tom="atencao">Vence em 3 dias</Selo>
                    <Selo tom="perigo">Atrasado</Selo>
                    <Selo tom="destaque">Pré-reserva</Selo>
                    <Selo tom="info">Em teste</Selo>
                    <Selo tom="neutro">Rascunho</Selo>
                    <Selo tom="positivo" pulsando>Nova mensagem</Selo>
                  </div>
                  <div className="mt-5 flex items-end justify-between gap-3">
                    <div>
                      <p className="text-xs text-zinc-400">Recebido no mês</p>
                      <AnimatedCurrency value={valor} className="text-3xl font-bold tabular-nums text-emerald-300" />
                    </div>
                    <Botao variante="secundario" tamanho="pequeno" onClick={() => setValor((atual) => atual + 1250)}>+ R$ 1.250</Botao>
                  </div>
                </Cartao>
              </motion.div>
              <motion.div variants={entrar} className="md:col-span-2">
                <EstadoVazio icone={<Inbox className="h-5 w-5" />} titulo="Nenhum orçamento ainda" descricao="Quando um cliente pedir orçamento pelo WhatsApp ou pelo formulário, ele aparece aqui." acao={<Botao tamanho="pequeno" icone={<Plus className="h-4 w-4" />}>Novo orçamento</Botao>} />
              </motion.div>
            </>
          )}

          {aba === 'formulario' && (
            <motion.div variants={entrar} className="md:col-span-2">
              <Cartao>
                <CabecalhoCartao titulo="Formulário padrão" descricao="Obrigatório com asterisco vermelho; o botão diz o que falta." />
                <LegendaObrigatorio className="mt-5" />
                <div className="mt-3 grid gap-4 sm:grid-cols-2">
                  <Campo rotulo="Nome do cliente" obrigatorio value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Ana Souza" />
                  <Selecao rotulo="Tipo de trabalho" defaultValue="casamento">
                    <option value="casamento">Casamento</option>
                    <option value="ensaio">Ensaio</option>
                    <option value="evento">Evento</option>
                  </Selecao>
                  <Campo rotulo="E-mail" type="email" dica="Para onde vai o contrato." placeholder="cliente@exemplo.com" />
                  <Campo rotulo="Telefone" erro="Confira o número: faltam dígitos." defaultValue="(82) 9999" />
                  <AreaTexto rotulo="Observações" className="sm:col-span-2" placeholder="Detalhes do pedido" />
                </div>
                <div className="mt-5">
                  <Botao desabilitadoPorque={nome.trim() ? undefined : 'Para liberar: escreva o nome do cliente.'} onClick={() => avisar({ tipo: 'sucesso', texto: 'Cliente salvo.' })}>Salvar cliente</Botao>
                </div>
              </Cartao>
            </motion.div>
          )}

          {aba === 'carregando' && (
            <>
              <motion.div variants={entrar}><EsqueletoCartao /></motion.div>
              <motion.div variants={entrar}><EsqueletoCartao linhas={4} /></motion.div>
            </>
          )}
        </motion.div>
      </div>
    </main>
  );
}

export default function VitrineDesign() {
  return (
    <ProvedorAvisos>
      <Conteudo />
    </ProvedorAvisos>
  );
}
