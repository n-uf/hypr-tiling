import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "@jest/globals";
import { joinPrerenderedHomeCopies } from "./home-first-paint";
import type { HomeSkin } from "./page";
import { FeaturesWithPhoneText, PhoneLayoutSection, PhoneStage } from "./phone-view-text";
import {
  PHONE_GESTURES,
  PHONE_GESTURES_COPY,
  PHONE_GUIDE_HREF,
  PHONE_LAYOUT_COPY,
  PHONE_SECTION_TITLE,
  escapeForHtml,
  missingPhoneCopy,
  phoneCopyTexts,
} from "./phone-view-copy";

// The phone layout's words are in the built HTML of `/`: the two columns beside
// the Phone view in the desktop copy (hidden until the view is on) and the
// "On a phone" section (Features pane on the desktop, Intro pane on a phone). The build checks
// the real HTML (`prerender.mjs`); these hold the parts the build relies on.

const SKINS: ReadonlyArray<HomeSkin> = ["mosaic", "editorial", "canvas"];

const occurrences = (haystack: string, needle: string): number => haystack.split(needle).length - 1;

function stage(skin: HomeSkin, phoneView: boolean, isMobile: boolean): string {
  return renderToStaticMarkup(
    <PhoneStage skin={skin} phoneView={phoneView} isMobile={isMobile}>
      <div role="tabpanel">frame</div>
    </PhoneStage>,
  );
}

function features(skin: HomeSkin, show: boolean): string {
  return renderToStaticMarkup(
    <FeaturesWithPhoneText skin={skin} show={show}>
      <p>the features</p>
    </FeaturesWithPhoneText>,
  );
}

/** The opening tag of the element carrying `attribute`. */
function openingTag(html: string, attribute: string): string {
  const at: number = html.indexOf(attribute);
  return html.slice(html.lastIndexOf("<", at), html.indexOf(">", at) + 1);
}

describe("the stage on the desktop home", (): void => {
  for (const skin of SKINS) {
    it(`${skin}: left column, then the frame, then the right column`, (): void => {
      const html: string = stage(skin, false, false);
      const left: number = html.indexOf('data-phone-view-column="left"');
      const frame: number = html.indexOf('role="tabpanel"');
      const right: number = html.indexOf('data-phone-view-column="right"');
      expect(left).toBeGreaterThan(-1);
      expect(frame).toBeGreaterThan(left);
      expect(right).toBeGreaterThan(frame);
    });

    it(`${skin}: both columns carry their headings and words in the HTML, hidden while the view is off`, (): void => {
      const html: string = stage(skin, false, false);
      expect(html).toContain(`>${escapeForHtml(PHONE_LAYOUT_COPY.heading)}</h2>`);
      expect(html).toContain(`>${escapeForHtml(PHONE_GESTURES_COPY.heading)}</h2>`);
      expect(html).toContain(`>${escapeForHtml(PHONE_LAYOUT_COPY.turnOnHeading)}</h3>`);
      for (const text of [PHONE_LAYOUT_COPY.paragraph, PHONE_LAYOUT_COPY.offNote, PHONE_GESTURES_COPY.pageNote]) {
        expect(occurrences(html, escapeForHtml(text))).toBe(1);
      }
      for (const side of ["left", "right"]) {
        const tag: string = openingTag(html, `data-phone-view-column="${side}"`);
        expect(tag).toMatch(/class="[^"]*\bhidden\b/);
        expect(tag).not.toMatch(/\bflex\b/);
      }
    });

    it(`${skin}: with the view on the columns paint, and do not catch the frame's pointer events`, (): void => {
      const html: string = stage(skin, true, false);
      for (const side of ["left", "right"]) {
        const tag: string = openingTag(html, `data-phone-view-column="${side}"`);
        expect(tag).toMatch(/class="[^"]*\bflex\b/);
        expect(tag).not.toMatch(/\bhidden\b/);
        // The box is click-through; only its text takes the pointer.
        expect(tag).toMatch(/\bpointer-events-none\b/);
      }
      expect(html).toContain("pointer-events-auto");
    });

    it(`${skin}: the guide link is a real link to the phone-screens guide`, (): void => {
      const html: string = stage(skin, true, false);
      expect(html).toContain(`href="${PHONE_GUIDE_HREF}"`);
      expect(html).toContain(`>${escapeForHtml(PHONE_LAYOUT_COPY.guideLabel)}</a>`);
    });

    it(`${skin}: the gestures are a list, each name in bold`, (): void => {
      const html: string = stage(skin, true, false);
      expect(occurrences(html, "<li")).toBe(PHONE_GESTURES.length);
      for (const item of PHONE_GESTURES) {
        expect(html).toContain(`>${escapeForHtml(item.gesture)}</strong>`);
        expect(html).toContain(escapeForHtml(item.does));
      }
    });
  }
});

describe("the stage on a phone", (): void => {
  it("has no columns, only the frame", (): void => {
    const html: string = stage("mosaic", false, true);
    expect(html).not.toContain("data-phone-view-column");
    expect(html).toContain('role="tabpanel"');
  });
});

describe("the Features pane (the desktop home with the Phone view off)", (): void => {
  for (const skin of SKINS) {
    it(`${skin}: ends with "On a phone"`, (): void => {
      const html: string = features(skin, true);
      expect(html.indexOf("the features")).toBeLessThan(html.indexOf("data-phone-section"));
      expect(html).toContain(`>${escapeForHtml(PHONE_SECTION_TITLE)}</h2>`);
      expect(html).toContain(`>${escapeForHtml(PHONE_LAYOUT_COPY.heading)}</h3>`);
      expect(html).toContain(`>${escapeForHtml(PHONE_GESTURES_COPY.heading)}</h3>`);
      for (const text of [
        PHONE_LAYOUT_COPY.paragraph,
        PHONE_LAYOUT_COPY.sample,
        PHONE_LAYOUT_COPY.offNote,
        PHONE_LAYOUT_COPY.guideLabel,
        ...PHONE_GESTURES.flatMap((item) => [item.gesture, item.does]),
      ]) {
        expect(occurrences(html, escapeForHtml(text))).toBe(1);
      }
      expect(html).toContain(`href="${PHONE_GUIDE_HREF}"`);
    });

    it(`${skin}: leaves the page's click line to the columns (it is about the frame, a phone taps)`, (): void => {
      expect(features(skin, true)).not.toContain(escapeForHtml(PHONE_GESTURES_COPY.pageNote));
      expect(renderToStaticMarkup(<PhoneLayoutSection skin={skin} />)).not.toContain(
        escapeForHtml(PHONE_GESTURES_COPY.pageNote),
      );
    });

    it(`${skin}: has no section while the Phone view is on or on a phone (the words are beside the frame, or in the Intro pane: once on a screen)`, (): void => {
      const html: string = features(skin, false);
      expect(html).not.toContain("data-phone-section");
      expect(html).not.toContain(escapeForHtml(PHONE_LAYOUT_COPY.paragraph));
      expect(html).toContain("the features");
    });
  }
});

describe("the words reach the built HTML", (): void => {
  it("a page with the columns and the section lacks none of them", (): void => {
    const html: string = stage("mosaic", false, false) + features("mosaic", true);
    expect(missingPhoneCopy(html)).toEqual([]);
  });

  it("names the lines a page lacks (the build fails on these)", (): void => {
    expect(missingPhoneCopy(features("mosaic", true))).toEqual([PHONE_GESTURES_COPY.pageNote]);
    expect(missingPhoneCopy("<p>nothing</p>")).toEqual(phoneCopyTexts());
  });

  it("keeps one <h1> in the joined home: the copies' words add headings below it, never another", (): void => {
    const copy = (layout: string, body: string): string =>
      `<style data-precedence="default" data-href="x">.x{}</style><main class="${layout}"><h1>React tiling window manager</h1>${body}</main>`;
    const joined: string = joinPrerenderedHomeCopies(
      copy("d", stage("mosaic", false, false) + features("mosaic", true)),
      copy("m", renderToStaticMarkup(<PhoneLayoutSection skin="mosaic" />)),
    );
    expect(joined.match(/<h1\b/g)).toHaveLength(1);
    expect(missingPhoneCopy(joined)).toEqual([]);
  });
});
