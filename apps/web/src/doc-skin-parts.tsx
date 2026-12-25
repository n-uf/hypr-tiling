import * as React from "react";

export type DocInline =
  | string
  | { readonly code: string }
  | { readonly em: string }
  | { readonly link: string; readonly href: string };

export type DocParagraph = ReadonlyArray<DocInline>;

export interface IntroLink {
  readonly label: string;
  readonly href: string;
}

export function SkinLink({
  href,
  className,
  children,
}: {
  href: string;
  className: string;
  children: React.ReactNode;
}): React.ReactElement {
  const external: boolean = /^https?:\/\//i.test(href);
  return (
    <a
      href={href}
      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      className={className}
    >
      {children}
    </a>
  );
}

export function DocInlineSegments({
  paragraph,
  emClassName,
  renderCode,
  renderLink,
}: {
  paragraph: DocParagraph;
  emClassName: string;
  renderCode: (code: string, index: number) => React.ReactNode;
  renderLink: (href: string, label: string, index: number) => React.ReactNode;
}): React.ReactElement {
  return (
    <>
      {paragraph.map((segment: DocInline, index: number): React.ReactNode => {
        if (typeof segment === "string") {
          return <React.Fragment key={index}>{segment}</React.Fragment>;
        }
        if ("code" in segment) {
          return renderCode(segment.code, index);
        }
        if ("em" in segment) {
          return (
            <em key={index} className={emClassName}>
              {segment.em}
            </em>
          );
        }
        return renderLink(segment.href, segment.link, index);
      })}
    </>
  );
}

export function DocGuideLinksNav({
  heading,
  links,
  navClassName,
  listClassName,
  renderKicker,
  renderLink,
}: {
  heading: string;
  links: ReadonlyArray<IntroLink>;
  navClassName: string;
  listClassName: string;
  renderKicker: (heading: string) => React.ReactNode;
  renderLink: (link: IntroLink) => React.ReactNode;
}): React.ReactElement | null {
  if (links.length === 0) {
    return null;
  }
  return (
    <nav aria-label={heading} className={navClassName}>
      {renderKicker(heading)}
      <ul className={listClassName}>
        {links.map(
          (link: IntroLink): React.ReactElement => (
            <li key={link.href}>{renderLink(link)}</li>
          ),
        )}
      </ul>
    </nav>
  );
}

export function DocIntroLinksNav({
  links,
  className,
  renderLink,
}: {
  links: ReadonlyArray<IntroLink>;
  className: string;
  renderLink: (link: IntroLink) => React.ReactNode;
}): React.ReactElement {
  return (
    <nav aria-label="Explore hypr-tiling" className={className}>
      {links.map(
        (link: IntroLink, index: number): React.ReactElement => (
          <React.Fragment key={link.href}>
            {index > 0 ? <span aria-hidden>·</span> : null}
            {renderLink(link)}
          </React.Fragment>
        ),
      )}
    </nav>
  );
}
