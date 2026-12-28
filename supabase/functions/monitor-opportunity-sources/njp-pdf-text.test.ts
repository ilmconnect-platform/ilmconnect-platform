import { assertEquals, assertRejects } from "jsr:@std/assert";
import {
  extractNJPAdvertisementText,
  NJP_PDF_MAX_PAGES,
  NJP_PDF_TEXT_MAX_INPUT_BYTES,
} from "./njp-pdf-text.ts";

const bytes = new TextEncoder().encode("%PDF-1.7\nfixture");

Deno.test("extracts bounded page text while preserving page numbers", async () => {
  const result = await extractNJPAdvertisementText(bytes, async (_bytes, options) => {
    assertEquals(options.maxPages, NJP_PDF_MAX_PAGES);
    return { numPages: 2, text: ["  Qualification: Bachelor's degree  ", "Age limit: 30"] };
  });
  assertEquals(result.pageCount, 2);
  assertEquals(result.pages, [
    { pageNumber: 1, text: "Qualification: Bachelor's degree" },
    { pageNumber: 2, text: "Age limit: 30" },
  ]);
  assertEquals(result.combinedText, "Qualification: Bachelor's degree\n\nAge limit: 30");
});

Deno.test("rejects a null parser result with a controlled error", async () => {
  await assertRejects(
    () => extractNJPAdvertisementText(bytes, async () => null as never),
    Error,
    "invalid result",
  );
});

Deno.test("rejects scanned or image-only PDFs with no selectable text", async () => {
  await assertRejects(
    () => extractNJPAdvertisementText(bytes, async () => ({ numPages: 1, text: ["  "] })),
    Error,
    "no selectable text",
  );
});

Deno.test("rejects documents beyond the page limit and incomplete parser output", async () => {
  await assertRejects(
    () => extractNJPAdvertisementText(bytes, async () => ({ numPages: 31, text: [] })),
    Error,
    "page limit",
  );
  await assertRejects(
    () => extractNJPAdvertisementText(bytes, async () => ({ numPages: 2, text: ["only one"] })),
    Error,
    "incomplete page text",
  );
});

Deno.test("enforces the extracted-text cap cumulatively across pages", async () => {
  await assertRejects(
    () => extractNJPAdvertisementText(
      bytes,
      async () => ({ numPages: 2, text: ["1234", "5678"] }),
      { maxChars: 7 },
    ),
    Error,
    "character limit",
  );
});

Deno.test("includes page separators in the combined-text character cap", async () => {
  await assertRejects(
    () => extractNJPAdvertisementText(
      bytes,
      async () => ({ numPages: 2, text: ["123", "456"] }),
      { maxChars: 7 },
    ),
    Error,
    "character limit",
  );
});

Deno.test("accepts text exactly at the combined-text limit including separators", async () => {
  const result = await extractNJPAdvertisementText(
    bytes,
    async () => ({ numPages: 2, text: ["123", "456"] }),
    { maxChars: 8 },
  );
  assertEquals(result.combinedText, "123\n\n456");
  assertEquals(result.combinedText.length, 8);
});

Deno.test("does not count separators for blank pages omitted from combined text", async () => {
  const result = await extractNJPAdvertisementText(
    bytes,
    async () => ({ numPages: 3, text: ["abc", "   ", "def"] }),
    { maxChars: 8 },
  );
  assertEquals(result.pages, [
    { pageNumber: 1, text: "abc" },
    { pageNumber: 2, text: "" },
    { pageNumber: 3, text: "def" },
  ]);
  assertEquals(result.combinedText, "abc\n\ndef");
  assertEquals(result.combinedText.length, 8);
});

Deno.test("counts each separator between three non-empty pages", async () => {
  await assertRejects(
    () => extractNJPAdvertisementText(
      bytes,
      async () => ({ numPages: 3, text: ["x", "y", "z"] }),
      { maxChars: 6 },
    ),
    Error,
    "character limit",
  );
});

Deno.test("rejects malformed non-string page text from the PDF parser", async () => {
  await assertRejects(
    () => extractNJPAdvertisementText(
      bytes,
      async () => ({ numPages: 2, text: ["valid page", null] as unknown as string[] }),
    ),
    Error,
    "invalid page text",
  );
});

Deno.test("rejects extracted text over the character limit", async () => {
  await assertRejects(
    () => extractNJPAdvertisementText(
      bytes,
      async () => ({ numPages: 1, text: ["123456"] }),
      { maxChars: 5 },
    ),
    Error,
    "character limit",
  );
});

Deno.test("rejects invalid bytes and unsafe extraction limits", async () => {
  await assertRejects(
    () => extractNJPAdvertisementText(new Uint8Array([1, 2, 3])),
    Error,
    "missing or truncated",
  );
  await assertRejects(
    () => extractNJPAdvertisementText(bytes, async () => ({ numPages: 1, text: ["ok"] }), {
      maxPages: 0,
    }),
    Error,
    "page limit must be",
  );
});

Deno.test("rejects oversized PDF input before invoking the parser", async () => {
  const oversized = new Uint8Array(NJP_PDF_TEXT_MAX_INPUT_BYTES + 1);
  oversized.set(bytes);
  let parserCalled = false;
  await assertRejects(
    () => extractNJPAdvertisementText(oversized, async () => {
      parserCalled = true;
      return { numPages: 1, text: ["should not run"] };
    }),
    Error,
    "input size limit",
  );
  assertEquals(parserCalled, false);
});

Deno.test("times out when the NJP PDF text parser never settles", async () => {
  let parserCalled = false;
  await assertRejects(
    () => extractNJPAdvertisementText(
      bytes,
      () => {
        parserCalled = true;
        return new Promise(() => {});
      },
      { parseTimeoutMs: 5 },
    ),
    Error,
    "timed out",
  );
  assertEquals(parserCalled, true);
});

Deno.test("rejects unsafe NJP PDF parser timeout limits before parsing", async () => {
  let parserCalled = false;
  await assertRejects(
    () => extractNJPAdvertisementText(
      bytes,
      async () => {
        parserCalled = true;
        return { numPages: 1, text: ["should not run"] };
      },
      { parseTimeoutMs: 60_001 },
    ),
    Error,
    "parser timeout",
  );
  assertEquals(parserCalled, false);
});

Deno.test("rejects non-integer and non-finite parser timeouts before parsing", async () => {
  let parserCalled = false;
  for (const parseTimeoutMs of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, 1.5]) {
    await assertRejects(
      () => extractNJPAdvertisementText(
        bytes,
        async () => {
          parserCalled = true;
          return { numPages: 1, text: ["should not run"] };
        },
        { parseTimeoutMs },
      ),
      Error,
      "parser timeout",
    );
  }
  assertEquals(parserCalled, false);
});
