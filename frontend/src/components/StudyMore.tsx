/** Donde irían las tarjetas que aún no han llegado: o están en camino o hay que volver a pedirlas. */
export default function StudyMore({
  failed,
  onRetry,
  onFinish,
}: {
  failed: boolean;
  onRetry: () => void;
  /** Terminar con lo que se lleva hecho, si tiene sentido. */
  onFinish?: () => void;
}) {
  if (!failed)
    return (
      <p className="study-more" role="status">
        Cargando más tarjetas…
      </p>
    );
  return (
    <div className="study-more" role="alert">
      <p>No se han podido cargar más tarjetas. Lo que llevas hecho sigue aquí.</p>
      <button type="button" className="btn btn-primary" onClick={onRetry}>
        Reintentar
      </button>
      {onFinish && (
        <button type="button" className="btn btn-secondary" onClick={onFinish}>
          Terminar aquí
        </button>
      )}
    </div>
  );
}
