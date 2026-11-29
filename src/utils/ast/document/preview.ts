import { fillIdsFrom } from '../structure/tree';
import {
  type DocumentOptions,
  getContainerInnerSpan,
  parseDocument,
  spliceCode,
} from './parse';

// The document with only `sectionCode` in the container, for compiling one
// section on its own. Not an edit: everything else in the container is
// dropped.
export const generateSectionPreview = (
  fullCode: string,
  sectionCode: string,
  options?: DocumentOptions,
): string => generateSectionPreviews(fullCode, [sectionCode], options)[0]!;

// `generateSectionPreview` for every section, parsing `fullCode` once
// (#97). A section that didn't change gets the same string as before, so
// `React.memo` can skip it.
export const generateSectionPreviews = (
  fullCode: string,
  sectionCodes: string[],
  options?: DocumentOptions,
): string[] => {
  const doc = parseDocument(fullCode, options);
  const span = doc && getContainerInnerSpan(doc.container);

  if (!span) {
    return sectionCodes.map(() => fullCode);
  }

  return sectionCodes.map(sectionCode =>
    spliceCode(fullCode, span.start, span.end, sectionCode),
  );
};

interface SectionPreviewCache {
  // Previews for `sections`, reusing the last call's preview of any section
  // whose code didn't change. Call it once per render with every section.
  // Sections are matched by `id`, which must be stable.
  compute: (
    fullCode: string,
    sections: { id: string; code: string }[],
    options?: DocumentOptions,
  ) => string[];
}

// `generateSectionPreviews` that remembers its last result and reuses the
// previews of unchanged sections instead of building them again (#131).
// The saving is small: re-parsing the edited document costs far more, and
// happens on every edit regardless (`document.bench.ts`).
//
// Create one per editor and keep it for the editor's lifetime, as
// `useSectionDocument` does.
export const createSectionPreviewCache = (): SectionPreviewCache => {
  let containerPrefix: string | null = null;
  let containerSuffix: string | null = null;
  let previewsById = new Map<string, { code: string; preview: string }>();

  const compute = (
    fullCode: string,
    sections: { id: string; code: string }[],
    options?: DocumentOptions,
  ): string[] => {
    const doc = parseDocument(fullCode, options);
    const span = doc && getContainerInnerSpan(doc.container);

    if (!span) {
      containerPrefix = null;
      containerSuffix = null;
      previewsById = new Map();
      return sections.map(() => fullCode);
    }

    // When the source around the container's children is the same as last
    // time, an unchanged section's preview is the same too, wherever the
    // span now starts.
    const prefix = fullCode.slice(0, span.start);
    const suffix = fullCode.slice(span.end);
    const containerUnchanged =
      prefix === containerPrefix && suffix === containerSuffix;

    const nextPreviewsById = new Map<
      string,
      { code: string; preview: string }
    >();

    const previews = sections.map(section => {
      const cached = containerUnchanged
        ? previewsById.get(section.id)
        : undefined;

      if (cached && cached.code === section.code) {
        nextPreviewsById.set(section.id, cached);
        return cached.preview;
      }

      // Filled the same way the panel fills the selected section, so an
      // element's `data-id` in the preview matches its fields (#432).
      const preview = spliceCode(
        fullCode,
        span.start,
        span.end,
        fillIdsFrom(section.code, section.id),
      );
      nextPreviewsById.set(section.id, { code: section.code, preview });
      return preview;
    });

    containerPrefix = prefix;
    containerSuffix = suffix;
    previewsById = nextPreviewsById;

    return previews;
  };

  return { compute };
};
