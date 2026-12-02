import { ButtonLink } from '@/components/ui/button';

export default function QuarterProjectNotFound() {
  return (
    <section>
      <h1 className="text-2xl font-bold">Không tìm thấy dự án quý</h1>
      <ButtonLink className="mt-5" href="/quarter-projects" variant="outline">Về danh sách</ButtonLink>
    </section>
  );
}
