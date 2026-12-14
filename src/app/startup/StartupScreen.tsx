// Start screen (R9): each check with pass or fail and a plain-language fix,
// a "Copy diagnostics" button, and the way into the editor.

import { useState } from 'react';
import { diagnosticsReport, exportAllowed, exportBlockReasons, type CheckResult, type ReportContext } from './checks';
import './startup.css';

export interface StartupScreenProps {
  results: CheckResult[] | null;
  report: () => ReportContext;
  copy: (text: string) => Promise<boolean>;
  onContinue: () => void;
  onRerun: () => void;
  /** Opens the new-project flow (brand kit + template gallery). */
  onNewProject?: () => void;
  /** Opens showcase mode. */
  onShowcase?: () => void;
}

const ICON = { pass: '✔', fail: '✖', warn: '!', info: 'i' } as const;

export function StartupScreen({ results, report, copy, onContinue, onRerun, onNewProject, onShowcase }: StartupScreenProps) {
  const [copied, setCopied] = useState<string>('');
  const [shown, setShown] = useState<string | null>(null);
  const doCopy = async () => {
    if (!results) return;
    const text = diagnosticsReport(results, report());
    const ok = await copy(text);
    setCopied(ok ? 'Copied. Paste it into the chat.' : 'Could not copy; select the text below and copy it by hand.');
    if (!ok) setShown(text);
  };
  const allowed = results ? exportAllowed(results) : false;
  return (
    <div className="startup">
      <h1>Vertical Studio</h1>
      <p className="muted">Checking this browser before you start.</p>
      {!results && <p>Running checks…</p>}
      {results && (
        <>
          <table className="checks">
            <tbody>
              {results.map((r) => (
                <tr key={r.id} className={`check-${r.status}`}>
                  <td className="icon" aria-label={r.status}>
                    {ICON[r.status]}
                  </td>
                  <td>
                    <div className="check-label">
                      {r.label}
                      {r.required && <span className="muted"> (needed to export)</span>}
                    </div>
                    <div className="check-detail">{r.detail}</div>
                    {r.fix && r.status !== 'pass' && <div className="check-fix">{r.fix}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {allowed ? (
            <p className="ok">Everything needed to export works in this browser.</p>
          ) : (
            <div className="blocked">
              <strong>Export is turned off</strong> until these are fixed:
              <ul>
                {exportBlockReasons(results).map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
              You can still open the editor and prepare a project.
            </div>
          )}
          <div className="startup-actions">
            <button className="primary" onClick={onContinue}>
              Continue the current project
            </button>
            {onNewProject && <button onClick={onNewProject}>New project</button>}
            {onShowcase && <button onClick={onShowcase}>Showcase</button>}
            <button onClick={() => void doCopy()}>Copy diagnostics</button>
            <button onClick={onRerun}>Check again</button>
          </div>
          {copied && <p className="muted">{copied}</p>}
          {shown && <textarea className="report" readOnly value={shown} rows={14} />}
        </>
      )}
    </div>
  );
}
