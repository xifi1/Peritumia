export const legalLinks = [
  { href: "/mentions-legales", label: "Mentions légales" },
  { href: "/confidentialite", label: "Confidentialité" },
  { href: "/licence", label: "Licence open source" },
];

export default function SiteFooter() {
  const path = window.location.pathname.replace(/\/$/, "");
  return (
    <footer className="lp-footer">
      <div className="lp-footer-meta">
        <p>© {new Date().getFullYear()} Peritumia</p>
        <nav className="lp-footer-links" aria-label="Informations légales">
          {legalLinks.map(({ href, label }) => (
            <a
              key={href}
              href={href}
              aria-current={path === href ? "page" : undefined}
            >
              {label}
            </a>
          ))}
        </nav>
      </div>
    </footer>
  );
}
