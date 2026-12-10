// The Claude desk: pick a job, then either run it here with your own key or copy the prompt into any
// Claude chat and paste the answer back. Both routes end at the same "apply" step, with undo.
import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router';
import { ArrowBendDownLeft, CopySimple, DownloadSimple, Play } from '@phosphor-icons/react';
import { askClaude } from '@/engine/integrations.js';
import { copyText, download, toast } from '@/engine/host.js';
import { nameOf, slugify } from '@/engine/utils.js';
import { allPages, current, findPage, useEngine } from '@/store';
import { Dialog, Field, Select, TabBar } from '@/ui/kit';
import { JOBS, contextPack, jobById } from './claudeJobs';

let preset: { job?: string; page?: string } = {};
let opener: (() => void) | null = null;
/** Open the desk from any screen with a job and page already chosen. */
export function openClaudeDesk(job?: string, page?: string) {
  preset = { job, page };
  opener?.();
}

export function ClaudeBridge({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const S = useEngine();
  const loc = useLocation();
  const [tab, setTab] = useState<'job' | 'paste' | 'pack'>('job');
  const [jobId, setJobId] = useState(JOBS[0].id);
  const [pageId, setPageId] = useState('');
  const [note, setNote] = useState('');
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');

  useEffect(() => {
    opener = () => onOpenChange(true);
    return () => {
      opener = null;
    };
  }, [onOpenChange]);

  useEffect(() => {
    if (!open) return;
    const onPage = loc.pathname.match(/^\/page\/([^/]+)/)?.[1];
    setTab('job');
    setAnswer('');
    setResult('');
    setNote('');
    if (preset.job) setJobId(preset.job);
    setPageId(preset.page || (onPage ? decodeURIComponent(onPage) : ''));
    preset = {};
  }, [open]);

  const job = jobById(jobId);
  const page = pageId ? findPage(pageId) : null;
  const hasKey = !!(S.ws.settings.anthropicKey || '').trim();
  const pages = useMemo(() => (open ? allPages().map(e => ({ value: e.page.id, label: nameOf(e.page) })) : []), [open]);

  let prompt = '',
    promptError = '';
  try {
    if (open) prompt = job.build(page, note.trim());
  } catch (e: any) {
    promptError = e.message;
  }

  const apply = (text: string) => {
    try {
      const msg = job.apply(text, page);
      setResult(msg);
      toast(msg);
      setAnswer('');
    } catch (e: any) {
      toast(e.message || 'Could not read this answer.');
    }
  };
  const run = async () => {
    setBusy(true);
    setResult('');
    try {
      const out = await askClaude(prompt, { system: job.system, maxTokens: job.maxTokens });
      apply(out);
    } catch (e: any) {
      toast(e.message || 'Claude could not finish this job.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      width={820}
      title="Claude desk"
      description={`Working on ${current().client.name}: ${current().project.name}. Every change Claude makes can be undone.`}
    >
      <TabBar
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'job', label: '1. Give Claude a job' },
          { id: 'paste', label: '2. Paste an answer' },
          { id: 'pack', label: 'Take the project to Claude' }
        ]}
      />
      {tab !== 'pack' && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field label="Job">
            <Select value={jobId} onChange={v => (setJobId(v), setResult(''))} options={JOBS.map(j => ({ value: j.id, label: j.label }))} />
          </Field>
          <Field label="Page" hint={job.needsPage ? undefined : 'This job covers the whole project.'}>
            <Select value={pageId} onChange={setPageId} options={pages} placeholder="Choose a page" disabled={!job.needsPage} />
          </Field>
        </div>
      )}

      {tab === 'job' && (
        <div className="mt-3">
          <p className="text-[13.5px] text-ink-2">{job.what}</p>
          <Field label="Anything Claude should know (optional)" className="mt-3">
            <input className="input" value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. UK audience, avoid medical claims, we do not serve children" />
          </Field>
          <div className="field-label mt-4">The prompt Claude gets</div>
          {promptError ? <div className="well px-4 py-3 text-[13.5px] text-ink-2">{promptError}</div> : <pre className="code-block max-h-[220px] overflow-auto whitespace-pre-wrap">{prompt}</pre>}
          {result && <div className="chip chip-good mt-3 !h-auto whitespace-normal !rounded-[12px] !px-3 !py-2 text-left">{result}</div>}
          <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
            {!hasKey && <span className="t-meta mr-auto">No Claude key saved, so copy the prompt into Claude and paste the answer in step 2.</span>}
            <button className="btn btn-outline" disabled={!prompt} onClick={() => copyText((job.system ? job.system + '\n\n' : '') + prompt).then(() => setTab('paste'))}>
              <CopySimple size={15} /> Copy prompt
            </button>
            {hasKey && (
              <button className="btn" disabled={!prompt || busy} onClick={run}>
                <Play size={15} weight="fill" /> {busy ? 'Claude is working…' : 'Run here'}
              </button>
            )}
          </div>
        </div>
      )}

      {tab === 'paste' && (
        <div className="mt-3">
          <Field label="Claude's answer" hint={job.answer === 'json' ? 'Paste the whole answer. The list inside it is found automatically.' : 'Paste the whole answer as Claude wrote it.'}>
            <textarea className="textarea min-h-[240px] font-mono !text-[12.5px]" value={answer} onChange={e => setAnswer(e.target.value)} placeholder="Paste here" />
          </Field>
          {result && <div className="chip chip-good mt-3 !h-auto whitespace-normal !rounded-[12px] !px-3 !py-2 text-left">{result}</div>}
          <div className="mt-4 flex justify-end gap-2">
            <button className="btn" disabled={!answer.trim() || (job.needsPage && !page)} onClick={() => apply(answer)}>
              <ArrowBendDownLeft size={15} /> Put it in the project
            </button>
          </div>
        </div>
      )}

      {tab === 'pack' && (
        <div className="mt-4 flex flex-col gap-3">
          <p className="text-[13.5px] text-ink-2">
            One file with the topical map, every page's keywords, titles, links and entities. Add it to a Claude project or open it in Claude Code, and Claude can plan against the real data. It holds no passwords or API keys.
          </p>
          <pre className="code-block max-h-[260px] overflow-auto whitespace-pre-wrap">{open ? contextPack().slice(0, 2400) + '\n…' : ''}</pre>
          <div className="flex flex-wrap justify-end gap-2">
            <button className="btn btn-outline" onClick={() => copyText(contextPack())}>
              <CopySimple size={15} /> Copy all
            </button>
            <button className="btn" onClick={() => download(`${slugify(current().project.name) || 'project'}-for-claude.md`, contextPack(), 'text/markdown')}>
              <DownloadSimple size={15} /> Download the file
            </button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
