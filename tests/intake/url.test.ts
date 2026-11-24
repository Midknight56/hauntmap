import { describe, expect, it } from "vitest";
import { parseGithubUrl } from "../../src/features/github/url";
import { fileUrl, listingUrl } from "../../src/features/github/jsdelivr";
import { SUBFOLDER_REJECTED, URL_FORMAT } from "../../src/features/github/messages";

// 7.2: the accepted forms and the two rejections. A rejection makes no request (the function is pure).

describe("parseGithubUrl accepts (7.2)", () => {
  it.each([
    ["https://github.com/octo/cat", "octo", "cat", null],
    ["https://github.com/octo/cat/", "octo", "cat", null],
    ["https://github.com/octo/cat.git", "octo", "cat", null],
    ["https://github.com/octo/cat.git/", "octo", "cat", null],
    ["  https://github.com/octo/cat  ", "octo", "cat", null],
    ["https://github.com/octo/cat/tree/main", "octo", "cat", "main"],
    ["https://github.com/octo/cat/tree/v1.2.3/", "octo", "cat", "v1.2.3"],
    ["https://github.com/a_b.c-d/e_f.g-h/tree/rel_1-2", "a_b.c-d", "e_f.g-h", "rel_1-2"],
  ])("%s", (input, owner, repo, ref) => {
    expect(parseGithubUrl(input)).toEqual({ ok: true, owner, repo, ref });
  });
});

describe("parseGithubUrl rejects (7.2)", () => {
  it.each([
    ["https://github.com/octo/cat/tree/main/src", true],
    ["https://github.com/octo/cat/tree/feature/x", true],
    ["https://github.com/octo/cat/tree/a/b/c/", true],
    ["https://github.com/octo/cat/blob/main/x.ts", false],
    ["https://github.com/octo/cat/issues", false],
    ["https://github.com/octo/cat/tree", false],
  ])("a subfolder or other path: %s (ref field shown: %s)", (input, showRefField) => {
    expect(parseGithubUrl(input)).toEqual({ ok: false, message: SUBFOLDER_REJECTED, showRefField });
  });

  it.each([
    "",
    "   ",
    "octo/cat",
    "github.com/octo/cat",
    "http://github.com/octo/cat",
    "https://gitlab.com/octo/cat",
    "https://www.github.com/octo/cat",
    "https://github.com",
    "https://github.com/",
    "https://github.com/octo",
    "https://github.com/octo/",
    "https://github.com//cat",
    "https://github.com/octo/cat//",
    "https://github.com/octo/cat?x=1",
    "https://github.com/octo/cat#top",
    "https://github.com/octo/ca t",
    "https://github.com/octo/.git",
    "https://github.com/octo/cat/tree/a%20b",
    "https://github.com/../cat",
    "https://github.com/octo/..",
    "https://github.com/octo/cat/tree/..",
  ])("any other string: %j", (input) => {
    expect(parseGithubUrl(input)).toEqual({ ok: false, message: URL_FORMAT, showRefField: false });
  });

  it("keeps the repository name when the path continues after a .git name", () => {
    expect(parseGithubUrl("https://github.com/octo/cat.git/tree/main")).toEqual({ ok: true, owner: "octo", repo: "cat.git", ref: "main" });
  });
});

describe("bug 11: refs that git allows", () => {
  it("bug 11: a tag with a plus sign is accepted", () => {
    expect(parseGithubUrl("https://github.com/example/judge/tree/v1.0.0+build.1")).toEqual({ ok: true, owner: "example", repo: "judge", ref: "v1.0.0+build.1" });
  });

  it.each(["rel=2", "a,b", "x@y", "it's", "a+b+c", "v1.0-rc.1+x", "Ã©", "a!b", "a(b)", "a&b", "a$b", "a;b", "a{b", "a}b", "a|b", "a<b>", "a\"b"])("bug 11: %j is accepted", (ref) => {
    expect(parseGithubUrl(`https://github.com/octo/cat/tree/${ref}`)).toEqual({ ok: true, owner: "octo", repo: "cat", ref });
  });

  it.each(["a..b", ".hidden", "trailing.", "a@{b", "a\\b", "a b", "a\tb", "a\u0001b", "a\u007fb", "a~b", "a^b", "a:b", "a?b", "a*b", "a[b", "@", "x.lock", "a%20b", "a#b"])("bug 11: %j is still rejected", (ref) => {
    expect(parseGithubUrl(`https://github.com/octo/cat/tree/${ref}`)).toEqual({ ok: false, message: URL_FORMAT, showRefField: false });
  });

  it("bug 11: the plus sign is encoded where the ref goes into a jsDelivr URL", () => {
    expect(listingUrl("octo", "cat", "v1.0.0+build.1")).toBe("https://data.jsdelivr.com/v1/packages/gh/octo/cat@v1.0.0%2Bbuild.1?structure=flat");
    expect(fileUrl("octo", "cat", "v1.0.0+build.1", "src/a.ts")).toBe("https://cdn.jsdelivr.net/gh/octo/cat@v1.0.0%2Bbuild.1/src/a.ts");
  });
});