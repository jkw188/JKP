import Link from 'next/link';
import { getRoadmaps, requireLearningAccess } from '@/lib/learning-management';
import { LearningDescription, LearningProgress } from './_components/learning-display';
import { LearningEditor } from './_components/learning-editor';

export default async function RoadmapsPage() {
  const { canWrite } = await requireLearningAccess();
  const { items } = await getRoadmaps();
  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold tracking-tight">Lộ trình học tập</h1>
      {canWrite && <LearningEditor kind="lộ trình" path="/learning/roadmaps" />}
      {items.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-700">Chưa có lộ trình.</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {items.map(item => (
            <li key={item.id} className="min-w-0 space-y-3 rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="wrap-break-word font-semibold">
                <Link href={`/learning/roadmaps/${item.id}`} className="text-teal-800 hover:underline">{item.title}</Link>
              </h2>
              <LearningDescription text={item.description} />
              <LearningProgress value={item.progress} label="Tiến độ lộ trình" />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
