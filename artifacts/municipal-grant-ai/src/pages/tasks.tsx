import { useState } from 'react';
import { PageHeader, usePageTitle } from '@/components/common';
import { TaskList } from '@/components/task-list';
import { cn } from '@/lib/utils';

const FILTERS = ['Pending', 'Completed', 'all'] as const;

export default function TasksPage() {
  usePageTitle('Tasks');
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>(() => window.location.hash.startsWith('#task-') ? 'all' : 'Pending');
  return (
    <div>
      <PageHeader eyebrow="Tasks" title="Team tasks" description="Everything your team owes, across every saved grant. Link a task to a saved grant to see it alongside that record." />
      <div role="tablist" aria-label="Filter tasks by status" className="mb-4 inline-flex rounded-sm border bg-card p-0.5">
        {FILTERS.map((f) => (
          <button key={f} role="tab" aria-selected={filter === f} onClick={() => setFilter(f)} data-testid={`tab-tasks-${f}`}
            className={cn('rounded-[3px] px-3 py-1.5 text-sm font-medium', filter === f ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}>
            {f === 'all' ? 'All' : f}
          </button>
        ))}
      </div>
      <TaskList headerless statusFilter={filter} emptyHint="Add tasks for document gathering, council resolutions, letters of support, and reporting." />
    </div>
  );
}
