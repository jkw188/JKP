'use client';

import {
  knowledgePrioritySchema, knowledgeStatusSchema, normalizeTechnologyKey, type KnowledgeItemQuery, type TechnologyMappingDto,
} from '@jkp/contracts';
import Form from 'next/form';
import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { Button, ButtonLink } from '@/components/ui/button';
import { KnowledgeField } from './knowledge-field';
import { priorityLabels, statusLabels, technologyFields } from './knowledge-options';

export function KnowledgeFilters({ mappings, filters, clearable }: {
  mappings: TechnologyMappingDto[];
  filters: KnowledgeItemQuery;
  clearable: boolean;
}) {
  const fields = technologyFields(mappings);
  const [field, setField] = useState(fields.find(value => normalizeTechnologyKey(value) === normalizeTechnologyKey(filters.field ?? '')) ?? '');
  const [mappingId, setMappingId] = useState(filters.mappingId ?? '');
  const technologies = field ? mappings.filter(mapping => normalizeTechnologyKey(mapping.field) === normalizeTechnologyKey(field)) : mappings;
  const activeFilters = [filters.field, filters.mappingId, filters.status, filters.priority, filters.overdue]
    .filter(value => value !== undefined && value !== '').length;
  return (
    <Form action="/knowledge" className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-32 flex-1">
        <KnowledgeField label="Mã, Topic hoặc Subtopic">
          {attrs => <input {...attrs} type="search" name="q" defaultValue={filters.q ?? ''} />}
        </KnowledgeField>
      </div>
      <Button type="submit" variant="outline">Tìm kiếm</Button>
      {clearable && <ButtonLink href="/knowledge" variant="outline">Xóa bộ lọc</ButtonLink>}
      </div>
      <details className="group">
        <summary className="flex min-h-9 cursor-pointer list-none items-center gap-1.5 rounded-md text-sm font-semibold text-teal-800">
          <ChevronDown size={16} aria-hidden="true" className="group-open:rotate-180" />
          Bộ lọc{activeFilters ? ` (${activeFilters})` : ''}
        </summary>
        <div className="grid grid-cols-2 gap-2 pt-2 xl:grid-cols-5">
        <KnowledgeField label="Field">
          {attrs => (
            <select {...attrs} name="field" value={field} onChange={event => { setField(event.target.value); setMappingId(''); }}>
              <option value="">Tất cả</option>
              {fields.map(value => <option key={value}>{value}</option>)}
            </select>
          )}
        </KnowledgeField>
        <KnowledgeField label="Technology">
          {attrs => (
            <select {...attrs} name="mappingId" value={mappingId} onChange={event => setMappingId(event.target.value)}>
              <option value="">Tất cả</option>
              {technologies.map(mapping => (
                <option key={mapping.id} value={mapping.id}>{field ? mapping.technology : `${mapping.field} / ${mapping.technology}`}</option>
              ))}
            </select>
          )}
        </KnowledgeField>
        <KnowledgeField label="Learning Status">
          {attrs => (
            <select {...attrs} name="status" defaultValue={filters.status ?? ''}>
              <option value="">Tất cả</option>
              {knowledgeStatusSchema.options.map(value => <option key={value} value={value}>{statusLabels[value]}</option>)}
            </select>
          )}
        </KnowledgeField>
        <KnowledgeField label="Priority">
          {attrs => (
            <select {...attrs} name="priority" defaultValue={filters.priority ?? ''}>
              <option value="">Tất cả</option>
              {knowledgePrioritySchema.options.map(value => <option key={value} value={value}>{priorityLabels[value]}</option>)}
            </select>
          )}
        </KnowledgeField>
        <KnowledgeField label="Quá hạn">
          {attrs => (
            <select {...attrs} name="overdue" defaultValue={filters.overdue ?? ''}>
              <option value="">Tất cả</option>
              <option value="true">Quá hạn</option>
              <option value="false">Không quá hạn</option>
            </select>
          )}
        </KnowledgeField>
        </div>
      </details>
    </Form>
  );
}
