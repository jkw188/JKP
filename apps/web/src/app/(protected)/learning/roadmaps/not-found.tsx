import { ButtonLink } from '@/components/ui/button';

export default function LearningNotFound() {
  return (
    <section>
      <h1 className="text-2xl font-bold">Bản ghi học tập không khả dụng</h1>
      <ButtonLink className="mt-5" href="/learning/roadmaps" variant="outline">Về danh sách lộ trình</ButtonLink>
    </section>
  );
}
