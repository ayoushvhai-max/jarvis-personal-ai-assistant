import { memo, useState, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Check, Copy } from 'lucide-react';

interface CodeBlockProps {
  className?: string;
  children?: ReactNode;
}

function CodeBlock({ className, children }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);
  const match = /language-(\w+)/.exec(className || '');
  const language = match?.[1] || '';
  const raw = String(children ?? '').replace(/\n$/, '');

  const isInline = !className && !raw.includes('\n');
  if (isInline) {
    return (
      <code className="px-1.5 py-0.5 rounded-md bg-slate-200/70 dark:bg-cyan-500/12 text-cyan-800 dark:text-cyan-200 text-[0.86em] font-mono">
        {children}
      </code>
    );
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(raw);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="my-3.5 rounded-xl overflow-hidden border border-slate-300/60 dark:border-slate-700/60 bg-[#050911] text-slate-100">
      <div className="flex items-center justify-between px-4 py-2 bg-[#0a1222] border-b border-slate-800/80 text-xs text-slate-400">
        <span className="font-mono text-[11px] tracking-wide text-cyan-300/80">
          {language || 'code'}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 text-xs text-slate-300 hover:text-cyan-300 transition-colors cursor-pointer"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-cyan-400" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="p-4 overflow-x-auto text-[13px] leading-relaxed font-mono text-slate-200">
        <code>{raw}</code>
      </pre>
    </div>
  );
}

export const MarkdownRenderer = memo(function MarkdownRenderer({ content }: { content: string }) {
  return (
    <div className="text-[15px] leading-[1.7] text-slate-800 dark:text-slate-100/95 space-y-2.5 break-words">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          p: ({ children }) => <p className="leading-[1.7]">{children}</p>,
          h1: ({ children }) => (
            <h1 className="text-lg font-semibold text-slate-900 dark:text-white mt-3.5 mb-1.5">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="text-base font-semibold text-slate-900 dark:text-white mt-3 mb-1">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="text-sm font-semibold text-cyan-800 dark:text-cyan-200 mt-2.5 mb-1">
              {children}
            </h3>
          ),
          ul: ({ children }) => <ul className="list-disc pl-5 space-y-1.5 marker:text-cyan-500/70">{children}</ul>,
          ol: ({ children }) => <ol className="list-decimal pl-5 space-y-1.5 marker:text-cyan-500/70">{children}</ol>,
          li: ({ children }) => <li className="leading-relaxed">{children}</li>,
          a: ({ href, children }) => {
            const safeHref =
              href && (href.startsWith('https://') || href.startsWith('http://')) ? href : undefined;
            return (
              <a
                href={safeHref}
                target="_blank"
                rel="noopener noreferrer"
                className="text-cyan-700 dark:text-cyan-300 underline decoration-cyan-500/40 underline-offset-2 hover:decoration-cyan-400"
              >
                {children}
              </a>
            );
          },
          img: ({ src, alt }) => {
            const safeSrc =
              src && (src.startsWith('https://') || src.startsWith('http://')) ? src : undefined;
            if (!safeSrc) return null;
            return (
              <img
                src={safeSrc}
                alt={alt || ''}
                loading="lazy"
                className="max-w-full rounded-xl border border-slate-200 dark:border-slate-800 my-2"
              />
            );
          },
          blockquote: ({ children }) => (
            <blockquote className="px-4 py-2.5 rounded-xl bg-slate-100/80 dark:bg-[#0b1526]/75 border border-slate-200 dark:border-slate-700/60 text-slate-700 dark:text-slate-300 text-sm">
              {children}
            </blockquote>
          ),
          table: ({ children }) => (
            <div className="overflow-x-auto my-3 rounded-xl border border-slate-200 dark:border-slate-800/80">
              <table className="w-full text-sm text-left border-collapse tabular-nums">
                {children}
              </table>
            </div>
          ),
          th: ({ children }) => (
            <th className="px-3.5 py-2.5 bg-slate-100 dark:bg-[#0a1324] font-semibold border-b border-slate-200 dark:border-slate-800">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="px-3.5 py-2.5 border-b border-slate-200/70 dark:border-slate-800/60">
              {children}
            </td>
          ),
          code: ({ className, children }) => (
            <CodeBlock className={className}>{children}</CodeBlock>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
});
