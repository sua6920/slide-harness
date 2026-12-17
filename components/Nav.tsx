"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "홈" },
  { href: "/studio", label: "스튜디오" },
  { href: "/guide", label: "사용 안내" },
  { href: "/settings", label: "설정" },
];

export function Nav() {
  const path = usePathname();
  return (
    <header className="nav">
      <Link href="/" className="brand" aria-label="Slide Harness 홈">
        <span className="brand-mark" aria-hidden>
          <i className="c" />
          <i className="g" />
          <i className="m" />
        </span>
        Slide Harness
      </Link>
      <nav aria-label="주 메뉴">
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href} className={path === l.href ? "on" : ""} aria-current={path === l.href ? "page" : undefined}>
            {l.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
