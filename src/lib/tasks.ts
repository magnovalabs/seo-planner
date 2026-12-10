// The project's to-do list. Tasks are typed by hand or added from a finding (a quick win, an audit issue).
import { today, uid } from '@/engine/utils.js';
import { toast } from '@/engine/host.js';
import { commit, projectExtras } from '@/store';

export interface Task {
  id: string;
  title: string;
  note?: string;
  pageId?: string;
  done: boolean;
  doneAt?: string;
  priority: 'High' | 'Medium' | 'Low';
  owner?: string;
  due?: string;
  created: string;
  source?: string;
}

export const tasks = () => projectExtras().tasks as Task[];

export function addTask(t: Partial<Task> & { title: string }, quiet = false) {
  const list = tasks();
  if (list.some(x => !x.done && x.title === t.title)) {
    if (!quiet) toast('That task is already on the list.');
    return null;
  }
  const task: Task = { id: uid(), done: false, priority: 'Medium', created: today(), ...t };
  list.unshift(task);
  commit();
  if (!quiet) toast('Added to Tasks.');
  return task;
}
