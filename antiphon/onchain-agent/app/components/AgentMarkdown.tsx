"use client";

import { Children, Fragment, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Components } from "react-markdown";

/** Models use `<br>` for line breaks inside table cells. Markdown leaves that tag as text. */
function withBreaks(children: ReactNode): ReactNode {
  return Children.map(children, (child) => {
    if (typeof child !== "string" || !/<br\s*\/?>/i.test(child)) return child;
    const parts = child.split(/<br\s*\/?>/gi);
    return parts.map((part, i) => (
      <Fragment key={i}>
        {i > 0 ? <br /> : null}
        {part}
      </Fragment>
    ));
  });
}

const markdownComponents: Components = {
  a: ({ href, children, ...props }) => (
    <a
      href={href}
      className="text-[#5eead4] underline underline-offset-2 hover:text-[#7ee2b8]"
      target="_blank"
      rel="noopener noreferrer"
      {...props}
    >
      {withBreaks(children)}
    </a>
  ),
  h2: ({ children }) => (
    <h2 className="text-[15px] font-medium text-primary mt-4 mb-2 first:mt-0">
      {withBreaks(children)}
    </h2>
  ),
  h3: ({ children }) => (
    <h3 className="text-[13.5px] font-medium text-primary/90 mt-3 mb-1.5">
      {withBreaks(children)}
    </h3>
  ),
  p: ({ children }) => (
    <p className="text-[13px] text-[#e9e4d9] leading-relaxed my-2 first:mt-0 last:mb-0">
      {withBreaks(children)}
    </p>
  ),
  ul: ({ children }) => (
    <ul className="text-[13px] text-[#d8d2c6] my-2 pl-5 list-disc space-y-1">
      {children}
    </ul>
  ),
  ol: ({ children }) => (
    <ol className="text-[13px] text-[#d8d2c6] my-2 pl-5 list-decimal space-y-1">
      {children}
    </ol>
  ),
  li: ({ children }) => <li className="leading-relaxed">{withBreaks(children)}</li>,
  blockquote: ({ children }) => (
    <blockquote className="border-l-2 border-[#b39dfa]/50 pl-3 my-2 text-[#a9a296] italic text-[13px]">
      {withBreaks(children)}
    </blockquote>
  ),
  table: ({ children }) => (
    <div className="my-3 overflow-x-auto rounded-lg border border-white/[0.08]">
      <table className="min-w-full text-sm">{children}</table>
    </div>
  ),
  thead: ({ children }) => (
    <thead className="bg-white/[0.04] text-[#f6f1e6]">{children}</thead>
  ),
  tbody: ({ children }) => <tbody className="divide-y divide-white/5">{children}</tbody>,
  tr: ({ children }) => <tr>{children}</tr>,
  th: ({ children }) => (
    <th className="px-3 py-2 text-left font-medium text-[#f6f1e6]">{withBreaks(children)}</th>
  ),
  td: ({ children }) => (
    <td className="px-3 py-2 align-top break-words text-[#d8d2c6]">{withBreaks(children)}</td>
  ),
  pre: ({ children }) => (
    <pre className="my-2 overflow-x-auto rounded-lg bg-black/40 border border-white/[0.08] p-3 text-[11.5px] font-mono text-[#d8d2c6]">
      {children}
    </pre>
  ),
  code: ({ className, children, ...props }) => {
    const isBlock = Boolean(className?.includes("language-"));
    if (isBlock) {
      return (
        <code className={`${className ?? ""} text-[#b39dfa]`} {...props}>
          {children}
        </code>
      );
    }
    return (
      <code
        className="bg-white/10 rounded px-1.5 py-0.5 text-xs font-mono text-[#b39dfa]"
        {...props}
      >
        {children}
      </code>
    );
  },
  hr: () => <hr className="my-4 border-white/[0.08]" />,
  strong: ({ children }) => (
    <strong className="font-medium text-[#f6f1e6]">{withBreaks(children)}</strong>
  ),
};

export function AgentMarkdown({ content }: { content: string }) {
  return (
    <div className="agent-markdown prose prose-sm prose-invert max-w-none prose-p:my-0 prose-headings:scroll-mt-4">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
        {content}
      </ReactMarkdown>
    </div>
  );
}
