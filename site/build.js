// Builds the website: copies the static files and turns docs/*.md into pages,
// so the website and the repository always say the same.

import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { Marked } from "marked";

const site = import.meta.dirname;
const repo = dirname(site);
const out = join(site, "dist");
const { pages, name, github } = JSON.parse(readFileSync(join(site, "docs.json"), "utf8"));
const read = (...path) => readFileSync(join(repo, ...path), "utf8");

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "docs"), { recursive: true });
for (const file of ["index.html", "style.css", "site.js", "install.sh", "icon.svg", "card.png", "robots.txt", "fonts", "img"]) cpSync(join(site, file), join(out, file), { recursive: true });
writeFileSync(join(out, "llms.txt"), read("README.md"));

const slug = (text) => text.toLowerCase().replace(/<[^>]+>|[^\w\s-]/g, "").trim().replace(/\s+/g, "-");
/** Links between the docs stay on the website. Links to anything else in the repository go to GitHub. */
function address(href) {
  if (/^(https?:|#|mailto:)/.test(href)) return href;
  const page = pages.find((p) => p.file === href.replace(/^(\.\/|docs\/)/, "").split("#")[0]);
  return page ? page.path : `${github}/blob/main/${href.startsWith("../") ? href.slice(3) : `docs/${href}`}`;
}
const marked = new Marked({
  renderer: {
    heading({ tokens, depth }) {
      const text = this.parser.parseInline(tokens);
      return `<h${depth} id="${slug(text)}">${text}</h${depth}>\n`;
    },
    link({ href, tokens }) {
      return `<a href="${address(href)}">${this.parser.parseInline(tokens)}</a>`;
    },
  },
});

const template = readFileSync(join(site, "docs.html"), "utf8");
for (const page of pages) {
  const markdown = read("docs", page.file);
  const nav = pages.map((p) => `<li><a href="${p.path}"${p === page ? ' aria-current="page"' : ""}>${p.title}</a></li>`).join("\n          ");
  // Wide tables and code scroll sideways, so they have to be reachable with the keyboard.
  let heading = "";
  const body = marked
    .parse(markdown)
    .replace(/<h\d[^>]*>(.*?)<\/h\d>|<table>/g, (match, text) => {
      if (text) heading = text.replace(/<[^>]+>/g, "");
      return text ? match : `<div class="scroll" tabindex="0" role="region" aria-label="Table: ${heading}"><table>`;
    })
    .replace(/<\/table>/g, "</table></div>")
    .replace(/<pre>/g, '<pre tabindex="0">');
  const fill = { title: `${page.title} | ${name}`, description: page.description, nav, body, edit: `${github}/edit/main/docs/${page.file}`, path: page.path };
  const file = page.path === "/docs" ? "docs/index.html" : `${page.path.slice(1)}.html`;
  writeFileSync(join(out, file), template.replace(/\{\{(\w+)\}\}/g, (_, key) => fill[key]));
}
console.log(`Built ${pages.length + 1} pages.`);
