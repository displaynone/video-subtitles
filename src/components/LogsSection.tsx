type LogsSectionProps = {
  logs: string[];
};

export function LogsSection({ logs }: LogsSectionProps) {
  return (
    <section className="mt-3">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="m-0  font-semibold">Logs</h3>
        <span className="badge badge-ghost badge-sm">{logs.length} lineas</span>
      </div>
      <pre className="m-0 max-h-56 min-h-28 overflow-auto rounded-lg bg-neutral p-3 text-xs text-neutral-content">
        {logs.length ? logs.join('\n') : 'Esperando ejecucion...'}
      </pre>
    </section>
  );
}
