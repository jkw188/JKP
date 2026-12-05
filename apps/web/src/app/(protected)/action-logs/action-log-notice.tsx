export function ActionLogNotice({ disabled = false }: { disabled?: boolean }) {
  const message = disabled ? 'Action Log đang tắt.' : 'Action Log đang khóa và chỉ cho phép đọc.';
  return disabled
    ? <section className="space-y-4">
      <h1 className="text-3xl font-bold tracking-tight">Action Log</h1>
      <p role="status" className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-700">{message}</p>
    </section>
    : <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">{message}</p>;
}
