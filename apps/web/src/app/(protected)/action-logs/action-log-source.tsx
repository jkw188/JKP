import { actionLogSourceSchema } from '@jkp/contracts';

export function ActionLogSource({ source }: { source: string | null }) {
  const url = actionLogSourceSchema.safeParse(source);
  if (!url.success || !url.data) return source;
  return (
    <a href={url.data} target="_blank" rel="noopener noreferrer"
      className="font-semibold text-teal-800 underline underline-offset-2">
      Mở
    </a>
  );
}
