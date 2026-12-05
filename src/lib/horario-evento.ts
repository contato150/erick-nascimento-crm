/**
 * Horários de trabalho que passam da meia-noite.
 * Ex.: festa de 20:00 às 02:00 — o fim é no dia seguinte.
 * Regra: se o fim for MENOR que o início, o fim cai no dia seguinte.
 * Fim igual ao início continua inválido (duração zero).
 */

export function terminaNoDiaSeguinte(horaInicio?: string | null, horaFim?: string | null) {
  if (!horaInicio || !horaFim) return false;
  return horaFim < horaInicio;
}

/** Data (AAAA-MM-DD) em que o trabalho termina. */
export function dataDoFim(data: string, horaInicio?: string | null, horaFim?: string | null) {
  if (!terminaNoDiaSeguinte(horaInicio, horaFim) || !/^\d{4}-\d{2}-\d{2}$/.test(data)) return data;
  const [ano, mes, dia] = data.split('-').map(Number);
  return new Date(Date.UTC(ano, mes - 1, dia + 1)).toISOString().slice(0, 10);
}

/** Duração em minutos, contando a virada da meia-noite. */
export function duracaoMinutos(horaInicio: string, horaFim: string) {
  const [hi, mi] = horaInicio.split(':').map(Number);
  const [hf, mf] = horaFim.split(':').map(Number);
  let minutos = hf * 60 + mf - (hi * 60 + mi);
  if (minutos < 0) minutos += 24 * 60;
  return minutos;
}

export function descreverDuracao(horaInicio: string, horaFim: string) {
  const total = duracaoMinutos(horaInicio, horaFim);
  const horas = Math.floor(total / 60);
  const minutos = total % 60;
  if (horas && minutos) return `${horas}h${String(minutos).padStart(2, '0')}`;
  if (horas) return `${horas}h`;
  return `${minutos}min`;
}
