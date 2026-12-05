import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

import { ROOT } from "./release-status.mjs";
import { readSitePages, siteProblems } from "./site-check.mjs";

/**
 * The current release list. Tests pass it directly, so no assertion reaches the
 * network or `gh`; the only live read is the CLI's own `existingReleases()` call.
 */
const releases = [
  { tagName: "suite-2026.11.25", isDraft: false, isLatest: true },
  { tagName: "suite-preview-2026.11.25", isDraft: false },
  { tagName: "suite-nightly-2026.11.25", isDraft: false },
  { tagName: "suite-slop-2026.11.25-b1dfc56", isDraft: false },
];

const newest = {
  stable: "suite-2026.11.25",
  preview: "suite-preview-2026.11.25",
  nightly: "suite-nightly-2026.11.25",
  slop: "suite-slop-2026.11.25-b1dfc56",
};

const WINDOWS_ALIAS =
  "https://github.com/mrrnbhd/suite-apps/releases/latest/download/Suite-Desk-Setup.exe";

/** The source surfaces, without a `site/dist` build, so the test is deterministic. */
function sourcePages() {
  return {
    readme: readFileSync(join(ROOT, "README.md"), "utf8"),
    landing: readFileSync(join(ROOT, "site/src/index.html"), "utf8"),
    docsIndex: readFileSync(join(ROOT, "docs/README.md"), "utf8"),
  };
}

/** The source pages with both Windows links rewritten to the version-free alias. */
function pagesWithWindowsAlias() {
  const pages = sourcePages();
  pages.landing = pages.landing
    .replace(
      'href="https://github.com/mrrnbhd/suite-apps/releases/latest">Suite-Desk-Setup.exe',
      `href="${WINDOWS_ALIAS}">Suite-Desk-Setup.exe`,
    )
    .replace(
      'href="https://github.com/mrrnbhd/suite-apps/releases/latest">Download Suite-Desk-Setup.exe',
      `href="${WINDOWS_ALIAS}">Download Suite-Desk-Setup.exe`,
    );
  return pages;
}

describe("landing copy", () => {
  const landing = () => sourcePages().landing;

  it("uses the exact Mini-Apps and Local-First nav labels", () => {
    assert.match(landing(), /<a href="#apps">Mini-Apps<\/a>/u);
    assert.match(landing(), /<a href="#local-first">Local-First<\/a>/u);
    assert.match(landing(), /id="local-first"/u);
    assert.doesNotMatch(landing(), /id="why"/u);
    assert.doesNotMatch(landing(), /trustworthy/iu);
  });

  it("keeps Help out of the hero", () => {
    const hero = landing().match(/<section class="hero"[\s\S]*?<\/section>/u)?.[0] ?? "";
    assert.ok(hero.length > 0, "the landing page has a hero section");
    assert.doesNotMatch(hero, /Help/u);
  });

  it("does not use a fixed mini-app count in the hero", () => {
    const hero = landing().match(/<section class="hero"[\s\S]*?<\/section>/u)?.[0] ?? "";
    assert.ok(hero.length > 0, "the landing page has a hero section");
    assert.doesNotMatch(hero, /\bfour\b/iu);
  });

  it("does not use em dashes in the landing prose", () => {
    assert.doesNotMatch(landing(), /—/u);
  });
});

describe("site release links", () => {
  it("accepts the current README, landing page and docs index", () => {
    assert.deepEqual(siteProblems({ releases, pages: sourcePages() }), []);
  });

  it("accepts the Latest release page while the Windows alias is not published", () => {
    assert.deepEqual(
      siteProblems({ releases, pages: sourcePages(), windowsAliasPublished: false }),
      [],
    );
  });

  it("fails the Windows alias while it is not published", () => {
    const problems = siteProblems({
      releases,
      pages: pagesWithWindowsAlias(),
      windowsAliasPublished: false,
    });
    assert.ok(
      problems.some((problem) => /Windows alias is not published/u.test(problem)),
      problems.join("\n"),
    );
  });

  it("accepts the Windows alias once it is published", () => {
    assert.deepEqual(
      siteProblems({ releases, pages: pagesWithWindowsAlias(), windowsAliasPublished: true }),
      [],
    );
  });

  it("fails a stale concrete tag with the channel and the expected page", () => {
    const pages = sourcePages();
    pages.landing +=
      '\n<a href="https://github.com/mrrnbhd/suite-apps/releases/tag/suite-preview-2026.11.20">old preview</a>\n';
    const problems = siteProblems({ releases, pages });
    assert.equal(problems.length, 1);
    assert.match(problems[0], /preview/u);
    assert.match(problems[0], /suite-preview-2026\.11\.20/u);
    assert.match(problems[0], new RegExp(`expected ${newest.preview}`, "u"));
  });

  it("accepts the newest concrete tag when a page links it directly", () => {
    const pages = sourcePages();
    pages.landing +=
      '\n<a href="https://github.com/mrrnbhd/suite-apps/releases/tag/suite-preview-2026.11.25">new preview</a>\n';
    assert.deepEqual(siteProblems({ releases, pages }), []);
  });

  it("fails a landing page that drops a stable install alias", () => {
    const pages = sourcePages();
    pages.landing = pages.landing.replaceAll(
      "https://github.com/mrrnbhd/suite-apps/releases/latest/download/suite-go.apk",
      "https://example.com/suite-go.apk",
    );
    const problems = siteProblems({ releases, pages });
    assert.ok(
      problems.some((problem) => /suite-go\.apk alias/u.test(problem)),
      problems.join("\n"),
    );
  });

  it("fails a landing page that names a versioned asset instead of the stable alias", () => {
    const pages = sourcePages();
    pages.landing = pages.landing.replace(
      "https://github.com/mrrnbhd/suite-apps/releases/latest/download/suite-go.apk",
      "https://github.com/mrrnbhd/suite-apps/releases/download/suite-2026.11.25/suite-go.apk",
    );
    const problems = siteProblems({ releases, pages });
    assert.ok(
      problems.some((problem) => /version-free/u.test(problem)),
      problems.join("\n"),
    );
  });

  it("fails a channel with no published page", () => {
    const problems = siteProblems({
      releases: releases.filter((row) => !row.tagName.startsWith("suite-nightly-")),
      pages: sourcePages(),
    });
    assert.ok(
      problems.some((problem) => /^nightly: /u.test(problem)),
      problems.join("\n"),
    );
    assert.ok(
      problems.some((problem) => /no published page/u.test(problem)),
      problems.join("\n"),
    );
  });

  it("fails a README that drops a channel row", () => {
    const pages = sourcePages();
    pages.readme = pages.readme.replace(/^\| `nightly` \|.*$/mu, "");
    const problems = siteProblems({ releases, pages });
    assert.ok(
      problems.some((problem) => /README\.md: no nightly row/u.test(problem)),
      problems.join("\n"),
    );
  });

  it("fails a docs index with no release-list link", () => {
    const pages = sourcePages();
    pages.docsIndex = pages.docsIndex.replace(/^.*RELEASES\.md.*$/mu, "");
    const problems = siteProblems({ releases, pages });
    assert.ok(
      problems.some((problem) => /docs\/README\.md: no link to the release list/u.test(problem)),
      problems.join("\n"),
    );
  });

  it("reads a built site without requiring it", () => {
    const pages = readSitePages();
    assert.equal(typeof pages.readme, "string");
    assert.equal(typeof pages.landing, "string");
    assert.equal(typeof pages.docsIndex, "string");
    assert.ok(pages.builtLanding === undefined || typeof pages.builtLanding === "string");
    assert.ok(pages.builtDocsIndex === undefined || typeof pages.builtDocsIndex === "string");
  });
});
