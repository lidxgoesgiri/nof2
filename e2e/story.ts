import { expect, type Page } from "@playwright/test";

// What several stories do on a page, always by its own buttons.
export const GIRL = ["Decreased ability to sweat", "Heat intolerance", "Drooping upper eyelid", "Tremor", "Difficulty sleeping", "Unsteady walk", "Nasal speech"];
export const BOY = ["Mouth sore", "Poor swallowing", "Extreme sensitivity of the eyes to light", "Itching", "Joint pain", "Fever", "Diffusely thickened skin"];

export const press = (page: Page, name: string | RegExp) => page.getByRole("button", { name }).click();
/** What the page says after a button, to the eye and to a screen reader. */
export const says = (page: Page, words: string | RegExp) => expect(page.locator("#news")).toHaveText(words);
/** What a browser tells a page that somebody turns to again, from another window beside it. */
export const lookAgain = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event("focus")));

/** Goes to another room of a home, by its tab. */
export const room = (page: Page, name: RegExp | string) => page.getByRole("navigation", { name: "This home" }).getByRole("link", { name }).click();
export const child = (page: Page, label: string) => page.getByRole("combobox", { name: "Whose page is this?" }).selectOption({ label });
export const tick = async (page: Page, signs: string[]) => { for (const sign of signs) await page.getByRole("checkbox", { name: sign, exact: true }).check(); };
export const question = (page: Page, name: string) => page.getByRole("article", { name, exact: true });
/** The question that is about to leave, as the parent reads it. */
export const letter = (page: Page) => page.getByRole("dialog", { name: "Send this question?" });

/** Ticks signs, asks every registry, and says yes to exactly that. */
export const ask = async (page: Page, signs: string[]) => {
  await tick(page, signs);
  await press(page, "Tick all 6 registries");
  await press(page, `Ask 6 registries about ${signs.length} signs`);
  await letter(page).getByRole("button", { name: "Send the signs" }).click();
  await says(page, "All 6 registries have it, sealed.");
  await expect(page).toHaveURL(/#sent$/);
};
/** Takes a question back, and says yes to that. */
export const takeBack = async (page: Page, name: string) => {
  await press(page, `Take ${name} back`);
  await page.getByRole("dialog", { name: "Take this question back?" }).getByRole("button", { name: "Take it back" }).click();
};
