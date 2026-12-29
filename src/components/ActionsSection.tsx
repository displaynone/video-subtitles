type ActionsSectionProps = {
  running: boolean;
  status: string;
  onRun: () => void;
};

export function ActionsSection({ running, status, onRun }: ActionsSectionProps) {
  if (!status && !running) {
    return null;
  }

  return (
    <section className="status-line">
      <button className="btn btn-sm btn-primary" disabled={running} onClick={onRun}>
        {running ? <span className="loading loading-spinner loading-xs" /> : null}
        Generar
      </button>
      <span className="status-text">{running ? 'Procesando...' : status}</span>
    </section>
  );
}
