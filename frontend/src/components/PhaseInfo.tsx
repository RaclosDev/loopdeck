import InfoPopover from './InfoPopover';

const PHASES = [
  { name: 'Nuevas', text: 'Todavía no las has estudiado ninguna vez.' },
  {
    name: 'Aprendiendo',
    text: 'Las has empezado o las has fallado: vuelven enseguida hasta que te las sabes.',
  },
  {
    name: 'Revisión',
    text: 'Ya te las sabes: salen cada vez más espaciadas para que no se te olviden.',
  },
];

/** Las tres fases de una tarjeta. */
export default function PhaseInfo() {
  return (
    <InfoPopover
      className="phase-info"
      label="Qué significan Nuevas, Aprendiendo y Revisión"
      items={PHASES}
    />
  );
}
