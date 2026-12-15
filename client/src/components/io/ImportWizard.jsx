import { useEffect, useRef, useState } from 'react';
import { Upload, FileSpreadsheet, CheckCircle2, AlertTriangle, Copy, ArrowRight, ArrowLeft, Download } from 'lucide-react';
import clsx from 'clsx';
import { Modal, Button, Select, Badge, Checkbox, Spinner } from '../ui';
import { api, download, errorMessage } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { t as $t } from '../../i18n';


const STEPS = ['Upload', 'Map columns', 'Review', 'Done'];

/**
 * 4-step import: upload → map columns → validate & review (errors, duplicates) → commit.
 * Nothing is written until the user confirms on the review step.
 */
export function ImportWizard({ entity, label, open, onClose, onImported }) {
  const toast = useToast();
  const [step, setStep] = useState(0);
  const [fields, setFields] = useState([]);
  const [file, setFile] = useState(null);
  const [mapping, setMapping] = useState({});
  const [validation, setValidation] = useState(null);
  const [includeDuplicates, setIncludeDuplicates] = useState(false);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [drag, setDrag] = useState(false);
  const input = useRef(null);

  useEffect(() => {
    if (!open) return;
    setStep(0); setFile(null); setMapping({}); setValidation(null); setResult(null); setError(null); setIncludeDuplicates(false);
    api.get(`/io/import/${entity}/fields`).then((r) => setFields(r.data.fields)).catch((e) => setError(errorMessage(e)));
  }, [open, entity]);

  const upload = async (f) => {
    if (!f) return;
    if (!/\.(xlsx|csv)$/i.test(f.name)) return setError('Please choose an .xlsx or .csv file');
    setBusy(true); setError(null);
    try {
      const fd = new FormData();
      fd.append('file', f);
      const { data } = await api.post(`/io/import/${entity}/parse`, fd);
      setFile(data); setMapping(data.mapping); setStep(1);
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };

  const validate = async () => {
    setBusy(true); setError(null);
    try {
      const { data } = await api.post(`/io/import/${entity}/validate`, { rows: file.rows, mapping: clean(mapping) });
      setValidation(data); setStep(2);
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };

  const commit = async () => {
    setBusy(true); setError(null);
    try {
      const { data } = await api.post(`/io/import/${entity}/commit`, { rows: file.rows, mapping: clean(mapping), includeDuplicates, fileName: file.fileName });
      setResult(data); setStep(3); onImported?.();
      toast.success($t("Import complete"), `${data.created} record(s) created`);
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };

  const clean = (m) => Object.fromEntries(Object.entries(m).filter(([, v]) => v));
  const missingRequired = fields.filter((f) => f.required && !mapping[f.key]);
  const importable = validation ? validation.summary.valid - (includeDuplicates ? 0 : validation.summary.duplicates) : 0;

  const footer = (
    <div className="flex w-full items-center justify-between gap-2">
      <div>{step > 0 && step < 3 && <Button variant="ghost" icon={ArrowLeft} onClick={() => setStep(step - 1)}>{$t("Back")}</Button>}</div>
      <div className="flex gap-2">
        {step === 1 && <Button iconRight={ArrowRight} onClick={validate} loading={busy} disabled={missingRequired.length > 0}>{$t("Validate data")}</Button>}
        {step === 2 && <Button onClick={commit} loading={busy} disabled={importable <= 0}>{$t("Import")}{' '}{importable}{' '}{$t("record")}{importable === 1 ? '' : 's'}</Button>}
        {step === 3 && <Button onClick={onClose}>{$t("Done")}</Button>}
        {step === 0 && <Button variant="secondary" onClick={onClose}>{$t("Cancel")}</Button>}
      </div>
    </div>
  );

  return (
    <Modal open={open} onClose={onClose} title={`Import ${label}`} subtitle={$t("Upload an Excel or CSV file. You'll review everything before it is saved.")} icon={Upload} size="lg" footer={footer}>
      <ol className="flex items-center gap-2 mb-5">
        {STEPS.map((s, i) => (
          <li key={s} className="flex items-center gap-2 flex-1 last:flex-none">
            <span className={clsx('grid place-items-center size-6 rounded-full text-[11px] font-bold shrink-0', i < step ? 'bg-emerald-500 text-white' : i === step ? 'bg-brand text-on-brand' : 'bg-surface-3 text-ink-3')}>{i < step ? '✓' : i + 1}</span>
            <span className={clsx('text-[12.5px] font-semibold hidden sm:inline', i === step ? 'text-ink' : 'text-ink-3')}>{$t(s)}</span>
            {i < STEPS.length - 1 && <span className="flex-1 h-px bg-line" />}
          </li>
        ))}
      </ol>

      {error && <div className="mb-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 px-3.5 py-2.5 text-[13px]" role="alert">{error}</div>}

      {step === 0 && (
        <div>
          <div
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); upload(e.dataTransfer.files[0]); }}
            onClick={() => input.current?.click()}
            className={clsx('rounded-2xl border-2 border-dashed p-10 text-center cursor-pointer transition-colors', drag ? 'border-brand bg-brand-soft' : 'border-line-strong hover:border-brand hover:bg-surface-2')}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => e.key === 'Enter' && input.current?.click()}
          >
            {busy ? <Spinner className="size-7 mx-auto" /> : <FileSpreadsheet className="size-9 mx-auto text-brand" />}
            <p className="mt-3 font-semibold text-ink">{$t("Drop your file here or click to browse")}</p>
            <p className="text-[12.5px] text-ink-3 mt-1">{$t(".xlsx or .csv · up to 5,000 rows · first row must contain headers")}</p>
            <input ref={input} type="file" accept=".xlsx,.csv" className="hidden" onChange={(e) => upload(e.target.files[0])} />
          </div>
          <div className="mt-4 flex items-center justify-between text-[13px]">
            <span className="text-ink-3">{$t("Need a starting point?")}</span>
            <Button variant="ghost" size="sm" icon={Download} onClick={() => download(`/io/import/${entity}/template`).catch((e) => toast.error($t("Download failed"), errorMessage(e)))}>{$t("Download template")}</Button>
          </div>
        </div>
      )}

      {step === 1 && file && (
        <div>
          <p className="text-[13px] text-ink-2 mb-3"><b>{file.fileName}</b> · {file.rows.length}{' '}{$t("rows ·")}{' '}{file.headers.length}{' '}{$t("columns. Match each field to a column in your file.")}</p>
          <div className="rounded-xl border border-line divide-y divide-line">
            {fields.map((f) => (
              <div key={f.key} className="grid sm:grid-cols-[1fr_1.2fr_1fr] items-center gap-3 px-3.5 py-2.5">
                <div className="text-[13px] font-semibold text-ink">{f.label}{f.required && <span className="text-rose-500"> *</span>}{f.values && <div className="text-[11px] font-normal text-ink-3 truncate">e.g. {f.values.slice(0, 3).join(', ').toLowerCase()}</div>}</div>
                <Select value={mapping[f.key] ?? ''} onChange={(e) => setMapping({ ...mapping, [f.key]: e.target.value })} placeholder={$t("— Skip this field —")} options={file.headers.map((h) => ({ value: h, label: h }))} invalid={f.required && !mapping[f.key]} />
                <div className="text-[12px] text-ink-3 truncate font-mono">{mapping[f.key] ? String(file.rows[0]?.[mapping[f.key]] ?? '') || '(empty)' : ''}</div>
              </div>
            ))}
          </div>
          {missingRequired.length > 0 && <p className="mt-3 text-[12.5px] text-rose-500">{$t("Map required field(s):")}{' '}{missingRequired.map((f) => f.label).join(', ')}</p>}
        </div>
      )}

      {step === 2 && validation && (
        <div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
            {[['Rows', validation.summary.total, 'text-ink'], ['Valid', validation.summary.valid, 'text-emerald-600'], ['With errors', validation.summary.invalid, 'text-rose-600'], ['Duplicates', validation.summary.duplicates, 'text-amber-600']].map(([l, v, c]) => (
              <div key={l} className="rounded-xl bg-surface-2 border border-line p-3"><div className="text-[11.5px] text-ink-3 font-semibold">{l}</div><div className={clsx('text-xl font-extrabold tabular-nums', c)}>{v}</div></div>
            ))}
          </div>
          {validation.summary.duplicates > 0 && <Checkbox className="mb-3" checked={includeDuplicates} onChange={setIncludeDuplicates} label={$t("Import duplicates anyway (not recommended)")} />}
          <div className="rounded-xl border border-line max-h-72 overflow-y-auto divide-y divide-line">
            {validation.results.filter((r) => r.errors.length || r.duplicate).slice(0, 300).map((r) => (
              <div key={r.row} className="flex items-start gap-3 px-3.5 py-2.5 text-[13px]">
                {r.errors.length ? <AlertTriangle className="size-4 text-rose-500 mt-0.5 shrink-0" /> : <Copy className="size-4 text-amber-500 mt-0.5 shrink-0" />}
                <span className="font-mono text-ink-3 w-14 shrink-0">{$t("Row")}{' '}{r.row}</span>
                <span className="text-ink-2">{r.errors.length ? r.errors.join(' · ') : r.duplicate === 'exists' ? $t("Already exists in the system") : $t("Duplicate of an earlier row in this file")}</span>
              </div>
            ))}
            {!validation.results.some((r) => r.errors.length || r.duplicate) && <div className="p-6 text-center text-[13px] text-emerald-600 flex items-center justify-center gap-2"><CheckCircle2 className="size-4" />{$t("All rows are valid and unique.")}</div>}
          </div>
          <p className="mt-3 text-[12px] text-ink-3">{$t("Rows with errors are skipped. Fix them in your file and re-import if needed.")}</p>
        </div>
      )}

      {step === 3 && result && (
        <div className="text-center py-6">
          <CheckCircle2 className="size-12 text-emerald-500 mx-auto" />
          <h3 className="mt-3 font-bold text-lg">{$t("Import finished")}</h3>
          <div className="mt-4 flex justify-center gap-2 flex-wrap">
            <Badge tone="emerald">{result.created}{' '}{$t("created")}</Badge>
            <Badge tone="amber">{result.skipped}{' '}{$t("duplicates skipped")}</Badge>
            <Badge tone="rose">{result.failed}{' '}{$t("failed")}</Badge>
          </div>
          {result.failures?.length > 0 && (
            <div className="mt-4 text-start rounded-xl border border-line max-h-40 overflow-y-auto divide-y divide-line">
              {result.failures.slice(0, 100).map((f) => <div key={f.row} className="px-3 py-2 text-[12.5px]"><b className="font-mono">{$t("Row")}{' '}{f.row}</b> — {f.errors.join(' · ')}</div>)}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
