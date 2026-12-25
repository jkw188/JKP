import { ButtonLink } from '@/components/ui/button';

export default function LearningNotFound() {
  return (
    <section className="workspace-page">
      <div className="card space-y-3 py-6">
        <h1 className="section-title-accent">Bản ghi học tập không khả dụng</h1>
        <p className="text-xs text-[#a2b0cc]">
          Lộ trình, môn học hoặc bài học bạn tìm không tồn tại hoặc đã bị gỡ.
        </p>
        <div>
          <ButtonLink href="/learning/roadmaps" variant="outline">Về danh sách lộ trình</ButtonLink>
        </div>
      </div>
    </section>
  );
}
