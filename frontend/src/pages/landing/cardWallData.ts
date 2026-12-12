/** Tarjetas de ejemplo del muro de la portada: mazo, estado, término, definición, respuesta y cuándo vuelve. */
export type WallCard = {
  deck: string;
  state: 'Nueva' | 'Aprendiendo' | 'Revisión';
  term: string;
  def: string;
  answer?: 'Otra vez' | 'Difícil' | 'Bien' | 'Fácil';
  next?: string;
};

const c = (
  deck: string,
  state: WallCard['state'],
  term: string,
  def: string,
  answer?: WallCard['answer'],
  next?: string,
): WallCard => ({ deck, state, term, def, answer, next });

export const WALL_ROWS: { seconds: number; reverse: boolean; cards: WallCard[] }[] = [
  {
    seconds: 124,
    reverse: false,
    cards: [
      c(
        'Biología · La célula',
        'Revisión',
        'Mitocondria',
        'Orgánulo que produce la energía de la célula (ATP).',
        'Bien',
        '8 días',
      ),
      c(
        'Inglés B2',
        'Aprendiendo',
        'Give up',
        'Rendirse, dejar de intentarlo.',
        'Difícil',
        '10 min',
      ),
      c('Capitales de Europa', 'Revisión', '¿Capital de Suiza?', 'Berna.', 'Fácil', '3 sem.'),
      c(
        'Programación',
        'Nueva',
        'Polimorfismo',
        'Un mismo mensaje, distinto comportamiento según el objeto.',
      ),
      c(
        'Historia de España',
        'Revisión',
        '1812',
        'Se aprueba la Constitución de Cádiz.',
        'Bien',
        '12 días',
      ),
      c('Química', 'Aprendiendo', 'Na', 'Símbolo del sodio.', 'Otra vez', '1 min'),
    ],
  },
  {
    seconds: 98,
    reverse: true,
    cards: [
      c('Inglés B2', 'Revisión', 'Look after', 'Cuidar de alguien o de algo.', 'Fácil', '1 mes'),
      c(
        'Biología · La célula',
        'Aprendiendo',
        'Ribosoma',
        'Fabrica proteínas a partir del ARN mensajero.',
        'Otra vez',
        '1 min',
      ),
      c('Capitales de Europa', 'Nueva', '¿Capital de Letonia?', 'Riga.'),
      c(
        'Programación',
        'Revisión',
        'Herencia',
        'Una clase reutiliza y amplía lo que define otra.',
        'Bien',
        '5 días',
      ),
      c('Anatomía', 'Revisión', 'Fémur', 'El hueso más largo del cuerpo humano.', 'Bien', '2 sem.'),
      c(
        'Historia de España',
        'Aprendiendo',
        '1492',
        'Toma de Granada y primer viaje de Colón.',
        'Difícil',
        '1 día',
      ),
    ],
  },
  {
    seconds: 146,
    reverse: false,
    cards: [
      c('Química', 'Revisión', 'Fe', 'Símbolo del hierro.', 'Fácil', '2 meses'),
      c('Inglés B2', 'Nueva', 'Run out of', 'Quedarse sin algo.'),
      c(
        'Biología · La célula',
        'Revisión',
        'Ósmosis',
        'Paso de agua a través de una membrana semipermeable.',
        'Difícil',
        '2 días',
      ),
      c(
        'Capitales de Europa',
        'Revisión',
        '¿Capital de Eslovaquia?',
        'Bratislava.',
        'Bien',
        '9 días',
      ),
      c(
        'Programación',
        'Aprendiendo',
        'Encapsulación',
        'Ocultar el estado interno y exponer solo lo necesario.',
        'Bien',
        '1 día',
      ),
      c('Inglés B2', 'Revisión', 'Put off', 'Aplazar algo para más tarde.', 'Otra vez', '10 min'),
    ],
  },
  {
    seconds: 82,
    reverse: true,
    cards: [
      c(
        'Historia de España',
        'Revisión',
        '1978',
        'Se aprueba la Constitución vigente.',
        'Fácil',
        '6 sem.',
      ),
      c(
        'Biología · La célula',
        'Nueva',
        'Fotosíntesis',
        'Convierte luz, agua y CO₂ en glucosa y oxígeno.',
      ),
      c(
        'Inglés B2',
        'Aprendiendo',
        'Come across',
        'Encontrarse con algo por casualidad.',
        'Bien',
        '1 día',
      ),
      c(
        'Anatomía',
        'Aprendiendo',
        'Diafragma',
        'Músculo principal de la respiración.',
        'Difícil',
        '10 min',
      ),
      c(
        'Capitales de Europa',
        'Revisión',
        '¿Capital de Países Bajos?',
        'Ámsterdam.',
        'Bien',
        '3 sem.',
      ),
      c('Química', 'Revisión', 'pH 7', 'Disolución neutra, como el agua pura.', 'Fácil', '1 mes'),
    ],
  },
];
