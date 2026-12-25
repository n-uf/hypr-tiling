import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "@jest/globals";
import { joinPrerenderedHomeCopies } from "./home-first-paint";
import { paneContentMetrics, usePaneContentMetrics } from "./pane-metrics";
import type { HomeSkin } from "./skin";
import {
  FeaturesWithPhoneText,
  IntroPhoneText,
  PhoneLayoutSection,
  PhoneStage,
  phoneSectionPane,
} from "./phone-view-text";
import {
  PHONE_GESTURES,
  PHONE_GESTURES_COPY,
  PHONE_GUIDE_HREF,
  PHONE_LAYOUT_COPY,
  PHONE_SECTION_TITLE,
  escapeForHtml,
  missingPhoneCopy,
  phoneCopyProblems,
  phoneCopyTexts,
  phoneSectionText,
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

/** The Features pane as the page builds it, for a screen (`isMobile`, `phoneView`). */
function featuresOn(skin: HomeSkin, isMobile: boolean, phoneView: boolean): string {
  return renderToStaticMarkup(
    <FeaturesWithPhoneText skin={skin} isMobile={isMobile} phoneView={phoneView}>
      <p>the features</p>
    </FeaturesWithPhoneText>,
  );
}

/** The Features pane of the desktop home with the Phone view off: it carries the section. */
function features(skin: HomeSkin, show: boolean): string {
  return featuresOn(skin, false, !show);
}

/** The end of the Intro pane as the page builds it. */
function introOn(skin: HomeSkin, isMobile: boolean, phoneView: boolean): string {
  return renderToStaticMarkup(<IntroPhoneText skin={skin} isMobile={isMobile} phoneView={phoneView} />);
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

describe("the frame around the demo", (): void => {
  const LOOKS: Record<HomeSkin, { surface: string; ink: string; border: string }> = {
    mosaic: { surface: "dark", ink: "rgb(245 245 244)", border: "rgb(255 255 255 / 0.2)" },
    editorial: { surface: "light", ink: "#241f17", border: "rgb(0 0 0 / 0.2)" },
    canvas: { surface: "light", ink: "rgb(30 41 59)", border: "rgb(0 0 0 / 0.2)" },
  };
  const framed = (skin: HomeSkin, phoneView: boolean): string =>
    renderToStaticMarkup(
      <PhoneStage skin={skin} phoneView={phoneView} isMobile={false} menuBar={<nav>the menu bar</nav>}>
        <div role="tabpanel">demo</div>
      </PhoneStage>,
    );

  for (const skin of SKINS) {
    it(`${skin}: with the view on, a phone in the skin's colours: status bar, menu bar, demo`, (): void => {
      const html: string = framed(skin, true);
      const tag: string = openingTag(html, 'data-phone-sim="active"');
      expect(tag).toContain('data-phone-sim-preset="iphone"');
      expect(tag).toContain(`data-phone-sim-surface="${LOOKS[skin].surface}"`);
      expect(tag).toContain(`--phone-sim-ink:${LOOKS[skin].ink}`);
      expect(tag).toContain(`--phone-sim-border-color:${LOOKS[skin].border}`);
      // Its height is its own: growing would take it past 844 px.
      expect(tag).toContain('class="my-auto self-center"');
      const parts: number[] = ["data-phone-sim-status-bar", "the menu bar", 'role="tabpanel"'].map((part) => html.indexOf(part));
      expect(parts[0]).toBeGreaterThan(-1);
      expect(parts).toEqual([...parts].sort((a, b) => a - b));
      expect(html).not.toContain("data-phone-sim-home-indicator");
    });

    it(`${skin}: with the view off, a plain box: no colours, no status bar, no menu bar`, (): void => {
      const html: string = framed(skin, false);
      const tag: string = openingTag(html, 'data-phone-sim="inactive"');
      expect(tag).toContain('class="flex min-h-0 min-w-0 flex-1 flex-col"');
      expect(tag).not.toContain("--phone-sim");
      expect(html).not.toContain("data-phone-sim-status-bar");
      expect(html).not.toContain("the menu bar");
      expect(html).toContain("demo");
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

// The page's wiring (`page.tsx` can't load in jest: the changelog is a Vite `?raw`
// import), through the components it renders its panes with and the one decision
// they share: the section shows once per screen, in the pane that screen reads.
describe("where the section shows, for each screen", (): void => {
  const SCREENS: ReadonlyArray<{
    name: string;
    isMobile: boolean;
    phoneView: boolean;
    pane: "intro" | "features" | null;
  }> = [
    { name: "the desktop home, Phone view off", isMobile: false, phoneView: false, pane: "features" },
    { name: "the desktop home, Phone view on", isMobile: false, phoneView: true, pane: null },
    { name: "a phone", isMobile: true, phoneView: false, pane: "intro" },
  ];

  for (const screen of SCREENS) {
    for (const skin of SKINS) {
      it(`${skin}, ${screen.name}: the section is in ${screen.pane ?? "no pane (the columns carry it)"}, once`, (): void => {
        expect(phoneSectionPane(screen)).toBe(screen.pane);
        const inFeatures: number = occurrences(featuresOn(skin, screen.isMobile, screen.phoneView), "data-phone-section");
        const inIntro: number = occurrences(introOn(skin, screen.isMobile, screen.phoneView), "data-phone-section");
        expect(inFeatures).toBe(screen.pane === "features" ? 1 : 0);
        expect(inIntro).toBe(screen.pane === "intro" ? 1 : 0);
        // The Features body is there either way.
        expect(featuresOn(skin, screen.isMobile, screen.phoneView)).toContain("the features");
      });
    }
  }

  it("a phone never gets the section in Features, with the Phone view on or off (so `show` can't be always true)", (): void => {
    for (const phoneView of [false, true]) {
      expect(featuresOn("mosaic", true, phoneView)).not.toContain("data-phone-section");
    }
    expect(featuresOn("mosaic", false, true)).not.toContain("data-phone-section");
  });
});

describe("the pane footers count what the pane shows", (): void => {
  /** What a pane's footer reads under the stage for a screen. */
  function footerWords(paneId: string, isMobile: boolean, phoneView: boolean): number {
    const Probe = (): React.ReactElement => <i>{usePaneContentMetrics(paneId)?.words ?? 0}</i>;
    const html: string = renderToStaticMarkup(
      <PhoneStage skin="mosaic" phoneView={phoneView} isMobile={isMobile}>
        <Probe />
      </PhoneStage>,
    );
    return Number(/<i>(\d+)<\/i>/.exec(html)?.[1]);
  }
  const bare = (paneId: string): number => paneContentMetrics(paneId)?.words ?? 0;
  const section: number = (paneContentMetrics("intro", phoneSectionText())?.words ?? 0) - bare("intro");

  it("Intro counts the section on a phone and nothing otherwise", (): void => {
    expect(footerWords("intro", true, false)).toBe(bare("intro") + section);
    expect(footerWords("intro", false, false)).toBe(bare("intro"));
    expect(footerWords("intro", false, true)).toBe(bare("intro"));
  });

  it("Features counts the section on the desktop with the view off, not on a phone or with it on", (): void => {
    expect(footerWords("features", false, false)).toBe(bare("features") + section);
    expect(footerWords("features", true, false)).toBe(bare("features"));
    expect(footerWords("features", false, true)).toBe(bare("features"));
    expect(section).toBeGreaterThan(60);
  });

  it("other panes never change", (): void => {
    expect(footerWords("proof", true, false)).toBe(bare("proof"));
    expect(footerWords("proof", false, false)).toBe(bare("proof"));
  });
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

  // The two home copies, as the prerender joins them (each `<main data-home-first-paint>`).
  const homes = (desktopBody: string, mobileBody: string): string =>
    `<main data-home-first-paint="desktop"><h1>x</h1>${desktopBody}</main><main data-home-first-paint="mobile"><span role="heading" aria-level="1">x</span>${mobileBody}</main>`;
  const desktopBody: string = stage("mosaic", false, false) + features("mosaic", true);
  const mobileBody: string = introOn("mosaic", true, false) + stage("mosaic", false, true);

  it("passes when each copy carries its own words (the mobile one needs no click line)", (): void => {
    expect(phoneCopyProblems(homes(desktopBody, mobileBody))).toEqual([]);
  });

  it("fails when one line is missing from the mobile copy alone, though the desktop copy has it", (): void => {
    const lacking: string = mobileBody.replace(escapeForHtml(PHONE_LAYOUT_COPY.offNote), "");
    expect(lacking).not.toBe(mobileBody);
    const problems: ReadonlyArray<string> = phoneCopyProblems(homes(desktopBody, lacking));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("mobile");
    expect(problems[0]).toContain(PHONE_LAYOUT_COPY.offNote);
    // The whole page still "has" the line, so only a per-copy check sees it.
    expect(missingPhoneCopy(homes(desktopBody, lacking))).toEqual([]);
  });

  it("fails when the desktop copy lacks the click line, a missing section or a column", (): void => {
    expect(phoneCopyProblems(homes(features("mosaic", true), mobileBody))).toEqual(
      expect.arrayContaining([expect.stringContaining(PHONE_GESTURES_COPY.pageNote)]),
    );
    expect(phoneCopyProblems(homes(desktopBody, ""))).not.toEqual([]);
    expect(phoneCopyProblems(homes(stage("mosaic", false, false), mobileBody))).toEqual(
      expect.arrayContaining([expect.stringContaining("section")]),
    );
  });

  it("fails when a copy has the phone frame's status bar, which only the Phone view draws", (): void => {
    const framed: string = stage("mosaic", true, false) + features("mosaic", true);
    expect(phoneCopyProblems(homes(framed, mobileBody))).toEqual(["the desktop home copy has the phone frame's status bar"]);
  });

  it("fails when a home copy is absent", (): void => {
    expect(phoneCopyProblems(desktopBody)).toEqual(
      expect.arrayContaining([expect.stringContaining("desktop home copy is missing")]),
    );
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
