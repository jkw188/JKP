import { ButtonLink } from '@/components/ui/button';

export default function ProjectNotFound() {
  return (
    <section>
      <h1 className="text-2xl font-bold">Dự án không khả dụng</h1>
      <ButtonLink className="mt-5" href="/projects" variant="outline">Về danh sách dự án</ButtonLink>
    </section>
  );
}
