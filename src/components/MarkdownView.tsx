import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Check, Copy } from 'lucide-react';

interface MarkdownViewProps {
  content: string;
}

function CodeBlock({ className, children }: { className?: string; children: string }) {
  const [copied, setCopied] = useState(false);
  const langMatch = /language-(\w+)/.exec(className || '');
  const lang = langMatch?.[1] || 'code';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(children);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  return (
    <div dir="ltr" className="my-3 overflow-hidden rounded-xl border border-slate-200 dark:border-white/10 bg-slate-950 text-slate-100 text-left">
      <div className="flex items-center justify-between border-b border-white/10 bg-white/5 px-3.5 py-2 text-xs text-slate-400">
        <span className="font-mono">{lang}</span>
        <button
          type="button"
          onClick={handleCopy}
          aria-label={`Copy ${lang} code`}
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-cyan-400" /> : <Copy className="h-3.5 w-3.5" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 font-mono text-xs leading-relaxed">
        <code>{children}</code>
      </pre>
    </div>
  );
}

export function MarkdownView({ content }: MarkdownViewProps) {
  return (
    <div dir="auto" className="prose-omnix text-sm leading-relaxed text-slate-800 dark:text-slate-100 space-y-2.5 break-words">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => <h1 className="font-display text-xl font-semibold mt-4 mb-2 text-slate-950 dark:text-white">{children}</h1>,
          h2: ({ children }) => <h2 className="font-display text-lg font-semibold mt-3.5 mb-1.5 text-slate-950 dark:text-white">{children}</h2>,
          h3: ({ children }) => <h3 className="font-display text-base font-semibold mt-3 mb-1 text-slate-900 dark:text-slate-100">{children}</h3>,
          p: ({ children }) => <p className="leading-relaxed">{children}</p>,
          ul: ({ children }) => <ul className="list-disc ps-5 space-y-1">{children}</ul>,
          ol: ({ children }) => <ol className="list-decimal ps-5 space-y-1">{children}</ol>,
          li: ({ children }) => <li className="leading-relaxed">{children}</li>,
          a: ({ href, children }) => {
            const safeHref =
              href && (href.startsWith('http://') || href.startsWith('https://')) ? href : '#';
            return (
              <a
                href={safeHref}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sky-600 dark:text-[#7aa2ff] underline underline-offset-2 hover:text-[#4d7cff]"
              >
                {children}
              </a>
            );
          },
          blockquote: ({ children }) => (
            <blockquote className="rounded-lg border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/5 px-3.5 py-2 text-slate-700 dark:text-slate-300">
              {children}
            </blockquote>
          ),
          table: ({ children }) => (
            <div className="my-3 overflow-x-auto rounded-xl border border-slate-200 dark:border-white/10">
              <table className="w-full text-left text-xs">{children}</table>
            </div>
          ),
          th: ({ children }) => (
            <th className="border-b border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/5 px-3 py-2 font-semibold">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="border-b border-slate-200/70 dark:border-white/5 px-3 py-2 tabular-nums">
              {children}
            </td>
          ),
          code: ({ className, children }) => {
            const raw = String(children).replace(/\n$/, '');
            const isBlock = Boolean(className) || raw.includes('\n');
            if (isBlock) {
              return <CodeBlock className={className}>{raw}</CodeBlock>;
            }
            return (
              <code className="rounded bg-slate-200/80 dark:bg-white/10 px-1.5 py-0.5 font-mono text-xs text-violet-700 dark:text-[#7aa2ff]">
                {children}
              </code>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
