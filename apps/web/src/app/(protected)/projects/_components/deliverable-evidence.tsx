export function DeliverableEvidence({ deliverableId }: { deliverableId: string }) {
  return (
    <details id="evidence" data-deliverable-id={deliverableId} className="rounded-xl border border-slate-200 bg-white p-5">
      <summary className="cursor-pointer text-base font-semibold">Minh chứng</summary>
      <p className="mt-3 text-sm text-slate-600">Tệp và liên kết minh chứng sẽ khả dụng khi US-19 được triển khai.</p>
    </details>
  );
}
