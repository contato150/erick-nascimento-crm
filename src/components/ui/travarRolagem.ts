/**
 * Trava a rolagem da página enquanto alguma janela estiver aberta.
 *
 * Usa um contador: várias janelas (ou a mesma janela registrada em dois
 * lugares) podem travar ao mesmo tempo, e a rolagem só volta quando a última
 * for fechada. Antes cada janela guardava o "overflow anterior" e o
 * restaurava ao fechar; quando duas fechavam fora de ordem, a página ficava
 * presa sem rolar.
 */
let travasAtivas = 0;

export function travarRolagem(): () => void {
  if (typeof document === 'undefined') return () => {};
  if (travasAtivas === 0) document.body.style.overflow = 'hidden';
  travasAtivas += 1;
  let liberada = false;
  return () => {
    if (liberada) return;
    liberada = true;
    travasAtivas = Math.max(0, travasAtivas - 1);
    if (travasAtivas === 0) document.body.style.removeProperty('overflow');
  };
}
