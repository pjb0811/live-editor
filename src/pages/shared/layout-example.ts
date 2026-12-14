import type { Section } from '~/types';

// A palette section whose card row binds its `className` with the layout
// widget, so the panel edits its direction, alignment, gap and padding as
// Tailwind classes (#823). Like `SECTION_ROOT_EXAMPLE`, it lives with the dev
// page: which elements are editable is the consumer's call.
export const LAYOUT_EXAMPLE: Section = {
  id: 'layout-cards',
  name: 'Cards (layout classes)',
  code: `
      <section data-name="Cards">
        <div
          data-id=""
          data-binding={[
            { label: 'Layout', property: 'className', widget: { type: 'layout' } },
          ]}
          className="flex flex-row items-center justify-center gap-4 px-6 py-8"
        >
          <div className="rounded-lg bg-indigo-100 p-4">One</div>
          <div className="rounded-lg bg-indigo-200 p-4">Two</div>
          <div className="rounded-lg bg-indigo-300 p-4">Three</div>
        </div>
      </section>
    `,
};
